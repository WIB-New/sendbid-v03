"""Auth submodule (split from auth.py)."""
import logging
import jwt
from datetime import datetime, timedelta
from typing import Optional

from fastapi import Depends, HTTPException, Request
from pydantic import BaseModel

from core.db import db, now_utc, iso, clean_doc
from core.config import JWT_SECRET, JWT_ALG, IS_PROD
from core.deps import get_current_user
from core.security import (
    gen_id, hash_password, verify_password, create_access_token,
    gen_otp,
)
from services.notify import send_sms, send_email
from routers.notifications import create_notification

from . import router
from core.rate_limit import rate_limit
from .models import PhoneOtpIn, EmailChangeIn, ConfirmEmailChangeIn


logger = logging.getLogger("sendbid.auth.contact_change")


@router.post("/request-phone-otp", dependencies=[Depends(rate_limit("auth:otp", 5, 60))])
async def request_phone_otp(payload: PhoneOtpIn, user: dict = Depends(get_current_user)):
    """Envoie un code OTP au nouveau numéro pour revérifier le téléphone.

    Lorsque l'utilisateur modifie son numéro via /personal-info, on déclenche
    une revérification par SMS. Le compte reste utilisable entre temps mais le
    statut phone_verified passe à False.
    """
    phone = (payload.phone or "").strip()
    if not phone or len(phone) < 6:
        raise HTTPException(status_code=400, detail="Numéro invalide")
    # Normalisation E.164 + pays du numéro (pour garder phone_country cohérent).
    # Sans "+", le pays du profil sert de contexte de parsing ; avec "+", on
    # accepte un numéro d'un autre pays (l'utilisateur peut changer de numéro
    # vers n'importe quel pays) — le pays du numéro est détecté, pas imposé.
    from services.phone import validate_phone
    try:
        phone, phone_iso = validate_phone(phone, None if phone.startswith("+") else user.get("country"))
    except Exception as e:
        raise HTTPException(status_code=422, detail=str(e) or "Numéro invalide")
    # Unicité : le nouveau numéro ne doit pas être déjà attaché à un autre compte.
    existing = await db.users.find_one({"phone": phone, "id": {"$ne": user["id"]}}, {"_id": 0, "id": 1})
    if existing:
        raise HTTPException(status_code=409, detail="Ce numéro est déjà utilisé par un autre compte")
    code = f"{__import__('secrets').randbelow(1_000_000):06d}"
    # Envoi AVANT la bascule : PhoneVerify (canal choisi + repli), SMS en secours.
    # sms_sender conserve le skip des numéros de test défini dans notify.send_sms.
    from .otp import _send_phone_code
    delivery = await _send_phone_code(
        phone, code, payload.channel,
        sms_sender=lambda ph, cd: send_sms(
            ph, f"SENDBID — Votre code de vérification : {cd}\nValide 10 minutes. Ne le partagez jamais."
        ),
    )
    # Écrit dans otp_codes (même collection que verify-phone-otp)
    await db.otp_codes.update_one(
        {"user_id": user["id"]},
        {"$set": {
            "user_id": user["id"], "phone_code": code, "phone_used": False,
            # Bascule différée : le nouveau numéro est mémorisé en attente et ne
            # remplace l'actuel qu'APRÈS vérification du code (même logique que
            # le changement d'email). L'ancien numéro reste valide entre temps.
            "pending_phone": phone, "pending_phone_country": phone_iso,
            "expires_at": iso(now_utc() + timedelta(seconds=delivery["expires_in"])),
            "created_at": iso(now_utc()),
            "phone_channel": delivery["channel_used"],
            "pv_request_id": delivery.get("pv_request_id"),
        }},
        upsert=True,
    )
    return {"ok": True, "sent_to": phone[-4:], "phone_channel": delivery["channel_used"]}


@router.post("/request-profile-otp", dependencies=[Depends(rate_limit("auth:otp", 5, 60))])
async def request_profile_otp(user: dict = Depends(get_current_user)):
    """Step-up verification : code OTP obligatoire avant toute modification
    des champs d'identité du profil (nom, téléphone, adresse, ville, pays).
    Envoyé par email + SMS (best-effort) sur les coordonnées ACTUELLES —
    c'est bien le titulaire du compte qui doit confirmer, pas le nouveau
    destinataire."""
    code = f"{__import__('secrets').randbelow(1_000_000):06d}"
    await db.otp_codes.update_one(
        {"user_id": user["id"]},
        {"$set": {
            "user_id": user["id"], "profile_code": code,
            "profile_expires_at": iso(now_utc() + timedelta(minutes=10)),
            "created_at": iso(now_utc()),
        }},
        upsert=True,
    )
    sent_to = []
    try:
        if user.get("email"):
            html = (
                f"<p>Votre code de vérification SENDBID : <b>{code}</b></p>"
                f"<p>Requis pour modifier vos informations personnelles. "
                f"Valide 10 minutes. Ne le partagez jamais.</p>"
            )
            if await send_email(user["email"], "SENDBID — Vérification de votre profil", html):
                sent_to.append("email")
    except Exception:
        pass
    try:
        if user.get("phone"):
            if await send_sms(user["phone"], f"SENDBID — Code de vérification profil : {code}\nValide 10 minutes. Ne le partagez jamais."):
                sent_to.append("sms")
    except Exception:
        pass
    if not sent_to:
        if IS_PROD:
            raise HTTPException(status_code=503, detail="L'envoi du code de vérification a échoué — service momentanément indisponible. Réessayez plus tard.")
        return {"ok": True, "channels": [], "dev_otp": code}
    return {"ok": True, "channels": sent_to}


@router.post("/request-email-change")
async def request_email_change(payload: EmailChangeIn, user: dict = Depends(get_current_user)):
    """Envoie un lien de confirmation à la nouvelle adresse.

    Tant que l'utilisateur ne clique pas sur le lien, l'ancien email reste
    actif pour les connexions. Le champ email_verified passe à False dès que
    le changement est confirmé.
    """
    new_email = (payload.new_email or "").strip().lower()
    if "@" not in new_email or "." not in new_email.split("@")[-1]:
        raise HTTPException(status_code=400, detail="Adresse email invalide")
    if new_email == (user.get("email") or "").lower():
        raise HTTPException(status_code=400, detail="Adresse identique à l'actuelle")
    existing = await db.users.find_one({"email": new_email})
    if existing:
        raise HTTPException(status_code=409, detail="Cette adresse est déjà utilisée par un autre compte")
    # Token de confirmation JWT 48h (lien) + code OTP 6 chiffres (saisie in-app)
    token = jwt.encode(
        {"sub": user["id"], "new_email": new_email, "exp": (now_utc() + timedelta(hours=48)).timestamp()},
        JWT_SECRET, algorithm=JWT_ALG,
    )
    otp = gen_otp()
    await db.email_change_requests.update_one(
        {"user_id": user["id"]},
        {"$set": {
            "user_id": user["id"], "new_email": new_email, "token": token,
            "otp": otp, "expires_at": iso(now_utc() + timedelta(minutes=15)),
            "created_at": iso(now_utc()),
        }},
        upsert=True,
    )
    # Envoi email — échec signalé honnêtement au lieu d'un faux succès
    sent = False
    try:
        html = f"<p>Votre code de confirmation SENDBID : <b>{otp}</b></p><p>Valide 15 minutes. Ne le partagez jamais.</p>"
        sent = await send_email(new_email, "SENDBID — Confirmez votre nouvelle adresse email", html)
    except Exception:
        pass
    logger.info(f"[EMAIL-CHANGE] user={user['id']} new={new_email} sent={sent}")
    if not sent:
        if IS_PROD:
            raise HTTPException(status_code=503, detail="L'envoi du code email a échoué — service momentanément indisponible. Réessayez plus tard.")
        return {"ok": True, "sent_to": new_email, "delivered": False, "dev_otp": otp}
    return {"ok": True, "sent_to": new_email, "delivered": True}


@router.post("/confirm-email-change")
async def confirm_email_change(payload: ConfirmEmailChangeIn, user: dict = Depends(get_current_user)):
    """Confirme le changement d'email : soit via le code OTP reçu, soit via le token du lien."""
    rec = await db.email_change_requests.find_one({"user_id": user["id"]})
    if not rec:
        raise HTTPException(status_code=400, detail="Aucune demande de changement en cours")

    new_email = rec["new_email"]
    if payload.otp:
        if datetime.fromisoformat(rec["expires_at"]) < now_utc():
            raise HTTPException(status_code=400, detail="Code expiré — renvoyez un nouveau code")
        if rec.get("otp") != payload.otp.strip():
            raise HTTPException(status_code=400, detail="Code de confirmation incorrect")
    elif payload.token:
        try:
            data = jwt.decode(payload.token, JWT_SECRET, algorithms=[JWT_ALG])
            if data.get("sub") != user["id"] or data.get("new_email") != new_email:
                raise HTTPException(status_code=400, detail="Lien de confirmation invalide")
        except jwt.InvalidTokenError:
            raise HTTPException(status_code=400, detail="Lien de confirmation invalide ou expiré")
    else:
        raise HTTPException(status_code=400, detail="Code ou lien de confirmation requis")

    # Re-vérifie l'unicité au moment de l'application
    clash = await db.users.find_one({"email": new_email, "id": {"$ne": user["id"]}})
    if clash:
        raise HTTPException(status_code=409, detail="Cette adresse est déjà utilisée par un autre compte")

    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {"email": new_email, "email_verified": True}},
    )
    await db.email_change_requests.delete_one({"user_id": user["id"]})
    logger.info(f"[EMAIL-CHANGE] confirmed user={user['id']} new={new_email}")
    return {"ok": True, "email": new_email}
