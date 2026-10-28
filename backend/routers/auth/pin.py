"""Auth submodule (split from auth.py)."""
import logging
from datetime import datetime, timedelta
from typing import Optional

from fastapi import Depends, HTTPException, Request
from pydantic import BaseModel

from core.db import db, now_utc, iso, clean_doc
from core.deps import get_current_user
from core.security import (
    gen_id, hash_password, verify_password, create_access_token,
    create_transaction_token, gen_otp,
)
from routers.notifications import create_notification

from . import router
from core.security import is_weak_pin
from .models import BiometricVerifyIn, CreatePinIn, ChangePinIn, VerifyPinIn


logger = logging.getLogger("sendbid.auth.pin")


@router.post("/create-pin")
async def create_pin(payload: CreatePinIn, user: dict = Depends(get_current_user)):
    if not (payload.pin and payload.pin.isdigit() and len(payload.pin) == 6):
        raise HTTPException(status_code=400, detail="Le PIN doit contenir 6 chiffres")
    if is_weak_pin(payload.pin):
        raise HTTPException(status_code=400, detail="PIN trop faible (séquentiels, répétés ou communs interdits)")
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {"pin_hash": hash_password(payload.pin), "pin_attempts": 0, "pin_locked_until": None}},
    )
    return {"ok": True}


@router.post("/change-pin")
async def change_pin(payload: ChangePinIn, user: dict = Depends(get_current_user)):
    # Identité vérifiée soit par le PIN actuel, soit par un token de transaction biométrique.
    # Le pin_hash est retiré par get_current_user → re-fetch depuis Mongo.
    from core.deps import require_transaction_auth
    rec = await db.users.find_one({"id": user["id"]}, {"_id": 0, "pin_hash": 1})
    if not (rec or {}).get("pin_hash"):
        raise HTTPException(status_code=400, detail="Aucun code PIN défini — créez-en un d'abord")
    await require_transaction_auth(user["id"], payload.current_pin, payload.transaction_token)
    if len(payload.new_pin) != 6 or not payload.new_pin.isdigit():
        raise HTTPException(status_code=400, detail="Nouveau PIN invalide (6 chiffres exigés)")
    if is_weak_pin(payload.new_pin):
        raise HTTPException(status_code=400, detail="PIN trop faible (séquentiel / répétitif). Choisissez un code moins évident.")
    await db.users.update_one({"id": user["id"]}, {"$set": {"pin_hash": hash_password(payload.new_pin), "pin_attempts": 0, "pin_locked_until": None}})
    return {"ok": True}


@router.post("/verify-pin")
async def verify_pin(payload: VerifyPinIn, user: dict = Depends(get_current_user)):
    """Vérifie le PIN avec brute-force lockout (5 essais → 15 min de blocage).
    Délègue à core.deps.require_pin pour respecter la même politique de sécurité
    que les actions sensibles (transfert, withdraw, p2p)."""
    from core.deps import require_transaction_auth
    await require_transaction_auth(user["id"], payload.pin, payload.transaction_token)
    return {"ok": True}


class PinForgotVerifyIn(BaseModel):
    value: str

class PinResetIn(BaseModel):
    reset_token: str
    new_pin: str


@router.post("/pin/forgot-verify")
async def pin_forgot_verify(payload: PinForgotVerifyIn, user: dict = Depends(get_current_user)):
    """Étape 1 du « PIN oublié » : l'utilisateur prouve son identité via un
    élément de son compte (email, téléphone ou date de naissance).
    Le JWT reste valide (le verrou est côté client) — on compare simplement
    la valeur saisie aux données du compte, puis on émet un jeton de reset
    à usage unique (10 min)."""
    v = (payload.value or "").strip()
    if not v:
        raise HTTPException(status_code=400, detail="Saisissez votre email, téléphone ou date de naissance")
    rec = await db.users.find_one({"id": user["id"]}, {"_id": 0, "email": 1, "phone": 1, "date_of_birth": 1, "birthdate": 1})
    if not rec:
        raise HTTPException(status_code=404, detail="Compte introuvable")
    import re
    digits = lambda s: re.sub(r"\D", "", s or "")
    ok = (
        v.lower() == str(rec.get("email") or "").lower()
        or digits(v) == digits(rec.get("phone") or "")
        or v == str(rec.get("date_of_birth") or rec.get("birthdate") or "")
    )
    if not ok:
        raise HTTPException(status_code=400, detail="Information incorrecte — vérifiez et réessayez")
    import secrets
    token = secrets.token_urlsafe(24)
    await db.pin_reset_tokens.insert_one({
        "id": token, "user_id": user["id"],
        "expires_at": iso(now_utc() + timedelta(minutes=10)),
        "created_at": iso(now_utc()),
    })
    return {"ok": True, "reset_token": token}


@router.post("/pin/reset")
async def pin_reset(payload: PinResetIn, user: dict = Depends(get_current_user)):
    """Étape 2 : échange le jeton de reset contre un nouveau PIN (usage unique)."""
    rec = await db.pin_reset_tokens.find_one({"id": payload.reset_token, "user_id": user["id"]})
    if not rec or rec.get("expires_at", "") < iso(now_utc()):
        raise HTTPException(status_code=400, detail="Lien de réinitialisation expiré — recommencez")
    if not (payload.new_pin and payload.new_pin.isdigit() and len(payload.new_pin) == 6):
        raise HTTPException(status_code=400, detail="Le PIN doit contenir 6 chiffres")
    if is_weak_pin(payload.new_pin):
        raise HTTPException(status_code=400, detail="PIN trop faible (séquentiels, répétés ou communs interdits)")
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {"pin_hash": hash_password(payload.new_pin), "pin_attempts": 0, "pin_locked_until": None}},
    )
    await db.pin_reset_tokens.delete_one({"id": payload.reset_token})
    try:
        await create_notification(user["id"], "Code PIN réinitialisé",
                                  "Votre code PIN a été modifié via la procédure « PIN oublié ». Si ce n'était pas vous, contactez le support immédiatement.")
    except Exception:
        pass
    return {"ok": True}


@router.post("/biometric-verify")
async def biometric_verify(payload: BiometricVerifyIn, user: dict = Depends(get_current_user)):
    saved = await db.users.find_one(
        {"id": user["id"], "biometric_enabled": True, "biometric_token": payload.biometric_token},
        {"_id": 0, "id": 1},
    )
    if not saved:
        raise HTTPException(status_code=401, detail="Biométrie non activée ou autorisation invalide")
    return {"transaction_token": create_transaction_token(user["id"]), "expires_in": 120}
