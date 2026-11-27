"""PayPal Payouts (cash-OUT) — rail réel pour les retraits PayPal.

Activé UNIQUEMENT si PAYPAL_PAYOUTS_ENABLED=1 et PAYPAL_CLIENT_ID/SECRET
configurés. Sinon le retrait reste un ticket ops manuel (payout_request)
comme le virement bancaire.

API : POST /v1/payments/payouts — batch par email, réponse synchrone.
Requires the "Payouts" permission enabled on the PayPal app (dashboard).
"""
from __future__ import annotations

import logging
import os
import uuid
from typing import Any, Dict, Optional

import httpx

from core.config import IS_PROD

logger = logging.getLogger("sendbid.paypal_payout")

TIMEOUT = 25.0

PAYPAL_MODE = (os.getenv("PAYPAL_MODE") or ("live" if IS_PROD else "sandbox")).strip()
PAYPAL_BASE = (
    "https://api-m.sandbox.paypal.com" if PAYPAL_MODE == "sandbox"
    else "https://api-m.paypal.com"
)


def _env(name: str, default: str = "") -> str:
    return (os.getenv(name) or default).strip()


def payouts_enabled() -> bool:
    """True seulement si le flag + les credentials PayPal existent — sinon
    le retrait PayPal reste un règlement manuel ops (jamais silencieux)."""
    return (
        _env("PAYPAL_PAYOUTS_ENABLED").lower() in ("1", "true", "yes")
        and bool(_env("PAYPAL_CLIENT_ID"))
        and bool(_env("PAYPAL_SECRET"))
    )


async def _token() -> Optional[str]:
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r = await c.post(
            f"{PAYPAL_BASE}/v1/oauth2/token",
            auth=(_env("PAYPAL_CLIENT_ID"), _env("PAYPAL_SECRET")),
            data={"grant_type": "client_credentials"},
            headers={"Accept": "application/json", "Accept-Language": "en_US"},
        )
    if r.status_code != 200:
        logger.error("[paypal-payout] token error %s: %s", r.status_code, r.text[:200])
        return None
    return r.json().get("access_token")


async def paypal_payout(email: str, amount: float, currency: str,
                        tx_id: Optional[str] = None) -> Dict[str, Any]:
    """Cash-OUT : envoie `amount currency` vers le compte PayPal `email`.
    Retourne {ok, ref, error?} — même contrat que services.momo.momo_payout."""
    tx_id = tx_id or uuid.uuid4().hex[:24]
    if not payouts_enabled():
        return {"ok": False, "error": "Payouts PayPal non activés"}
    token = await _token()
    if not token:
        return {"ok": False, "error": "Authentification PayPal échouée"}
    body = {
        "sender_batch_header": {
            "sender_batch_id": tx_id,
            "email_subject": "Votre retrait SendBid",
            "email_message": "Vous avez reçu un retrait depuis votre portefeuille SendBid.",
        },
        "items": [{
            "recipient_type": "EMAIL",
            "amount": {"value": f"{amount:.2f}", "currency": currency},
            "receiver": email,
            "note": "Retrait SendBid",
            "sender_item_id": tx_id,
        }],
    }
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as c:
            r = await c.post(
                f"{PAYPAL_BASE}/v1/payments/payouts",
                json=body,
                headers={"Authorization": f"Bearer {token}",
                         "Content-Type": "application/json"},
            )
        data = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        if r.status_code in (200, 201):
            batch_id = (data.get("batch_header") or {}).get("payout_batch_id") or tx_id
            return {"ok": True, "provider": "paypal", "ref": batch_id}
        err = data.get("message") or data.get("name") or f"HTTP {r.status_code}"
        logger.error("[paypal-payout] rejected %s: %s", r.status_code, r.text[:300])
        return {"ok": False, "provider": "paypal", "error": str(err)}
    except Exception as e:
        # Résultat inconnu (timeout/réseau) ≠ refus : le payout a pu partir.
        logger.exception("[paypal-payout] payout failed: %s", e)
        return {"ok": False, "error": str(e), "unknown": True}
