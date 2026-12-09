"""Stripe payments service — refactor 12/06/2026.

Anciennement basé sur `emergentintegrations.payments.stripe.checkout`, ce module
utilise désormais le SDK officiel `stripe` (15.0.1+) avec ses méthodes async natives.

L'API publique du module reste STRICTEMENT identique pour ne pas casser
`routers/payments.py` :

    - create_recharge_session(user, *, package_id, custom_amount, origin_url, host_url)
        → renvoie un objet exposant .url et .session_id
    - get_session_status(session_id, host_url)
        → renvoie un objet exposant .status, .payment_status, .amount_total
    - credit_wallet_if_paid(session_id, *, host_url, user_id)
        → idempotent ; renvoie un dict identique à l'ancien wrapper

Wallet packages are defined server-side ONLY to prevent price manipulation.
"""
from __future__ import annotations

import os
import logging
from dataclasses import dataclass
from typing import Optional

import stripe  # SDK officiel ≥ 15.0.1 (déjà dans requirements.txt)

from core.db import db, now_utc, iso
from core.security import gen_id
from services import payconfig

logger = logging.getLogger("sendbid.payments")

STRIPE_API_KEY = os.getenv("STRIPE_API_KEY", "").strip()

# Configuration globale du SDK (idempotent — appelable plusieurs fois sans danger)
if STRIPE_API_KEY:
    stripe.api_key = STRIPE_API_KEY


def active_card_provider() -> str:
    """Provider carte actif — DB (admin) prioritaire, env en fallback."""
    return payconfig.card().get("provider") or ""


def card_configured() -> bool:
    return bool(payconfig.card().get("configured"))

# Packages serveur (pas modifiables côté frontend)
RECHARGE_PACKAGES = {
    "starter": {"amount": 20.0, "label": "Recharge Starter (20 €)"},
    "standard": {"amount": 50.0, "label": "Recharge Standard (50 €)"},
    "premium": {"amount": 100.0, "label": "Recharge Premium (100 €)"},
    "vip": {"amount": 250.0, "label": "Recharge VIP (250 €)"},
}

CUSTOM_AMOUNT_MIN = 5.0
CUSTOM_AMOUNT_MAX = 500.0  # valeurs par défaut — surcharge admin via services/settings


# ─────────────────────────────────────────────────────────────────────
# Réponses "compatibles" — préservent l'API publique de l'ancien wrapper
# (qui exposait .url, .session_id, .status, .payment_status, .amount_total)
# ─────────────────────────────────────────────────────────────────────
@dataclass
class CheckoutSessionResponse:
    url: str
    session_id: str


@dataclass
class CheckoutStatusResponse:
    status: str
    payment_status: str
    amount_total: Optional[int]  # cents


def _ensure_configured() -> None:
    """Configure le SDK Stripe avec la clé effective (DB admin prioritaire)."""
    cfg = payconfig.card()
    if cfg.get("provider") != "stripe":
        raise RuntimeError(f"Provider carte actif : {cfg.get('provider') or 'aucun'}")
    key = cfg.get("api_key") or ""
    if not key:
        raise RuntimeError("STRIPE_API_KEY is not configured")
    if stripe.api_key != key:
        stripe.api_key = key


async def create_recharge_session(
    user: dict,
    *,
    package_id: Optional[str],
    custom_amount: Optional[float],
    origin_url: str,
    host_url: str,  # kept for signature compatibility (was used for webhook_url)
    extra_metadata: Optional[dict] = None,
) -> CheckoutSessionResponse:
    """Crée une session de paiement chez le provider carte actif.

    - Résolution montant 100% côté serveur (anti-tampering).
    - Persiste une transaction "open/pending" AVANT de retourner au client.
    - Dispatch par provider : stripe | cinetpay | saspay | custom.
    """
    provider = active_card_provider()
    if not provider:
        raise RuntimeError("Aucun provider carte configuré")

    # Résolution montant
    if package_id and package_id in RECHARGE_PACKAGES:
        amount = RECHARGE_PACKAGES[package_id]["amount"]
        label = RECHARGE_PACKAGES[package_id]["label"]
    elif custom_amount is not None:
        from services import settings as _settings
        await _settings.refresh()
        amt_min = _settings.get("card_recharge_min_eur")
        amt_max = _settings.get("card_recharge_max_eur")
        if custom_amount < amt_min or custom_amount > amt_max:
            raise ValueError(
                f"Montant hors limites ({amt_min:.0f}–{amt_max:.0f} EUR)"
            )
        amount = round(float(custom_amount), 2)
        label = f"Recharge personnalisée ({amount:.2f} €)"
    else:
        raise ValueError("Aucun montant valide fourni")

    # Retour vers les endpoints /api/payments/* (pages HTML comme PayPal) —
    # le frontend écoute exactement /api/payments/return pour refermer la
    # session navigateur. Avant : /wallet/recharge sur l'hôte API (404,
    # popup jamais refermée sur web).
    # origin_url vide (app en mode proxy dev) → repli sur l'URL publique
    # de l'API elle-même : Stripe exige une URL absolue.
    ret_base = (origin_url or "").rstrip("/") or host_url.rstrip("/")

    metadata = {
        "user_id": user["id"],
        "profile_id": user.get("profile_id", ""),
        "type": "wallet_recharge",
        "package_id": package_id or "custom",
        "label": label,
    }
    if extra_metadata:
        metadata.update(extra_metadata)

    tx_id = gen_id()

    # ── Dispatch par provider ─────────────────────────────────────────
    if provider == "stripe":
        _ensure_configured()
        success_url = ret_base + "/api/payments/return?session_id={CHECKOUT_SESSION_ID}"
        cancel_url = ret_base + "/api/payments/cancel"
        amount_cents = int(round(amount * 100))
        session = await stripe.checkout.Session.create_async(
            mode="payment",
            success_url=success_url,
            cancel_url=cancel_url,
            line_items=[{
                "price_data": {
                    "currency": "eur",
                    "product_data": {"name": label},
                    "unit_amount": amount_cents,
                },
                "quantity": 1,
            }],
            metadata=metadata,
        )
        checkout_url, session_id = session.url, session.id

    elif provider == "cinetpay":
        cfg = payconfig.card()
        import httpx
        return_url = ret_base + f"/api/payments/return?session_id={tx_id}"
        body = {
            "apikey": cfg.get("api_key") or "",
            "site_id": cfg.get("secret") or "",  # site_id dans le champ secret
            "transaction_id": tx_id,
            "amount": int(round(amount)),
            "currency": cfg.get("charge_currency") or "XOF",
            "description": label,
            "notify_url": cfg.get("callback_url") or (host_url.rstrip("/") + "/api/momo/callback"),
            "return_url": return_url,
            "channels": "ALL",  # carte + momo — CinetPay choisit
            "lang": "fr",
        }
        url = cfg.get("provider_url") or "https://api-checkout.cinetpay.com/v2/payment"
        async with httpx.AsyncClient(timeout=30.0) as c:
            r = await c.post(url, json=body)
        data = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        if r.status_code not in (200, 201) or str(data.get("code")) != "201":
            raise RuntimeError(str(data.get("message") or f"CinetPay HTTP {r.status_code}"))
        checkout_url = (data.get("data") or {}).get("payment_url")
        if not checkout_url:
            raise RuntimeError("CinetPay : pas de payment_url")
        session_id = tx_id

    elif provider == "saspay":
        cfg = payconfig.card()
        import httpx
        body = {
            "amount": f"{amount:.2f}",
            "currency": cfg.get("charge_currency") or "XOF",
            "description": label,
            "customer_email": user.get("email") or "client@sendbid.app",
            "customer_name": user.get("full_name") or "Client SendBid",
            "return_url": ret_base + f"/api/payments/return?session_id={tx_id}",
            "metadata": metadata,
        }
        url = (cfg.get("provider_url") or "https://api.saspay.me/api/v1") + "/checkout-sessions/"
        async with httpx.AsyncClient(timeout=30.0) as c:
            r = await c.post(url, json=body,
                             headers={"Authorization": f"Bearer {cfg.get('api_key')}"})
        data = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        inner = data.get("data") or data
        checkout_url = inner.get("checkout_url")
        session_id = inner.get("id") or tx_id
        if r.status_code not in (200, 201) or not checkout_url:
            err = (data.get("error") or {}).get("message") if isinstance(data.get("error"), dict) else data.get("message")
            raise RuntimeError(str(err or f"SasPay HTTP {r.status_code}"))

    elif provider == "custom":
        cfg = payconfig.card()
        url = cfg.get("provider_url")
        if not url:
            raise RuntimeError("provider_url requis pour provider=custom")
        import httpx
        body = {
            "amount": amount, "currency": "EUR", "transaction_id": tx_id,
            "description": label,
            "return_url": ret_base + f"/api/payments/return?session_id={tx_id}",
            "notify_url": host_url.rstrip("/") + "/api/momo/callback",
            "metadata": metadata,
        }
        async with httpx.AsyncClient(timeout=30.0) as c:
            r = await c.post(url, json=body,
                             headers={"Authorization": f"Bearer {cfg.get('api_key')}"})
        data = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        checkout_url = data.get("checkout_url") or data.get("url") or data.get("payment_url")
        session_id = data.get("id") or data.get("session_id") or tx_id
        if r.status_code not in (200, 201, 202) or not checkout_url:
            raise RuntimeError(str(data.get("message") or f"HTTP {r.status_code}"))

    else:
        raise RuntimeError(f"Provider carte inconnu : {provider}")

    # Persiste la transaction pending AVANT retour — `provider` est stocké pour
    # que le polling de statut reste correct même si l'admin change de provider
    # entre la création et la confirmation.
    await db.payment_transactions.insert_one({
        "id": tx_id,
        "session_id": session_id,
        "user_id": user["id"],
        "amount": amount,
        "currency": "EUR",
        "package_id": package_id or "custom",
        "label": label,
        "metadata": metadata,
        "provider": provider,
        "status": "open",
        "payment_status": "pending",
        "credited": False,
        "created_at": iso(now_utc()),
        "updated_at": iso(now_utc()),
    })
    return CheckoutSessionResponse(url=checkout_url, session_id=session_id)


async def get_session_status(session_id: str, host_url: str, provider: Optional[str] = None) -> CheckoutStatusResponse:
    """Récupère le statut d'une session — dispatch par provider."""
    if provider == "cinetpay":
        cfg = payconfig.card()
        import httpx
        url = "https://api-checkout.cinetpay.com/v2/payment/check"
        async with httpx.AsyncClient(timeout=20.0) as c:
            r = await c.post(url, json={
                "apikey": cfg.get("api_key") or "",
                "site_id": cfg.get("secret") or "",
                "transaction_id": session_id,
            })
        data = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        code = str(data.get("code"))
        paid = code == "00"
        return CheckoutStatusResponse(
            status="complete" if paid else ("expired" if code == "600" else "open"),
            payment_status="paid" if paid else "unpaid",
            amount_total=None,
        )

    if provider == "saspay":
        cfg = payconfig.card()
        import httpx
        url = (cfg.get("provider_url") or "https://api.saspay.me/api/v1") + f"/checkout-sessions/{session_id}/status/"
        async with httpx.AsyncClient(timeout=20.0) as c:
            r = await c.get(url, headers={"Authorization": f"Bearer {cfg.get('api_key')}"})
        data = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        inner = data.get("data") or data
        st = str(inner.get("status") or "").upper()
        return CheckoutStatusResponse(
            status="complete" if st == "SUCCESS" else ("expired" if st in ("FAILED", "EXPIRED") else "open"),
            payment_status="paid" if st == "SUCCESS" else "unpaid",
            amount_total=None,
        )

    # Stripe (défaut / provider None pour compat avec les tx historiques)
    _ensure_configured()
    session = await stripe.checkout.Session.retrieve_async(session_id)
    return CheckoutStatusResponse(
        status=session.status or "open",
        payment_status=session.payment_status or "unpaid",
        amount_total=session.amount_total,
    )


async def credit_wallet_if_paid(
    session_id: str,
    *,
    host_url: str,
    user_id: str,
) -> dict:
    """Check Stripe status and credit the wallet exactly once.

    Returns a dict with { paid, credited, credited_now, amount, currency,
    status, payment_status, label }. Safe to call repeatedly (idempotent).

    En cas d'échec transitoire de l'appel Stripe (rate-limit, réseau…),
    on retourne l'état persisté pour ne pas casser le polling du client.
    Le webhook reste source de vérité du crédit réel.
    """
    tx = await db.payment_transactions.find_one(
        {"session_id": session_id, "user_id": user_id}, {"_id": 0}
    )
    if not tx:
        raise LookupError("Transaction inconnue")

    try:
        status = await get_session_status(session_id, host_url, provider=tx.get("provider"))
    except Exception as exc:  # noqa: BLE001
        logger.warning("[stripe] get_session_status failed (returning persisted state): %s", exc)
        return {
            "paid": bool(tx.get("credited")),
            "credited": bool(tx.get("credited")),
            "credited_now": False,
            "amount": tx["amount"],
            "currency": tx["currency"],
            "status": tx.get("status", "open"),
            "payment_status": tx.get("payment_status", "pending"),
            "label": tx.get("label"),
            "fallback": True,
        }

    paid = status.payment_status == "paid"

    # Persiste le dernier statut
    await db.payment_transactions.update_one(
        {"session_id": session_id},
        {"$set": {
            "status": status.status,
            "payment_status": status.payment_status,
            "amount_total_cents": status.amount_total,
            "updated_at": iso(now_utc()),
        }},
    )

    credited_now = False
    if paid and not tx.get("credited"):
        # Crédit atomique : on ne crédite que si le flag est encore False
        # Le wallet doit exister AVANT le marker : poser credited=True alors
        # qu'aucun wallet ne matche = crédit perdu définitivement.
        from services.wallets import primary_wallet
        wallet = await primary_wallet(user_id, {"_id": 0, "id": 1, "currency": 1})
        if not wallet:
            logger.critical(f"[stripe] WALLET MANQUANT user={user_id} session={session_id} — crédit non appliqué")
        marker = await db.payment_transactions.find_one_and_update(
            {"session_id": session_id, "credited": {"$ne": True}},
            {"$set": {"credited": True, "credited_at": iso(now_utc())}},
        ) if wallet else None
        if marker:
            # La carte est débitée en EUR ; le wallet est crédité dans SA devise
            # locale (conversion pivot EUR via corridors — ex. EUR → XAF).
            from services.fx import convert
            wallet_ccy = (wallet or {}).get("currency", "EUR")
            credit_amount = await convert(tx["amount"], "EUR", wallet_ccy)
            await db.wallets.update_one(
                {"id": (wallet or {}).get("id")},
                {"$inc": {"balance": credit_amount}},
            )
            from services.safe import best_effort
            await best_effort(
                db.wallet_tx.insert_one({
                    "id": gen_id(),
                    "user_id": user_id,
                    "type": "recharge_card",
                    "amount": credit_amount,
                    "currency": wallet_ccy,
                    "counterparty": "Carte bancaire (Stripe)",
                    "note": tx.get("label"),
                    "session_id": session_id,
                    "charged_amount": tx["amount"],
                    "charged_currency": "EUR",
                    "created_at": iso(now_utc()),
                }),
                f"stripe recharge journal user={user_id} session={session_id}",
            )
            await best_effort(
                db.payment_transactions.update_one(
                    {"session_id": session_id},
                    {"$set": {"credit_amount": credit_amount, "credit_currency": wallet_ccy}},
                ),
                f"stripe tx meta user={user_id} session={session_id}",
            )
            credited_now = True
            logger.info(
                "[stripe] credited %s %s (charged %s EUR) to user=%s session=%s",
                credit_amount, wallet_ccy, tx["amount"], user_id, session_id,
            )

    # Stepper débit CB intégré au transfert : finalise le draft associé dès
    # que le paiement est confirmé — HORS du bloc de crédit, car le webhook
    # peut avoir déjà posé credited=True (course webhook→poll) : sans ça le
    # wallet était crédité mais le transfert jamais créé. Idempotent.
    if paid and (tx.get("metadata") or {}).get("type") == "transfer_payment" and tx["metadata"].get("draft_id"):
        try:
            from routers.transfers.core import finalize_transfer_from_draft
            tr = await finalize_transfer_from_draft(tx["metadata"]["draft_id"], user_id)
            logger.info("[stripe] transfer finalized via card payment draft=%s ok=%s", tx["metadata"]["draft_id"], bool(tr))
        except Exception as exc:  # noqa: BLE001 — le crédit wallet reste acquis
            logger.exception("[stripe] transfer_payment finalize failed: %s", exc)

    return {
        "paid": paid,
        "credited": tx.get("credited") or credited_now,
        "credited_now": credited_now,
        "amount": tx.get("credit_amount") or tx["amount"],
        "currency": tx.get("credit_currency") or tx["currency"],
        "charged_amount": tx["amount"],
        "charged_currency": tx["currency"],
        "status": status.status,
        "payment_status": status.payment_status,
        "label": tx.get("label"),
    }
