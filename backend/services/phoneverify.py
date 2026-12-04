"""PhoneVerify — envoi et vérification de codes OTP via Telegram / WhatsApp / Signal.

Doc : https://phoneverify.aiforge.world
- Clé API dans le header X-API-Key, lue depuis PHONEVERIFY_API_KEY (jamais côté front).
- Le code est généré et vérifié par PhoneVerify : on conserve le `request_id`
  dans otp_codes jusqu'à la vérification.
- Repli automatique géré côté service (fallback_channels) + repli SMS Twilio
  géré par l'appelant si PhoneVerify échoue complètement.
"""
import os
import time
import logging
from typing import Optional

import httpx
from dotenv import load_dotenv

load_dotenv()
logger = logging.getLogger("sendbid.phoneverify")

PV_URL = os.getenv("PHONEVERIFY_URL", "https://phoneverify.aiforge.world").rstrip("/")
PV_KEY = os.getenv("PHONEVERIFY_API_KEY", "")

_CHANNEL_CACHE_TTL = 60.0  # secondes — la santé des canaux change peu
_UNHEALTHY_CACHE_TTL = 300.0  # service down/malade → on ne reteste que toutes
# les 5 min au lieu de faire payer le timeout du health-check à chaque envoi
# OTP (inscription ~24 s → ~8 s quand PhoneVerify est dégradé).
_channel_cache: Optional[tuple] = None  # (timestamp_monotonic, ttl, channels_list)

CHANNEL_LABELS = {
    "telegram": "Telegram",
    "whatsapp": "WhatsApp",
    "signal": "Signal",
    "sms": "SMS",
}


def pv_enabled() -> bool:
    return bool(PV_KEY)


class PVError(Exception):
    """Erreur métier PhoneVerify — `status` reprend les codes de l'API."""

    def __init__(self, status: str, detail: str = "", http: int = 502,
                 retry_after: Optional[int] = None, attempted: Optional[list] = None):
        super().__init__(detail or status)
        self.status = status
        self.detail = detail or status
        self.http = http
        self.retry_after = retry_after
        self.attempted = attempted or []


def _headers() -> dict:
    return {"X-API-Key": PV_KEY}


async def pv_channels(force: bool = False) -> list:
    """GET /v1/channels → [{name, enabled, healthy}]. Cache adaptatif :
    60 s quand des canaux sont sains, 5 min quand tout est down — le health
    check ne doit pas ralentir chaque envoi OTP quand le service est malade."""
    global _channel_cache
    if not pv_enabled():
        return []
    now = time.monotonic()
    if not force and _channel_cache and (now - _channel_cache[0]) < _channel_cache[1]:
        return _channel_cache[2]
    try:
        # Timeout court : un service malade répond lentement — mieux vaut
        # basculer vite sur le SMS que faire attendre l'utilisateur.
        # Timeout 12 s : le service met parfois ~10 s à répondre sur /v1/channels
        # (latence mesurée en prod). 4 s rendait tous les canaux « morts » en
        # permanence → repli SMS systématique. Le cache (60 s) amortit le coût :
        # seul le premier OTP de la minute paie cette latence.
        async with httpx.AsyncClient(timeout=12.0) as cx:
            r = await cx.get(f"{PV_URL}/v1/channels", headers=_headers())
        if r.status_code == 200:
            channels = r.json()
            any_healthy = any(c.get("enabled") and c.get("healthy") for c in channels)
            ttl = _CHANNEL_CACHE_TTL if any_healthy else _UNHEALTHY_CACHE_TTL
            _channel_cache = (now, ttl, channels)
            return channels
        logger.warning(f"[phoneverify] /v1/channels → {r.status_code}")
    except Exception as e:
        logger.warning(f"[phoneverify] /v1/channels exception: {e}")
    # Échec du health check : on cache l'état « rien de sain » 5 min pour ne
    # pas retenter à chaque OTP — mais on conserve un éventuel cache plus frais.
    if _channel_cache:
        return _channel_cache[2]
    _channel_cache = (now, _UNHEALTHY_CACHE_TTL, [])
    return []


async def pv_healthy_channels() -> list:
    """Noms des canaux utilisables (enabled + healthy)."""
    return [c["name"] for c in await pv_channels() if c.get("enabled") and c.get("healthy")]


async def pv_send_otp(phone: str, channel: Optional[str] = None) -> dict:
    """POST /v1/otp/request — demande un code pour `phone` (E.164).

    `channel` = canal préféré de l'utilisateur ; les autres canaux sains sont
    passés en fallback_channels (essayés dans l'ordre par le service).

    Returns: {request_id, channel_used, expires_in, attempted_channels}
    Raises: PVError (status in invalid_phone|rate_limited|resend_cooldown|
            quota_exceeded|send_failed|unavailable|disabled)
    """
    if not pv_enabled():
        raise PVError("disabled", "PhoneVerify non configuré")

    healthy = await pv_healthy_channels()
    if not healthy:
        raise PVError("unavailable", "Aucun canal de vérification disponible actuellement")

    preferred = channel if channel in healthy else healthy[0]
    body = {
        "phone": phone,
        "channel": preferred,
        "fallback_channels": [c for c in healthy if c != preferred],
    }
    try:
        async with httpx.AsyncClient(timeout=20.0) as cx:
            r = await cx.post(f"{PV_URL}/v1/otp/request", headers=_headers(), json=body)
    except Exception as e:
        logger.error(f"[phoneverify] otp/request exception: {e}")
        raise PVError("unavailable", "Service de vérification injoignable")

    try:
        d = r.json()
    except Exception:
        d = {}

    if r.status_code == 200:
        logger.info(f"[phoneverify] OTP envoyé à {phone[-4:]} via {d.get('channel_used')}")
        return d

    status = d.get("status") or "send_failed"
    raise PVError(
        status=status,
        detail=d.get("detail") or status,
        http=r.status_code,
        retry_after=d.get("retry_after"),
        attempted=d.get("attempted_channels") or [preferred],
    )


async def pv_verify_otp(request_id: str, code: str) -> dict:
    """POST /v1/otp/verify — retourne {status, attempts_remaining?}.

    status ∈ verified | invalid_code | expired | locked.
    Raises PVError('unavailable') si le service est injoignable.
    """
    if not pv_enabled():
        raise PVError("disabled", "PhoneVerify non configuré")
    try:
        async with httpx.AsyncClient(timeout=15.0) as cx:
            r = await cx.post(
                f"{PV_URL}/v1/otp/verify", headers=_headers(),
                json={"request_id": request_id, "code": code},
            )
        d = r.json()
        if r.status_code == 200 and isinstance(d, dict) and "status" in d:
            return d
        logger.warning(f"[phoneverify] otp/verify → {r.status_code}: {str(d)[:150]}")
    except PVError:
        raise
    except Exception as e:
        logger.error(f"[phoneverify] otp/verify exception: {e}")
    raise PVError("unavailable", "Service de vérification injoignable")


async def pv_status(request_id: str) -> Optional[dict]:
    """GET /v1/otp/status — diagnostic, best-effort."""
    if not pv_enabled():
        return None
    try:
        async with httpx.AsyncClient(timeout=10.0) as cx:
            r = await cx.get(f"{PV_URL}/v1/otp/status", headers=_headers(),
                             params={"request_id": request_id})
        if r.status_code == 200:
            return r.json()
    except Exception as e:
        logger.warning(f"[phoneverify] otp/status exception: {e}")
    return None
