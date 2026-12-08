"""Gestion des guichets d'agence — PAYBID.

Règles métier (cahier des charges) :
- Une agence (super_agent = responsable) possède N guichets.
- Chaque guichet est un agent rattaché (parent_agent_id = agence) avec
  son propre compte, sa propre caisse (agent_floats) et ses opérations.
- Un collaborateur se connecte à SON guichet et ne voit que ses données —
  l'isolation est structurelle : tous les endpoints agent filtrent par
  son propre agent_id.
- Seuls le responsable (super_agent) et le contrôleur (agent_type
  "controller") voient tous les guichets en temps réel.

Endpoints :
- GET    /agent/guichets              → liste des guichets + soldes caisse
- POST   /agent/guichets              → créer un guichet + compte collaborateur
- PATCH  /agent/guichets/{id}         → renommer / activer-désactiver
- GET    /agent/guichets/{id}         → détail + caisse + opérations
- POST   /agent/agency/controllers    → créer un compte contrôleur (lecture seule)
- GET    /agent/agency/monitor        → monitoring temps réel de tous les guichets
"""
import random
from typing import Any, Dict, List, Optional

from fastapi import Depends, HTTPException
from pydantic import BaseModel, Field

from core.db import db, now_utc, iso, clean_doc
from core.deps import get_current_user
from core.security import gen_id, hash_password

from . import router
from .agency import _get_agent
from .core import public_transfer_for_agent

MONITOR_TYPES = {"super_agent", "controller", "agency", "partner"}


async def _monitor_agent(user: Dict[str, Any]) -> Dict[str, Any]:
    """Agent autorisé à voir tous les guichets (responsable ou contrôleur)."""
    agent = await _get_agent(user)
    if agent.get("agent_type") not in MONITOR_TYPES:
        raise HTTPException(status_code=403, detail="Réservé au responsable ou contrôleur de l'agence")
    return agent


def _agency_root_id(agent: Dict[str, Any]) -> str:
    """Id de l'agence à monitorer : soi-même si responsable, parent si contrôleur."""
    if agent.get("agent_type") in {"super_agent", "agency", "partner"}:
        return agent["id"]
    return agent.get("parent_agent_id") or agent["id"]


async def _guichet_float(guichet_id: str) -> Dict[str, Any]:
    """Caisse propre du guichet (agent_floats par devise)."""
    floats = await db.agent_floats.find({"agent_id": guichet_id}, {"_id": 0}).to_list(20)
    if not floats:
        return {"balance": 0.0, "currency": "XOF"}
    return {
        "balance": sum(float(f.get("balance") or 0) for f in floats),
        "currency": floats[0].get("currency") or "XOF",
    }


async def _collaborator_user_id(guichet: Dict[str, Any]) -> Optional[str]:
    return guichet.get("user_id")


async def _create_agent_user(
    *, email: str, phone: str, password: str, full_name: str,
    parent: Dict[str, Any], agent_type: str, guichet_label: Optional[str] = None,
) -> Dict[str, Any]:
    """Crée le compte collaborateur (user + agent + wallet + caisse à 0)."""
    email = email.lower().strip()
    phone = (phone or "").strip()
    if len(password) < 8:
        raise HTTPException(status_code=400, detail="Mot de passe trop court (min 8 caractères)")
    if await db.users.find_one({"email": email}):
        raise HTTPException(status_code=400, detail="Email déjà utilisé")
    if phone and await db.users.find_one({"phone": phone}):
        raise HTTPException(status_code=400, detail="Téléphone déjà utilisé")

    user_id, agent_id = gen_id(), gen_id()
    profile_id = f"PB{random.randint(100000, 999999)}"
    await db.users.insert_one({
        "id": user_id, "profile_id": profile_id, "email": email, "phone": phone,
        "full_name": full_name, "password_hash": hash_password(password),
        "pin_hash": None, "pin_attempts": 0, "pin_locked_until": None,
        "email_verified": True, "phone_verified": True,
        "kyc_tier": 0, "kyc_status": "pending",
        "biometric_enabled": False, "biometric_token": None,
        "avatar_url": None, "language": "fr", "theme": "light",
        "notif_prefs": {"push": True, "email": True, "sms": False},
        "role": "agent", "agent_id": agent_id,
        "created_at": iso(now_utc()),
    })
    await db.agents.insert_one({
        "id": agent_id, "user_id": user_id, "profile_id": profile_id,
        "full_name": full_name,
        "agency_name": parent.get("agency_name") or parent.get("legal_name"),
        "city": parent.get("city"), "country": parent.get("country"),
        "country_code": parent.get("country_code") or parent.get("country"),
        "available": True, "status": "approved",
        # Provisionné par une agence de confiance → KYC 3 sur le DOC AGENT
        # (require_agent_operator lit agent.kyc_tier — sans ça le compte
        # créé via panel était un compte mort : 403 sur toutes les ops).
        "kyc_tier": 3, "kyc_status": "verified",
        "agent_type": agent_type,
        "parent_agent_id": parent["id"],
        "guichet_label": guichet_label,
        "float_currency": parent.get("float_currency", "XOF"),
        "total_transfers": 0, "total_earnings_eur": 0.0,
        "created_at": iso(now_utc()),
    })
    # Chaque guichet et chaque commerce a SA caisse (vide au départ —
    # le responsable l'alimente)
    if agent_type in ("guichet", "commerce"):
        await db.agent_floats.insert_one({
            "id": gen_id(), "agent_id": agent_id,
            "currency": parent.get("float_currency", "XOF"),
            "balance": 0.0, "declared_at": None,
            "created_at": iso(now_utc()), "updated_at": iso(now_utc()),
        })
    # Wallet du collaborateur en devise locale de l'agence
    await db.wallets.insert_one({
        "id": gen_id(), "user_id": user_id, "balance": 0.0,
        "currency": parent.get("float_currency", "XOF"),
        # Premier wallet du collaborateur = principal
        "is_primary": True, "created_at": iso(now_utc()),
    })
    return {"user_id": user_id, "agent_id": agent_id, "profile_id": profile_id}


# ────────────────────────────────────────────────────────────────────
# Liste des guichets (responsable + contrôleur)
# ────────────────────────────────────────────────────────────────────
@router.get("/guichets")
async def list_guichets(user: Dict[str, Any] = Depends(get_current_user)):
    agent = await _monitor_agent(user)
    root_id = _agency_root_id(agent)
    guichets = await db.agents.find(
        {"parent_agent_id": root_id, "agent_type": "guichet"}, {"_id": 0}
    ).sort("created_at", 1).to_list(200)

    result: List[Dict[str, Any]] = []
    for g in guichets:
        f = await _guichet_float(g["id"])
        today_in = today_out = 0.0
        async for m in db.agent_float_movements.find(
            {"agent_id": g["id"], "created_at": {"$gte": iso(now_utc().replace(hour=0, minute=0, second=0, microsecond=0))}},
            {"_id": 0, "amount_signed": 1},
        ):
            amt = float(m.get("amount_signed") or 0)
            if amt > 0:
                today_in += amt
            else:
                today_out += -amt
        result.append({
            "id": g["id"],
            "label": g.get("guichet_label") or g.get("full_name") or "Guichet",
            "full_name": g.get("full_name"),
            "profile_id": g.get("profile_id"),
            "city": g.get("city"),
            "available": g.get("available", False),
            "active": g.get("active", True),
            "balance": f["balance"],
            "currency": f["currency"],
            "today_in": today_in,
            "today_out": today_out,
            "created_at": g.get("created_at"),
        })
    return {"items": result, "count": len(result)}


# ────────────────────────────────────────────────────────────────────
# Créer un guichet + son compte collaborateur (responsable uniquement)
# ────────────────────────────────────────────────────────────────────
class GuichetCreateIn(BaseModel):
    label: str = Field(..., min_length=2, max_length=60)
    full_name: str = Field(..., min_length=2)          # nom du collaborateur
    email: str
    phone: str = ""
    password: str = Field(..., min_length=8)


@router.post("/guichets", status_code=201)
async def create_guichet(payload: GuichetCreateIn, user: Dict[str, Any] = Depends(get_current_user)):
    agent = await _get_agent(user)
    if agent.get("agent_type") not in {"super_agent", "agency"}:
        raise HTTPException(status_code=403, detail="Seul le responsable de l'agence crée des guichets")

    ids = await _create_agent_user(
        email=payload.email, phone=payload.phone, password=payload.password,
        full_name=payload.full_name, parent=agent,
        agent_type="guichet", guichet_label=payload.label.strip(),
    )
    return {"ok": True, **ids, "label": payload.label.strip()}


# ────────────────────────────────────────────────────────────────────
# Agents commerce (L2 refonte) — commerçants rattachés à l'agence.
# Un commerce encaisse/décaisse comme un guichet (caisse propre + scan QR
# client via le flux wallet-qr existant) mais c'est un partenaire externe,
# pas un guichet interne de l'agence.
# ────────────────────────────────────────────────────────────────────
@router.post("/commerces", status_code=201)
async def create_commerce(payload: GuichetCreateIn, user: Dict[str, Any] = Depends(get_current_user)):
    agent = await _get_agent(user)
    if agent.get("agent_type") not in {"super_agent", "agency"}:
        raise HTTPException(status_code=403, detail="Seul le responsable de l'agence crée des agents commerce")
    ids = await _create_agent_user(
        email=payload.email, phone=payload.phone, password=payload.password,
        full_name=payload.full_name, parent=agent,
        agent_type="commerce", guichet_label=payload.label.strip(),
    )
    return {"ok": True, **ids, "commerce_name": payload.label.strip()}


@router.get("/commerces")
async def list_commerces(user: Dict[str, Any] = Depends(get_current_user)):
    """Agents commerce de l'agence — responsable et contrôleur."""
    agent = await _monitor_agent(user)
    root_id = _agency_root_id(agent)
    commerces = await db.agents.find(
        {"parent_agent_id": root_id, "agent_type": "commerce"}, {"_id": 0}
    ).sort("created_at", 1).to_list(200)
    result = []
    for c in commerces:
        f = await _guichet_float(c["id"])
        result.append({
            "id": c["id"], "commerce_name": c.get("guichet_label") or c.get("full_name"),
            "full_name": c.get("full_name"), "profile_id": c.get("profile_id"),
            "available": c.get("available", True), "status": c.get("status"),
            "balance": f["balance"], "currency": f["currency"],
            "created_at": c.get("created_at"),
        })
    return {"items": result, "count": len(result)}


# ────────────────────────────────────────────────────────────────────
# Modifier un guichet (renommer / activer-désactiver) — responsable
# ────────────────────────────────────────────────────────────────────
class GuichetPatchIn(BaseModel):
    label: Optional[str] = None
    available: Optional[bool] = None
    active: Optional[bool] = None


@router.patch("/guichets/{guichet_id}")
async def patch_guichet(guichet_id: str, payload: GuichetPatchIn, user: Dict[str, Any] = Depends(get_current_user)):
    agent = await _get_agent(user)
    if agent.get("agent_type") != "super_agent":
        raise HTTPException(status_code=403, detail="Réservé au responsable de l'agence")
    target = await db.agents.find_one({"id": guichet_id, "parent_agent_id": agent["id"]})
    if not target:
        raise HTTPException(status_code=404, detail="Guichet introuvable")
    updates: Dict[str, Any] = {}
    if payload.label is not None:
        updates["guichet_label"] = payload.label.strip()
    if payload.available is not None:
        updates["available"] = payload.available
    if payload.active is not None:
        updates["active"] = payload.active
    if not updates:
        raise HTTPException(status_code=400, detail="Aucune modification fournie")
    await db.agents.update_one({"id": guichet_id}, {"$set": updates})
    return {"ok": True, "updated": list(updates.keys())}


# ────────────────────────────────────────────────────────────────────
# Détail d'un guichet (responsable + contrôleur)
# ────────────────────────────────────────────────────────────────────
@router.get("/guichets/{guichet_id}")
async def guichet_detail(guichet_id: str, limit: int = 50, user: Dict[str, Any] = Depends(get_current_user)):
    agent = await _monitor_agent(user)
    root_id = _agency_root_id(agent)
    g = await db.agents.find_one({"id": guichet_id, "parent_agent_id": root_id}, {"_id": 0})
    if not g:
        raise HTTPException(status_code=404, detail="Guichet introuvable")
    f = await _guichet_float(guichet_id)
    movements = await db.agent_float_movements.find(
        {"agent_id": guichet_id}, {"_id": 0}
    ).sort("created_at", -1).to_list(limit)
    transfers = await db.transfers.find(
        {"agent_id": guichet_id}, {"_id": 0}
    ).sort("created_at", -1).to_list(limit)
    return {
        "guichet": clean_doc(g),
        "float": f,
        "movements": [clean_doc(m) for m in movements],
        "transfers": [public_transfer_for_agent(clean_doc(t)) for t in transfers],
    }


# ────────────────────────────────────────────────────────────────────
# Créer un compte contrôleur (lecture seule sur toute l'agence)
# ────────────────────────────────────────────────────────────────────
class ControllerCreateIn(BaseModel):
    full_name: str = Field(..., min_length=2)
    email: str
    phone: str = ""
    password: str = Field(..., min_length=8)


@router.post("/agency/controllers", status_code=201)
async def create_controller(payload: ControllerCreateIn, user: Dict[str, Any] = Depends(get_current_user)):
    agent = await _get_agent(user)
    if agent.get("agent_type") != "super_agent":
        raise HTTPException(status_code=403, detail="Seul le responsable de l'agence crée des contrôleurs")
    ids = await _create_agent_user(
        email=payload.email, phone=payload.phone, password=payload.password,
        full_name=payload.full_name, parent=agent, agent_type="controller",
    )
    return {"ok": True, **ids}


# ────────────────────────────────────────────────────────────────────
# Monitoring temps réel — tous les guichets + opérations consolidées
# ────────────────────────────────────────────────────────────────────
@router.get("/agency/monitor")
async def agency_monitor(limit: int = 100, user: Dict[str, Any] = Depends(get_current_user)):
    agent = await _monitor_agent(user)
    root_id = _agency_root_id(agent)

    guichets = await db.agents.find(
        {"parent_agent_id": root_id, "agent_type": "guichet"}, {"_id": 0}
    ).to_list(200)
    ids = [g["id"] for g in guichets]
    names = {g["id"]: g.get("guichet_label") or g.get("full_name") or "Guichet" for g in guichets}

    # Opérations récentes de tous les guichets (fusion des deux collections)
    merged: List[Dict[str, Any]] = []
    if ids:
        async for m in db.agent_float_movements.find({"agent_id": {"$in": ids}}, {"_id": 0}):
            merged.append({
                "id": m.get("id"), "agent_id": m.get("agent_id"),
                "type": m.get("type"), "amount_signed": m.get("amount_signed"),
                "currency": m.get("currency"), "note": m.get("reason") or m.get("note"),
                "created_at": m.get("created_at"),
            })
        async for m in db.float_movements.find({"agent_id": {"$in": ids}}, {"_id": 0}):
            merged.append({
                "id": m.get("id"), "agent_id": m.get("agent_id"),
                "type": m.get("type"), "amount_signed": m.get("amount_signed"),
                "currency": m.get("currency"), "note": m.get("note") or m.get("reason"),
                "created_at": m.get("created_at"),
            })
    merged.sort(key=lambda x: x.get("created_at") or "", reverse=True)
    merged = merged[:limit]
    for m in merged:
        m["guichet_label"] = names.get(m.get("agent_id"), "—")

    # KPI par guichet
    per_guichet: List[Dict[str, Any]] = []
    for g in guichets:
        f = await _guichet_float(g["id"])
        ops = [m for m in merged if m.get("agent_id") == g["id"]]
        per_guichet.append({
            "id": g["id"],
            "label": names.get(g["id"]),
            "available": g.get("available", False),
            "active": g.get("active", True),
            "balance": f["balance"],
            "currency": f["currency"],
            "ops_count": len(ops),
            "last_op_at": ops[0]["created_at"] if ops else None,
        })

    return {
        "agency": {"id": root_id, "name": agent.get("agency_name") or agent.get("legal_name") or agent.get("full_name")},
        "guichets": per_guichet,
        "operations": merged,
    }
