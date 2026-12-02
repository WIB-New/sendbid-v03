"""Auth submodule (split from auth.py)."""
import asyncio
import logging
import re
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
from services.notify import notify_signup_otp
from services.fx import currency_for_country
from services.phone import PhoneValidationError, validate_phone
from .models import RegisterIn, LoginIn, UpdateMeIn


logger = logging.getLogger("sendbid.auth.core")


@router.post("/register", dependencies=[Depends(rate_limit("auth:register", 10, 60))])
async def register(payload: RegisterIn, request: Request):
    email = payload.email.lower().strip()
    # CGU obligatoires
    if payload.accept_terms is False:
        raise HTTPException(status_code=400, detail="Vous devez accepter les CGU et la politique de confidentialité")
    # Mot de passe validé EN PREMIER — avant le Twilio Lookup payant (~7 s
    # + coût API) : rejeter un mot de passe trop court ne doit rien coûter.
    if len(payload.password) < 8:
        raise HTTPException(status_code=400, detail="Mot de passe trop court (min 8 caractères)")
    # Revalidation serveur — ne jamais faire confiance au front.
    # Normalise le numéro en E.164 et vérifie la cohérence avec le pays.
    try:
        phone, phone_iso = validate_phone(payload.phone, payload.country)
    except PhoneValidationError as e:
        raise HTTPException(status_code=400, detail=str(e))
    country = (payload.country or phone_iso or "").upper()[:2] or None
    # Twilio Lookup — Valide le téléphone, détecte l'opérateur et le risque fraude.
    # Lancé en tâche de fond : le contrôle anti-doublon Mongo s'exécute en parallèle
    # (les deux sont indépendants) — le lookup (~7 s) reste le goulot unique.
    try:
        from services.twilio_service import validate_phone as twilio_validate
        lookup_task = asyncio.create_task(twilio_validate(phone))
    except Exception:
        lookup_task = None
    # Anti-réutilisation : vérifier email et téléphone séparément avec messages explicites
    existing = await db.users.find_one({"$or": [{"email": email}, {"phone": phone}]})
    try:
        lookup = await lookup_task if lookup_task else {}
        if lookup.get("valid") is False:
            raise HTTPException(status_code=400, detail="Numéro de téléphone invalide ou inexistant")
        if lookup.get("fraud_risk") == "high":
            logger.warning(f"[register] high fraud risk phone={phone} line_type={lookup.get('line_type')}")
        carrier_name = lookup.get("carrier_name")
        line_type = lookup.get("line_type")
        country_lookup = lookup.get("country")
    except HTTPException:
        raise
    except Exception as e:
        logger.warning(f"[register] Twilio lookup skipped: {e}")
        carrier_name, line_type, country_lookup = None, None, None
    if existing:
        # Distinguer compte vérifié vs non finalisé
        is_verified = existing.get("email_verified") or existing.get("phone_verified") or existing.get("pin_hash")
        which = "email" if existing.get("email") == email else "téléphone"
        if is_verified:
            # Chaînes statiques (traduites côté bord via services/messages.tr).
            if which == "email":
                raise HTTPException(
                    status_code=400,
                    detail="Cet email est déjà associé à un compte vérifié. "
                           "Connectez-vous ou utilisez 'Mot de passe oublié'.",
                )
            raise HTTPException(
                status_code=400,
                detail="Ce numéro de téléphone est déjà associé à un compte vérifié. "
                       "Connectez-vous ou utilisez 'Mot de passe oublié'.",
            )
        else:
            # Compte non finalisé : autoriser la reprise en supprimant l'ancien
            await db.users.delete_one({"id": existing["id"]})
            await db.wallets.delete_many({"user_id": existing["id"]})
            await db.otp_codes.delete_many({"user_id": existing["id"]})
            logger.info(f"[register] Cleaned up unfinalized account for {which}={email if which == 'email' else phone}")
    user_id = gen_id()
    import random
    profile_id = f"SB{random.randint(100000, 999999)}"
    user = {
        "id": user_id, "profile_id": profile_id, "email": email, "phone": phone,
        "full_name": payload.full_name, "password_hash": hash_password(payload.password),
        "pin_hash": None, "pin_attempts": 0, "pin_locked_until": None,
        "email_verified": False, "phone_verified": False,
        "kyc_tier": 0, "kyc_status": "none",
        "loyalty_level": "Bronze", "loyalty_points": 0,
        "biometric_enabled": False, "biometric_token": None,
        "avatar_url": None, "language": "fr", "theme": "light",
        "country": country or (country_lookup or "").upper()[:2] or None,
        "phone_country": phone_iso or None,
        "city": payload.city or None,
        "carrier_name": carrier_name,
        "phone_line_type": line_type,
        "terms_accepted_at": iso(now_utc()) if payload.accept_terms else None,
        "us_person": bool(payload.us_person),
        "notif_prefs": {"push": True, "email": True, "sms": False},
        "created_at": iso(now_utc()),
    }
    await db.users.insert_one(user)
    # Devise du portefeuille = devise du pays de résidence (corridors), fallback EUR
    wallet_currency = await currency_for_country(country)
    await db.wallets.insert_one({"id": gen_id(), "user_id": user_id, "balance": 0.0, "currency": wallet_currency, "is_primary": True, "created_at": iso(now_utc())})

    # Code de parrainage optionnel (champ signup "Code de parrainage") —
    # format partagé : "SB-{profile_id}" (profile_id ressemble à "SB123456").
    # Un code invalide ou le sien propre ne bloque JAMAIS l'inscription.
    try:
        rc = (payload.referral_code or "").strip().upper()
        if rc:
            pid = rc[3:] if rc.startswith("SB-") else rc
            referrer = await db.users.find_one({"profile_id": pid, "id": {"$ne": user_id}})
            if referrer:
                await db.referrals.insert_one({
                    "id": gen_id(), "referrer_id": referrer["id"], "referred_id": user_id,
                    "referred_name": payload.full_name, "code": rc, "created_at": iso(now_utc()),
                })
                logger.info(f"[register] referral applied: {referrer['id']} -> {user_id}")
            else:
                logger.warning(f"[register] unknown referral_code={rc} ignored")
    except Exception as e:
        logger.warning(f"[register] referral_code processing failed: {e}")

    email_code = gen_otp()
    phone_code = gen_otp()
    # Téléphone : PhoneVerify (Telegram/WhatsApp/Signal + repli auto), SMS en
    # secours. Non bloquant — l'utilisateur peut relancer via /resend-otp.
    # Envois téléphone + email en parallèle (chacun ~7-10 s) : l'inscription
    # attend le plus lent des deux au lieu de leur somme (~22 s → ~12 s).
    from .otp import _send_phone_code
    email_task = asyncio.create_task(
        notify_signup_otp(email, None, email_code, None, payload.full_name))
    phone_sent = True
    try:
        phone_delivery = await _send_phone_code(phone, phone_code)
    except HTTPException as e:
        logger.warning(f"[OTP] register phone send failed: {e.detail}")
        # Honnêteté : aucun canal n'a délivré — ne JAMAIS prétendre "sms".
        # Le front affiche l'échec et invite à renvoyer au lieu de laisser
        # l'utilisateur attendre un SMS qui n'arrivera jamais.
        phone_delivery = {"channel_used": None, "expires_in": 180}
        phone_sent = False
    await db.otp_codes.insert_one({
        "user_id": user_id, "email_code": email_code, "phone_code": phone_code,
        "expires_at": iso(now_utc() + timedelta(seconds=phone_delivery["expires_in"])),
        "created_at": iso(now_utc()),
        "phone_channel": phone_delivery["channel_used"],
        "pv_request_id": phone_delivery.get("pv_request_id"),
    })
    logger.info(f"[OTP] user={user_id} codes envoyés — tél via {phone_delivery['channel_used']}")
    # Email via SendGrid/SMTP (lancé en parallèle de l'envoi téléphone ci-dessus)
    try:
        delivery_email = await email_task
    except Exception as e:
        logger.error(f"[register] email notify failed: {e}")
        delivery_email = {"email": False, "sms": False}
    delivery = {"email": delivery_email["email"], "sms": phone_sent, "phone_channel": phone_delivery["channel_used"]}
    # v14 : session d'inscription — le token auto-login devient révocable
    # depuis "Sessions actives" comme les autres appareils.
    from routers.sessions import record_session
    sid = await record_session(user_id, request, kind="register")
    response = {
        "user_id": user_id,
        "message": "Compte créé. Vérifiez email et téléphone.",
        "delivery": delivery,
        # Auto-login : l'utilisateur reçoit immédiatement un JWT pour qu'il puisse
        # créer son PIN sans étape OTP préalable (B1 — voir signup.tsx).
        "token": create_access_token(user_id, sid),
        "user": {
            "id": user_id, "profile_id": profile_id, "email": email, "phone": phone,
            "full_name": payload.full_name, "kyc_tier": 0, "kyc_status": "none",
            "loyalty_level": "Bronze", "loyalty_points": 0, "language": "fr",
            "email_verified": False, "phone_verified": False,
            "biometric_enabled": False, "avatar_url": None,
            # v10 — Exposé explicitement pour que la PIN-gate du _layout root soit déclenchée
            # IMMÉDIATEMENT après setSession (sinon `user.has_pin` est undefined côté front
            # et la logique permissive `!user.has_pin` pourrait laisser passer).
            "has_pin": False,
        },
    }
    # Dev OTP exposés hors prod, ou en prod pour les contacts de TEST
    # uniquement quand TEST_ACCOUNTS_ENABLED — jamais pour un vrai contact.
    from services.notify import _is_test_email, _is_test_phone
    expose_email = not IS_PROD or (TEST_ACCOUNTS_ENABLED and _is_test_email(email))
    expose_phone = not IS_PROD or (TEST_ACCOUNTS_ENABLED and _is_test_phone(phone))
    if expose_email:
        response["dev_email_otp"] = email_code
        # Avec PhoneVerify, le code est généré par le service — inconnu ici.
    if expose_phone and not phone_delivery.get("pv_request_id"):
        response["dev_phone_otp"] = phone_code
    return response


@router.post("/login", dependencies=[Depends(rate_limit("auth:login", 10, 60))])
async def login(payload: LoginIn, request: Request):
    raw = payload.identifier.strip()
    ident = raw.lower()
    # v14 : identifiant tolérant — email, téléphone (format local 6XXXXXXXX,
    # international +237… ou 00237…) ou ID profil (@SBxxxxxx avec ou sans @).
    digits = re.sub(r"\D", "", raw)
    phone_in = {raw}
    if digits:
        phone_in.update({digits, "+" + digits})
        if digits.startswith("00"):
            phone_in.add("+" + digits[2:])
    user = await db.users.find_one({"$or": [
        {"email": ident},
        {"phone": {"$in": list(phone_in)}},
        {"profile_id": raw.lstrip("@").upper()},
    ]})
    # Fallback : numéro saisi au format national (sans indicatif) — suffixe du
    # téléphone stocké en E.164. Refusé si plusieurs comptes matchent (ambigu).
    if not user and 6 <= len(digits) <= 10:
        suffixes = {digits, digits.lstrip("0")} - {""}
        pattern = "(" + "|".join(re.escape(s) for s in suffixes) + ")$"
        matches = await db.users.find(
            {"phone": {"$regex": pattern}},
            {"_id": 0},
        ).to_list(3)
        if len(matches) == 1:
            user = matches[0]
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Identifiants invalides")
    # v6 : persiste une session pour la page Sessions actives — le `sid` est
    # embarqué dans le JWT pour permettre la révocation réelle par appareil.
    from routers.sessions import record_session
    sid = await record_session(user["id"], request, kind="password")
    token = create_access_token(user["id"], sid)
    # v7 : track first login pour déclencher la popup de vérification 30s après
    if not user.get("first_login_at"):
        await db.users.update_one(
            {"id": user["id"]},
            {"$set": {"first_login_at": iso(now_utc())}},
        )
        user["first_login_at"] = iso(now_utc())
    # v9 : expose has_pin sur la réponse de login (utile pour la PIN-gate post-mot-de-passe)
    user_resp = clean_doc(dict(user))
    user_resp["has_pin"] = bool(user.get("pin_hash"))
    return {"access_token": token, "user": user_resp}


@router.get("/me")
async def me(user: dict = Depends(get_current_user)):
    from services.wallets import primary_wallet, list_wallets
    wallet = await primary_wallet(user["id"])
    if wallet is not None:
        try:
            wallet["wallets"] = await list_wallets(user["id"])
        except Exception:
            wallet["wallets"] = [wallet]
    # Spec v7 : exposer has_pin (booléen dérivé du hash) sans leaker le hash lui-même.
    # NB: get_current_user strip déjà pin_hash de `user` → on requête séparément.
    pin_doc = await db.users.find_one({"id": user["id"]}, {"_id": 0, "pin_hash": 1})
    user_clean = clean_doc(dict(user))
    user_clean["has_pin"] = bool(pin_doc and pin_doc.get("pin_hash"))
    return {"user": user_clean, "wallet": wallet}


SENSITIVE_PROFILE_FIELDS = {"full_name", "phone", "address", "city", "country"}


@router.put("/me")
async def update_me(payload: UpdateMeIn, user: dict = Depends(get_current_user)):
    """v6 — Personal info update. Used by the /personal-info page.

    Sécurité : tout changement de champ d'identité exige un code OTP
    (obtenu via POST /auth/request-profile-otp, envoyé par email/SMS sur
    les coordonnées actuelles). Les préférences (langue, thème, devise
    secondaire, notifications) restent modifiables sans OTP."""
    patch = {k: v for k, v in payload.model_dump(exclude_none=True).items() if k != "otp"}
    if not patch:
        raise HTTPException(status_code=400, detail="Aucune modification fournie")
    if SENSITIVE_PROFILE_FIELDS & set(patch):
        code = (payload.otp or "").strip()
        rec = await db.otp_codes.find_one({"user_id": user["id"]})
        if not code:
            raise HTTPException(status_code=400, detail="Un code de vérification est requis — demandez-en un nouveau.")
        if not rec or rec.get("profile_code") != code:
            raise HTTPException(status_code=400, detail="Code de vérification incorrect")
        exp = rec.get("profile_expires_at")
        if not exp or datetime.fromisoformat(exp) < now_utc():
            raise HTTPException(status_code=400, detail="Code expiré — renvoyez un nouveau code")
        # OTP à usage unique : invalidé dès consommation.
        await db.otp_codes.update_one(
            {"user_id": user["id"]},
            {"$unset": {"profile_code": "", "profile_expires_at": ""}},
        )
    patch["updated_at"] = iso(now_utc())
    if "country" in patch and patch["country"]:
        patch["country"] = patch["country"].strip().upper()[:2]
    if "secondary_currency" in patch and patch["secondary_currency"]:
        ccy = str(patch["secondary_currency"]).strip().upper()
        if len(ccy) != 3 or not ccy.isalpha():
            raise HTTPException(status_code=400, detail="Code devise invalide")
        patch["secondary_currency"] = ccy
    await db.users.update_one({"id": user["id"]}, {"$set": patch})
    # Propagation AGENT : la zone (ville/pays) du profil agent pilote
    # l'éligibilité aux enchères — sans sync, un agent qui déménage
    # continuerait à recevoir les offres de son ancienne zone.
    if user.get("role") == "agent" and (patch.get("city") or patch.get("country")):
        agent_patch = {k: patch[k] for k in ("city", "country") if patch.get(k)}
        agent_patch["updated_at"] = patch["updated_at"]
        agent_id = user.get("agent_id")
        q = {"id": agent_id} if agent_id else {"user_id": user["id"]}
        await db.agents.update_one(q, {"$set": agent_patch})
    fresh = await db.users.find_one({"id": user["id"]}, {"_id": 0, "password_hash": 0, "pin_hash": 0})
    resp = {"ok": True, "user": clean_doc(fresh)}
    # Logique métier : le pays de résidence ne détermine JAMAIS la devise du
    # solde. Si le nouveau pays implique une autre devise que celle du wallet
    # existant, on le signale au frontend pour informer l'utilisateur —
    # sans toucher au solde (conversion = action explicite séparée).
    if patch.get("country"):
        from services.wallets import primary_wallet
        wallet = await primary_wallet(user["id"], {"_id": 0, "currency": 1})
        try:
            country_ccy = await currency_for_country(patch["country"])
        except Exception:
            country_ccy = None
        if wallet and country_ccy and wallet.get("currency") != country_ccy:
            resp["wallet_notice"] = {
                "wallet_currency": wallet.get("currency"),
                "country_currency": country_ccy,
            }
    return resp


class BeneficiaryPrefillIn(BaseModel):
    phone: str
    country: Optional[str] = None


@router.post("/beneficiary-prefill", dependencies=[Depends(rate_limit("auth:prefill", 10, 60))])
async def beneficiary_prefill(payload: BeneficiaryPrefillIn):
    """Pré-remplissage d'inscription pour un bénéficiaire sans compte.

    Si une fiche bénéficiaire existe avec ce numéro (match normalisé E.164 /
    suffixe), on renvoie uniquement les champs d'identité/adresse — jamais
    l'identité de l'expéditeur ni de détails financiers. Rate-limité contre
    l'énumération.
    """
    from services.phone import phone_match_digits, phones_match
    digits = phone_match_digits(payload.phone)
    if len(digits) < 8:
        return {"found": False}
    tail = digits[-9:] if len(digits) >= 9 else digits
    import re as _re
    candidates = await db.beneficiaries.find(
        {"$or": [
            {"phone_digits": {"$regex": _re.escape(tail) + "$"}},
            {"phone": {"$regex": _re.escape(tail) + "$"}},
        ]},
        {"_id": 0, "full_name": 1, "first_name": 1, "last_name": 1,
         "city": 1, "country": 1, "phone": 1, "phone_digits": 1},
    ).to_list(10)
    for b in candidates:
        if phones_match(b.get("phone") or b.get("phone_digits"), payload.phone):
            return {
                "found": True,
                "first_name": b.get("first_name"),
                "last_name": b.get("last_name"),
                "full_name": b.get("full_name"),
                "city": b.get("city"),
                "country": b.get("country"),
            }
    return {"found": False}


# ─────────────────────────────────────────────────────────────────────────────
# SSO / social login — scaffold honnête.
# Endpoints prêts mais renvoient 503 tant que les identifiants OAuth ne sont
# pas configurés dans les variables d'environnement (pas de faux bouton actif).
# ─────────────────────────────────────────────────────────────────────────────
@router.get("/oauth/status")
async def oauth_status():
    import os
    return {
        "google": bool(os.getenv("GOOGLE_CLIENT_ID")),
        "apple": bool(os.getenv("APPLE_CLIENT_ID")),
    }


@router.post("/oauth/{provider}")
async def oauth_login(provider: str, body: dict):
    import os
    if provider not in {"google", "apple"}:
        raise HTTPException(400, "Provider inconnu")
    env_key = "GOOGLE_CLIENT_ID" if provider == "google" else "APPLE_CLIENT_ID"
    if not os.getenv(env_key):
        raise HTTPException(503, f"Connexion {provider.capitalize()} non configurée côté serveur")
    # Vérification du id_token côté provider — implémentée quand les clés sont posées.
    raise HTTPException(501, "SSO en cours d'intégration — utilisez email + PIN pour l'instant")
