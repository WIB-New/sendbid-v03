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
    gen_otp,
)
from routers.notifications import create_notification

from . import router
from core.config import IS_PROD
from core.rate_limit import rate_limit
from services.notify import notify_signup_otp
from .models import ChangeVerificationContactIn, VerifyOtpIn, ChannelOtpIn


logger = logging.getLogger("sendbid.auth.otp")


@router.post("/lookup-phone")
async def lookup_phone(body: dict):
    """Public endpoint — Détection opérateur + validation Twilio Lookup.
    Utilisé par le frontend pendant la saisie (signup, ajout bénéficiaire, recharge momo).
    Best-effort : retourne carrier/line_type/country pour affichage UX.
    """
    phone = (body.get("phone") or "").strip()
    if not phone or len(phone) < 6:
        return {"valid": False, "carrier_name": None, "country": None, "line_type": "invalid"}
    try:
        from services.twilio_service import validate_phone as twilio_validate
        return await twilio_validate(phone)
    except Exception as e:
        logger.warning(f"[lookup-phone] {e}")
        return {"valid": True, "carrier_name": None, "country": None, "line_type": "unknown", "fraud_risk": "unknown"}


@router.post("/resend-otp", dependencies=[Depends(rate_limit("auth:otp", 5, 60))])
async def resend_otp(body: dict):
    user_id = body.get("user_id")
    if not user_id or not await db.users.find_one({"id": user_id}):
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")
    email_code = gen_otp()
    phone_code = gen_otp()
    await db.otp_codes.update_one(
        {"user_id": user_id},
        {"$set": {
            "email_code": email_code, "phone_code": phone_code,
            "email_used": False, "phone_used": False,
            "expires_at": iso(now_utc() + timedelta(minutes=3)),
            "created_at": iso(now_utc()),
        }},
        upsert=True,
    )
    logger.info("[OTP] resend requested")
    # Send SMS via Twilio (best-effort)
    user = await db.users.find_one({"id": user_id})
    delivery = await notify_signup_otp(user["email"], user.get("phone"), email_code, phone_code, user.get("full_name", ""))
    if not delivery["email"] or not delivery["sms"]:
        raise HTTPException(status_code=503, detail="L’envoi des codes de vérification est incomplet. Réessayez plus tard ou contactez le support.")
    response = {"ok": True}
    if not IS_PROD:
        response["dev_email_otp"] = email_code
        response["dev_phone_otp"] = phone_code
    return response


@router.post("/verify-otp", dependencies=[Depends(rate_limit("auth:otp:verify-otp", 10, 60))])
async def verify_otp(payload: VerifyOtpIn, request: Request):
    from datetime import datetime
    rec = await db.otp_codes.find_one({"user_id": payload.user_id})
    if not rec:
        raise HTTPException(status_code=400, detail="Aucun code en attente")
    if datetime.fromisoformat(rec["expires_at"]) < now_utc():
        raise HTTPException(status_code=400, detail="Code expiré")
    if rec["email_code"] != payload.email_code or rec["phone_code"] != payload.phone_code:
        raise HTTPException(status_code=400, detail="Code(s) incorrect(s)")
    await db.users.update_one({"id": payload.user_id}, {"$set": {"email_verified": True, "phone_verified": True}})
    await db.otp_codes.delete_one({"user_id": payload.user_id})
    user = await db.users.find_one({"id": payload.user_id}, {"_id": 0, "password_hash": 0, "pin_hash": 0})
    from routers.sessions import record_session
    sid = await record_session(payload.user_id, request, kind="otp")
    token = create_access_token(payload.user_id, sid)
    return {"access_token": token, "user": user}


@router.post("/change-verification-contact", dependencies=[Depends(rate_limit("auth:otp", 5, 60))])
async def change_verification_contact(payload: ChangeVerificationContactIn, user: dict = Depends(get_current_user)):
    contact_type = payload.contact_type.strip().lower()
    value = payload.value.strip()
    if contact_type not in {"email", "phone"}:
        raise HTTPException(status_code=400, detail="Type de contact invalide")

    if contact_type == "email":
        value = value.lower()
        from pydantic import TypeAdapter, EmailStr, ValidationError
        try:
            value = str(TypeAdapter(EmailStr).validate_python(value))
        except ValidationError:
            raise HTTPException(status_code=400, detail="Saisissez une adresse email valide")
    else:
        from services.phone import PhoneValidationError, validate_phone
        try:
            value, _ = validate_phone(value, user.get("country"))
        except PhoneValidationError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    existing = await db.users.find_one({contact_type: value, "id": {"$ne": user["id"]}}, {"_id": 0, "id": 1})
    if existing:
        label = "adresse email" if contact_type == "email" else "numéro de téléphone"
        raise HTTPException(status_code=409, detail=f"Ce {label} est déjà utilisé par un autre compte")

    code = gen_otp()
    code_field = "email_code" if contact_type == "email" else "phone_code"
    used_field = "email_used" if contact_type == "email" else "phone_used"
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {contact_type: value, f"{contact_type}_verified": False}},
    )
    await db.otp_codes.update_one(
        {"user_id": user["id"]},
        {"$set": {
            code_field: code,
            used_field: False,
            "expires_at": iso(now_utc() + timedelta(minutes=3)),
            "created_at": iso(now_utc()),
        }, "$setOnInsert": {"user_id": user["id"]}},
        upsert=True,
    )
    if contact_type == "email":
        delivery = await notify_signup_otp(value, None, code, None, user.get("full_name", ""))
        if not delivery["email"]:
            raise HTTPException(status_code=503, detail="Impossible d’envoyer le code email pour le moment. Réessayez plus tard ou contactez le support.")
    else:
        from services.twilio_service import send_sms_otp
        if not await send_sms_otp(value, code):
            raise HTTPException(status_code=503, detail="Impossible d’envoyer le code SMS pour le moment. Réessayez plus tard ou contactez le support.")
    response = {"ok": True, "contact_type": contact_type, "value": value}
    if not IS_PROD:
        response["dev_otp"] = code
    return response


@router.post("/verify-email-otp", dependencies=[Depends(rate_limit("auth:otp:verify-email-otp", 10, 60))])
async def verify_email_otp(payload: ChannelOtpIn, user: dict = Depends(get_current_user)):
    """Vérifie UNIQUEMENT le code OTP email pour l'utilisateur authentifié."""
    from datetime import datetime
    if user.get("email_verified"):
        return {"ok": True, "already_verified": True, "email_verified": True}
    rec = await db.otp_codes.find_one({"user_id": user["id"]})
    if not rec:
        raise HTTPException(status_code=400, detail="Aucun code en attente — demandez l'envoi d'un nouveau code")
    if datetime.fromisoformat(rec["expires_at"]) < now_utc():
        raise HTTPException(status_code=400, detail="Code expiré — demandez un nouvel envoi")
    if rec.get("email_code") != payload.code.strip():
        raise HTTPException(status_code=400, detail="Code email incorrect")
    await db.users.update_one({"id": user["id"]}, {"$set": {"email_verified": True}})
    # Si phone déjà vérifié → on nettoie le record OTP
    if rec.get("phone_used") or user.get("phone_verified"):
        await db.otp_codes.delete_one({"user_id": user["id"]})
    else:
        # Marque email comme consommé sans détruire le code phone
        await db.otp_codes.update_one({"user_id": user["id"]}, {"$set": {"email_used": True}})
    return {"ok": True, "email_verified": True}


@router.post("/verify-phone-otp", dependencies=[Depends(rate_limit("auth:otp:verify-phone-otp", 10, 60))])
async def verify_phone_otp(payload: ChannelOtpIn, user: dict = Depends(get_current_user)):
    """Vérifie UNIQUEMENT le code OTP SMS pour l'utilisateur authentifié."""
    from datetime import datetime
    if user.get("phone_verified"):
        return {"ok": True, "already_verified": True, "phone_verified": True}
    rec = await db.otp_codes.find_one({"user_id": user["id"]})
    if not rec:
        raise HTTPException(status_code=400, detail="Aucun code en attente — demandez l'envoi d'un nouveau code")
    if datetime.fromisoformat(rec["expires_at"]) < now_utc():
        raise HTTPException(status_code=400, detail="Code expiré — demandez un nouvel envoi")
    if rec.get("phone_code") != payload.code.strip():
        raise HTTPException(status_code=400, detail="Code SMS incorrect")
    await db.users.update_one({"id": user["id"]}, {"$set": {"phone_verified": True}})
    if rec.get("email_used") or user.get("email_verified"):
        await db.otp_codes.delete_one({"user_id": user["id"]})
    else:
        await db.otp_codes.update_one({"user_id": user["id"]}, {"$set": {"phone_used": True}})
    return {"ok": True, "phone_verified": True}


@router.post("/resend-email-otp", dependencies=[Depends(rate_limit("auth:otp:resend-email-otp", 10, 60))])
async def resend_email_otp(user: dict = Depends(get_current_user)):
    """Régénère et renvoie UNIQUEMENT le code OTP email."""
    if user.get("email_verified"):
        return {"ok": True, "already_verified": True}
    email_code = gen_otp()
    await db.otp_codes.update_one(
        {"user_id": user["id"]},
        {"$set": {
            "email_code": email_code,
            "email_used": False,
            "expires_at": iso(now_utc() + timedelta(minutes=3)),
            "created_at": iso(now_utc()),
        }, "$setOnInsert": {"user_id": user["id"], "phone_code": gen_otp()}},
        upsert=True,
    )
    logger.info(f"[OTP] resend-email user={user['id']} code=***")
    delivery = await notify_signup_otp(user["email"], None, email_code, None, user.get("full_name", ""))
    if not delivery["email"]:
        raise HTTPException(status_code=503, detail="Impossible d’envoyer le code email pour le moment. Réessayez plus tard ou contactez le support.")
    response = {"ok": True}
    if not IS_PROD:
        response["dev_email_otp"] = email_code
    return response


@router.post("/resend-phone-otp", dependencies=[Depends(rate_limit("auth:otp", 5, 60))])
async def resend_phone_otp(user: dict = Depends(get_current_user)):
    """Régénère et renvoie UNIQUEMENT le code OTP SMS."""
    if user.get("phone_verified"):
        return {"ok": True, "already_verified": True}
    phone_code = gen_otp()
    await db.otp_codes.update_one(
        {"user_id": user["id"]},
        {"$set": {
            "phone_code": phone_code,
            "phone_used": False,
            "expires_at": iso(now_utc() + timedelta(minutes=3)),
            "created_at": iso(now_utc()),
        }, "$setOnInsert": {"user_id": user["id"], "email_code": gen_otp()}},
        upsert=True,
    )
    logger.info(f"[OTP] resend-phone user={user['id']} code=***")
    from services.twilio_service import send_sms_otp
    delivered = bool(user.get("phone")) and await send_sms_otp(user["phone"], phone_code)
    if not delivered:
        raise HTTPException(status_code=503, detail="Impossible d’envoyer le code SMS pour le moment. Réessayez plus tard ou contactez le support.")
    response = {"ok": True}
    if not IS_PROD:
        response["dev_phone_otp"] = phone_code
    return response


@router.post("/mark-verification-popup-shown")
async def mark_verification_popup_shown(user: dict = Depends(get_current_user)):
    """Mémorise que la popup post-1ère-connexion a déjà été présentée à l'utilisateur."""
    if not user.get("verification_popup_shown_at"):
        await db.users.update_one(
            {"id": user["id"]},
            {"$set": {"verification_popup_shown_at": iso(now_utc())}},
        )
    return {"ok": True}
