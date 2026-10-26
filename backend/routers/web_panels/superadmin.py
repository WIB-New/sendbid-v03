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
