"""Agent operations module."""
import asyncio
import logging
from datetime import datetime, timedelta
from typing import Optional

from core.rate_limit import rate_limit
from fastapi import Depends, HTTPException
from pydantic import BaseModel

from core.db import db, now_utc, iso, clean_doc
from core.deps import get_current_user
from core.security import gen_id, hash_password
from routers.notifications import create_notification

from . import router
from .models import AgentSignupIn, BidIn, CompleteIn, effective_agent_type, require_agent_operator


@router.post("/signup", dependencies=[Depends(rate_limit("agent:core:signup", 10, 60))])
async def agent_signup(payload: AgentSignupIn):
    email = payload.email.lower().strip()
    phone = payload.phone.strip()
    kind = effective_agent_type(payload.model_dump())
    if kind not in {"own", "partner", "super_agent", "mobile"}:
        raise HTTPException(status_code=400, detail="Type de profil agent invalide.")
    if not payload.full_name.strip() or not payload.city.strip() or len(payload.country.strip()) != 2:
        raise HTTPException(status_code=400, detail="Nom, ville et pays valides sont obligatoires.")
    if not phone.startswith("+") or not phone[1:].isdigit() or not 8 <= len(phone[1:]) <= 15:
        raise HTTPException(status_code=400, detail="Saisissez un numéro de téléphone international valide.")
    if kind == "mobile":
        parent = await db.agents.find_one({"id": payload.parent_agent_id}) if payload.parent_agent_id else None
        if not parent or parent.get("agent_type") not in {"super_agent", "agency"} or parent.get("status") != "approved" or parent.get("country") != payload.country.strip().upper():
            raise HTTPException(status_code=400, detail="Sélectionnez une agence ou un Super-Agent validé dans votre pays.")
    elif payload.parent_agent_id:
        raise HTTPException(status_code=400, detail="Ce profil ne peut pas être rattaché à un agent parent.")
    if kind in {"partner", "super_agent"} and not (payload.legal_name or "").strip():
        raise HTTPException(status_code=400, detail="Le nom de la société est obligatoire pour ce profil.")
    if len(payload.password) < 8:
        raise HTTPException(status_code=400, detail="Mot de passe trop court (min 8 caractères)")
    if await db.users.find_one({"$or": [{"email": email}, {"phone": phone}]}):
        raise HTTPException(status_code=400, detail="Email ou téléphone déjà utilisé")
    user_id = gen_id()
    agent_id = gen_id()
    import random
    profile_id = f"PB{random.randint(100000, 999999)}"
    user = {
        "id": user_id, "profile_id": profile_id, "email": email, "phone": phone,
        "full_name": payload.full_name, "password_hash": hash_password(payload.password),
        "pin_hash": None, "pin_attempts": 0, "pin_locked_until": None,
        "email_verified": True, "phone_verified": True,
        "kyc_tier": 0, "kyc_status": "pending",
        "loyalty_level": "Bronze", "loyalty_points": 0,
        "biometric_enabled": False, "biometric_token": None,
        "avatar_url": None, "language": "fr", "theme": "light",
        "notif_prefs": {"push": True, "email": True, "sms": True},
        "role": "agent", "agent_id": agent_id,
        "created_at": iso(now_utc()),
    }
    await db.users.insert_one(user)
    await db.agents.insert_one({
        "id": agent_id, "user_id": user_id, "full_name": payload.full_name,
        "city": payload.city.strip(), "country": payload.country.strip().upper(),
        "available": False, "kyc_tier": 0, "rating": 0.0, "rating_count": 0,
        "total_transfers": 0, "total_earnings_eur": 0.0,
        "status": "pending_verification",
        # v6 — Hiérarchie & personne morale
        "agent_type": kind,
        "parent_agent_id": payload.parent_agent_id,
        "legal_name": payload.legal_name,
        "registration_number": payload.registration_number,
        "float_currency": payload.float_currency or "XOF",
        "created_at": iso(now_utc()),
    })
    # v6 — Cr\u00e9ation auto du float \u00e0 0
    await db.agent_floats.insert_one({
        "id": gen_id(), "agent_id": agent_id,
        "currency": payload.float_currency or "XOF",
        "balance": 0.0, "declared_at": None,
        "created_at": iso(now_utc()), "updated_at": iso(now_utc()),
    })
    # Wallet personnel de l'agent en devise LOCALE (commissions créditées
    # dans sa devise — converties depuis l'EUR des frais au moment du gain)
    await db.wallets.insert_one({
        "id": gen_id(), "user_id": user_id, "balance": 0.0,
        "currency": payload.float_currency or "XOF",
        # Premier wallet de cet agent = principal (toutes les opérations
        # financières s'y appliquent ; les devises additionnelles se créent
        # par conversion interne).
        "is_primary": True, "created_at": iso(now_utc())
    })
    return {"ok": True, "user_id": user_id, "agent_id": agent_id, "profile_id": profile_id, "role": "agent"}


@router.get("/super-agents/public")
async def list_super_agents_public(country: Optional[str] = None):
    """Endpoint PUBLIC — liste minimaliste des Super-Agents validés.
    Utilisé par l'écran d'inscription Paybid pour permettre à un sub-agent
    de se rattacher à son Super-Agent parent. Pas d'authentification requise.
    Filtrable par pays ISO2 (optionnel).
    """
    q: dict = {"agent_type": "super_agent", "status": "approved"}
    if country:
        q["country"] = country.upper()
    cursor = db.agents.find(
        q,
        {"_id": 0, "id": 1, "legal_name": 1, "full_name": 1, "city": 1, "country": 1, "profile_id": 1},
    ).limit(200)
    items = await cursor.to_list(200)
    # Étiquette d'affichage = legal_name si dispo, sinon full_name + ville/pays
    return [
        {
            "id": a["id"],
            "label": a.get("legal_name") or a.get("full_name") or "—",
            "city": a.get("city"),
            "country": a.get("country"),
            "profile_id": a.get("profile_id"),
        }
        for a in items
    ]


# Champs que l'agent ne doit JAMAIS voir : les frais fixés par l'expéditeur
# (plafond de l'enchère descendante). S'ils fuyaient dans la réponse API,
# n'importe quel agent lisant le réseau enchérirait juste en dessous du
# plafond au lieu de proposer son vrai meilleur taux.
AGENT_HIDDEN_FIELDS = {"fee_percent", "fee_amount", "total_amount", "auction_invited_agent_ids",
    # Code de retrait / QR du client : s'ils fuyaient dans la réponse agent,
    # l'agent pourrait lire le code secret au lieu que le bénéficiaire le
    # présente — toute l'étape verify-code serait inutile.
    "withdrawal_code", "qr_token"}


def public_transfer_for_agent(t: dict) -> dict:
    """Copie du transfert expurgée des frais expéditeur — pour toute réponse
    destinée à un agent (liste d'enchères, transferts assignés, dashboard…)."""
    return {k: v for k, v in t.items() if k not in AGENT_HIDDEN_FIELDS}


# Famille de rôles applicatifs PAYBID — la gate frontend (_layout isAgent)
# accepte la même liste. Sans ça, les comptes super_agent / agent_admin
# (responsables d'agence créés via POST /agent/agencies ou les panels)
# se connectaient puis prenaient 403 sur TOUT l'écran.
AGENT_APP_ROLES = {"agent", "super_agent", "agent_admin", "mobile_agent",
                   "cashier", "guichet", "responsible", "controller"}


async def _require_agent(user: dict) -> dict:
    if user.get("role") not in AGENT_APP_ROLES and not user.get("agent_type"):
        raise HTTPException(status_code=403, detail="Réservé aux agents PAYBID")
    agent_id = user.get("agent_id")
    if not agent_id:
        raise HTTPException(status_code=409, detail="Profil agent introuvable")
    agent = await db.agents.find_one({"id": agent_id}, {"_id": 0})
    if not agent:
        raise HTTPException(status_code=404, detail="Profil agent introuvable")
    agent["agent_type"] = effective_agent_type(agent)
    return agent


@router.get("/me")
async def agent_me(user: dict = Depends(get_current_user)):
    agent = await _require_agent(user)
    from services.wallets import primary_wallet
    wallet = await primary_wallet(user["id"])
    return {"user": clean_doc(user), "agent": agent, "wallet": wallet}


@router.post("/availability")
async def set_availability(payload: dict, user: dict = Depends(get_current_user)):
    agent = await _require_agent(user)
    require_agent_operator(agent)
    if agent.get("status") in {"pending_verification", "rejected", "suspended"}:
        raise HTTPException(status_code=403, detail="Votre compte doit être validé et actif pour modifier votre disponibilité.")
    avail = payload.get("available")
    if not isinstance(avail, bool):
        raise HTTPException(status_code=400, detail="La disponibilité doit être activée ou désactivée.")
    await db.agents.update_one({"id": agent["id"]}, {"$set": {"available": avail}})
    return {"ok": True, "available": avail}


@router.get("/dashboard")
async def dashboard(user: dict = Depends(get_current_user)):
    agent = await _require_agent(user)
    today_start = now_utc().replace(hour=0, minute=0, second=0, microsecond=0)
    week_start = today_start - timedelta(days=7)

    # Active assigned transfers
    active = await db.transfers.find(
        {"agent_id": agent["id"], "status": {"$in": ["AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP"]}},
        {"_id": 0},
    ).sort("created_at", -1).to_list(20)

    # Today completed
    today_done = await db.transfers.count_documents({
        "agent_id": agent["id"], "status": "COMPLETED",
        "completed_at": {"$gte": iso(today_start)},
    })
    week_done = await db.transfers.count_documents({
        "agent_id": agent["id"], "status": "COMPLETED",
        "completed_at": {"$gte": iso(week_start)},
    })

    # Pending auctions in agent's city (BIDDING transfers)
    pending = await db.transfers.find(
        {"status": "BIDDING"}, {"_id": 0}
    ).sort("created_at", -1).to_list(20)
    same_city_pending = [t for t in pending if (t.get("destination_city") or t.get("beneficiary", {}).get("city") or "").lower() == (agent.get("city") or "").lower()]

    # Earnings: sum of fees on completed transfers
    completed = await db.transfers.find(
        {"agent_id": agent["id"], "status": "COMPLETED"},
        {"_id": 0, "selected_bid": 1, "send_amount": 1, "completed_at": 1},
    ).to_list(500)
    total_earnings = round(sum(
        (t.get("selected_bid", {}).get("bid_fee_percent", 0) / 100.0) * (t.get("send_amount", 0))
        for t in completed
    ), 2)
    week_earnings = round(sum(
        (t.get("selected_bid", {}).get("bid_fee_percent", 0) / 100.0) * (t.get("send_amount", 0))
        for t in completed if (t.get("completed_at") or "") >= iso(week_start)
    ), 2)

    return {
        "agent": agent,
        "stats": {
            "today_completed": today_done,
            "week_completed": week_done,
            "active_count": len(active),
            "pending_auctions": len(pending),
            "same_city_auctions": len(same_city_pending),
            "rating": agent.get("rating", 0),
            "total_transfers": agent.get("transfers_count", 0),
            "total_earnings_eur": total_earnings,
            "week_earnings_eur": week_earnings,
        },
        "active_transfers": [public_transfer_for_agent(t) for t in active[:5]],
        "auctions_preview": [public_transfer_for_agent(t) for t in (same_city_pending[:5] if same_city_pending else pending[:3])],
    }




@router.post("/request-validation", dependencies=[Depends(rate_limit("agent:request-validation", 3, 300))])
async def request_validation(user: dict = Depends(get_current_user)):
    """L'agent demande la validation de son compte (KYC niveau 3).

    Sans ce endpoint, un agent « Enchère indisponible » n'avait AUCUNE action
    possible dans l'app — il devait deviner qu'un admin devait intervenir.
    Ici : les admins/managers sont notifiés, l'agent reçoit un accusé, et la
    demande est tracée. Idempotent : une seule demande ouverte à la fois."""
    agent = await _require_agent(user)
    if agent.get("status") == "approved" and (agent.get("kyc_tier") or 0) >= 3:
        return {"ok": True, "already_approved": True}
    if agent.get("status") == "suspended":
        raise HTTPException(status_code=403, detail="Compte suspendu — contactez le support, la validation automatique est impossible.")
    if agent.get("status") == "rejected":
        raise HTTPException(status_code=403, detail="Candidature refusée — contactez le support pour régulariser votre dossier.")

    existing = await db.agent_validation_requests.find_one({"agent_id": agent["id"], "status": "pending"}, {"_id": 0, "id": 1})
    if existing:
        return {"ok": True, "already_requested": True}

    await db.agent_validation_requests.insert_one({
        "id": gen_id(), "agent_id": agent["id"], "user_id": user["id"],
        "agent_name": agent.get("full_name"), "city": agent.get("city"), "country": agent.get("country"),
        "agent_type": agent.get("agent_type"), "status": "pending",
        "created_at": iso(now_utc()),
    })
    # Notifier admins + managers — la demande doit être traitée, pas perdue.
    staff = await db.users.find({"role": {"$in": ["admin", "super_admin", "manager"]}}, {"_id": 0, "id": 1}).to_list(50)
    for s in staff:
        try:
            await create_notification(
                s["id"], "Validation agent demandée",
                f"{agent.get('full_name') or 'Un agent'} ({agent.get('city') or '—'}, {agent.get('country') or '—'}) demande la validation de son compte PAYBID.",
                "admin",
            )
        except Exception:
            pass
    try:
        await create_notification(
            user["id"], "Demande envoyée",
            "Votre demande de validation a été transmise. Vous serez notifié dès que votre compte est activé.",
            "agent",
        )
    except Exception:
        pass
    return {"ok": True, "already_requested": False}
