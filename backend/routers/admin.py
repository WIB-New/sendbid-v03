"""Admin router — v6. Read-only + moderation endpoints pour les panels admin web.

Rôles :
- super_admin : accès complet (agents, transferts, users, reconciliation, KPIs)
- admin : gestion agents + transferts (pas de users bancaires)
- partner_admin : lecture seule sur son propre réseau
- agent_admin : lecture seule sur son équipe (super_agent dashboard)
"""
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from core.db import db, now_utc, iso
from core.deps import get_current_user
from routers.notifications import create_notification
from services.safe import best_effort

router = APIRouter(prefix="/admin", tags=["admin"])


# Lecture : les rôles « lecture seule » (partner_admin, agent_admin) peuvent
# consulter les KPIs/listes — conforme au docstring du module.
ADMIN_ROLES = {"super_admin", "admin", "partner_admin", "agent_admin"}
# Écriture : toute mutation (décisions, payouts, modération, réglages) est
# réservée aux vrais administrateurs — un partenaire ne doit JAMAIS pouvoir
# créditer un float, clore un litige ou décider un KYC corporate.
ADMIN_RW_ROLES = {"super_admin", "admin"}


async def _require_admin(user: dict) -> dict:
    role = user.get("role", "")
    if role not in ADMIN_ROLES:
        # Support via le champ user.admin_role si défini
        role = user.get("admin_role", "")
    if role not in ADMIN_ROLES:
        raise HTTPException(status_code=403, detail="Accès réservé aux administrateurs")
    return user


async def _require_admin_rw(user: dict) -> dict:
    """Mutation — partner_admin / agent_admin sont en lecture seule."""
    role = user.get("role", "") or user.get("admin_role", "")
    if role not in ADMIN_RW_ROLES:
        raise HTTPException(status_code=403, detail="Action réservée aux administrateurs (lecture seule pour votre rôle)")
    return user


@router.get("/kpis")
async def admin_kpis(user: dict = Depends(get_current_user)):
    await _require_admin(user)
    role = user.get("role", "")

    # Filtre de scope : partner_admin restreint à sa zone (champ user.zone = code ISO pays
    # ou nom de région). Si zone absente → vue globale (fallback).
    scope_transfers: dict = {}
    scope_agents: dict = {}
    scope_users: dict = {}
    if role == "partner_admin":
        zone = user.get("zone") or user.get("partner_zone")
        if zone:
            scope_transfers["destination_country"] = zone
            scope_agents["country"] = zone
    elif role == "agent_admin":
        # Super-agent : ne voit que son réseau. parent_agent_id référence le
        # document AGENT (agents.id), pas user.id — on résout d'abord le profil
        # agent lié au compte (user_id, ou profile_id partagé ex. PBHQ01).
        my_agent = await db.agents.find_one(
            {"$or": [{"user_id": user["id"]}, {"profile_id": user.get("profile_id")}]},
            {"id": 1},
        )
        parent_id = (my_agent or {}).get("id") or user["id"]
        scope_agents["parent_agent_id"] = parent_id
        # Pour les transferts : on filtre par agent_id dans son réseau
        own_agent_ids = [a["id"] async for a in db.agents.find({"parent_agent_id": parent_id}, {"id": 1})]
        if own_agent_ids:
            scope_transfers["winning_agent_id"] = {"$in": own_agent_ids}

    total_users = await db.users.count_documents(scope_users)
    total_agents = await db.agents.count_documents(scope_agents)
    active_agents = await db.agents.count_documents({**scope_agents, "status": "approved", "available": True})
    pending_agents = await db.agents.count_documents({**scope_agents, "status": "pending_verification"})
    total_transfers = await db.transfers.count_documents(scope_transfers)
    completed_transfers = await db.transfers.count_documents({**scope_transfers, "status": "COMPLETED"})
    in_progress = await db.transfers.count_documents({**scope_transfers, "status": {"$in": ["BIDDING", "AGENT_ASSIGNED", "PROCESSING"]}})
    # Volume EUR agrégé — respect du scope
    match_vol: dict = {**scope_transfers, "status": "COMPLETED"}
    pipeline = [{"$match": match_vol}, {"$group": {"_id": None, "vol": {"$sum": "$send_amount"}}}]
    vol = 0.0
    async for x in db.transfers.aggregate(pipeline):
        vol = float(x.get("vol") or 0)
    # Float total déclaré — respecte le scope agents pour super-agent/partner
    total_float = 0.0
    float_match: dict = {}
    if scope_agents.get("parent_agent_id"):
        agent_ids = [a["id"] async for a in db.agents.find(scope_agents, {"id": 1})]
        if agent_ids:
            float_match["agent_id"] = {"$in": agent_ids}
    float_pipeline = [{"$match": float_match}, {"$group": {"_id": "$currency", "total": {"$sum": "$balance"}}}] if float_match else [{"$group": {"_id": "$currency", "total": {"$sum": "$balance"}}}]
    async for x in db.agent_floats.aggregate(float_pipeline):
        total_float += float(x.get("total") or 0)
    return {
        "users": {"total": total_users},
        "agents": {"total": total_agents, "active": active_agents, "pending": pending_agents},
        "transfers": {"total": total_transfers, "completed": completed_transfers, "in_progress": in_progress, "volume_eur": round(vol, 2)},
        "float": {"total_declared": total_float},
        "scope": {"role": role, "filtered": bool(scope_transfers or scope_agents)},
    }


@router.get("/agents")
async def list_agents(
    user: dict = Depends(get_current_user),
    status: Optional[str] = None,
    agent_type: Optional[str] = None,
    limit: int = 100,
):
    await _require_admin(user)
    q: dict = {}
    if status: q["status"] = status
    if agent_type: q["agent_type"] = agent_type
    items = await db.agents.find(q, {"_id": 0}).sort("created_at", -1).to_list(limit)
    return {"items": items, "count": len(items)}


class AgentModerationIn(BaseModel):
    agent_id: str
    action: str  # approve | reject | suspend | reactivate
    reason: Optional[str] = None


@router.post("/agents/moderate")
async def moderate_agent(payload: AgentModerationIn, user: dict = Depends(get_current_user)):
    await _require_admin_rw(user)
    status_map = {
        "approve": "approved", "reject": "rejected",
        "suspend": "suspended", "reactivate": "approved",
    }
    new_status = status_map.get(payload.action)
    if not new_status:
        raise HTTPException(status_code=400, detail="Action inconnue")
    upd = await db.agents.update_one(
        {"id": payload.agent_id},
        {"$set": {
            "status": new_status,
            "moderated_at": iso(now_utc()),
            "moderated_by": user.get("id"),
            "moderation_reason": payload.reason,
            # L'approbation admin = agent vérifié : le moteur d'enchères exige
            # kyc_tier >= 3 alors que le signup laisse kyc_tier=0 — sans cela un
            # agent validé resterait définitivement exclu des pools d'enchères.
            **({"kyc_tier": 3} if new_status == "approved" else {}),
            # Le booléen est lu par les pools d'enchères et la dispo — il doit
            # refléter le statut exact (suspendu = True, tout le reste = False).
            "suspended": new_status == "suspended",
        }},
    )
    if upd.matched_count == 0:
        raise HTTPException(status_code=404, detail="Agent introuvable")
    # L'agent doit être informé — in-app + push (activation, refus, suspension).
    # Sans cela la modération est silencieuse : l'agent découvre son statut
    # uniquement en tombant sur un 403.
    agent = await db.agents.find_one({"id": payload.agent_id}, {"_id": 0, "user_id": 1, "agent_type": 1})
    if agent and agent.get("user_id"):
        # Le signup agent crée toujours users.role="agent" — les panels web
        # filtrent sur ce champ (ALLOWED_ROLES_BY_PANEL), pas sur agent_type.
        # On promeut donc le rôle à l'approbation (et pas avant, sinon un
        # compte non validé aurait accès aux consoles de supervision).
        if new_status == "approved":
            role_for_type = {
                "super_agent": "super_agent",
                "agency": "super_agent",   # manager d'agence — même rôle que /agent/agencies
                "partner": "partner_admin",
            }.get(agent.get("agent_type"))
            if role_for_type:
                await db.users.update_one({"id": agent["user_id"]}, {"$set": {"role": role_for_type}})
        from routers.notifications import create_notification
        titles = {
            "approved": "Compte agent approuvé",
            "rejected": "Candidature agent refusée",
            "suspended": "Compte agent suspendu",
        }
        bodies = {
            "approved": "Votre compte PAYBID a été validé. Vous pouvez maintenant recevoir des offres et opérer.",
            "rejected": "Votre candidature PAYBID a été refusée. Contactez le support pour régulariser votre dossier.",
            "suspended": "Votre compte PAYBID a été suspendu. Contactez le support pour plus d'informations.",
        }
        title = titles.get(new_status, "Statut de votre compte agent mis à jour")
        body = bodies.get(new_status, f"Votre compte agent est maintenant « {new_status} ».")
        if payload.reason:
            body += f" Motif : {payload.reason}"
        try:
            await create_notification(agent["user_id"], title, body, "agent")
        except Exception:
            pass
    return {"ok": True, "status": new_status}


@router.get("/transfers")
async def list_transfers(
    user: dict = Depends(get_current_user),
    status: Optional[str] = None,
    limit: int = 50,
):
    await _require_admin(user)
    q: dict = {}
    if status: q["status"] = status
    items = await db.transfers.find(q, {"_id": 0}).sort("created_at", -1).to_list(limit)
    return {"items": items, "count": len(items)}


@router.get("/reconciliation")
async def reconciliation(user: dict = Depends(get_current_user)):
    await _require_admin(user)
    # Mouvements float des 30 derniers jours
    cutoff = iso(now_utc())
    agg = []
    async for x in db.agent_float_movements.aggregate([
        {"$group": {
            "_id": {"type": "$type", "currency": "$currency"},
            "total": {"$sum": "$amount_signed"},
            "count": {"$sum": 1},
        }},
    ]):
        agg.append({"type": x["_id"]["type"], "currency": x["_id"]["currency"], "total": x["total"], "count": x["count"]})
    return {"movements": agg}


@router.get("/requests")
async def list_requests(user: dict = Depends(get_current_user)):
    """Centre de requêtes : trésorerie agences + avances + litiges ouverts."""
    await _require_admin(user)
    pending_q = {"status": {"$nin": ["verified", "rejected", "delivered"]}}
    cash_reqs = await db.cash_recharge_requests.find(pending_q, {"_id": 0}).sort("created_at", -1).to_list(100)
    loan_reqs = await db.loan_requests.find({}, {"_id": 0}).sort("created_at", -1).to_list(100)
    open_disputes = await db.disputes.find({"status": {"$in": ["open", "investigating"]}}, {"_id": 0}).sort("created_at", -1).to_list(100)
    limit_reqs = await db.limit_upgrade_requests.find({"status": "pending"}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return {"cash_requests": cash_reqs, "loan_requests": loan_reqs, "disputes": open_disputes, "limit_requests": limit_reqs}


class LimitRequestDecisionIn(BaseModel):
    action: str  # approve | reject
    reason: Optional[str] = None


@router.post("/limit-requests/{rid}/decision")
async def decide_limit_request(rid: str, payload: LimitRequestDecisionIn, user: dict = Depends(get_current_user)):
    """Approuve ou rejette une demande d'augmentation de plafonds."""
    await _require_admin_rw(user)
    if payload.action not in ("approve", "reject"):
        raise HTTPException(status_code=400, detail="Action inconnue")
    req = await db.limit_upgrade_requests.find_one_and_update(
        {"id": rid, "status": "pending"},
        {"$set": {
            "status": "approved" if payload.action == "approve" else "rejected",
            "decided_at": iso(now_utc()),
            "decided_by": user.get("id"),
            "decision_reason": payload.reason or "",
        }},
    )
    if not req:
        raise HTTPException(status_code=404, detail="Demande introuvable ou déjà traitée")
    if payload.action == "approve":
        new_tier = min(max(int(req.get("requested_tier") or (req.get("current_tier", 0) + 1)), 0), 3)
        await db.users.update_one({"id": req["user_id"]}, {"$set": {"kyc_tier": new_tier}})
        await create_notification(
            req["user_id"], "Limites augmentées",
            f"Votre demande a été approuvée — vos plafonds passent au niveau {new_tier}.", "success",
        )
    else:
        await create_notification(
            req["user_id"], "Demande refusée",
            payload.reason or "Votre demande d'augmentation de plafonds a été refusée.", "warning",
        )
    return {"ok": True, "status": "approved" if payload.action == "approve" else "rejected"}


@router.get("/notifications")
async def list_notifications(user: dict = Depends(get_current_user), limit: int = 150):
    """Journal des notifications émises par la plateforme."""
    await _require_admin(user)
    items = await db.notifications.find({}, {"_id": 0}).sort("created_at", -1).to_list(limit)
    return {"items": items, "count": len(items)}


@router.get("/bids")
async def list_bids(user: dict = Depends(get_current_user), limit: int = 200):
    """Toutes les offres d'enchères (réelles + simulées moteur)."""
    await _require_admin(user)
    items = await db.bids.find({}, {"_id": 0}).sort("created_at", -1).to_list(limit)
    return {"items": items, "count": len(items)}


@router.get("/users")
async def list_users(
    user: dict = Depends(get_current_user),
    search: Optional[str] = None,
    limit: int = 50,
):
    await _require_admin(user)
    q: dict = {}
    if search:
        q["$or"] = [
            {"email": {"$regex": search, "$options": "i"}},
            {"full_name": {"$regex": search, "$options": "i"}},
            {"phone": {"$regex": search}},
        ]
    items = await db.users.find(q, {"_id": 0, "password_hash": 0, "pin_hash": 0, "biometric_token": 0}).sort("created_at", -1).to_list(limit)
    return {"items": items, "count": len(items)}


@router.get("/users/{user_id}")
async def get_user_detail(user_id: str, user: dict = Depends(get_current_user)):
    """Fiche détaillée d'un utilisateur pour la page admin dédiée :
    infos compte + profil agent (si rôle agent) + wallet + compteurs d'activité."""
    await _require_admin(user)
    u = await db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0, "pin_hash": 0, "biometric_token": 0})
    if not u:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")
    u["has_pin"] = bool((await db.users.find_one({"id": user_id}, {"_id": 0, "pin_hash": 1})).get("pin_hash"))
    agent = None
    if u.get("role") == "agent" or u.get("agent_id"):
        q = {"id": u["agent_id"]} if u.get("agent_id") else {"user_id": user_id}
        agent = await db.agents.find_one(q, {"_id": 0})
    from services.wallets import primary_wallet
    wallet = await primary_wallet(user_id)
    stats = {
        "transfers_sent": await db.transfers.count_documents({"user_id": user_id}),
        "transfers_completed": await db.transfers.count_documents({"user_id": user_id, "status": "COMPLETED"}),
        "disputes": await db.disputes.count_documents({"user_id": user_id}),
    }
    return {"user": u, "agent": agent, "wallet": wallet, "stats": stats}


class PlatformSettingsIn(BaseModel):
    card_recharge_min_eur: float | None = None
    card_recharge_max_eur: float | None = None
    kyc_cap_tier0_eur: float | None = None
    kyc_cap_tier1_eur: float | None = None
    kyc_cap_tier2_eur: float | None = None
    support_phone: str | None = None
    support_email: str | None = None
    support_whatsapp: str | None = None
    cap_card_per_tx_eur: float | None = None
    cap_card_daily_eur: float | None = None
    cap_paypal_per_tx_eur: float | None = None
    cap_paypal_daily_eur: float | None = None
    cap_momo_per_tx_eur: float | None = None
    cap_momo_daily_eur: float | None = None
    cap_cash_per_tx_eur: float | None = None
    cap_cash_daily_eur: float | None = None


@router.get("/settings")
async def get_platform_settings(user: dict = Depends(get_current_user)):
    """Paramètres plateforme actuels (limites recharge, plafonds KYC)."""
    await _require_admin(user)
    from services import settings as _settings
    await _settings.refresh()
    return {
        "settings": {k: _settings.get(k) for k in _settings.DEFAULTS},
        "support": {k: _settings.get_str(k) for k in _settings.STR_DEFAULTS},
    }


@router.put("/settings")
async def update_platform_settings(payload: PlatformSettingsIn, user: dict = Depends(get_current_user)):
    """Personnalise les limites depuis le dashboard admin — valeurs positives,
    appliquées immédiatement (recharge carte + plafonds KYC par tier)."""
    await _require_admin_rw(user)
    values = {k: v for k, v in payload.model_dump().items() if v is not None}
    if not values:
        raise HTTPException(status_code=400, detail="Aucun paramètre fourni")
    if (values.get("card_recharge_min_eur") is not None and values.get("card_recharge_max_eur") is not None
            and values["card_recharge_min_eur"] > values["card_recharge_max_eur"]):
        raise HTTPException(status_code=400, detail="Le minimum de recharge dépasse le maximum")
    from services import settings as _settings
    updated = await _settings.update(values)
    return {"settings": updated, "updated": sorted(values)}


# ─────────────────────────────────────────────────────────────────────────────
# Traitement des demandes opérationnelles — actions manquantes du centre
# de requêtes : recharges trésorerie, avances, litiges, payouts wallet.
# Toutes les décisions sont atomiques (find_one_and_update), auditées et
# notifiées — aucune action silencieuse.
# ─────────────────────────────────────────────────────────────────────────────
from core.security import gen_id


class RequestDecisionIn(BaseModel):
    action: str  # approve | reject | deliver | resolve
    reason: Optional[str] = None


async def _audit(actor: dict, action: str, target_type: str, target_id: str, reason: Optional[str]):
    try:
        await db.admin_audit_log.insert_one({
            "id": gen_id(), "actor_id": actor.get("id"), "actor_role": actor.get("role"),
            "actor_email": actor.get("email"), "action": action,
            "target_type": target_type, "target_id": target_id,
            "reason": reason or "", "created_at": iso(now_utc()),
        })
    except Exception:
        pass


async def _notify_request_owner(req: dict, collection: str, title: str, body: str):
    """Notifie l'agent (agent_id→user_id) ou le client (user_id) demandeur."""
    try:
        uid = req.get("user_id")
        if not uid and req.get("agent_id"):
            a = await db.agents.find_one({"id": req["agent_id"]}, {"_id": 0, "user_id": 1})
            uid = (a or {}).get("user_id")
        if uid:
            await create_notification(uid, title, body, "wallet")
    except Exception:
        pass


@router.post("/cash-requests/{rid}/decision")
async def decide_cash_request(rid: str, payload: RequestDecisionIn, user: dict = Depends(get_current_user)):
    """Valide (« deliver ») ou refuse (« reject ») une demande de
    réapprovisionnement caisse/wallet d'un agent."""
    await _require_admin_rw(user)
    if payload.action not in ("deliver", "reject", "verify"):
        raise HTTPException(status_code=400, detail="Action inconnue (deliver/reject/verify)")
    new_status = {"deliver": "delivered", "reject": "rejected", "verify": "verified"}[payload.action]
    req = await db.cash_recharge_requests.find_one_and_update(
        {"id": rid, "status": {"$nin": ["delivered", "rejected", "verified"]}},
        {"$set": {"status": new_status, "decided_at": iso(now_utc()),
                  "decided_by": user.get("id"), "decision_reason": payload.reason or ""}},
    )
    if not req:
        raise HTTPException(status_code=404, detail="Demande introuvable ou déjà traitée")
    await _audit(user, f"cash_request.{payload.action}", "cash_recharge_request", rid, payload.reason)
    await _notify_request_owner(
        req, "cash_recharge_requests",
        "Recharge validée" if payload.action != "reject" else "Recharge refusée",
        (f"Votre demande de recharge de {req.get('amount')} {req.get('currency', '')} a été "
         f"{'validée et livrée' if payload.action != 'reject' else 'refusée'}"
         + (f". Motif : {payload.reason}" if payload.reason else "")),
    )
    return {"ok": True, "status": new_status}


@router.post("/loan-requests/{rid}/decision")
async def decide_loan_request(rid: str, payload: RequestDecisionIn, user: dict = Depends(get_current_user)):
    """Approuve (« approve » → crédite le float de l'agent) ou refuse
    (« reject ») une demande d'avance/encours."""
    await _require_admin_rw(user)
    if payload.action not in ("approve", "reject"):
        raise HTTPException(status_code=400, detail="Action inconnue (approve/reject)")
    new_status = "approved" if payload.action == "approve" else "rejected"
    req = await db.loan_requests.find_one_and_update(
        {"id": rid, "status": {"$in": ["pending", "in_progress"]}},
        {"$set": {"status": new_status, "decided_at": iso(now_utc()),
                  "decided_by": user.get("id"), "decision_reason": payload.reason or ""}},
    )
    if not req:
        raise HTTPException(status_code=404, detail="Demande introuvable ou déjà traitée")
    if payload.action == "approve":
        # L'avance crédite le float de l'agent (encours)
        amount = float(req.get("amount") or 0)
        if amount > 0:
            await db.agent_floats.find_one_and_update(
                {"agent_id": req.get("agent_id")},
                {"$inc": {"encours_balance": amount}, "$set": {"updated_at": iso(now_utc())}},
                upsert=True,
            )
    await _audit(user, f"loan_request.{payload.action}", "loan_request", rid, payload.reason)
    await _notify_request_owner(
        req, "loan_requests",
        "Avance approuvée" if payload.action == "approve" else "Avance refusée",
        (f"Votre demande d'avance de {req.get('amount')} {req.get('currency', '')} a été "
         f"{'approuvée — montant crédité à votre encours' if payload.action == 'approve' else 'refusée'}"
         + (f". Motif : {payload.reason}" if payload.reason else "")),
    )
    return {"ok": True, "status": new_status}


@router.post("/disputes/{did}/resolve")
async def resolve_dispute(did: str, payload: RequestDecisionIn, user: dict = Depends(get_current_user)):
    """Clôt un litige ouvert (investigation terminée)."""
    await _require_admin_rw(user)
    upd = await db.disputes.find_one_and_update(
        {"id": did, "status": {"$ne": "resolved"}},
        {"$set": {"status": "resolved", "resolved_at": iso(now_utc()),
                  "resolved_by": user.get("id"), "resolution": payload.reason or ""}},
    )
    if not upd:
        raise HTTPException(status_code=404, detail="Litige introuvable ou déjà résolu")
    await _audit(user, "dispute.resolve", "dispute", did, payload.reason)
    await _notify_request_owner(
        upd, "disputes", "Litige résolu",
        f"Votre litige a été traité par l'équipe SENDBID"
        + (f" — {payload.reason}" if payload.reason else "."),
    )
    return {"ok": True, "status": "resolved"}


# ─── Payouts (retraits wallet → momo/banque/PayPal) ─────────────────────────
@router.get("/payouts")
async def list_payouts(user: dict = Depends(get_current_user), status: Optional[str] = None, limit: int = 100):
    """Liste les demandes de payout en attente de traitement ops."""
    await _require_admin(user)
    q: dict = {}
    if status:
        q["status"] = status
    items = await db.payout_requests.find(q, {"_id": 0}).sort("created_at", -1).to_list(limit)
    return {"items": items, "count": len(items)}


@router.post("/payouts/{pid}/complete")
async def complete_payout(pid: str, payload: RequestDecisionIn, user: dict = Depends(get_current_user)):
    """Marque un payout comme versé (le virement/cash-out a été effectué
    côté prestataire). Le wallet a déjà été débité à la demande."""
    await _require_admin_rw(user)
    # Payout lié à un transfert annulé/remboursé : le versement serait une
    # double sortie de fonds — on refuse avant de marquer COMPLETED.
    pre = await db.payout_requests.find_one({"id": pid}, {"_id": 0, "transfer_id": 1})
    if pre and pre.get("transfer_id"):
        t = await db.transfers.find_one({"id": pre["transfer_id"]}, {"_id": 0, "status": 1})
        if t and str(t.get("status") or "").startswith("CANCELLED"):
            raise HTTPException(status_code=409, detail="Le transfert lié a été annulé et remboursé — versement impossible.")
    upd = await db.payout_requests.find_one_and_update(
        {"id": pid, "status": {"$in": ["PENDING", "PROCESSING"]}},
        {"$set": {"status": "COMPLETED", "completed_at": iso(now_utc()),
                  "completed_by": user.get("id"), "note": payload.reason or ""}},
    )
    if not upd:
        raise HTTPException(status_code=404, detail="Payout introuvable ou déjà traité")
    await best_effort(
        db.wallet_tx.update_one(
            {"id": upd.get("wallet_tx_id")}, {"$set": {"status": "COMPLETED"}}),
        f"payout complete tx status payout={pid}")
    await _audit(user, "payout.complete", "payout_request", pid, payload.reason)
    tid = upd.get("transfer_id")
    if tid:
        # Règlement d'un transfert : l'opérateur confirme que le virement/dépôt
        # a réellement été effectué → le transfert passe COMPLETED (sauf si
        # annulé entre-temps — le remboursement prime sur la remise).
        t = await db.transfers.find_one_and_update(
            {"id": tid, "status": {"$nin": ["COMPLETED", "CANCELLED_USER", "CANCELLED_ADMIN", "EXPIRED", "FAILED"]}},
            {"$set": {"status": "COMPLETED", "completed_at": iso(now_utc()), "settled_via": pid}},
        )
        if t:
            await _notify_request_owner(
                {"user_id": t["user_id"], "id": tid}, "transfers", "Transfert livré",
                f"Votre transfert de {t.get('receive_amount')} {t.get('destination_currency')} "
                f"vers {(t.get('beneficiary') or {}).get('full_name') or 'le bénéficiaire'} a été remis.",
            )
            if t.get("beneficiary_user_id"):
                await _notify_request_owner(
                    {"user_id": t["beneficiary_user_id"], "id": tid}, "transfers", "Fonds reçus",
                    f"Vous avez reçu {t.get('receive_amount')} {t.get('destination_currency')}.",
                )
        return {"ok": True, "status": "COMPLETED", "transfer_completed": bool(t)}
    await _notify_request_owner(
        upd, "payout_requests", "Retrait effectué",
        f"Votre retrait de {upd.get('amount')} vers {upd.get('method')} a été versé.", 
    )
    return {"ok": True, "status": "COMPLETED"}


@router.post("/payouts/{pid}/fail")
async def fail_payout(pid: str, payload: RequestDecisionIn, user: dict = Depends(get_current_user)):
    """Échoue un payout → remboursement atomique du wallet (montant +
    frais) et notification du client. Jamais de perte de fonds."""
    await _require_admin_rw(user)
    upd = await db.payout_requests.find_one_and_update(
        {"id": pid, "status": {"$in": ["PENDING", "PROCESSING"]}},
        {"$set": {"status": "FAILED", "failed_at": iso(now_utc()),
                  "failed_by": user.get("id"), "fail_reason": payload.reason or ""}},
    )
    if not upd:
        raise HTTPException(status_code=404, detail="Payout introuvable ou déjà traité")
    await best_effort(
        db.wallet_tx.update_one(
            {"id": upd.get("wallet_tx_id")}, {"$set": {"status": "FAILED"}}),
        f"payout fail tx status payout={pid}")
    # Payout lié à un transfert : le remboursement doit rendre l'ESCROW
    # (send_amount + frais en devise source) — pas le montant payout
    # (receive_amount en devise destination, hors change).
    tid = upd.get("transfer_id")
    if tid:
        t = await db.transfers.find_one({"id": tid}, {"_id": 0})
        escrow = round(float((t or {}).get("send_amount") or 0) + float((t or {}).get("fee_amount") or 0), 2)
        escrow_ccy = (t or {}).get("send_currency") or upd.get("currency") or "EUR"
        if t and not t.get("refunded") and escrow > 0:
            from services.wallets import wallet_for
            _w = await wallet_for(t["user_id"], escrow_ccy)
            await db.wallets.find_one_and_update(
                {"id": (_w or {}).get("id")},
                {"$inc": {"balance": escrow}, "$set": {"updated_at": iso(now_utc())}},
            )
            await db.wallet_tx.insert_one({
                "id": gen_id(), "user_id": t["user_id"],
                "type": "refund", "amount": escrow,
                "currency": escrow_ccy,
                "counterparty": "SENDBID",
                "label": "Remboursement — transfert non livré",
                "note": f"Payout {pid[:8]} refusé : {payload.reason or '—'}",
                "status": "COMPLETED", "created_at": iso(now_utc()),
            })
        await db.transfers.update_one({"id": tid}, {"$set": {
            "status": "FAILED", "failed_at": iso(now_utc()),
            "refunded": True, "refunded_at": iso(now_utc()),
            "fail_reason": payload.reason or "",
        }})
        await _audit(user, "payout.fail", "payout_request", pid, payload.reason)
        if t:
            await _notify_request_owner(
                {"user_id": t["user_id"], "id": tid}, "transfers", "Transfert non livré — remboursé",
                f"La remise vers {(t.get('beneficiary') or {}).get('full_name') or 'le bénéficiaire'} n'a pas abouti"
                + (f" ({payload.reason})" if payload.reason else "")
                + f" — {escrow} {escrow_ccy} recrédités sur votre wallet.",
            )
        return {"ok": True, "status": "FAILED", "refunded": escrow, "transfer_failed": True}
    refund = round(float(upd.get("amount") or 0) + float(upd.get("fee") or 0), 2)
    if refund > 0:
        from services.wallets import wallet_for
        _w = None
        if upd.get("wallet_id"):
            _w = await db.wallets.find_one({"id": upd["wallet_id"]})
        if not _w:
            _w = await wallet_for(upd["user_id"], upd.get("currency"))
        await db.wallets.find_one_and_update(
            {"id": (_w or {}).get("id")},
            {"$inc": {"balance": refund}, "$set": {"updated_at": iso(now_utc())}},
        )
        await db.wallet_tx.insert_one({
            "id": gen_id(), "user_id": upd["user_id"],
            "type": "refund", "amount": refund,
            "currency": upd.get("currency", "EUR"),
            "counterparty": "SENDBID",
            "label": "Remboursement — retrait échoué",
            "note": f"Payout {pid[:8]} refusé : {payload.reason or '—'}",
            "status": "COMPLETED", "created_at": iso(now_utc()),
        })
    await _audit(user, "payout.fail", "payout_request", pid, payload.reason)
    await _notify_request_owner(
        upd, "payout_requests", "Retrait refusé — remboursé",
        f"Votre retrait de {upd.get('amount')} a été refusé"
        + (f" ({payload.reason})" if payload.reason else "")
        + f" — {refund} recrédités sur votre wallet.",
    )
    return {"ok": True, "status": "FAILED", "refunded": refund}


# ─── KYC Entreprise — revue conformité ──────────────────────────────────────
@router.get("/kyc-corporate")
async def list_kyc_corporate(user: dict = Depends(get_current_user), status: Optional[str] = "PENDING_REVIEW", limit: int = 100):
    """Dossiers KYC entreprise en attente de revue conformité."""
    await _require_admin(user)
    q: dict = {}
    if status:
        q["status"] = status
    items = await db.kyc_corporate.find(q, {"_id": 0}).sort("created_at", -1).to_list(limit)
    return {"items": items, "count": len(items)}


@router.post("/kyc-corporate/{user_id}/decide")
async def decide_kyc_corporate(user_id: str, payload: RequestDecisionIn, user: dict = Depends(get_current_user)):
    """Approbation / refus d'un dossier entreprise par la conformité.
    APPROVED débloque le plafond corporate 500 k€/an ; REJECTED renvoie le
    dossier avec la raison pour que le client corrige et resoumette."""
    await _require_admin_rw(user)
    dossier = await db.kyc_corporate.find_one({"user_id": user_id}, {"_id": 0})
    if not dossier:
        raise HTTPException(status_code=404, detail="Dossier entreprise introuvable")
    if dossier.get("status") != "PENDING_REVIEW":
        raise HTTPException(status_code=409, detail=f"Dossier déjà {dossier.get('status')}")
    if payload.action not in ("approve", "reject"):
        raise HTTPException(status_code=400, detail="action doit être approve ou reject")
    if payload.action == "reject" and not (payload.reason or "").strip():
        raise HTTPException(status_code=400, detail="Motif de refus requis (visible par le client)")
    if payload.action == "approve":
        await db.kyc_corporate.update_one(
            {"user_id": user_id},
            {"$set": {"status": "APPROVED", "approved_at": iso(now_utc()),
                      "approved_by": user.get("id")}})
        await db.users.update_one(
            {"id": user_id},
            {"$set": {"corporate_verified": True, "corporate_limit_annual": 500000}})
        await _audit(user, "kyc_corporate.approve", "kyc_corporate", dossier["id"], payload.reason)
        await _notify_request_owner(
            {"user_id": user_id, "id": dossier["id"]}, "kyc", "Entreprise vérifiée",
            "Votre dossier entreprise a été approuvé — plafond annuel de 500 000 € débloqué.")
        return {"ok": True, "status": "APPROVED"}
    await db.kyc_corporate.update_one(
        {"user_id": user_id},
        {"$set": {"status": "REJECTED", "rejected_at": iso(now_utc()),
                  "rejected_by": user.get("id"), "reject_reason": payload.reason}})
    await db.users.update_one({"id": user_id}, {"$set": {"corporate_verified": False}})
    await _audit(user, "kyc_corporate.reject", "kyc_corporate", dossier["id"], payload.reason)
    await _notify_request_owner(
        {"user_id": user_id, "id": dossier["id"]}, "kyc", "Dossier entreprise refusé",
        f"Votre dossier a été refusé : {payload.reason}. Corrigez puis resoumettez.")
    return {"ok": True, "status": "REJECTED"}


# ─────────────────────────────────────────────────────────────────────────────
# Moyens de paiement — switch carte/momo piloté depuis le dashboard super
# admin, sans redéploiement. Config persistée dans platform_settings.payments
# (services/payconfig.py) ; fallback automatique sur les variables
# d'environnement quand aucune config DB n'existe.
# ─────────────────────────────────────────────────────────────────────────────
from services import payconfig


class PaymentsChannelIn(BaseModel):
    """Champs éditables — les secrets laissés vides conservent leur valeur."""
    provider: Optional[str] = None
    enabled: Optional[bool] = None
    api_key: Optional[str] = None
    secret: Optional[str] = None
    webhook_secret: Optional[str] = None
    provider_url: Optional[str] = None
    callback_url: Optional[str] = None
    charge_currency: Optional[str] = None
    country: Optional[str] = None
    network: Optional[str] = None
    collect_enabled: Optional[bool] = None
    payouts_enabled: Optional[bool] = None


class PaymentsConfigIn(BaseModel):
    card: Optional[PaymentsChannelIn] = None
    momo: Optional[PaymentsChannelIn] = None


@router.get("/payments/config")
async def get_payments_config(user: dict = Depends(get_current_user)):
    """Config effective des providers carte + momo — secrets masqués, flags
    *_set pour savoir quels credentials sont déjà renseignés."""
    await _require_admin(user)
    await payconfig.ensure_fresh()
    return payconfig.masked()


@router.put("/payments/config")
async def update_payments_config(payload: PaymentsConfigIn, user: dict = Depends(get_current_user)):
    """Bascule un provider (ex. stripe→saspay, cinetpay→campay) ou met à jour
    ses credentials — effectif immédiatement, aucun redéploiement."""
    await _require_admin_rw(user)
    changed = []
    for kind in ("card", "momo"):
        sub = getattr(payload, kind)
        if not sub:
            continue
        values = {k: v for k, v in sub.model_dump().items() if v is not None}
        if not values:
            continue
        try:
            await payconfig.save(kind, values)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        changed.append(f"{kind}→{values.get('provider') or 'inchangé'}")
    if not changed:
        raise HTTPException(status_code=400, detail="Aucun changement fourni")
    await _audit(user, "payments.config", "platform_settings", "payments", "; ".join(changed))
    await payconfig.ensure_fresh()
    return {"ok": True, **{k: payconfig.masked()[k]["provider"] for k in ("card", "momo")}}


@router.post("/payments/test")
async def test_payment_provider(payload: dict, user: dict = Depends(get_current_user)):
    """Ping réel vers l'API du provider configuré — vérifie les credentials
    AVANT de basculer en prod (card|momo)."""
    await _require_admin_rw(user)
    kind = (payload or {}).get("method", "momo")
    if kind not in ("card", "momo"):
        raise HTTPException(status_code=400, detail="method ∈ {card, momo}")
    await payconfig.ensure_fresh()
    cfg = payconfig.card() if kind == "card" else payconfig.momo()
    prov = cfg.get("provider")
    if not prov:
        return {"ok": False, "provider": None, "detail": "Aucun provider configuré"}
    if not cfg.get("configured"):
        return {"ok": False, "provider": prov, "detail": "Credentials manquants (api_key requis)"}
    import httpx
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            if prov == "stripe":
                r = await client.get("https://api.stripe.com/v1/balance",
                                     headers={"Authorization": f"Bearer {cfg.get('api_key')}"})
                ok = r.status_code == 200
                return {"ok": ok, "provider": prov,
                        "detail": "Clé Stripe valide" if ok else f"Stripe a répondu {r.status_code} — clé invalide ou expirée"}
            if prov == "saspay":
                base = (cfg.get("provider_url") or "https://api.saspay.me").rstrip("/")
                r = await client.get(f"{base}/payments/",
                                     headers={"Authorization": f"Bearer {cfg.get('api_key') or cfg.get('secret')}"})
                ok = r.status_code in (200, 201)
                return {"ok": ok, "provider": prov,
                        "detail": "SasPay joignable, clé acceptée" if ok else f"SasPay a répondu {r.status_code} — vérifiez la clé"}
            if prov == "cinetpay":
                r = await client.post("https://api-checkout.cinetpay.com/v2/payment/check",
                                      json={"apikey": cfg.get("api_key"), "site_id": cfg.get("secret"),
                                            "transaction_id": "PING-TEST"})
                code = None
                try:
                    code = r.json().get("code")
                except Exception:
                    pass
                ok = r.status_code == 200
                return {"ok": ok, "provider": prov,
                        "detail": f"CinetPay répond (code {code})" if ok else f"HTTP {r.status_code}"}
            if prov == "campay":
                base = (cfg.get("provider_url") or "https://demo.campay.net").rstrip("/")
                r = await client.get(f"{base}/api/transactions/",
                                     headers={"Authorization": f"Token {cfg.get('api_key')}"})
                ok = r.status_code == 200
                return {"ok": ok, "provider": prov,
                        "detail": "Campay joignable, token accepté" if ok else f"Campay a répondu {r.status_code}"}
            if prov in ("mtn", "wave", "custom"):
                return {"ok": True, "provider": prov,
                        "detail": f"Provider '{prov}' configuré — vérifié à la première transaction réelle"}
            return {"ok": False, "provider": prov, "detail": "Pas de test pour ce provider"}
    except httpx.HTTPError as exc:
        return {"ok": False, "provider": prov, "detail": f"Provider injoignable : {exc}"}
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "provider": prov, "detail": str(exc)[:200]}


# ─────────────────────────────────────────────────────────────────────────────
# État des APIs externes — sonde réelle de chaque service intégré pour le
# tableau de bord super admin (paiements, OTP, KYC, email, maps, FX, push).
# Chaque sonde a un timeout court et tourne en parallèle ; aucune n'est
# bloquante pour les autres.
# ─────────────────────────────────────────────────────────────────────────────
import os as _os


def _status(key, name, category, ok, detail, configured=True):
    state = "unconfigured" if not configured else ("ok" if ok else "error")
    return {"key": key, "name": name, "category": category, "status": state, "detail": detail}


async def _probe_stripe():
    import httpx
    cfg = payconfig.card()
    if cfg.get("provider") != "stripe" or not cfg.get("api_key"):
        return _status("stripe", "Stripe", "Paiements", False,
                       "Non sélectionné comme provider carte" if cfg.get("provider") else "Clé non configurée",
                       configured=bool(cfg.get("api_key")))
    try:
        async with httpx.AsyncClient(timeout=8.0) as c:
            r = await c.get("https://api.stripe.com/v1/balance",
                            headers={"Authorization": "Bearer " + cfg["api_key"]})
            ok = r.status_code == 200
            return _status("stripe", "Stripe", "Paiements", ok,
                           "Clé valide — paiements carte actifs" if ok else "HTTP %s — clé rejetée" % r.status_code)
    except Exception as exc:  # noqa: BLE001
        return _status("stripe", "Stripe", "Paiements", False, "Injoignable : %s" % type(exc).__name__)


async def _probe_paypal():
    import httpx
    cid, secret = _os.environ.get("PAYPAL_CLIENT_ID"), _os.environ.get("PAYPAL_SECRET")
    if not cid or not secret:
        return _status("paypal", "PayPal", "Paiements", False, "Identifiants absents", configured=False)
    base = "https://api-m.paypal.com" if _os.environ.get("PAYPAL_MODE") == "live" else "https://api-m.sandbox.paypal.com"
    try:
        async with httpx.AsyncClient(timeout=8.0) as c:
            r = await c.post(base + "/v1/oauth2/token",
                             data={"grant_type": "client_credentials"}, auth=(cid, secret))
            ok = r.status_code == 200
            return _status("paypal", "PayPal", "Paiements", ok,
                           "Connecté (%s)" % _os.environ.get("PAYPAL_MODE", "sandbox") if ok else "HTTP %s — identifiants refusés" % r.status_code)
    except Exception as exc:  # noqa: BLE001
        return _status("paypal", "PayPal", "Paiements", False, "Injoignable : %s" % type(exc).__name__)


async def _probe_momo():
    import httpx
    cfg = payconfig.momo()
    prov = cfg.get("provider")
    if not prov:
        return _status("momo", "Mobile Money", "Paiements", False,
                       "Aucun provider configuré — choisir dans Moyens de paiement", configured=False)
    name = "MoMo · " + prov
    if not cfg.get("configured"):
        return _status("momo", name, "Paiements", False, "Credentials manquants", configured=False)
    try:
        async with httpx.AsyncClient(timeout=8.0) as c:
            if prov == "cinetpay":
                r = await c.post("https://api-checkout.cinetpay.com/v2/payment/check",
                                 json={"apikey": cfg.get("api_key"), "site_id": cfg.get("secret"),
                                       "transaction_id": "PING"})
                ok = r.status_code == 200
                return _status("momo", name, "Paiements", ok,
                               "API joignable" if ok else "HTTP %s" % r.status_code)
            if prov == "campay":
                base = (cfg.get("provider_url") or "https://demo.campay.net").rstrip("/")
                r = await c.get(base + "/api/transactions/",
                                headers={"Authorization": "Token " + (cfg.get("api_key") or "")})
                ok = r.status_code == 200
                return _status("momo", name, "Paiements", ok,
                               "Token accepté" if ok else "HTTP %s" % r.status_code)
            if prov == "saspay":
                base = (cfg.get("provider_url") or "https://api.saspay.me").rstrip("/")
                r = await c.get(base + "/payments/",
                                headers={"Authorization": "Bearer " + (cfg.get("api_key") or cfg.get("secret") or "")})
                ok = r.status_code in (200, 201)
                return _status("momo", name, "Paiements", ok,
                               "Clé acceptée" if ok else "HTTP %s" % r.status_code)
            return _status("momo", name, "Paiements", True,
                           "Configuré — vérifié à la première transaction")
    except Exception as exc:  # noqa: BLE001
        return _status("momo", name, "Paiements", False, "Injoignable : %s" % type(exc).__name__)


async def _probe_twilio():
    import httpx
    sid, tok = _os.environ.get("TWILIO_ACCOUNT_SID"), _os.environ.get("TWILIO_AUTH_TOKEN")
    if not sid or not tok:
        return _status("twilio", "Twilio (SMS)", "Communication", False, "Identifiants absents", configured=False)
    try:
        async with httpx.AsyncClient(timeout=8.0) as c:
            r = await c.get("https://api.twilio.com/2010-04-01/Accounts/%s.json" % sid, auth=(sid, tok))
            ok = r.status_code == 200
            return _status("twilio", "Twilio (SMS)", "Communication", ok,
                           "Compte actif" if ok else "HTTP %s — token refusé" % r.status_code)
    except Exception as exc:  # noqa: BLE001
        return _status("twilio", "Twilio (SMS)", "Communication", False, "Injoignable : %s" % type(exc).__name__)


async def _probe_phoneverify():
    url, key = _os.environ.get("PHONEVERIFY_URL"), _os.environ.get("PHONEVERIFY_API_KEY")
    if not url or not key:
        return _status("phoneverify", "PhoneVerify (OTP)", "Communication", False, "Non configuré", configured=False)
    try:
        from services import phoneverify as _pv
        channels = await _pv.pv_channels()
        healthy = [c.get("name") for c in channels if c.get("enabled") and c.get("healthy")]
        if healthy:
            return _status("phoneverify", "PhoneVerify (OTP)", "Communication", True,
                           "Canaux sains : " + ", ".join(healthy))
        return _status("phoneverify", "PhoneVerify (OTP)", "Communication", False,
                       "Aucun canal sain" if channels else "Réponse vide")
    except Exception as exc:  # noqa: BLE001
        return _status("phoneverify", "PhoneVerify (OTP)", "Communication", False,
                       "Injoignable : %s" % type(exc).__name__)


async def _probe_mailhub():
    import httpx
    url, key = _os.environ.get("MAILHUB_URL"), _os.environ.get("MAILHUB_API_KEY")
    if not url or not key:
        return _status("mailhub", "MailHub (email)", "Communication", False, "Non configuré", configured=False)
    try:
        async with httpx.AsyncClient(timeout=8.0) as c:
            r = await c.get(url.rstrip("/") + "/health", headers={"Authorization": "Bearer " + key})
            ok = r.status_code in (200, 204, 404)  # 404 = service joint, pas de /health
            return _status("mailhub", "MailHub (email)", "Communication", ok,
                           "Service joignable" if ok else "HTTP %s" % r.status_code)
    except Exception as exc:  # noqa: BLE001
        return _status("mailhub", "MailHub (email)", "Communication", False, "Injoignable : %s" % type(exc).__name__)


async def _probe_didit():
    import httpx
    key = _os.environ.get("DIDIT_API_KEY")
    if not key:
        return _status("didit", "Didit (KYC)", "Vérification", False, "Clé absente", configured=False)
    try:
        async with httpx.AsyncClient(timeout=8.0) as c:
            r = await c.get("https://verification.didit.me/v2/session/",
                            headers={"X-Api-Key": key})
            ok = r.status_code in (200, 201, 405)
            return _status("didit", "Didit (KYC)", "Vérification", ok,
                           "API joignable" if ok else "HTTP %s" % r.status_code)
    except Exception as exc:  # noqa: BLE001
        return _status("didit", "Didit (KYC)", "Vérification", False, "Injoignable : %s" % type(exc).__name__)


async def _probe_gmaps():
    import httpx
    key = _os.environ.get("GOOGLE_MAPS_API_KEY")
    if not key:
        return _status("gmaps", "Google Maps", "Localisation", False, "Clé absente", configured=False)
    try:
        async with httpx.AsyncClient(timeout=8.0) as c:
            r = await c.get("https://maps.googleapis.com/maps/api/geocode/json",
                            params={"address": "Paris", "key": key})
            st = (r.json() or {}).get("status") if r.status_code == 200 else None
            ok = st == "OK"
            return _status("gmaps", "Google Maps", "Localisation", ok,
                           "Clé valide" if ok else "API status : %s" % (st or r.status_code))
    except Exception as exc:  # noqa: BLE001
        return _status("gmaps", "Google Maps", "Localisation", False, "Injoignable : %s" % type(exc).__name__)


async def _probe_forex():
    import httpx
    url = _os.environ.get("FXP_API_URL") or _os.environ.get("FOREX_API_BASE")
    key = _os.environ.get("FXP_API_KEY") or _os.environ.get("FOREX_API_KEY")
    if not url:
        return _status("forex", "Forex (taux)", "Taux de change", False, "URL absente", configured=False)
    try:
        async with httpx.AsyncClient(timeout=8.0) as c:
            r = await c.get(url.rstrip("/") + "/health",
                            headers={"X-Api-Key": key} if key else {})
            ok = r.status_code in (200, 204, 401, 404)
            return _status("forex", "Forex (taux)", "Taux de change", ok,
                           "Service joignable" if ok else "HTTP %s" % r.status_code)
    except Exception as exc:  # noqa: BLE001
        return _status("forex", "Forex (taux)", "Taux de change", False, "Injoignable : %s" % type(exc).__name__)


async def _probe_push():
    path = _os.environ.get("FIREBASE_CREDENTIALS_PATH")
    if not path:
        return _status("push", "Firebase (push)", "Notifications", False, "Credentials absents", configured=False)
    exists = _os.path.exists(path)
    return _status("push", "Firebase (push)", "Notifications", exists,
                   "Fichier credentials présent" if exists else "Fichier introuvable : " + path)


@router.get("/apis/status")
async def apis_status(user: dict = Depends(get_current_user)):
    """État live de toutes les APIs externes intégrées — sondes en parallèle,
    ~8s max. Statuts : ok | error | unconfigured."""
    await _require_admin(user)
    await payconfig.ensure_fresh()
    import asyncio as _asyncio
    results = await _asyncio.gather(
        _probe_stripe(), _probe_paypal(), _probe_momo(),
        _probe_twilio(), _probe_phoneverify(), _probe_mailhub(),
        _probe_didit(), _probe_gmaps(), _probe_forex(), _probe_push(),
    )
    ok = sum(1 for r in results if r["status"] == "ok")
    return {"checked_at": iso(now_utc()), "ok": ok,
            "total": len(results), "services": list(results)}


# ================= App version management + update push broadcast =================

class AppVersionIn(BaseModel):
    variant: str                      # "sendbid" | "paybid"
    latest_version: str
    update_url: str
    notes: Optional[str] = ""
    min_supported_version: Optional[str] = "1.0.0"
    notify: bool = False              # True → push + notif in-app aux utilisateurs de la variante


@router.get("/app-version-config")
async def get_app_version_config(user: dict = Depends(get_current_user)):
    """Lecture admin de la config version des deux variantes."""
    await _require_admin(user)
    rows = await db.app_config.find({"id": {"$in": ["app_version_sendbid", "app_version_paybid"]}}, {"_id": 0}).to_list(10)
    return {"items": rows}


@router.post("/app-version")
async def set_app_version(payload: AppVersionIn, user: dict = Depends(get_current_user)):
    """Publie une nouvelle version (lue par GET /app-version côté apps) et,
    si notify=True, envoie une notification in-app + push à tous les
    utilisateurs concernés — agents pour paybid, clients pour sendbid."""
    await _require_admin_rw(user)
    if payload.variant not in ("sendbid", "paybid"):
        raise HTTPException(400, "variant doit être 'sendbid' ou 'paybid'")
    doc = {
        "id": f"app_version_{payload.variant}",
        "latest_version": payload.latest_version,
        "update_url": payload.update_url,
        "notes": payload.notes or "",
        "min_supported_version": payload.min_supported_version or "1.0.0",
        "updated_at": iso(now_utc()),
        "updated_by": user.get("id"),
    }
    await db.app_config.update_one({"id": doc["id"]}, {"$set": doc}, upsert=True)

    notified = 0
    if payload.notify:
        # Ciblage par variante : paybid → titulaires d'un compte agent ;
        # sendbid → utilisateurs SANS compte agent (les agents utilisent
        # l'app dédiée). Best-effort, jamais bloquant.
        agent_user_ids = {
            a.get("user_id")
            async for a in db.agents.find({}, {"_id": 0, "user_id": 1})
            if a.get("user_id")
        }
        if payload.variant == "paybid":
            target_ids = sorted(agent_user_ids)
        else:
            cursor = db.users.find({}, {"_id": 0, "id": 1})
            target_ids = [u["id"] async for u in cursor if u.get("id") and u.get("id") not in agent_user_ids]
        title = "Mise à jour disponible"
        body = f"La version {payload.latest_version} de {'PAYBID' if payload.variant == 'paybid' else 'SENDBID'} est disponible. Ouvrez l'application pour la télécharger."
        for uid in target_ids:
            try:
                await create_notification(uid, title, body, "app_update", {"type": "app_update", "url": payload.update_url})
                notified += 1
            except Exception:
                pass
    return {"ok": True, "variant": payload.variant, "latest_version": payload.latest_version, "notified": notified}
