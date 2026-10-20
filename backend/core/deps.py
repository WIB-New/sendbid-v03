"""FastAPI dependencies: get_current_user, require_pin (with brute-force lockout)."""
from datetime import datetime, timedelta
from typing import Optional
import jwt
from fastapi import Depends, Header, HTTPException, Cookie

from .db import db, now_utc, iso
from .security import decode_token, verify_password


# ---- v13 Point 5 (Message 676) ----
# On accepte désormais AUSSI le cookie de session des panels web
# (`sb_web_session_admin`, `sb_web_session_superadmin`, etc.) pour permettre
# aux boutons d'action des templates HTML admin d'appeler les endpoints
# `/api/admin-ops/*` sans avoir à ré-authentifier via un formulaire caché.
# L'ordre de résolution est : header Bearer → cookies session admin.
async def get_current_user(
    authorization: Optional[str] = Header(None),
    sb_web_session_admin: Optional[str] = Cookie(None),
    sb_web_session_superadmin: Optional[str] = Cookie(None),
    sb_web_session_partner: Optional[str] = Cookie(None),
    sb_web_session_agency: Optional[str] = Cookie(None),
    sb_web_session_agent: Optional[str] = Cookie(None),
    sb_web_session_superagent: Optional[str] = Cookie(None),
) -> dict:
    token: Optional[str] = None
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
    else:
        # Fallback : premier cookie de session panel disponible
        for c in (
            sb_web_session_superadmin, sb_web_session_admin, sb_web_session_partner,
            sb_web_session_agency, sb_web_session_agent, sb_web_session_superagent,
        ):
            if c:
                token = c
                break
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = decode_token(token)
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")
    if payload.get("type") != "access":
        raise HTTPException(status_code=401, detail="Invalid token type")
    user = await db.users.find_one({"id": payload["sub"]}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    user.pop("password_hash", None)
    user.pop("pin_hash", None)
    return user


VERIFICATION_REQUIRED_MSG = (
    "Il est nécessaire de vérifier votre email et votre numéro de téléphone "
    "pour effectuer un transfert ou toute autre opération"
)


async def require_verified_user(user: dict = Depends(get_current_user)) -> dict:
    """Bloque toute opération financière tant que email + téléphone ne sont pas vérifiés."""
    if not (user.get("email_verified") and user.get("phone_verified")):
        raise HTTPException(status_code=403, detail=VERIFICATION_REQUIRED_MSG)
    return user


async def get_user_from_token(token: str) -> Optional[dict]:
    """Used for WebSocket auth (no Header)."""
    try:
        payload = decode_token(token)
        if payload.get("type") != "access":
            return None
        user = await db.users.find_one({"id": payload["sub"]}, {"_id": 0})
        if user:
            user.pop("password_hash", None)
            user.pop("pin_hash", None)
        return user
    except Exception:
        return None


async def require_transaction_auth(user_id: str, pin: Optional[str] = None, transaction_token: Optional[str] = None) -> None:
    if transaction_token:
        try:
            payload = decode_token(transaction_token)
            if payload.get("type") == "transaction" and payload.get("sub") == user_id:
                return
        except (jwt.ExpiredSignatureError, jwt.InvalidTokenError):
            pass
        raise HTTPException(status_code=401, detail="Autorisation biométrique invalide ou expirée")
    if not pin:
        raise HTTPException(status_code=400, detail="Code PIN ou empreinte digitale requis")
    await require_pin(user_id, pin)


async def require_pin(user_id: str, pin: str) -> None:
    user = await db.users.find_one({"id": user_id}, {"_id": 0, "pin_hash": 1, "pin_attempts": 1, "pin_locked_until": 1})
    if not user or not user.get("pin_hash"):
        raise HTTPException(status_code=400, detail="PIN non configuré")
    locked = user.get("pin_locked_until")
    if locked and datetime.fromisoformat(locked) > now_utc():
        raise HTTPException(status_code=423, detail="PIN bloqué temporairement. Réessayez plus tard.")
    if not verify_password(pin, user["pin_hash"]):
        attempts = (user.get("pin_attempts") or 0) + 1
        update = {"pin_attempts": attempts}
        if attempts >= 5:
            update["pin_locked_until"] = iso(now_utc() + timedelta(minutes=15))
            update["pin_attempts"] = 0
        await db.users.update_one({"id": user_id}, {"$set": update})
        raise HTTPException(status_code=401, detail="PIN incorrect")
    await db.users.update_one({"id": user_id}, {"$set": {"pin_attempts": 0, "pin_locked_until": None}})
