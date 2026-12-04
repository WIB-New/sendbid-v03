"""Misc: referral, loyalty, scheduled transfers, disputes, documents, support, countries."""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from core.db import db, now_utc, iso, clean_doc
from core.deps import get_current_user
from core.security import gen_id
from core.rate_limit import rate_limit
from routers.notifications import create_notification
from routers.transfers import TransferDraftIn

router = APIRouter(tags=["misc"])


class ScheduleTransferIn(BaseModel):
    draft: TransferDraftIn
    schedule_at: str
    recurrence: Optional[str] = None


class DisputeIn(BaseModel):
    transfer_id: str
    reason: str
    description: str


class ContactIn(BaseModel):
    subject: str
    message: str
    category: str = "general"


@router.get("/referral")
async def get_referral(user: dict = Depends(get_current_user)):
    code = f"SB-{user['profile_id']}"
    invites = await db.referrals.find({"referrer_id": user["id"]}, {"_id": 0}).to_list(100)
    return {"code": code, "share_url": f"https://sendbid.app/i/{code}",
            "invites": invites, "rewards_eur": len(invites) * 5.0}


@router.get("/loyalty")
async def get_loyalty(user: dict = Depends(get_current_user)):
    full = await db.users.find_one({"id": user["id"]}, {"_id": 0})
    levels = [
        {"name": "Bronze", "min_points": 0, "perk": "Frais standards"},
        {"name": "Silver", "min_points": 100, "perk": "-10% sur les frais"},
        {"name": "Gold", "min_points": 500, "perk": "-20% + remises VIP"},
        {"name": "Platinum", "min_points": 2000, "perk": "Frais réduits + assistance prioritaire"},
    ]
    return {"level": full.get("loyalty_level", "Bronze"),
            "points": full.get("loyalty_points", 0), "levels": levels}


@router.get("/scheduled-transfers")
async def list_scheduled(user: dict = Depends(get_current_user)):
    return await db.scheduled_transfers.find({"user_id": user["id"]}, {"_id": 0}).sort("schedule_at", 1).to_list(50)


@router.post("/scheduled-transfers")
async def create_scheduled(payload: ScheduleTransferIn, user: dict = Depends(get_current_user)):
    doc = {
        "id": gen_id(), "user_id": user["id"],
        "draft": payload.draft.model_dump(),
        "schedule_at": payload.schedule_at,
        "recurrence": payload.recurrence or "once",
        "active": True, "created_at": iso(now_utc()),
    }
    await db.scheduled_transfers.insert_one(dict(doc))
    return clean_doc(dict(doc))


@router.delete("/scheduled-transfers/{sid}")
async def delete_scheduled(sid: str, user: dict = Depends(get_current_user)):
    await db.scheduled_transfers.delete_one({"id": sid, "user_id": user["id"]})
    return {"ok": True}


@router.get("/disputes")
async def list_disputes(user: dict = Depends(get_current_user)):
    return await db.disputes.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(50)


@router.post("/disputes")
async def create_dispute(payload: DisputeIn, user: dict = Depends(get_current_user)):
    doc = {"id": gen_id(), "user_id": user["id"], **payload.model_dump(),
           "status": "open", "created_at": iso(now_utc())}
    await db.disputes.insert_one(dict(doc))
    await create_notification(user["id"], "Litige enregistré", "Notre équipe support va vous contacter.")
    return clean_doc(dict(doc))


@router.get("/documents")
async def list_documents(user: dict = Depends(get_current_user)):
    return await db.documents.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(50)


@router.get("/support/faq")
async def support_faq():
    return [
        {"q": "Comment fonctionne l'enchère ?", "a": "Dès la création d'un transfert en espèces, jusqu'à 50 agents sont notifiés en 5 tours de 90 secondes. Vous voyez les offres en direct et pouvez accepter la meilleure ou laisser le système choisir."},
        {"q": "Qu'est-ce que le code de retrait ?", "a": "Un code à 10 chiffres généré côté serveur, à fournir au bénéficiaire. L'agent vérifie ce code + scanne le QR signé pour remettre l'argent."},
        {"q": "Combien de temps mon QR est-il valide ?", "a": "Le code reste valide jusqu'au retrait des fonds (usage unique)."},
        {"q": "Comment recharger Floo Money ?", "a": "Générez un QR de recharge dans le wallet et présentez-le à un agent SENDBID partenaire."},
        {"q": "Combien puis-je envoyer ?", "a": "KYC Tier 0: 200€/mois — Tier 1: 2 000€/mois — Tier 2: 10 000€/mois — Platinum: illimité."},
        {"q": "Frais réels ?", "a": "Modulables 1-5% via le système d'enchères. SENDBID absorbe les frais ≤2% si non acceptés."},
    ]


@router.post("/support/contact")
async def support_contact(payload: ContactIn, user: dict = Depends(get_current_user)):
    doc = {"id": gen_id(), "user_id": user["id"], **payload.model_dump(),
           "status": "open", "created_at": iso(now_utc())}
    await db.support_tickets.insert_one(dict(doc))
    await create_notification(user["id"], "Message reçu", "Notre équipe vous répondra sous 24h.")
    return clean_doc(dict(doc))


# Rate-limit strict : ce endpoint expose le téléphone d'un utilisateur
# à partir de son tag — sans limite, un attaquant pourrait énumérer
# SB000001…SB999999 et récolter les numéros de tous les clients.
@router.get("/users/by-tag/{tag}", dependencies=[Depends(rate_limit("users:by-tag", 30, 60))])
async def user_by_tag(tag: str, user: dict = Depends(get_current_user)):
    """Résout un SBTag/PBTag (profile_id) vers les infos publiques de
    l'utilisateur — utilisé pour pré-remplir le formulaire bénéficiaire
    (scan SBTag) et l'envoi P2P rapide entre clients SENDBID."""
    u = await db.users.find_one({"profile_id": tag.strip().upper()}, {"_id": 0})
    if not u:
        raise HTTPException(status_code=404, detail="Aucun utilisateur SENDBID ne correspond à ce tag")
    return {
        "profile_id": u["profile_id"],
        "full_name": u.get("full_name"),
        "phone": u.get("phone"),
        "country": u.get("country"),
        "city": u.get("city"),
        "email": u.get("email"),
        "address": u.get("address") or u.get("street_address"),
        "postal_code": u.get("postal_code"),
        "avatar_url": u.get("avatar_url"),
    }


# Recherche par email — auto-détection du bénéficiaire (retour boss) : dès que
# l'expéditeur saisit l'email, on vérifie si un compte SENDBID existe. Même
# rate-limit strict que by-tag (anti-énumération).
@router.get("/users/by-email/{email}", dependencies=[Depends(rate_limit("users:by-email", 20, 60))])
async def user_by_email(email: str, user: dict = Depends(get_current_user)):
    u = await db.users.find_one({"email": email.strip().lower()}, {"_id": 0})
    if not u:
        raise HTTPException(status_code=404, detail="Aucun utilisateur SENDBID avec cet email")
    return {
        "profile_id": u.get("profile_id"),
        "full_name": u.get("full_name"),
        "phone": u.get("phone"),
        "country": u.get("country"),
        "city": u.get("city"),
        "email": u.get("email"),
    }


@router.get("/agents/{agent_id}")
async def public_agent_profile(agent_id: str, user: dict = Depends(get_current_user)):
    """Fiche publique d'un agent PAYBID (utilisée pour afficher l'agent assigné).
    Ne retourne que les champs visibles côté client."""
    a = await db.agents.find_one({"id": agent_id}, {"_id": 0})
    if not a:
        raise HTTPException(status_code=404, detail="Agent introuvable")
    return {
        "id": a["id"],
        "full_name": a.get("full_name") or a.get("name") or "Agent SENDBID",
        "country": a.get("country"),
        "city": a.get("city"),
        "rating": a.get("rating", 5.0),
        "transfers_count": a.get("transfers_count", 0),
        "phone": a.get("phone"),
        "avatar_url": a.get("avatar_url"),
        "agency_name": a.get("agency_name"),
        "verified": a.get("verified", a.get("kyc_status") == "approved"),
    }


@router.get("/ratings")
async def my_ratings(user: dict = Depends(get_current_user)):
    """Évaluations données/reçues par l'utilisateur."""
    items = await db.ratings.find(
        {"$or": [{"user_id": user["id"]}, {"author_id": user["id"]}]},
        {"_id": 0},
    ).sort("created_at", -1).to_list(100)
    return items


@router.get("/loyalty/history")
async def loyalty_history(user: dict = Depends(get_current_user)):
    """Historique des points de fidélité (crédits/débits)."""
    items = await db.loyalty_history.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return items


class LimitUpgradeIn(BaseModel):
    requested_tier: Optional[int] = None
    reason: Optional[str] = None


@router.post("/limits/upgrade-request")
async def limit_upgrade_request(payload: LimitUpgradeIn, user: dict = Depends(get_current_user)):
    """Enregistre une demande d'augmentation de plafonds (revue par l'équipe)."""
    existing = await db.limit_upgrade_requests.find_one({"user_id": user["id"], "status": "pending"})
    if existing:
        return {"ok": True, "message": "Une demande est déjà en cours de traitement."}
    doc = {
        "id": gen_id(), "user_id": user["id"],
        "current_tier": user.get("kyc_tier", 1),
        "requested_tier": payload.requested_tier,
        "reason": payload.reason or "",
        "status": "pending", "created_at": iso(now_utc()),
    }
    await db.limit_upgrade_requests.insert_one(dict(doc))
    await create_notification(user["id"], "Demande envoyée", "Votre demande d'augmentation de plafonds est en cours de traitement.")
    return {"ok": True, "message": "Demande envoyée. Notre équipe vous répondra rapidement."}


@router.get("/app-version")
async def app_version(variant: str = "sendbid"):
    """Public endpoint — returns the latest released version for a variant
    (sendbid client app or paybid agent app). Admins can bump the value in the
    `app_config` collection; defaults match the current build.
    """
    variant = variant if variant in ("sendbid", "paybid") else "sendbid"
    cfg = await db.app_config.find_one({"id": f"app_version_{variant}"}, {"_id": 0}) or {}
    return {
        "variant": variant,
        "latest_version": cfg.get("latest_version", "1.0.0"),
        "min_supported_version": cfg.get("min_supported_version", "1.0.0"),
        "update_url": cfg.get("update_url", "https://sendbid.app/download"),
        "notes": cfg.get("notes", ""),
    }


@router.get("/countries")
async def countries():
    """DEPRECATED — kept for backward compatibility.
    Prefer /api/countries/sending (open registration) and /api/corridors (destinations).
    Returns the receiving countries pulled dynamically from the corridors collection.
    """
    rows = await db.corridors.find({"active": True}, {"_id": 0}).sort("country_name", 1).to_list(200)
    out = []
    for c in rows:
        if (c.get("agents_count") or 0) <= 0 and not c.get("bank_partner") and not c.get("momo_partner"):
            continue
        out.append({
            "code": c["country_code"],
            "name": c["country_name"],
            "currency": c["currency"],
            "flag": c.get("flag", ""),
        })
    return out


@router.get("/support/info")
async def support_info(user: dict = Depends(get_current_user)):
    """Coordonnées support publiques — configurées depuis le dashboard admin
    (platform_settings), jamais en dur dans l'app."""
    from services import settings as _settings
    await _settings.refresh()
    return {
        "phone": _settings.get_str("support_phone"),
        "email": _settings.get_str("support_email"),
        "whatsapp": _settings.get_str("support_whatsapp"),
    }


@router.get("/caps")
async def payment_caps(user: dict = Depends(get_current_user)):
    """Plafonds par moyen de paiement (référence EUR) — configurés dans le
    dashboard admin (platform_settings), convertis côté app selon la devise wallet."""
    from services import settings as _settings
    await _settings.refresh()
    g = _settings.get
    return {"caps": [
        {"method": "card", "per_tx_eur": g("cap_card_per_tx_eur"), "daily_eur": g("cap_card_daily_eur")},
        {"method": "paypal", "per_tx_eur": g("cap_paypal_per_tx_eur"), "daily_eur": g("cap_paypal_daily_eur")},
        {"method": "momo", "per_tx_eur": g("cap_momo_per_tx_eur"), "daily_eur": g("cap_momo_daily_eur")},
        {"method": "cash", "per_tx_eur": g("cap_cash_per_tx_eur"), "daily_eur": g("cap_cash_daily_eur")},
    ]}


@router.get("/payments/availability")
async def payments_availability(user: dict = Depends(get_current_user)):
    """Moyens de paiement disponibles pour CE user, filtrés par son pays :
    - paypal → liste admin (platform_settings.paypal_countries) + devises supportées
    - momo   → le pays du user a un opérateur mobile money (corridor.momo_available/partner)
    - card   → canal Stripe actif (platform_settings / payments.packages)
    - cash   → TOUJOURS disponible (règle produit : espèces dans tous les pays)
    """
    from services import settings as _settings
    await _settings.refresh()
    enabled = _settings.get_str("paypal_enabled") == "1"
    countries = {c.strip().upper() for c in _settings.get_str("paypal_countries").split(",") if c.strip()}
    user_cc = (user.get("country") or user.get("country_code") or "").upper()
    from services.wallets import primary_wallet
    wallet_ccy = ((await primary_wallet(user["id"])) or {}).get("currency", "EUR")
    paypal_ok = enabled and (user_cc in countries or wallet_ccy in {"EUR", "USD", "GBP", "CAD", "AUD", "CHF"})

    # momo : le pays du user a-t-il un opérateur mobile money ? On réutilise
    # les flags corridor (même source de vérité que la remise bénéficiaire).
    momo_ok = True
    if user_cc:
        corr = await db.corridors.find_one(
            {"country_code": user_cc}, {"_id": 0, "momo_available": 1, "momo_partner": 1})
        if corr and not (corr.get("momo_available") or corr.get("momo_partner")):
            momo_ok = False

    return {"paypal": paypal_ok, "momo": momo_ok, "card": True, "bank": True, "cash": True}
