"""Web panels submodule (split from web_panels.py)."""
import logging
import datetime as _dt
from typing import Optional

from fastapi import Request, Form, HTTPException
from fastapi.responses import HTMLResponse, RedirectResponse

from core.db import db, now_utc, iso, clean_doc
from core.security import verify_password, create_access_token

from . import router, templates
from .utils import (
    _safe_date, _current_year, _url_prefix, _u, _marketing_ctx,
    _resolve_session, _panel_base_ctx, _login_page, _admin_kpis,
)


logger = logging.getLogger("sendbid.web_panels.superadmin")


@router.get("/web/superadmin", response_class=HTMLResponse)
async def superadmin_dashboard(request: Request):
    user = await _resolve_session("superadmin", request)
    if not user:
        return _login_page(request, "superadmin")
    kpis = await _admin_kpis()
    recent_transfers = await db.transfers.find({}, {"_id": 0}).sort("created_at", -1).to_list(10)
    recent_agents = await db.agents.find({}, {"_id": 0}).sort("created_at", -1).to_list(8)
    # Réutilise le template admin.html mais avec couleurs superadmin (moutarde)
    ctx = _panel_base_ctx(request, "superadmin", user, section="dashboard",
                          kpis=kpis, recent_transfers=recent_transfers, recent_agents=recent_agents)
    # Surcharge le template pour pointer vers /admin/* dans la sidebar
    ctx["sidebar_role_path"] = "superadmin"
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/superadmin/users/{user_id}", response_class=HTMLResponse)
async def superadmin_user_detail(request: Request, user_id: str):
    """Page de gestion complète d'un compte (miroir admin) — superadmin."""
    user = await _resolve_session("superadmin", request)
    if not user:
        return _login_page(request, "superadmin")
    target = await db.users.find_one(
        {"id": user_id},
        {"_id": 0, "password_hash": 0, "pin_hash": 0, "biometric_token": 0},
    )
    if not target:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")
    if isinstance(target.get("created_at"), _dt.datetime):
        target["created_at"] = target["created_at"].isoformat()
    wallet = await db.wallets.find_one({"user_id": user_id}, {"_id": 0})
    transfers = await db.transfers.find({"user_id": user_id}, {"_id": 0}).sort("created_at", -1).to_list(20)
    notifs = await db.notifications.find({"user_id": user_id}, {"_id": 0}).sort("created_at", -1).to_list(20)
    ctx = _panel_base_ctx(
        request, "superadmin", user, section="users",
        section_title=f"Compte — {target.get('full_name') or target.get('email')}",
        target=target, wallet=wallet, transfers=transfers, notifs=notifs,
        flash=request.query_params.get("ok"),
    )
    ctx["sidebar_role_path"] = "superadmin"
    ctx["is_superadmin_panel"] = True
    return templates.TemplateResponse("panels/user_detail.html", ctx)


# ─────────────────────────────────────────────────────────────────────────────
# Routes miroir du panel admin — le superadmin voit tout sans filtre.
# Sans elles, chaque lien de la sidebar superadmin tombait en 404.
# ─────────────────────────────────────────────────────────────────────────────

async def _super_ctx(request: Request, section: str, **extra):
    user = await _resolve_session("superadmin", request)
    if not user:
        return None
    ctx = _panel_base_ctx(request, "superadmin", user, section=section, **extra)
    ctx["sidebar_role_path"] = "superadmin"
    return ctx


@router.get("/web/superadmin/users", response_class=HTMLResponse)
async def superadmin_users(request: Request):
    ctx = await _super_ctx(request, "users", section_title="Utilisateurs",
                           users=await db.users.find({}, {"_id": 0, "password_hash": 0, "pin_hash": 0, "biometric_token": 0}).sort("created_at", -1).to_list(200))
    if not ctx:
        return _login_page(request, "superadmin")
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/superadmin/agents", response_class=HTMLResponse)
async def superadmin_agents(request: Request):
    ctx = await _super_ctx(request, "agents", section_title="Agents",
                           agents=await db.agents.find({}, {"_id": 0}).sort("created_at", -1).to_list(200))
    if not ctx:
        return _login_page(request, "superadmin")
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/superadmin/transfers", response_class=HTMLResponse)
async def superadmin_transfers(request: Request):
    ctx = await _super_ctx(request, "transfers", section_title="Transferts",
                           transfers=await db.transfers.find({}, {"_id": 0}).sort("created_at", -1).to_list(200))
    if not ctx:
        return _login_page(request, "superadmin")
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/superadmin/auctions", response_class=HTMLResponse)
async def superadmin_auctions(request: Request):
    ctx = await _super_ctx(request, "auctions", section_title="Enchères live",
                           auctions=await db.transfers.find({"status": "BIDDING"}, {"_id": 0}).sort("created_at", -1).to_list(100))
    if not ctx:
        return _login_page(request, "superadmin")
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/superadmin/bids", response_class=HTMLResponse)
async def superadmin_bids(request: Request):
    ctx = await _super_ctx(request, "bids", section_title="Offres d'enchères",
                           bids=await db.bids.find({}, {"_id": 0}).sort("created_at", -1).to_list(150))
    if not ctx:
        return _login_page(request, "superadmin")
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/superadmin/requests", response_class=HTMLResponse)
async def superadmin_requests(request: Request):
    pending_q = {"status": {"$in": ["pending", "in_progress"]}}
    ctx = await _super_ctx(
        request, "requests", section_title="Requêtes & Alertes",
        cash_requests=await db.cash_recharge_requests.find(pending_q, {"_id": 0}).sort("created_at", -1).to_list(100),
        loan_requests=await db.loan_requests.find({}, {"_id": 0}).sort("created_at", -1).to_list(100),
        disputes=await db.disputes.find({"status": {"$ne": "resolved"}}, {"_id": 0}).sort("created_at", -1).to_list(100),
    )
    if not ctx:
        return _login_page(request, "superadmin")
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/superadmin/notifications", response_class=HTMLResponse)
async def superadmin_notifications(request: Request):
    ctx = await _super_ctx(request, "notifications", section_title="Notifications",
                           notifications=await db.notifications.find({}, {"_id": 0}).sort("created_at", -1).to_list(150))
    if not ctx:
        return _login_page(request, "superadmin")
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/superadmin/wallets", response_class=HTMLResponse)
async def superadmin_wallets(request: Request):
    wallets = await db.wallets.find({}, {"_id": 0}).sort("balance", -1).to_list(200)
    # Enrichir avec nom/email utilisateur — jointure unique $in (pas de
    # boucle N+1 : 200 requêtes séquentielles sinon)
    user_ids = [w.get("user_id") for w in wallets if w.get("user_id")]
    users_map = {}
    if user_ids:
        async for u in db.users.find({"id": {"$in": user_ids}}, {"_id": 0, "id": 1, "full_name": 1, "email": 1}):
            users_map[u["id"]] = u
    for w in wallets:
        u = users_map.get(w.get("user_id"), {})
        w["user_name"] = u.get("full_name")
        w["user_email"] = u.get("email")
    ctx = await _super_ctx(request, "wallets", section_title="Wallets", wallets=wallets)
    if not ctx:
        return _login_page(request, "superadmin")
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/superadmin/audit", response_class=HTMLResponse)
async def superadmin_audit(request: Request):
    ctx = await _super_ctx(request, "audit", section_title="Audit logs",
                           movements=await db.admin_audit_log.find({}, {"_id": 0}).sort("created_at", -1).to_list(200))
    if not ctx:
        return _login_page(request, "superadmin")
    return templates.TemplateResponse("panels/admin.html", ctx)
