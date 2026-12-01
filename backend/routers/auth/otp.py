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
from core.config import IS_PROD, TEST_ACCOUNTS_ENABLED
from core.rate_limit import rate_limit
from services.notify import notify_signup_otp, TEST_PHONE_PREFIXES, send_sms, _is_test_email
from services.twilio_service import send_sms_otp, TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM
from services.phoneverify import (
    pv_enabled, pv_channels, pv_send_otp, pv_verify_otp, PVError, CHANNEL_LABELS,
)
from .models import ChangeVerificationContactIn, VerifyOtpIn, ChannelOtpIn


logger = logging.getLogger("sendbid.auth.otp")


def _expose_dev_otp(contact_is_test: bool) -> bool:
    """Dev OTP visible hors prod, ou en prod pour les contacts de test
    uniquement quand TEST_ACCOUNTS_ENABLED (QA multi-appareils)."""
    return (not IS_PROD) or (TEST_ACCOUNTS_ENABLED and contact_is_test)


def _is_test_phone(num: str) -> bool:
    return not num or any(num.startswith(p) for p in TEST_PHONE_PREFIXES)


async def _send_phone_code(phone: str, local_code: str, channel: Optional[str] = None,
                           sms_sender=None) -> dict:
    """Envoie l'OTP téléphone : PhoneVerify d'abord (canal préféré + repli
    automatique entre canaux), puis SMS Twilio en dernier recours.

    Retourne {"channel_used", "expires_in", "pv_request_id"?} — à fusionner
    dans le $set du document otp_codes par l'appelant.
    Lève HTTPException si aucun canal n'a pu délivrer."""
    if _is_test_phone(phone):
        # Numéros de test : jamais d'envoi réel — le code local est stocké
        # et renvoyé en dev_otp hors production.
        return {"channel_used": "sms", "expires_in": 180}
    if pv_enabled():
        try:
            res = await pv_send_otp(phone, channel)
            return {
                "pv_request_id": res["request_id"],
                "channel_used": res.get("channel_used") or "whatsapp",
                "expires_in": int(res.get("expires_in") or 300),
            }
        except PVError as e:
            logger.warning(f"[OTP] PhoneVerify échec status={e.status} → repli SMS")
            if e.status in ("rate_limited", "resend_cooldown"):
                raise HTTPException(
                    status_code=429,
                    detail=f"{e.detail} Réessayez dans {e.retry_after}s." if e.retry_after else e.detail,
                    headers={"Retry-After": str(e.retry_after or 60)},
                )
            if e.status == "invalid_phone":
                raise HTTPException(status_code=422, detail="Numéro de téléphone invalide")
    send = sms_sender or send_sms_otp
    if await send(phone, local_code):
        return {"channel_used": "sms", "expires_in": 180}
    raise HTTPException(
        status_code=503,
        detail="Le service de vérification est momentanément indisponible. "
               "Réessayez plus tard ou choisissez un autre canal de réception.",
    )


async def _check_phone_code(rec: dict, code: str) -> None:
    """Vérifie le code téléphone : via PhoneVerify si un pv_request_id est
    stocké, sinon comparaison locale (code généré par nous)."""
    if rec.get("pv_request_id"):
        try:
            res = await pv_verify_otp(rec["pv_request_id"], code.strip())
        except PVError:
            raise HTTPException(status_code=503, detail="Service de vérification indisponible — réessayez")
        st = res.get("status")
        if st == "verified":
            return
        if st == "invalid_code":
            rem = res.get("attempts_remaining")
            raise HTTPException(
                status_code=400,
                detail=f"Code incorrect — {rem} essai(s) restant(s)" if rem is not None else "Code incorrect",
            )
        raise HTTPException(status_code=400, detail="Code expiré — demandez un nouvel envoi")
    if rec.get("phone_code") != code.strip():
        raise HTTPException(status_code=400, detail="Code SMS incorrect")


@router.get("/otp-channels")
async def otp_channels():
    """Canaux de réception OTP actuellement disponibles.
    Public — utilisé au signup (avant auth) et par la popup de vérification
    pour proposer un autre canal quand l'un est indisponible."""
    channels = []
    if pv_enabled():
        for c in await pv_channels():
            name = c.get("name")
            channels.append({
                "name": name,
                "label": CHANNEL_LABELS.get(name, name),
                "available": bool(c.get("enabled") and c.get("healthy")),
            })
    channels.append({
        "name": "sms", "label": "SMS",
        "available": bool(TWILIO_SID and TWILIO_TOKEN and TWILIO_FROM),
    })
    return {"channels": channels}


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
    user = await db.users.find_one({"id": user_id}) if user_id else None
    if not user:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")
    email_code = gen_otp()
    phone_code = gen_otp()
    # Téléphone : PhoneVerify (Telegram/WhatsApp/Signal + repli auto), SMS en secours
    phone_delivery = await _send_phone_code(user.get("phone"), phone_code, body.get("channel"))
    otp_set = {
        "email_code": email_code, "phone_code": phone_code,
        "email_used": False, "phone_used": False,
        "expires_at": iso(now_utc() + timedelta(seconds=phone_delivery["expires_in"])),
        "created_at": iso(now_utc()),
        "phone_channel": phone_delivery["channel_used"],
        "pv_request_id": phone_delivery.get("pv_request_id"),
    }
    await db.otp_codes.update_one({"user_id": user_id}, {"$set": otp_set}, upsert=True)
    logger.info(f"[OTP] resend user={user_id} via {phone_delivery['channel_used']}")
    # Email — le canal téléphone est déjà traité au-dessus
    delivery = await notify_signup_otp(user["email"], None, email_code, None, user.get("full_name", ""))
    if not delivery["email"]:
        raise HTTPException(status_code=503, detail="L’envoi du code email a échoué. Réessayez plus tard ou contactez le support.")
    response = {"ok": True, "phone_channel": phone_delivery["channel_used"]}
    if _expose_dev_otp(_is_test_email(user.get("email", ""))):
        response["dev_email_otp"] = email_code
    if _expose_dev_otp(_is_test_phone(user.get("phone", ""))) and not phone_delivery.get("pv_request_id"):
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
    if rec["email_code"] != payload.email_code:
        raise HTTPException(status_code=400, detail="Code(s) incorrect(s)")
    await _check_phone_code(rec, payload.phone_code)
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

    # Envoi AVANT la bascule du contact : si la délivrance échoue, l'ancienne
    # coordonnée (vérifiée) reste active au lieu d'une nouvelle jamais vérifiée.
    otp_set = {}
    if contact_type == "phone":
        delivery_info = await _send_phone_code(value, code, payload.channel)
        otp_set["pv_request_id"] = delivery_info.get("pv_request_id")
        otp_set["phone_channel"] = delivery_info["channel_used"]
        expires_in = delivery_info["expires_in"]
    else:
        delivery = await notify_signup_otp(value, None, code, None, user.get("full_name", ""))
        if not delivery["email"]:
            raise HTTPException(status_code=503, detail="Impossible d’envoyer le code email pour le moment. Réessayez plus tard ou contactez le support.")
        expires_in = 180

    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {contact_type: value, f"{contact_type}_verified": False}},
    )
    otp_set.update({
        code_field: code,
        used_field: False,
        "expires_at": iso(now_utc() + timedelta(seconds=expires_in)),
        "created_at": iso(now_utc()),
    })
    await db.otp_codes.update_one(
        {"user_id": user["id"]},
        {"$set": otp_set, "$setOnInsert": {"user_id": user["id"]}},
        upsert=True,
    )
    response = {"ok": True, "contact_type": contact_type, "value": value}
    if contact_type == "phone":
        response["phone_channel"] = otp_set["phone_channel"]
    if not IS_PROD and not otp_set.get("pv_request_id"):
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
    rec = await db.otp_codes.find_one({"user_id": user["id"]})
    pending_phone = (rec or {}).get("pending_phone")
    if user.get("phone_verified") and not pending_phone:
        return {"ok": True, "already_verified": True, "phone_verified": True}
    if not rec:
        raise HTTPException(status_code=400, detail="Aucun code en attente — demandez l'envoi d'un nouveau code")
    if datetime.fromisoformat(rec["expires_at"]) < now_utc():
        raise HTTPException(status_code=400, detail="Code expiré — demandez un nouvel envoi")
    await _check_phone_code(rec, payload.code)
    if pending_phone:
        # Changement de numéro : la bascule n'a lieu qu'ici, après vérification.
        # Re-contrôle d'unicité au moment de l'application (comme l'email).
        clash = await db.users.find_one({"phone": pending_phone, "id": {"$ne": user["id"]}}, {"_id": 0, "id": 1})
        if clash:
            raise HTTPException(status_code=409, detail="Ce numéro est déjà utilisé par un autre compte")
        patch = {"phone": pending_phone, "phone_verified": True}
        if rec.get("pending_phone_country"):
            patch["phone_country"] = rec["pending_phone_country"]
        await db.users.update_one({"id": user["id"]}, {"$set": patch})
    else:
        await db.users.update_one({"id": user["id"]}, {"$set": {"phone_verified": True}})
    if rec.get("email_used") or user.get("email_verified") or pending_phone:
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
    if _expose_dev_otp(_is_test_email(user.get("email", ""))):
        response["dev_email_otp"] = email_code
    return response


@router.post("/resend-phone-otp", dependencies=[Depends(rate_limit("auth:otp", 5, 60))])
async def resend_phone_otp(body: Optional[dict] = None, user: dict = Depends(get_current_user)):
    """Renvoie UNIQUEMENT le code OTP téléphone.
    Canal préféré optionnel via body.channel (telegram|whatsapp|signal) —
    PhoneVerify gère le repli automatique, SMS en dernier recours."""
    if user.get("phone_verified"):
        return {"ok": True, "already_verified": True}
    phone_code = gen_otp()
    channel = (body or {}).get("channel")
    delivery = await _send_phone_code(user.get("phone"), phone_code, channel)
    await db.otp_codes.update_one(
        {"user_id": user["id"]},
        {"$set": {
            "phone_code": phone_code,
            "phone_used": False,
            "expires_at": iso(now_utc() + timedelta(seconds=delivery["expires_in"])),
            "created_at": iso(now_utc()),
            "phone_channel": delivery["channel_used"],
            "pv_request_id": delivery.get("pv_request_id"),
        }, "$setOnInsert": {"user_id": user["id"], "email_code": gen_otp()}},
        upsert=True,
    )
    logger.info(f"[OTP] resend-phone user={user['id']} via {delivery['channel_used']}")
    response = {"ok": True, "phone_channel": delivery["channel_used"]}
    if _expose_dev_otp(_is_test_phone(user.get("phone", ""))) and not delivery.get("pv_request_id"):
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
