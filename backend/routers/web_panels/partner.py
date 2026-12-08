"""Web panel — Partenaire (`/api/web/partner/*`).

Vue restreinte à la zone (`user.zone` ou `user.partner_zones`) du partenaire.
Le partenaire supervise agences et agents mobiles de sa zone, valide les KYC
Tier 2, et arbitre les premiers niveaux de litiges.
"""
import datetime as _dt
import logging
from typing import Optional

from fastapi import Request, Form, HTTPException
from fastapi.responses import HTMLResponse, RedirectResponse

from core.db import db, now_utc, iso

from . import router, templates
from .utils import (
    _safe_date, _current_year, _url_prefix, _u, _marketing_ctx,
    _resolve_session, _panel_base_ctx, _login_page, _paginate, _q_filter,
)


logger = logging.getLogger("sendbid.web_panels.partner")


def _partner_zones(user: dict) -> list[str]:
    """Return the list of zones the partner is responsible for."""
    zones = user.get("partner_zones") or []
    if isinstance(zones, str):
        zones = [zones]
    single = user.get("zone") or user.get("partner_zone")
    if single and single not in zones:
        zones = list(zones) + [single]
    return [z for z in zones if z]


def _agents_scope(user: dict) -> dict:
    if user.get("role") == "super_admin":
        return {}
    zones = _partner_zones(user)
    # Partenaire SANS zone configurée : deny-all — sinon il voyait (et
    # modérait) tous les agents de la plateforme (fuite + élévation).
    if not zones:
        return {"country": {"$in": []}}
    return {"country": {"$in": zones}}


def _transfers_scope(user: dict) -> dict:
    if user.get("role") == "super_admin":
        return {}
    zones = _partner_zones(user)
    if not zones:
        return {"destination_country": {"$in": []}}
    return {"$or": [
        {"destination_country": {"$in": zones}},
        {"send_country": {"$in": zones}},
    ]}


def _assert_agent_in_zone(user: dict, agent: dict) -> None:
    """Modération : super_admin partout ; partenaire uniquement dans SES
    zones — et aucune zone configurée = aucune action possible."""
    if user.get("role") == "super_admin":
        return
    zones = _partner_zones(user)
    if not zones:
        raise HTTPException(403, "Aucune zone de responsabilité configurée — modération impossible.")
    if agent.get("country") not in zones:
        raise HTTPException(403, "Hors de votre zone")


async def _partner_kpis(user: dict) -> dict:
    ag_scope = _agents_scope(user)
    tr_scope = _transfers_scope(user)
    users_scope: dict = {}
    if user.get("role") != "super_admin":
        users_scope = {"country": {"$in": _partner_zones(user)}} if _partner_zones(user) else {"country": {"$in": []}}

    total_agents = await db.agents.count_documents(ag_scope)
    active_agents = await db.agents.count_documents({**ag_scope, "status": "approved", "available": True})
    pending_agents = await db.agents.count_documents({**ag_scope, "status": "pending_verification"})
    total_agencies = await db.agents.count_documents({**ag_scope, "agent_type": {"$in": ["super_agent", "agency"]}})
    total_users = await db.users.count_documents(users_scope) if users_scope else await db.users.count_documents({})
    total_transfers = await db.transfers.count_documents(tr_scope)
    completed = await db.transfers.count_documents({**tr_scope, "status": "COMPLETED"} if tr_scope else {"status": "COMPLETED"})
    in_progress = await db.transfers.count_documents(
        {**tr_scope, "status": {"$in": ["BIDDING", "AGENT_ASSIGNED", "PROCESSING"]}}
        if tr_scope else {"status": {"$in": ["BIDDING", "AGENT_ASSIGNED", "PROCESSING"]}}
    )
    vol = 0.0
    match_vol: dict = {**tr_scope, "status": "COMPLETED"} if tr_scope else {"status": "COMPLETED"}
    async for x in db.transfers.aggregate([
        {"$match": match_vol},
        {"$group": {"_id": None, "v": {"$sum": "$send_amount"}}},
    ]):
        vol = float(x.get("v") or 0)
    return {
        "users": {"total": total_users, "new_30d": 0},
        "agents": {"total": total_agents, "active": active_agents, "pending": pending_agents},
        "agencies": {"total": total_agencies},
        "transfers": {"total": total_transfers, "completed": completed, "in_progress": in_progress, "volume_eur": round(vol, 2)},
        "zones": _partner_zones(user),
        "float": {"total_declared": 0},
    }


# ─────────────────────────────────────────────────────────────────────────────
# Dashboard
# ─────────────────────────────────────────────────────────────────────────────
@router.get("/web/partner", response_class=HTMLResponse)
async def partner_dashboard(request: Request):
    user = await _resolve_session("partner", request)
    if not user:
        return _login_page(request, "partner")
    kpis = await _partner_kpis(user)
    tr_scope = _transfers_scope(user)
    ag_scope = _agents_scope(user)
    recent_transfers = await db.transfers.find(tr_scope, {"_id": 0}).sort("created_at", -1).to_list(10)
    recent_agents = await db.agents.find(ag_scope, {"_id": 0}).sort("created_at", -1).to_list(8)
    ctx = _panel_base_ctx(
        request, "partner", user, section="dashboard",
        kpis=kpis, recent_transfers=recent_transfers, recent_agents=recent_agents,
        zones=_partner_zones(user),
    )
    return templates.TemplateResponse("panels/admin.html", ctx)


# ─────────────────────────────────────────────────────────────────────────────
# Agents & Agences de la zone
# ─────────────────────────────────────────────────────────────────────────────
@router.get("/web/partner/agents", response_class=HTMLResponse)
async def partner_agents(request: Request, status: Optional[str] = None):
    user = await _resolve_session("partner", request)
    if not user:
        return _login_page(request, "partner")
    q: dict = _agents_scope(user)
    if status:
        q["status"] = status
    q.update(_q_filter(request, ["full_name", "id", "city"]))
    agents, pager = await _paginate(db.agents, q, request)
    ctx = _panel_base_ctx(
        request, "partner", user, section="agents",
        section_title=f"Agents ({', '.join(_partner_zones(user)) or 'toutes zones'})",
        agents=agents, zones=_partner_zones(user), filter_status=status, pager=pager,
        search_q=request.query_params.get("q", ""), search_placeholder="Nom, ID ou ville d'agent…",
    )
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/partner/agencies", response_class=HTMLResponse)
async def partner_agencies(request: Request):
    user = await _resolve_session("partner", request)
    if not user:
        return _login_page(request, "partner")
    q = {**_agents_scope(user), "agent_type": {"$in": ["super_agent", "agency"]}}
    agencies, pager = await _paginate(db.agents, q, request)
    ctx = _panel_base_ctx(
        request, "partner", user, section="agencies",
        section_title="Agences de ma zone",
        agencies=agencies, zones=_partner_zones(user), pager=pager,
    )
    return templates.TemplateResponse("panels/admin.html", ctx)


# ─────────────────────────────────────────────────────────────────────────────
# Transferts de la zone
# ─────────────────────────────────────────────────────────────────────────────
@router.get("/web/partner/transfers", response_class=HTMLResponse)
async def partner_transfers(request: Request, status: Optional[str] = None):
    user = await _resolve_session("partner", request)
    if not user:
        return _login_page(request, "partner")
    q: dict = _transfers_scope(user) or {}
    if status:
        q["status"] = status
    q.update(_q_filter(request, ["reference", "withdrawal_code", "beneficiary.full_name"]))
    transfers, pager = await _paginate(db.transfers, q, request)
    ctx = _panel_base_ctx(
        request, "partner", user, section="transfers",
        section_title="Transferts de ma zone",
        transfers=transfers, zones=_partner_zones(user), filter_status=status, pager=pager,
        search_q=request.query_params.get("q", ""), search_placeholder="Référence ou bénéficiaire…",
    )
    return templates.TemplateResponse("panels/admin.html", ctx)


# ─────────────────────────────────────────────────────────────────────────────
# Litiges (disputes) de la zone
# ─────────────────────────────────────────────────────────────────────────────
@router.get("/web/partner/disputes", response_class=HTMLResponse)
async def partner_disputes(request: Request):
    user = await _resolve_session("partner", request)
    if not user:
        return _login_page(request, "partner")
    zones = _partner_zones(user)
    q: dict = {}
    if zones:
        # jointure via transfer.destination_country
        transfer_ids = [t["id"] async for t in db.transfers.find(
            {"$or": [{"destination_country": {"$in": zones}}, {"send_country": {"$in": zones}}]},
            {"id": 1},
        ).limit(500)]
        q["transfer_id"] = {"$in": transfer_ids} if transfer_ids else {"$in": []}
    disputes, pager = await _paginate(db.disputes, q, request)
    ctx = _panel_base_ctx(
        request, "partner", user, section="disputes",
        section_title="Litiges de ma zone",
        disputes=disputes, zones=zones, pager=pager,
    )
    return templates.TemplateResponse("panels/admin.html", ctx)


# ─────────────────────────────────────────────────────────────────────────────
# Requêtes de la zone — recharges trésorerie, avances, litiges
# ─────────────────────────────────────────────────────────────────────────────
@router.get("/web/partner/requests", response_class=HTMLResponse)
async def partner_requests(request: Request):
    """Les requêtes remontées par les agents de la zone du partenaire :
    demandes de réapprovisionnement caisse, avances plateforme, litiges ouverts."""
    user = await _resolve_session("partner", request)
    if not user:
        return _login_page(request, "partner")
    zones = _partner_zones(user)
    agent_ids = [a["id"] async for a in db.agents.find(
        {"country": {"$in": zones}} if zones else {}, {"id": 1}
    ).limit(1000)]
    scope = {"agent_id": {"$in": agent_ids}} if agent_ids else ({} if not zones else {"agent_id": {"$in": []}})

    cash_reqs = await db.cash_recharge_requests.find(
        {**scope, "status": {"$in": ["pending", "in_progress", "delivered"]}}, {"_id": 0}
    ).sort("created_at", -1).to_list(100)
    loan_reqs = await db.loan_requests.find(scope, {"_id": 0}).sort("created_at", -1).to_list(100)

    # Litiges ouverts rattachés aux transferts de la zone
    tr_scope = _transfers_scope(user)
    transfer_ids = [t["id"] async for t in db.transfers.find(tr_scope, {"id": 1}).limit(500)] if tr_scope else []
    open_disputes = await db.disputes.find(
        {"transfer_id": {"$in": transfer_ids}, "status": {"$ne": "resolved"}} if transfer_ids else {"status": {"$ne": "resolved"}},
        {"_id": 0},
    ).sort("created_at", -1).to_list(100)

    ctx = _panel_base_ctx(
        request, "partner", user, section="requests",
        section_title="Requêtes de ma zone",
        cash_requests=cash_reqs, loan_requests=loan_reqs, disputes=open_disputes,
        zones=zones,
    )
    return templates.TemplateResponse("panels/admin.html", ctx)


# ─────────────────────────────────────────────────────────────────────────────
# Notifications émises vers les utilisateurs/agents de la zone
# ─────────────────────────────────────────────────────────────────────────────
@router.get("/web/partner/notifications", response_class=HTMLResponse)
async def partner_notifications(request: Request):
    user = await _resolve_session("partner", request)
    if not user:
        return _login_page(request, "partner")
    zones = _partner_zones(user)
    user_ids = [u["id"] async for u in db.users.find(
        {"country": {"$in": zones}} if zones else {}, {"id": 1}
    ).limit(2000)]
    q = {"user_id": {"$in": user_ids}} if user_ids else ({} if not zones else {"user_id": {"$in": []}})
    items, pager = await _paginate(db.notifications, q, request)
    ctx = _panel_base_ctx(
        request, "partner", user, section="notifications",
        section_title="Notifications de ma zone",
        notifications=items, zones=zones, pager=pager,
    )
    return templates.TemplateResponse("panels/admin.html", ctx)


# ─────────────────────────────────────────────────────────────────────────────
# Créer une agence dans la zone du partenaire (vision métier :
# partenaire → agences → agents). Le compte créé est le CHEF D'AGENCE
# (user.role=super_agent + agent_type=super_agent) — il pourra à son tour
# créer ses guichets et agents mobiles depuis /web/agency.
# ─────────────────────────────────────────────────────────────────────────────
@router.post("/web/partner/agencies", response_class=HTMLResponse)
async def partner_create_agency(
    request: Request,
    agency_name: str = Form(...),
    full_name: str = Form(...),
    email: str = Form(...),
    phone: str = Form(""),
    password: str = Form(...),
    city: str = Form(...),
    country: str = Form(...),
    float_currency: str = Form("XOF"),
    kind: str = Form("agency"),
):
    user = await _resolve_session("partner", request)
    if not user:
        raise HTTPException(403, "Non authentifié")
    from core.security import gen_id, hash_password
    import random

    zones = _partner_zones(user)
    cc = country.strip().upper()
    if zones and cc not in zones:
        return RedirectResponse(url=_u(request, "/partner/agencies?err=Hors%20de%20votre%20zone"), status_code=303)

    email = email.lower().strip()
    if await db.users.find_one({"email": email}):
        return RedirectResponse(url=_u(request, "/partner/agencies?err=Email%20d%C3%A9j%C3%A0%20utilis%C3%A9"), status_code=303)
    if len(password) < 8:
        return RedirectResponse(url=_u(request, "/partner/agencies?err=Mot%20de%20passe%20trop%20court%20(min%208)"), status_code=303)

    user_id, agent_id = gen_id(), gen_id()
    profile_id = f"PB{random.randint(100000, 999999)}"
    await db.users.insert_one({
        "id": user_id, "profile_id": profile_id, "email": email, "phone": phone.strip(),
        "full_name": full_name.strip(), "password_hash": hash_password(password),
        "pin_hash": None, "pin_attempts": 0, "email_verified": True, "phone_verified": True,
        "kyc_tier": 0, "kyc_status": "pending", "biometric_enabled": False,
        "avatar_url": None, "language": "fr", "theme": "light",
        "notif_prefs": {"push": True, "email": True, "sms": True},
        "role": "super_agent", "agent_id": agent_id, "created_at": iso(now_utc()),
    })
    await db.agents.insert_one({
        "id": agent_id, "user_id": user_id, "profile_id": profile_id,
        "full_name": full_name.strip(), "legal_name": agency_name.strip(),
        "agency_name": agency_name.strip(),
        "city": city.strip(), "country": cc, "country_code": cc,
        "available": True, "status": "approved", "approved_at": iso(now_utc()),
        "approved_by": user["id"],
        # Même règle que guichets.py : le compte agence provisionné par un
        # partenaire reçoit kyc_tier 3 — sinon require_agent_operator
        # bloque toutes ses opérations (compte mort à la création).
        "kyc_tier": 3, "kyc_status": "verified",
        "agent_type": "super_agent" if kind == "holding" else "agency", "parent_agent_id": None,
        "float_currency": float_currency.strip().upper() or "XOF",
        "rating": 0.0, "rating_count": 0, "total_transfers": 0, "total_earnings_eur": 0.0,
        "created_at": iso(now_utc()),
    })
    await db.agent_floats.insert_one({
        "id": gen_id(), "agent_id": agent_id, "currency": float_currency.strip().upper() or "XOF",
        "balance": 0.0, "declared_at": None, "created_at": iso(now_utc()), "updated_at": iso(now_utc()),
    })
    await db.wallets.insert_one({
        "id": gen_id(), "user_id": user_id, "balance": 0.0,
        "currency": float_currency.strip().upper() or "XOF",
        # Premier wallet du compte agence = principal
        "is_primary": True, "created_at": iso(now_utc()),
    })
    await _log_partner_action(user, "agency.create", agent_id, {"agency_name": agency_name, "country": cc})
    return RedirectResponse(url=_u(request, "/partner/agencies?ok=Agence%20cr%C3%A9%C3%A9e"), status_code=303)


# ─────────────────────────────────────────────────────────────────────────────
# Actions : approuver / suspendre / rejeter un agent de la zone
# ─────────────────────────────────────────────────────────────────────────────
@router.post("/web/partner/agents/{agent_id}/approve", response_class=HTMLResponse)
async def partner_approve_agent(agent_id: str, request: Request):
    user = await _resolve_session("partner", request)
    if not user:
        raise HTTPException(403, "Non authentifié")
    agent = await db.agents.find_one({"id": agent_id}, {"_id": 0})
    if not agent:
        raise HTTPException(404, "Agent introuvable")
    _assert_agent_in_zone(user, agent)
    await db.agents.update_one(
        {"id": agent_id},
        {"$set": {"status": "approved", "approved_at": iso(now_utc()), "approved_by": user["id"]}},
    )
    await _log_partner_action(user, "agent.approve", agent_id, agent)
    await _notify_agent(agent, "Compte agent approuvé",
                        "Votre compte PAYBID a été approuvé par votre partenaire de zone. Vous pouvez maintenant recevoir des offres.")
    return RedirectResponse(url=_u(request, "/partner/agents"), status_code=303)


@router.post("/web/partner/agents/{agent_id}/suspend", response_class=HTMLResponse)
async def partner_suspend_agent(agent_id: str, request: Request):
    user = await _resolve_session("partner", request)
    if not user:
        raise HTTPException(403, "Non authentifié")
    agent = await db.agents.find_one({"id": agent_id}, {"_id": 0})
    if not agent:
        raise HTTPException(404, "Agent introuvable")
    _assert_agent_in_zone(user, agent)
    await db.agents.update_one(
        {"id": agent_id},
        {"$set": {"status": "suspended", "suspended_at": iso(now_utc()), "suspended_by": user["id"], "available": False}},
    )
    await _log_partner_action(user, "agent.suspend", agent_id, agent)
    await _notify_agent(agent, "Compte agent suspendu",
                        "Votre compte PAYBID a été suspendu par votre partenaire de zone. Contactez le support pour plus d'informations.")
    return RedirectResponse(url=_u(request, "/partner/agents"), status_code=303)


@router.post("/web/partner/agents/{agent_id}/reject", response_class=HTMLResponse)
async def partner_reject_agent(agent_id: str, request: Request):
    user = await _resolve_session("partner", request)
    if not user:
        raise HTTPException(403, "Non authentifié")
    agent = await db.agents.find_one({"id": agent_id}, {"_id": 0})
    if not agent:
        raise HTTPException(404, "Agent introuvable")
    _assert_agent_in_zone(user, agent)
    await db.agents.update_one(
        {"id": agent_id},
        {"$set": {"status": "rejected", "rejected_at": iso(now_utc()), "rejected_by": user["id"]}},
    )
    await _log_partner_action(user, "agent.reject", agent_id, agent)
    await _notify_agent(agent, "Candidature agent refusée",
                        "Votre candidature PAYBID a été refusée par votre partenaire de zone. Contactez le support pour plus d'informations.")
    return RedirectResponse(url=_u(request, "/partner/agents"), status_code=303)


# ─────────────────────────────────────────────────────────────────────────────
# Helpers — audit + notification agent (robustesse : aucune action silencieuse)
# ─────────────────────────────────────────────────────────────────────────────
async def _log_partner_action(actor: dict, action: str, agent_id: str, agent: dict):
    """Trace chaque action partenaire dans admin_audit_log — même format
    que les actions admin (avant/après, raison, acteur)."""
    try:
        from core.security import gen_id
        await db.admin_audit_log.insert_one({
            "id": gen_id(),
            "actor_id": actor.get("id"), "actor_role": actor.get("role"),
            "actor_email": actor.get("email"), "action": action,
            "target_type": "agent", "target_id": agent_id,
            "before": {"status": agent.get("status")},
            "after": {"zone": agent.get("country")},
            "reason": f"Action partenaire de zone ({actor.get('email')})",
            "created_at": iso(now_utc()),
        })
    except Exception:
        logger.exception(f"[partner] audit log failed for {action} on {agent_id}")


async def _notify_agent(agent: dict, title: str, body: str):
    """Notifie l'agent via son user_id — push + in-app. Jamais silencieux."""
    try:
        if not agent.get("user_id"):
            return
        from routers.notifications import create_notification
        await create_notification(agent["user_id"], title, body, "agent")
    except Exception:
        logger.exception(f"[partner] notify agent failed for {agent.get('id')}")
