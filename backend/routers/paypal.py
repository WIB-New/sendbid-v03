"""PayPal (Sandbox/Live) router — create order + capture for wallet recharge.
Uses REST v2 API directly (no SDK dep) via httpx async client.
Flow:
  1. POST /paypal/order            -> creates an order, returns approve_url + order_id
  2. Frontend opens approve_url in WebView -> user logs in & approves
  3. WebView detects return_url    -> calls POST /paypal/capture {order_id, pin}
  4. Capture verifies PayPal status, requires PIN, credits wallet, logs tx
"""
import os
import logging
from typing import Optional
import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from dotenv import load_dotenv

from core.db import db, now_utc, iso
from core.deps import get_current_user, require_transaction_auth, require_verified_user
from core.security import gen_id
from services.safe import best_effort

load_dotenv()

from core.config import IS_PROD

logger = logging.getLogger("sendbid.paypal")
router = APIRouter(prefix="/paypal", tags=["paypal"])

PAYPAL_MODE = os.getenv("PAYPAL_MODE", "live" if IS_PROD else "sandbox")
PAYPAL_CLIENT_ID = os.getenv("PAYPAL_CLIENT_ID", "")
PAYPAL_SECRET = os.getenv("PAYPAL_SECRET", "")
PAYPAL_BASE = (
    "https://api-m.sandbox.paypal.com" if PAYPAL_MODE == "sandbox"
    else "https://api-m.paypal.com"
)
PLATFORM_FEE_PCT = 0.5  # 0.5% platform fee on PayPal recharges


class CreateOrderIn(BaseModel):
    amount: float


class CaptureOrderIn(BaseModel):
    order_id: str
    pin: Optional[str] = None
    transaction_token: Optional[str] = None


async def _paypal_token() -> str:
    """Get OAuth2 access token via client_credentials. Cached lazily in module
    state (short-lived: ~9h, but we re-request on each create for simplicity)."""
    if not PAYPAL_CLIENT_ID or not PAYPAL_SECRET:
        raise HTTPException(status_code=503, detail="PayPal non configuré sur cet environnement")
    async with httpx.AsyncClient(timeout=20.0) as cx:
        r = await cx.post(
            f"{PAYPAL_BASE}/v1/oauth2/token",
            auth=(PAYPAL_CLIENT_ID, PAYPAL_SECRET),
            data={"grant_type": "client_credentials"},
            headers={"Accept": "application/json", "Accept-Language": "en_US"},
        )
        if r.status_code != 200:
            logger.error(f"[paypal] token error {r.status_code}: {r.text[:200]}")
            raise HTTPException(status_code=502, detail="Authentification PayPal échouée")
        return r.json()["access_token"]


@router.post("/order")
async def create_order(payload: CreateOrderIn, user: dict = Depends(require_verified_user)):
    """Create a PayPal order for wallet recharge. Returns approve_url for WebView."""
    if payload.amount <= 0:
        raise HTTPException(status_code=400, detail="Montant invalide")
    if payload.amount > 5000:
        raise HTTPException(status_code=400, detail="Montant maximum: 5000 EUR")

    fee = round(payload.amount * PLATFORM_FEE_PCT / 100, 2)
    total = round(payload.amount + fee, 2)

    token = await _paypal_token()
    backend_url = os.getenv("PUBLIC_BACKEND_URL", "")
    return_url = f"{backend_url}/api/paypal/return"
    cancel_url = f"{backend_url}/api/paypal/cancel"

    order_body = {
        "intent": "CAPTURE",
        "purchase_units": [{
            "reference_id": user["id"],
            "description": "SENDBID Wallet Recharge",
            "amount": {
                "currency_code": "EUR",
                "value": f"{total:.2f}",
                "breakdown": {
                    "item_total": {"currency_code": "EUR", "value": f"{payload.amount:.2f}"},
                    "handling": {"currency_code": "EUR", "value": f"{fee:.2f}"},
                },
            },
        }],
        "application_context": {
            "brand_name": "SENDBID",
            "user_action": "PAY_NOW",
            "return_url": return_url,
            "cancel_url": cancel_url,
        },
    }
    async with httpx.AsyncClient(timeout=20.0) as cx:
        r = await cx.post(
            f"{PAYPAL_BASE}/v2/checkout/orders",
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            json=order_body,
        )
    if r.status_code not in (200, 201):
        logger.error(f"[paypal] order error {r.status_code}: {r.text[:300]}")
        raise HTTPException(status_code=502, detail="Création commande PayPal échouée")
    data = r.json()
    approve_url = next((l["href"] for l in data.get("links", []) if l.get("rel") == "approve"), None)

    # Persist a pending recharge intent for audit + capture validation
    await db.paypal_orders.insert_one({
        "id": data["id"], "user_id": user["id"], "amount": payload.amount,
        "fee": fee, "total": total, "currency": "EUR",
        "status": "CREATED", "approve_url": approve_url,
        "created_at": iso(now_utc()),
    })
    return {"order_id": data["id"], "approve_url": approve_url, "amount": payload.amount, "fee": fee, "total": total}


@router.get("/order/{order_id}/status")
async def order_status(order_id: str, user: dict = Depends(get_current_user)):
    """Statut réel de la commande chez PayPal — le frontend le vérifie avant
    d'ouvrir le PIN : une redirection retour ne prouve pas que l'utilisateur
    a cliqué « Confirmer » (fenêtre fermée tôt, annulation…). Sans ce check
    la capture échouait sur ORDER_NOT_APPROVED, incompréhensible."""
    order_doc = await db.paypal_orders.find_one({"id": order_id, "user_id": user["id"]})
    if not order_doc:
        raise HTTPException(status_code=404, detail="Commande PayPal introuvable")
    if order_doc.get("status") == "CAPTURED":
        return {"status": "COMPLETED", "approved": True}
    token = await _paypal_token()
    async with httpx.AsyncClient(timeout=20.0) as cx:
        r = await cx.get(
            f"{PAYPAL_BASE}/v2/checkout/orders/{order_id}",
            headers={"Authorization": f"Bearer {token}"},
        )
    if r.status_code != 200:
        logger.error(f"[paypal] order status error {r.status_code}: {r.text[:300]}")
        # Statut local en repli — honnête (non approuvé) plutôt que de bloquer.
        return {"status": order_doc.get("status", "CREATED"), "approved": False}
    status = r.json().get("status")  # CREATED | APPROVED | COMPLETED | VOIDED
    if status in ("APPROVED", "COMPLETED"):
        await db.paypal_orders.update_one({"id": order_id}, {"$set": {"status": status}})
    return {"status": status, "approved": status in ("APPROVED", "COMPLETED")}


@router.post("/capture")
async def capture_order(payload: CaptureOrderIn, user: dict = Depends(get_current_user)):
    """Capture a PayPal-approved order. Requires PIN. Credits wallet atomically."""
    await require_transaction_auth(user["id"], payload.pin, payload.transaction_token)

    order_doc = await db.paypal_orders.find_one({"id": payload.order_id, "user_id": user["id"]})
    if not order_doc:
        raise HTTPException(status_code=404, detail="Commande PayPal introuvable")
    if order_doc.get("status") == "CAPTURED":
        raise HTTPException(status_code=400, detail="Commande déjà capturée")

    token = await _paypal_token()
    # Le wallet DOIT exister avant la capture — capturer puis échouer le
    # crédit laisse des fonds PayPal sans jamais les créditer, et tout retry
    # tombe sur ORDER_ALREADY_CAPTURED (blocage définitif).
    from services.wallets import primary_wallet
    pre_wallet = await primary_wallet(user["id"], {"_id": 0, "id": 1})
    if not pre_wallet:
        raise HTTPException(status_code=400, detail="Portefeuille introuvable — contactez le support avant de payer.")

    async with httpx.AsyncClient(timeout=20.0) as cx:
        r = await cx.post(
            f"{PAYPAL_BASE}/v2/checkout/orders/{payload.order_id}/capture",
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        )
    if r.status_code not in (200, 201):
        logger.error(f"[paypal] capture error {r.status_code}: {r.text[:300]}")
        # Codes PayPal → messages utilisateur français (le code brut reste
        # en log pour le diagnostic, jamais affiché tel quel).
        try:
            issue = r.json().get("details", [{}])[0].get("issue") or r.json().get("name") or "unknown"
        except Exception:
            issue = "unknown"
        ISSUE_FR = {
            "ORDER_NOT_APPROVED": "Le paiement n'a pas été confirmé dans PayPal — rouvrez la fenêtre PayPal et cliquez « Confirmer » avant de valider votre PIN.",
            "INSTRUMENT_DECLINED": "Votre moyen de paiement PayPal a été refusé — choisissez un autre moyen dans PayPal puis réessayez.",
            "INSUFFICIENT_FUNDS": "Fonds insuffisants sur votre compte PayPal.",
            "ORDER_ALREADY_CAPTURED": "Cette commande a déjà été encaissée.",
            "ORDER_EXPIRED": "La session PayPal a expiré — relancez une recharge.",
            "PAYER_CANNOT_PAY": "Votre compte PayPal ne permet pas ce paiement — utilisez un autre moyen de recharge.",
        }
        detail = ISSUE_FR.get(issue, f"Paiement PayPal refusé ({issue}) — réessayez ou contactez le support.")
        raise HTTPException(status_code=402, detail=detail)
    data = r.json()
    if data.get("status") != "COMPLETED":
        raise HTTPException(status_code=402, detail="Paiement PayPal non finalisé — réessayez ou contactez le support.")

    # Credit wallet — la commande PayPal est en EUR ; le wallet est crédité
    # dans sa devise locale (conversion pivot EUR via corridors).
    from services.fx import convert
    from services.wallets import primary_wallet
    wallet = await primary_wallet(user["id"], {"_id": 0, "id": 1, "currency": 1})
    wallet_ccy = (wallet or {}).get("currency", "EUR")
    amount = order_doc["amount"]
    credit_amount = await convert(amount, "EUR", wallet_ccy)
    credited = await db.wallets.find_one_and_update(
        {"id": (wallet or {}).get("id")},
        {"$inc": {"balance": credit_amount}},
        return_document=True,
    )
    if not credited:
        # Fonds CAPTURÉS mais non crédités — jamais un 500 brut : on marque
        # l'ordre pour réconciliation manuelle au lieu de bloquer l'utilisateur
        # (un retry tomberait sur ORDER_ALREADY_CAPTURED → blocage définitif).
        logger.critical(f"[paypal] CAPTURED-NOT-CREDITED order={payload.order_id} user={user['id']} amount={amount} — réconciliation requise")
        await db.payment_transactions.update_one(
            {"id": order_doc["id"]},
            {"$set": {"status": "CAPTURED", "credit_pending": True, "captured_at": iso(now_utc())}},
        )
        raise HTTPException(status_code=409, detail="Paiement capturé — crédit en cours de réconciliation par nos équipes.")

    tx_id = gen_id()
    await best_effort(
        db.wallet_tx.insert_one({
            "id": tx_id, "user_id": user["id"], "type": "recharge_paypal",
            "amount": credit_amount, "currency": wallet_ccy,
            "fee": order_doc.get("fee", 0),
            "charged_amount": amount, "charged_currency": "EUR",
            "counterparty": "PayPal", "note": f"Recharge PayPal #{payload.order_id[:8]}",
            "created_at": iso(now_utc()),
        }),
        f"paypal recharge journal user={user['id']} order={payload.order_id}",
    )
    try:
        from routers.notifications import create_notification
        await create_notification(
            user["id"], "Recharge confirmée",
            f"+{credit_amount:.2f} {wallet_ccy} crédités sur votre wallet via PayPal.", "wallet")
    except Exception:
        pass
    try:
        await db.paypal_orders.update_one(
            {"id": payload.order_id},
            {"$set": {"status": "CAPTURED", "captured_at": iso(now_utc())}},
        )
    except Exception:
        # Le wallet est crédité mais l'ordre reste non-CAPTURED : une recapture
        # serait rejetée par PayPal mais l'état interne doit être réconcilié.
        logging.getLogger("sendbid.paypal").critical(
            f"[paypal] STATUT CAPTURED MANQUANT order={payload.order_id} user={user['id']}")
    return {"ok": True, "tx_id": tx_id, "amount": credit_amount, "currency": wallet_ccy, "charged_amount": amount, "charged_currency": "EUR", "new_balance": credited["balance"]}


@router.get("/return")
async def paypal_return(token: Optional[str] = None, PayerID: Optional[str] = None):
    """PayPal redirects here after user approval. Frontend WebView detects this URL
    and triggers /paypal/capture. We respond with a simple HTML to close the WebView."""
    html = f"""<!doctype html><html><head><meta charset='utf-8'><title>Paiement approuvé</title>
    <style>body{{font-family:sans-serif;text-align:center;padding:40px;background:#022a6b;color:white}}
    h1{{margin:20px 0}}.ok{{font-size:64px}}</style></head>
    <body><div class='ok'>✓</div><h1>Paiement approuvé</h1>
    <p>Vous pouvez fermer cette fenêtre. Votre wallet sera crédité après confirmation PIN.</p>
    <p style='opacity:.5;font-size:11px'>Order: {token or ''}</p></body></html>"""
    from fastapi.responses import HTMLResponse
    return HTMLResponse(html)


@router.get("/cancel")
async def paypal_cancel():
    from fastapi.responses import HTMLResponse
    html = """<!doctype html><html><head><meta charset='utf-8'><title>Paiement annulé</title>
    <style>body{font-family:sans-serif;text-align:center;padding:40px;background:#7f1d1d;color:white}</style></head>
    <body><h1>Paiement annulé</h1><p>Vous pouvez fermer cette fenêtre.</p></body></html>"""
    from fastapi.responses import HTMLResponse
    return HTMLResponse(html)
