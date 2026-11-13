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
    # Anti-écrasement : si un PIN existe déjà, le changement exige l'ancien
    # PIN via /change-pin — sinon une session volée pourrait réinitialiser
    # le code et signer les transactions à la place du titulaire.
    rec = await db.users.find_one({"id": user["id"]}, {"_id": 0, "pin_hash": 1})
    if (rec or {}).get("pin_hash"):
        raise HTTPException(status_code=409,
            detail="Un code PIN est déjà défini — utilisez « Modifier le code PIN » (l'ancien PIN sera demandé).")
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
    code: str

class PinResetIn(BaseModel):
    reset_token: str
    new_pin: str


@router.post("/pin/forgot-send")
async def pin_forgot_send(user: dict = Depends(get_current_user)):
    """« PIN oublié » — envoie un code OTP à l'email enregistré du compte.
    Le JWT reste valide (le verrou est client-side) : le code prouve la
    possession du canal email avant d'autoriser le reset."""
    rec = await db.users.find_one({"id": user["id"]}, {"_id": 0, "email": 1, "full_name": 1})
    email = (rec or {}).get("email")
    if not email:
        raise HTTPException(status_code=400, detail="Aucun email vérifié sur ce compte — contactez le support")
    code = gen_otp()
    await db.pin_reset_otp.update_one(
        {"user_id": user["id"]},
        {"$set": {
            "code_hash": hash_password(code), "attempts": 0,
            "expires_at": iso(now_utc() + timedelta(minutes=10)),
            "created_at": iso(now_utc()),
        }},
        upsert=True,
    )
    from services.notify import send_email
    sent = await send_email(
        email,
        "SENDBID — Code de réinitialisation de votre PIN",
        f"<p>Bonjour {rec.get('full_name') or ''},</p>"
        f"<p>Votre code de réinitialisation PIN :</p>"
        f"<h2 style='letter-spacing:6px'>{code}</h2>"
        f"<p>Il expire dans <b>10 minutes</b>. Si vous n'êtes pas à l'origine de cette demande, ignorez ce message et contactez le support.</p>",
        f"Votre code SENDBID : {code} (valable 10 min)",
    )
    if not sent:
        raise HTTPException(status_code=503, detail="Envoi email impossible — réessayez plus tard")
    masked = email[0] + "•••" + email[email.find("@"):]
    return {"ok": True, "email_hint": masked}


@router.post("/pin/forgot-verify")
async def pin_forgot_verify(payload: PinForgotVerifyIn, user: dict = Depends(get_current_user)):
    """Étape 2 : vérifie le code OTP reçu par email → jeton de reset (10 min)."""
    rec = await db.pin_reset_otp.find_one({"user_id": user["id"]})
    if not rec or rec.get("expires_at", "") < iso(now_utc()):
        raise HTTPException(status_code=400, detail="Code expiré — demandez un nouveau code")
    if (rec.get("attempts") or 0) >= 5:
        raise HTTPException(status_code=429, detail="Trop de tentatives — demandez un nouveau code")
    if not verify_password(payload.code.strip(), rec.get("code_hash") or ""):
        await db.pin_reset_otp.update_one({"user_id": user["id"]}, {"$inc": {"attempts": 1}})
        raise HTTPException(status_code=400, detail="Code incorrect")
    import secrets
    token = secrets.token_urlsafe(24)
    await db.pin_reset_tokens.insert_one({
        "id": token, "user_id": user["id"],
        "expires_at": iso(now_utc() + timedelta(minutes=10)),
        "created_at": iso(now_utc()),
    })
    await db.pin_reset_otp.delete_one({"user_id": user["id"]})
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
