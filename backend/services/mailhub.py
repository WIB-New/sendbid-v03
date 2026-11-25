"""MailHub (mail.aiforge.world) — API d'emails transactionnels WIB.
Authentification : HMAC-SHA256(body + timestamp, secret) envoyé dans
X-HMAC-Signature, avec X-API-Key et X-Timestamp.
Utilisé comme transport d'envoi dans services/notify.send_email."""
import hashlib
import hmac
import json
import logging
import os
import time

import httpx

logger = logging.getLogger("sendbid.mailhub")

MAILHUB_URL = os.getenv("MAILHUB_URL", "http://mail.aiforge.world").rstrip("/")
MAILHUB_KEY = os.getenv("MAILHUB_API_KEY", "")
MAILHUB_SECRET = os.getenv("MAILHUB_HMAC_SECRET", "")


def mh_enabled() -> bool:
    return bool(MAILHUB_URL and MAILHUB_KEY and MAILHUB_SECRET)


async def _post(path: str, payload: dict, timeout: float = 15.0) -> dict:
    body = json.dumps(payload).encode()
    ts = str(int(time.time()))
    sig = hmac.new(MAILHUB_SECRET.encode(), body + ts.encode(),
                   hashlib.sha256).hexdigest()
    async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as cx:
        r = await cx.post(MAILHUB_URL + path, content=body, headers={
            "Content-Type": "application/json",
            "X-API-Key": MAILHUB_KEY,
            "X-Timestamp": ts,
            "X-HMAC-Signature": sig,
        })
    r.raise_for_status()
    return r.json()


async def mh_send_email(to: str, subject: str, html: str, text: str) -> bool:
    """Envoie un email transactionnel via /v1/email/send (type=custom —
    le HTML complet est transmis tel quel). True si MailHub a accepté
    l'envoi (sent=true), False sinon."""
    try:
        res = await _post("/v1/email/send", {
            "to_email": to, "type": "custom",
            "subject": subject, "text_body": text, "html_body": html,
        })
        ok = bool(res.get("sent"))
        if ok:
            logger.info(f"[mailhub] Email sent to={to} id={res.get('message_id')}")
        else:
            logger.error(f"[mailhub] send refused to={to}: {res}")
        return ok
    except Exception as e:
        logger.error(f"[mailhub] send failed to={to}: {e}")
        return False
