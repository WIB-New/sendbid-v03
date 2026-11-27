"""Demandes de paiement (request money) — wallet P2P initié par le destinataire.

Flux :
1. Destinataire : POST /wallet/payment-requests {amount, note?}
   → demande PENDING (TTL 15 min) + lien/QR sendbid.app/payreq/{id}
2. Partage : POST /wallet/payment-requests/{id}/share {recipient_identifier}
   → notification in-app au payeur, ou scan du QR par le payeur
3. Payeur : GET /wallet/payment-requests/{id} → récap pré-rempli
   (identités des 2 parties, montant, conversion FX, frais = 0)
4. Payeur : POST /wallet/payment-requests/{id}/pay {pin|transaction_token}
   → virement wallet→wallet immédiat (atomique, usage unique), les deux
   parties sont notifiées.

Sécurité : le QR/lien ne contient qu'un identifiant opaque — montant et
bénéficiaire sont lus côté serveur, jamais depuis le payload scanné.
Le paiement exige le PIN (ou la biométrie) du payeur via
require_transaction_auth.
"""
from datetime import timedelta
from typing import Optional

from fastapi import Depends, HTTPException
from pydantic import BaseModel

from core.db import db, now_utc, iso
from core.deps import get_current_user, require_kyc_for_amount, require_transaction_auth, require_verified_user
from core.rate_limit import rate_limit
from core.security import gen_id
from routers.notifications import create_notification
from routers.mobile_links import public_app_origin
from services.safe import best_effort
from services import fx
from services.wallets import primary_wallet

from . import router

REQUEST_TTL_MIN = 15


class PaymentRequestIn(BaseModel):
    amount: float
    note: Optional[str] = None


class ShareIn(BaseModel):
    recipient_identifier: str


class PayRequestIn(BaseModel):
    pin: Optional[str] = None
    transaction_token: Optional[str] = None


class ResolveIn(BaseModel):
    code: str


def _expired(req: dict) -> bool:
    from datetime import datetime
    try:
        return datetime.fromisoformat(str(req["expires_at"]).replace("Z", "+00:00")) < now_utc()
    except Exception:
        return False


async def _load_live(rid: str) -> dict:
    """Charge la demande et la fait passer EXPIRED si son TTL est dépassé."""
    req = await db.payment_requests.find_one({"id": rid})
    if not req:
        raise HTTPException(status_code=404, detail="Demande de paiement introuvable")
    if req.get("status") == "PENDING" and _expired(req):
        # Prédicat status: un paiement PENDING→PROCESSING qui démarre
        # entre la lecture et l'écriture ne doit pas être écrasé.
        upd = await db.payment_requests.find_one_and_update(
            {"id": rid, "status": "PENDING"}, {"$set": {"status": "EXPIRED"}})
        if upd:
            req["status"] = "EXPIRED"
    return req


async def _resolve_user(identifier: str):
    import re as _re
    ident = (identifier or "").strip().lstrip("@").strip()
    if not ident:
        return None
    return await db.users.find_one({"$or": [
        {"email": ident.lower()}, {"phone": ident},
        {"profile_id": {"$regex": f"^{_re.escape(ident)}$", "$options": "i"}},
    ]})


def payment_request_link(request_id: str) -> str:
    return f"{public_app_origin()}/payreq/{request_id}"


def _public(req: dict) -> dict:
    return {
        "id": req["id"], "amount": req["amount"], "currency": req["currency"],
        "note": req.get("note"), "status": req["status"],
        "expires_at": req["expires_at"], "created_at": req.get("created_at"),
        "requester_name": req.get("requester_name"),
        "requester_profile_id": req.get("requester_profile_id"),
        "payer_name": req.get("payer_name"),
        "pay_link": payment_request_link(req["id"]),
    }


@router.post("/payment-requests", dependencies=[Depends(rate_limit("wallet:payreq", 10, 60))])
async def create_payment_request(payload: PaymentRequestIn, user: dict = Depends(require_verified_user)):
    """Le destinataire crée une demande de paiement (montant dans SA devise wallet)."""
    if payload.amount <= 0:
        raise HTTPException(status_code=400, detail="Montant invalide")
    wallet = await primary_wallet(user["id"])
    if not wallet or not wallet.get("currency"):
        raise HTTPException(status_code=400, detail="Portefeuille ou devise introuvable")
    rid = gen_id()
    req = {
        "id": rid, "requester_id": user["id"],
        "requester_name": user.get("full_name"),
        "requester_profile_id": user.get("profile_id"),
        "amount": round(payload.amount, 2),
        "currency": wallet["currency"],
        "note": (payload.note or "").strip() or None,
        "status": "PENDING",
        "created_at": iso(now_utc()),
        "expires_at": iso(now_utc() + timedelta(minutes=REQUEST_TTL_MIN)),
    }
    public = _public(req)
    await db.payment_requests.insert_one(req)
    return {**public, "ttl_seconds": REQUEST_TTL_MIN * 60}


@router.get("/payment-requests")
async def list_payment_requests(dir: str = "in", user: dict = Depends(get_current_user)):
    """Boîte des demandes : dir=in (reçues, à payer) | dir=out (émises)."""
    q = {"payer_id": user["id"]} if dir == "in" else {"requester_id": user["id"]}
    if dir == "in":
        # Demandes partagées avec moi OU en attente de mon paiement
        q = {"$or": [{"payer_id": user["id"]}, {"shared_with": user["id"]}]}
    cursor = db.payment_requests.find(q, {"_id": 0}).sort("created_at", -1).limit(50)
    items = [_public(r) async for r in cursor]
    return {"items": items}


@router.post("/payment-requests/resolve", dependencies=[Depends(rate_limit("wallet:payreq", 20, 60))])
async def resolve_payment_request(payload: ResolveIn, user: dict = Depends(get_current_user)):
    """Résout un code scanné (QR/lien payreq) vers l'identifiant de la demande."""
    import re as _re
    code = (payload.code or "").strip()
    m = _re.search(r"payreq/([A-Za-z0-9-]+)", code)
    rid = m.group(1) if m else code
    req = await _load_live(rid)
    return {"request_id": req["id"], "status": req["status"]}


@router.get("/payment-requests/{rid}")
async def get_payment_request(rid: str, user: dict = Depends(get_current_user)):
    """Récap pré-rempli pour le payeur : identités, montant, FX, frais (0)."""
    req = await _load_live(rid)
    out = _public(req)
    out["is_owner"] = req["requester_id"] == user["id"]
    if out["is_owner"]:
        return out
    if req["status"] == "PENDING":
        wallet = await primary_wallet(user["id"])
        payer_ccy = (wallet or {}).get("currency") or req["currency"]
        debit = req["amount"]
        rate = 1.0
        if payer_ccy != req["currency"]:
            rate = await fx.cross_rate(req["currency"], payer_ccy)
            debit = round(req["amount"] * rate, 2)
        out.update({
            "debit_amount": debit, "debit_currency": payer_ccy, "fx_rate": rate,
            "fees": 0.0, "fees_currency": payer_ccy,
            "payer_name": user.get("full_name"),
            "payer_profile_id": user.get("profile_id"),
            "payer_balance": (wallet or {}).get("balance", 0),
            "sufficient": ((wallet or {}).get("balance") or 0) >= debit,
        })
    return out


@router.post("/payment-requests/{rid}/share", dependencies=[Depends(rate_limit("wallet:payreq", 20, 60))])
async def share_payment_request(rid: str, payload: ShareIn, user: dict = Depends(get_current_user)):
    """Partage la demande à un utilisateur SENDBID (contact ou n° de compte)
    → notification in-app instantanée chez le payeur."""
    req = await _load_live(rid)
    if req["requester_id"] != user["id"]:
        raise HTTPException(status_code=403, detail="Seul l'émetteur peut partager cette demande")
    if req["status"] != "PENDING":
        raise HTTPException(status_code=409, detail="Cette demande n'est plus active")
    target = await _resolve_user(payload.recipient_identifier)
    if not target:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")
    if target["id"] == user["id"]:
        raise HTTPException(status_code=400, detail="Impossible de vous envoyer la demande à vous-même")
    await db.payment_requests.update_one(
        {"id": rid}, {"$addToSet": {"shared_with": target["id"]}},
    )
    await create_notification(
        target["id"], "Demande de paiement",
        f"Voulez-vous valider le transfert de {req['amount']:.2f} {req['currency']} initié par {user.get('full_name')} ?",
        "payment_request", {"pay_request_id": rid},
    )
    return {"ok": True, "shared_with": target.get("full_name")}


@router.post("/payment-requests/{rid}/cancel")
async def cancel_payment_request(rid: str, user: dict = Depends(get_current_user)):
    req = await _load_live(rid)
    if req["requester_id"] != user["id"]:
        raise HTTPException(status_code=403, detail="Seul l'émetteur peut annuler cette demande")
    if req["status"] != "PENDING":
        raise HTTPException(status_code=409, detail="Cette demande est déjà clôturée")
    upd = await db.payment_requests.find_one_and_update(
        {"id": rid, "status": "PENDING"}, {"$set": {"status": "CANCELLED"}})
    if not upd:
        raise HTTPException(status_code=409, detail="Cette demande vient d'être payée ou traitée — annulation impossible")
    return {"ok": True, "status": "CANCELLED"}


@router.post("/payment-requests/{rid}/pay", dependencies=[Depends(rate_limit("wallet:payreq", 10, 60))])
async def pay_payment_request(rid: str, payload: PayRequestIn, user: dict = Depends(require_verified_user)):
    """Le payeur valide avec son PIN → virement wallet→wallet immédiat.

    Ordre : PIN d'abord (aucune mutation avant auth), claim atomique
    PENDING→PROCESSING (usage unique), débit conditionnel du payeur,
    crédit du destinataire, écritures comptables, notifications."""
    req = await _load_live(rid)
    if req["requester_id"] == user["id"]:
        raise HTTPException(status_code=400, detail="Vous ne pouvez pas payer votre propre demande")
    if req["status"] == "EXPIRED":
        raise HTTPException(status_code=410, detail="Cette demande a expiré — demandez un nouveau lien (validité 15 min).")
    if req["status"] != "PENDING":
        raise HTTPException(status_code=409, detail="Cette demande a déjà été traitée ou annulée")

    payer_wallet = await primary_wallet(user["id"])
    if not payer_wallet or not payer_wallet.get("currency"):
        raise HTTPException(status_code=400, detail="Portefeuille ou devise introuvable")
    payer_ccy = payer_wallet["currency"]
    require_kyc_for_amount(user, await fx.convert(req["amount"], req["currency"], "EUR"))

    debit = req["amount"]
    rate = 1.0
    if payer_ccy != req["currency"]:
        rate = await fx.cross_rate(req["currency"], payer_ccy)
        debit = round(req["amount"] * rate, 2)
        if debit <= 0:
            raise HTTPException(status_code=400, detail="Montant trop faible après conversion")

    await require_transaction_auth(user["id"], payload.pin, payload.transaction_token)

    # Claim atomique — un seul payeur peut passer PENDING→PROCESSING
    claimed = await db.payment_requests.find_one_and_update(
        {"id": rid, "status": "PENDING"},
        {"$set": {"status": "PROCESSING", "payer_id": user["id"]}},
        return_document=True,
    )
    if not claimed:
        raise HTTPException(status_code=409, detail="Cette demande a déjà été traitée")

    async def _revert():
        # Prédicat sur notre claim : ne ressuscite pas une demande CANCELLED
        # ou EXPIRED intervenue entre-temps.
        await db.payment_requests.update_one(
            {"id": rid, "status": "PROCESSING", "payer_id": user["id"]},
            {"$set": {"status": "PENDING"}, "$unset": {"payer_id": ""}},
        )

    # Débit conditionnel du payeur — échoue si solde insuffisant
    debited = await db.wallets.find_one_and_update(
        {"id": payer_wallet["id"], "balance": {"$gte": debit}},
        {"$inc": {"balance": -debit}},
        return_document=True,
    )
    if not debited:
        await _revert()
        raise HTTPException(status_code=400, detail="Solde insuffisant — rechargez votre portefeuille pour payer cette demande.")
    if debited.get("currency") != payer_ccy:
        await db.wallets.update_one({"id": payer_wallet["id"]}, {"$inc": {"balance": debit}})
        await _revert()
        raise HTTPException(status_code=409, detail="La devise du portefeuille a changé. Réessayez.")

    # Crédit du destinataire (montant demandé, dans SA devise)
    recip_wallet = await primary_wallet(req["requester_id"])
    try:
        credited = await db.wallets.find_one_and_update(
            {"id": (recip_wallet or {}).get("id"), "currency": req["currency"]},
            {"$inc": {"balance": req["amount"]}},
            return_document=True,
        )
    except Exception:
        # Payeur déjà débité — rembourser + libérer la demande avant de
        # signaler l'échec, sinon les fonds restent en l'air et la demande
        # est figée en PROCESSING pour toujours.
        logger.critical(f"[payreq] CRÉDIT DESTINATAIRE ÉCHOUÉ rid={rid} payer={user['id']} — débit annulé")
        await db.wallets.update_one({"id": payer_wallet["id"]}, {"$inc": {"balance": debit}})
        await _revert()
        raise HTTPException(status_code=503, detail="Paiement indisponible — aucun montant débité. Réessayez.")
    if not credited:
        await db.wallets.update_one({"id": payer_wallet["id"]}, {"$inc": {"balance": debit}})
        await _revert()
        raise HTTPException(status_code=500, detail="Crédit destinataire échoué — débit annulé")

    tx_id = gen_id()
    note = f"Demande de paiement — {req.get('note')}" if req.get("note") else "Demande de paiement"
    await best_effort(
        db.wallet_tx.insert_many([
            {"id": tx_id + "-s", "user_id": user["id"], "type": "p2p_out", "amount": -debit,
             "currency": payer_ccy, "counterparty": req.get("requester_name"), "note": note,
             "fx_rate": rate, "counterpart_amount": req["amount"], "counterpart_currency": req["currency"],
             "pay_request_id": rid, "status": "COMPLETED", "created_at": iso(now_utc())},
            {"id": tx_id + "-r", "user_id": req["requester_id"], "type": "p2p_in", "amount": req["amount"],
             "currency": req["currency"], "counterparty": user.get("full_name"), "note": note,
             "fx_rate": rate, "counterpart_amount": debit, "counterpart_currency": payer_ccy,
             "pay_request_id": rid, "status": "COMPLETED", "created_at": iso(now_utc())},
        ]),
        f"payreq journal payer={user['id']} requester={req['requester_id']} tx={tx_id}",
    )
    # Passage PAID : l'argent a bougé — si cette écriture échoue la demande
    # reste PROCESSING et serait bloquée ; on logue critical pour forcer la
    # réconciliation plutôt que de rendre un 500 mensonger.
    try:
        await db.payment_requests.update_one(
            {"id": rid},
            {"$set": {"status": "PAID", "payer_name": user.get("full_name"),
                      "paid_amount": debit, "paid_currency": payer_ccy, "paid_at": iso(now_utc())}},
        )
    except Exception:
        import logging
        logging.getLogger("sendbid.payreq").critical(
            f"[payreq] STATUT PAID MANQUANT request={rid} payer={user['id']} debit={debit} {payer_ccy}")
    await create_notification(
        req["requester_id"], "Paiement reçu",
        f"{user.get('full_name')} a payé votre demande de {req['amount']:.2f} {req['currency']}",
        "payment_request", {"pay_request_id": rid},
    )
    await create_notification(
        user["id"], "Paiement effectué",
        f"Vous avez payé {debit:.2f} {payer_ccy} à {req.get('requester_name')}",
        "payment_request", {"pay_request_id": rid},
    )
    return {
        "ok": True, "new_balance": debited.get("balance", 0),
        "paid_amount": debit, "paid_currency": payer_ccy,
        "received_amount": req["amount"], "received_currency": req["currency"],
        "requester_name": req.get("requester_name"),
        "requester_profile_id": req.get("requester_profile_id"),
    }
