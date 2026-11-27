"""Mobile Money aggregator service — paiements réels par provider.

Deux opérations :
- momo_collect()  → cash-IN : débite le numéro momo du client (recharge wallet)
- momo_payout()   → cash-OUT : envoie de l'argent vers le numéro (retrait wallet)

Providers supportés (MOMO_PROVIDER) :
- "cinetpay" : API CinetPay (UEMOA/CEMAC) — transferts + checkout
- "mtn"      : MTN MoMo OpenAPI — collection (requesttopay) + disbursement
- "wave"     : Wave Checkout Sessions (cash-in) + payout partner
- "custom"   : agrégateur REST générique configuré par env

Aucune opération simulée : sans provider configuré les endpoints renvoient
une erreur honnête, jamais un faux succès.

Env requis selon provider :
    MOMO_PROVIDER=cinetpay|mtn|wave|custom
    MOMO_AGGREGATOR_KEY=...            # apikey principale
    MOMO_AGGREGATOR_SECRET=...         # secret / password / site_id selon provider
    MOMO_PROVIDER_URL=...              # base URL (optionnel, défauts par provider)
    MOMO_CALLBACK_URL=...              # webhook public → /api/momo/callback
    MOMO_PAYOUTS_ENABLED=true          # autorise les payouts (retraits)
    MOMO_COLLECT_ENABLED=true          # autorise les collections (recharges)
"""
from __future__ import annotations

import base64
import logging
import os
import uuid
from typing import Any, Dict, Optional

import httpx

logger = logging.getLogger("sendbid.momo")

TIMEOUT = httpx.Timeout(30.0, connect=10.0)


def _env(name: str, default: str = "") -> str:
    return (os.getenv(name) or default).strip()


def provider_name() -> str:
    return _env("MOMO_PROVIDER", "").lower()


def payouts_enabled() -> bool:
    return provider_configured() and _env("MOMO_PAYOUTS_ENABLED").lower() in ("1", "true", "yes")


def collect_enabled() -> bool:
    return provider_configured() and _env("MOMO_COLLECT_ENABLED").lower() in ("1", "true", "yes")


def provider_configured() -> bool:
    """True si un provider + clé existent — pas de canal momo sans ça."""
    return bool(provider_name() and _env("MOMO_AGGREGATOR_KEY"))


def _callback_url() -> str:
    return _env("MOMO_CALLBACK_URL")


# ---------------------------------------------------------------------------
# CinetPay (UEMOA/CEMAC : CI, SN, BF, ML, CM, TG, GN…)
# Docs : https://docs.cinetpay.com — payout = /v1/transfer, collect = /v2/payment
# ---------------------------------------------------------------------------

async def _cinetpay_payout(phone: str, amount: float, currency: str, tx_id: str) -> Dict[str, Any]:
    url = _env("MOMO_PROVIDER_URL", "https://client.cinetpay.com/v1/transfer")
    body = {
        "prefix": "237" if currency == "XAF" else "225",  # dial code — à affiner par pays client
        "phone_number": phone,
        "amount": int(amount),
        "notify_url": _callback_url(),
        "client_transaction_id": tx_id,
    }
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r = await c.post(url, json={"apikey": _env("MOMO_AGGREGATOR_KEY"), "data": body},
                         auth=(_env("MOMO_AGGREGATOR_KEY"), _env("MOMO_AGGREGATOR_SECRET")))
    if r.status_code != 200:
        return {"ok": False, "error": f"HTTP {r.status_code}"}
    data = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
    code = str(data.get("code", "-1"))
    return {"ok": code == "0", "provider": "cinetpay", "ref": data.get("transaction_id") or tx_id,
            "error": None if code == "0" else str(data.get("message", "refusé"))}


async def _cinetpay_collect(phone: str, amount: float, currency: str, tx_id: str) -> Dict[str, Any]:
    """Checkout CinetPay — retourne une URL de paiement à ouvrir côté client."""
    url = _env("MOMO_PROVIDER_URL", "https://api-checkout.cinetpay.com/v2/payment")
    body = {
        "apikey": _env("MOMO_AGGREGATOR_KEY"),
        "site_id": _env("MOMO_AGGREGATOR_SECRET"),  # site_id dans le secret
        "transaction_id": tx_id,
        "amount": int(amount),
        "currency": "XOF" if currency == "XOF" else currency,
        "description": f"Recharge wallet {tx_id}",
        "notify_url": _callback_url(),
        "return_url": _callback_url(),
        "channels": "MOBILE_MONEY",
        "customer_phone_number": phone,
        "lang": "fr",
    }
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r = await c.post(url, json=body)
    data = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
    if r.status_code in (200, 201) and str(data.get("code")) == "201":
        link = (data.get("data") or {}).get("payment_url")
        return {"ok": True, "provider": "cinetpay", "ref": tx_id, "checkout_url": link}
    return {"ok": False, "error": str(data.get("message") or f"HTTP {r.status_code}")}


# ---------------------------------------------------------------------------
# MTN MoMo OpenAPI — collection (requesttopay) + disbursement (transfer)
# ---------------------------------------------------------------------------

async def _mtn_token(scope: str) -> Optional[str]:
    """Token Basic → Bearer. scope = collection | disbursement."""
    base = _env("MOMO_PROVIDER_URL", "https://api.mtn.com")
    creds = f"{_env('MOMO_API_USER')}:{_env('MOMO_API_KEY_SECONDARY')}"
    basic = base64.b64encode(creds.encode()).decode()
    url = f"{base}/{scope}/token/"
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r = await c.post(url, headers={
            "Authorization": f"Basic {basic}",
            "Ocp-Apim-Subscription-Key": _env("MOMO_AGGREGATOR_KEY"),
        })
    return r.json().get("access_token") if r.status_code == 200 else None


async def _mtn_request(scope: str, endpoint: str, body: Dict[str, Any], ref: str) -> Dict[str, Any]:
    token = await _mtn_token(scope)
    if not token:
        return {"ok": False, "error": "Token MTN indisponible"}
    base = _env("MOMO_PROVIDER_URL", "https://api.mtn.com")
    env_hdr = {"Authorization": f"Bearer {token}",
               "Ocp-Apim-Subscription-Key": _env("MOMO_AGGREGATOR_KEY"),
               "X-Reference-Id": ref,
               "X-Target-Environment": _env("MOMO_TARGET_ENV", "production")}
    if scope == "collection":
        env_hdr["X-Callback-Url"] = _callback_url()
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r = await c.post(f"{base}/{scope}{endpoint}", json=body, headers=env_hdr)
    ok = r.status_code in (200, 202)
    return {"ok": ok, "provider": "mtn", "ref": ref, "error": None if ok else f"HTTP {r.status_code}"}


async def _mtn_collect(phone: str, amount: float, currency: str, tx_id: str) -> Dict[str, Any]:
    body = {"amount": str(int(amount)), "currency": currency, "externalId": tx_id,
            "payer": {"partyIdType": "MSISDN", "partyId": phone.lstrip("+")},
            "payerMessage": f"Recharge wallet {tx_id}", "payeeNote": "Recharge"}
    return await _mtn_request("collection", "/v1_0/requesttopay", body, tx_id)


async def _mtn_payout(phone: str, amount: float, currency: str, tx_id: str) -> Dict[str, Any]:
    body = {"amount": str(int(amount)), "currency": currency, "externalId": tx_id,
            "payee": {"partyIdType": "MSISDN", "partyId": phone.lstrip("+")},
            "payerMessage": f"Retrait {tx_id}", "payeeNote": "Retrait wallet"}
    return await _mtn_request("disbursement", "/v1_0/transfer", body, tx_id)


# ---------------------------------------------------------------------------
# Wave — Checkout Session (cash-in) ; payouts via contrat partenaire
# ---------------------------------------------------------------------------

async def _wave_collect(phone: str, amount: float, currency: str, tx_id: str) -> Dict[str, Any]:
    url = _env("MOMO_PROVIDER_URL", "https://api.wave.com/v1/checkout/sessions")
    body = {"amount": str(int(amount)), "currency": currency,
            "client_reference": tx_id,
            "success_url": _callback_url(), "error_url": _callback_url()}
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r = await c.post(url, json=body, headers={"Authorization": f"Bearer {_env('MOMO_AGGREGATOR_KEY')}"})
    data = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
    if r.status_code in (200, 201) and data.get("wave_launch_url"):
        return {"ok": True, "provider": "wave", "ref": data.get("id") or tx_id,
                "checkout_url": data.get("wave_launch_url")}
    return {"ok": False, "error": str(data)[:200] or f"HTTP {r.status_code}"}


async def _wave_payout(phone: str, amount: float, currency: str, tx_id: str) -> Dict[str, Any]:
    # Les payouts Wave exigent un contrat B2B — endpoint selon le contrat.
    url = _env("MOMO_PROVIDER_URL", "")
    if not url:
        return {"ok": False, "error": "Payout Wave : configurez MOMO_PROVIDER_URL (contrat partenaire)"}
    body = {"phone_number": phone, "amount": int(amount), "currency": currency,
            "client_reference": tx_id, "notify_url": _callback_url()}
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r = await c.post(url, json=body, headers={"Authorization": f"Bearer {_env('MOMO_AGGREGATOR_KEY')}"})
    ok = r.status_code in (200, 201, 202)
    return {"ok": ok, "provider": "wave", "ref": tx_id, "error": None if ok else f"HTTP {r.status_code}"}


# ---------------------------------------------------------------------------
# Provider générique "custom" — POST {provider_url} avec Bearer key
# ---------------------------------------------------------------------------

async def _custom_call(phone: str, amount: float, currency: str, tx_id: str, kind: str) -> Dict[str, Any]:
    url = _env("MOMO_PROVIDER_URL")
    if not url:
        return {"ok": False, "error": "MOMO_PROVIDER_URL requis pour provider=custom"}
    body = {"phone": phone, "amount": amount, "currency": currency,
            "transaction_id": tx_id, "type": kind, "notify_url": _callback_url()}
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r = await c.post(url, json=body, headers={"Authorization": f"Bearer {_env('MOMO_AGGREGATOR_KEY')}"})
    try:
        data = r.json()
    except Exception:
        data = {}
    ok = r.status_code in (200, 201, 202) and not str(data.get("status", "")).lower() in ("failed", "error")
    return {"ok": ok, "provider": "custom", "ref": data.get("id") or tx_id,
            "checkout_url": data.get("checkout_url"),
            "error": None if ok else str(data.get("message") or f"HTTP {r.status_code}")}


# ---------------------------------------------------------------------------
# API publique — dispatch par provider
# ---------------------------------------------------------------------------

async def momo_collect(phone: str, amount: float, currency: str, tx_id: Optional[str] = None) -> Dict[str, Any]:
    """Cash-IN : débite le numéro momo. Retourne {ok, ref, checkout_url?}.

    checkout_url présent → l'app ouvre l'URL de paiement ; absent → USSD push
    envoyé au téléphone (MTN requesttopay)."""
    tx_id = tx_id or uuid.uuid4().hex[:24]
    p = provider_name()
    try:
        if p == "cinetpay":
            return await _cinetpay_collect(phone, amount, currency, tx_id)
        if p == "mtn":
            return await _mtn_collect(phone, amount, currency, tx_id)
        if p == "wave":
            return await _wave_collect(phone, amount, currency, tx_id)
        if p == "custom":
            return await _custom_call(phone, amount, currency, tx_id, "collect")
        return {"ok": False, "error": f"Provider momo inconnu : {p or 'non configuré'}"}
    except Exception as e:
        logger.exception("[momo] collect failed: %s", e)
        return {"ok": False, "error": str(e)}


async def momo_payout(phone: str, amount: float, currency: str, tx_id: Optional[str] = None) -> Dict[str, Any]:
    """Cash-OUT : envoie l'argent vers le numéro. Retourne {ok, ref}."""
    tx_id = tx_id or uuid.uuid4().hex[:24]
    p = provider_name()
    try:
        if p == "cinetpay":
            return await _cinetpay_payout(phone, amount, currency, tx_id)
        if p == "mtn":
            return await _mtn_payout(phone, amount, currency, tx_id)
        if p == "wave":
            return await _wave_payout(phone, amount, currency, tx_id)
        if p == "custom":
            return await _custom_call(phone, amount, currency, tx_id, "payout")
        return {"ok": False, "error": f"Provider momo inconnu : {p or 'non configuré'}"}
    except Exception as e:
        # Résultat inconnu (timeout, réseau, crash provider) ≠ refus explicite :
        # le payout peut avoir réellement été envoyé. `unknown` dit à
        # l'appelant de garder le ticket PROCESSING au lieu de rembourser.
        logger.exception("[momo] payout failed: %s", e)
        return {"ok": False, "error": str(e), "unknown": True}


def momo_status() -> Dict[str, Any]:
    """État exposé aux endpoints — utilisé pour l'honnêteté de l'UI."""
    return {
        "provider": provider_name() or None,
        "configured": provider_configured(),
        "collect_enabled": collect_enabled(),
        "payouts_enabled": payouts_enabled(),
    }
