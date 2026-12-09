"""Mobile Money aggregator service — paiements réels par provider.

Deux opérations :
- momo_collect()  → cash-IN : débite le numéro momo du client (recharge wallet)
- momo_payout()   → cash-OUT : envoie de l'argent vers le numéro (retrait wallet)

Providers supportés :
- "cinetpay" : API CinetPay (UEMOA/CEMAC) — transferts + checkout
- "mtn"      : MTN MoMo OpenAPI — collection (requesttopay) + disbursement
- "wave"     : Wave Checkout Sessions (cash-in) + payout partner
- "campay"   : CamPay (Cameroun) — collect + withdraw
- "saspay"   : SasPay — softpay collect + payouts/initialize
- "custom"   : agrégateur REST générique configuré par env

La config vient de services.payconfig (DB platform_settings, éditable dans le
panel admin) — les variables d'env MOMO_* restent le fallback historique.

Aucune opération simulée : sans provider configuré les endpoints renvoient
une erreur honnête, jamais un faux succès.
"""
from __future__ import annotations

import base64
import logging
import os
import uuid
from typing import Any, Dict, Optional

import httpx

from services import payconfig

logger = logging.getLogger("sendbid.momo")

TIMEOUT = httpx.Timeout(30.0, connect=10.0)


def _env(name: str, default: str = "") -> str:
    return (os.getenv(name) or default).strip()


def _cfg() -> Dict[str, Any]:
    """Config momo effective — DB (admin) prioritaire, env en fallback."""
    return payconfig.momo()


def provider_name() -> str:
    return (_cfg().get("provider") or "").lower()


def payouts_enabled() -> bool:
    c = _cfg()
    return bool(c.get("configured")) and bool(c.get("payouts_enabled"))


def collect_enabled() -> bool:
    c = _cfg()
    return bool(c.get("configured")) and bool(c.get("collect_enabled"))


def provider_configured() -> bool:
    """True si un provider + clé existent — pas de canal momo sans ça."""
    return bool(_cfg().get("configured"))


def _callback_url() -> str:
    return _cfg().get("callback_url") or ""


# ---------------------------------------------------------------------------
# CinetPay (UEMOA/CEMAC : CI, SN, BF, ML, CM, TG, GN…)
# Docs : https://docs.cinetpay.com — payout = /v1/transfer, collect = /v2/payment
# ---------------------------------------------------------------------------

async def _cinetpay_payout(phone: str, amount: float, currency: str, tx_id: str) -> Dict[str, Any]:
    url = _cfg().get("provider_url") or "https://client.cinetpay.com/v1/transfer"
    body = {
        "prefix": "237" if currency == "XAF" else "225",  # dial code — à affiner par pays client
        "phone_number": phone,
        "amount": int(amount),
        "notify_url": _callback_url(),
        "client_transaction_id": tx_id,
    }
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r = await c.post(url, json={"apikey": _cfg().get("api_key") or "", "data": body},
                         auth=(_cfg().get("api_key") or "", _cfg().get("secret") or ""))
    if r.status_code != 200:
        return {"ok": False, "error": f"HTTP {r.status_code}"}
    data = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
    code = str(data.get("code", "-1"))
    return {"ok": code == "0", "provider": "cinetpay", "ref": data.get("transaction_id") or tx_id,
            "error": None if code == "0" else str(data.get("message", "refusé"))}


async def _cinetpay_collect(phone: str, amount: float, currency: str, tx_id: str) -> Dict[str, Any]:
    """Checkout CinetPay — retourne une URL de paiement à ouvrir côté client."""
    url = _cfg().get("provider_url") or "https://api-checkout.cinetpay.com/v2/payment"
    body = {
        "apikey": _cfg().get("api_key") or "",
        "site_id": _cfg().get("secret") or "",  # site_id dans le secret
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
    base = _cfg().get("provider_url") or "https://api.mtn.com"
    creds = f"{_cfg().get("api_user") or ""}:{_cfg().get("api_key_secondary") or ""}"
    basic = base64.b64encode(creds.encode()).decode()
    url = f"{base}/{scope}/token/"
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r = await c.post(url, headers={
            "Authorization": f"Basic {basic}",
            "Ocp-Apim-Subscription-Key": _cfg().get("api_key") or "",
        })
    return r.json().get("access_token") if r.status_code == 200 else None


async def _mtn_request(scope: str, endpoint: str, body: Dict[str, Any], ref: str) -> Dict[str, Any]:
    token = await _mtn_token(scope)
    if not token:
        return {"ok": False, "error": "Token MTN indisponible"}
    base = _cfg().get("provider_url") or "https://api.mtn.com"
    env_hdr = {"Authorization": f"Bearer {token}",
               "Ocp-Apim-Subscription-Key": _cfg().get("api_key") or "",
               "X-Reference-Id": ref,
               "X-Target-Environment": _cfg().get("target_env") or "production"}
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
    url = _cfg().get("provider_url") or "https://api.wave.com/v1/checkout/sessions"
    body = {"amount": str(int(amount)), "currency": currency,
            "client_reference": tx_id,
            "success_url": _callback_url(), "error_url": _callback_url()}
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r = await c.post(url, json=body, headers={"Authorization": f"Bearer {_cfg().get("api_key") or ""}"})
    data = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
    if r.status_code in (200, 201) and data.get("wave_launch_url"):
        return {"ok": True, "provider": "wave", "ref": data.get("id") or tx_id,
                "checkout_url": data.get("wave_launch_url")}
    return {"ok": False, "error": str(data)[:200] or f"HTTP {r.status_code}"}


async def _wave_payout(phone: str, amount: float, currency: str, tx_id: str) -> Dict[str, Any]:
    # Les payouts Wave exigent un contrat B2B — endpoint selon le contrat.
    url = _cfg().get("provider_url") or ""
    if not url:
        return {"ok": False, "error": "Payout Wave : configurez MOMO_PROVIDER_URL (contrat partenaire)"}
    body = {"phone_number": phone, "amount": int(amount), "currency": currency,
            "client_reference": tx_id, "notify_url": _callback_url()}
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r = await c.post(url, json=body, headers={"Authorization": f"Bearer {_cfg().get("api_key") or ""}"})
    ok = r.status_code in (200, 201, 202)
    return {"ok": ok, "provider": "wave", "ref": tx_id, "error": None if ok else f"HTTP {r.status_code}"}


# ---------------------------------------------------------------------------
# CamPay (Cameroun) — token JWT puis /api/collect/ + /api/withdraw/
# api_key = username, secret = password  (cf. doc campay.net)
# ---------------------------------------------------------------------------

async def _campay_token() -> Optional[str]:
    base = (_cfg().get("provider_url") or "https://demo.campay.net").rstrip("/")
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r = await c.post(f"{base}/api/token/", json={
            "username": _cfg().get("api_key") or "",
            "password": _cfg().get("secret") or "",
        })
    return r.json().get("token") if r.status_code == 200 else None


async def _campay_call(phone: str, amount: float, currency: str, tx_id: str, kind: str) -> Dict[str, Any]:
    token = await _campay_token()
    if not token:
        return {"ok": False, "error": "Token CamPay indisponible (credentials?)"}
    base = (_cfg().get("provider_url") or "https://demo.campay.net").rstrip("/")
    endpoint = "/api/collect/" if kind == "collect" else "/api/withdraw/"
    body = {
        "amount": str(int(amount)),
        "currency": currency,
        "from" if kind == "collect" else "to": phone.lstrip("+"),
        "description": f"SendBid {kind} {tx_id}",
        "external_reference": tx_id,
    }
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r = await c.post(f"{base}{endpoint}", json=body,
                         headers={"Authorization": f"Token {token}"})
    try:
        data = r.json()
    except Exception:
        data = {}
    ok = r.status_code in (200, 201, 202)
    return {"ok": ok, "provider": "campay",
            "ref": data.get("reference") or tx_id,
            "error": None if ok else str(data.get("message") or f"HTTP {r.status_code}")}


# ---------------------------------------------------------------------------
# SasPay — POST /payments/softpay/ (collect) + POST /payouts/initialize/ (payout)
# api_key = sk_test_.../sk_live_... ; country + network requis (cfg)
# ---------------------------------------------------------------------------

SASPAY_BASE = "https://api.saspay.me/api/v1"


async def _saspay_collect(phone: str, amount: float, currency: str, tx_id: str) -> Dict[str, Any]:
    cfg = _cfg()
    body = {
        "amount": f"{amount:.2f}",
        "currency": cfg.get("charge_currency") or currency,
        "country": (cfg.get("country") or "").upper(),
        "network": cfg.get("network") or "",
        "description": f"Recharge wallet {tx_id}",
        "customer": {"phone": phone},
        "metadata": {"tx_id": tx_id, "kind": "wallet_recharge"},
    }
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r = await c.post(f"{SASPAY_BASE}/payments/softpay/", json=body,
                         headers={"Authorization": f"Bearer {cfg.get('api_key')}",
                                  "Idempotency-Key": tx_id})
    try:
        data = r.json()
    except Exception:
        data = {}
    if r.status_code in (200, 201) and data.get("success", True) is not False:
        inner = data.get("data") or data
        return {"ok": True, "provider": "saspay",
                "ref": inner.get("id") or tx_id,
                "checkout_url": inner.get("checkout_url") or None}
    err = (data.get("error") or {}).get("message") if isinstance(data.get("error"), dict) else data.get("message")
    return {"ok": False, "error": str(err or f"HTTP {r.status_code}")}


async def _saspay_payout(phone: str, amount: float, currency: str, tx_id: str) -> Dict[str, Any]:
    cfg = _cfg()
    body = {
        "amount": f"{amount:.2f}",
        "currency": cfg.get("charge_currency") or currency,
        "country": (cfg.get("country") or "").upper(),
        "method": cfg.get("network") or "",
        "customer": {"phone": phone},
        "recipient": {"msisdn": phone},
        "description": f"Retrait wallet {tx_id}",
        "metadata": {"tx_id": tx_id, "kind": "wallet_payout"},
    }
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r = await c.post(f"{SASPAY_BASE}/payouts/initialize/", json=body,
                         headers={"Authorization": f"Bearer {cfg.get('api_key')}",
                                  "Idempotency-Key": tx_id})
    try:
        data = r.json()
    except Exception:
        data = {}
    if r.status_code in (200, 201, 202) and data.get("success", True) is not False:
        inner = data.get("data") or data
        return {"ok": True, "provider": "saspay", "ref": inner.get("id") or tx_id}
    err = (data.get("error") or {}).get("message") if isinstance(data.get("error"), dict) else data.get("message")
    return {"ok": False, "error": str(err or f"HTTP {r.status_code}")}


# ---------------------------------------------------------------------------
# Provider générique "custom" — POST {provider_url} avec Bearer key
# ---------------------------------------------------------------------------

async def _custom_call(phone: str, amount: float, currency: str, tx_id: str, kind: str) -> Dict[str, Any]:
    url = _cfg().get("provider_url")
    if not url:
        return {"ok": False, "error": "MOMO_PROVIDER_URL requis pour provider=custom"}
    body = {"phone": phone, "amount": amount, "currency": currency,
            "transaction_id": tx_id, "type": kind, "notify_url": _callback_url()}
    async with httpx.AsyncClient(timeout=TIMEOUT) as c:
        r = await c.post(url, json=body, headers={"Authorization": f"Bearer {_cfg().get("api_key") or ""}"})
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
        if p == "campay":
            return await _campay_call(phone, amount, currency, tx_id, "collect")
        if p == "saspay":
            return await _saspay_collect(phone, amount, currency, tx_id)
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
        if p == "campay":
            return await _campay_call(phone, amount, currency, tx_id, "payout")
        if p == "saspay":
            return await _saspay_payout(phone, amount, currency, tx_id)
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
