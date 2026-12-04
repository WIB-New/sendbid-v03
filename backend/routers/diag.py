"""Diagnostic réseau interne — utile en staging comme en prod.
Révèle uniquement des informations non sensibles (latences, status HTTP).
"""
import time
import os
import logging
from fastapi import APIRouter
import httpx

logger = logging.getLogger("sendbid.diag")
router = APIRouter(prefix="/diag", tags=["diag"])


@router.get("/phoneverify")
async def diag_phoneverify():
    """Teste la connectivité au service PhoneVerify DEPUIS le conteneur :
    DNS, latence, status HTTP, et ce que /v1/channels retourne vraiment."""
    url = os.getenv("PHONEVERIFY_URL", "https://phoneverify.aiforge.world").rstrip("/")
    key = os.getenv("PHONEVERIFY_API_KEY", "")
    out = {"url": url, "key_present": bool(key), "key_prefix": key[:8] + "..." if key else None}
    try:
        t0 = time.monotonic()
        async with httpx.AsyncClient(timeout=10.0) as cx:
            r = await cx.get(f"{url}/v1/channels", headers={"X-API-Key": key})
        out["latency_s"] = round(time.monotonic() - t0, 2)
        out["http_status"] = r.status_code
        out["channels"] = r.json() if r.status_code == 200 else r.text[:200]
    except Exception as e:
        out["error"] = f"{type(e).__name__}: {str(e)[:200]}"
    return out
