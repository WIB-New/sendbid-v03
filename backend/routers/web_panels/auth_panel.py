"""Web panels submodule (split from web_panels.py)."""
import logging
from typing import Optional

from fastapi import Depends, Request, Form, HTTPException
from core.rate_limit import rate_limit
from fastapi.responses import HTMLResponse, RedirectResponse

from core.db import db, now_utc, iso, clean_doc
from core.security import verify_password, create_access_token

from . import router, templates
from .utils import (
    _safe_date, _current_year, _url_prefix, _u, _marketing_ctx,
    _resolve_session, _panel_base_ctx, _login_page, _admin_kpis,
    ALLOWED_ROLES_BY_PANEL, COOKIE_PREFIX,
)


logger = logging.getLogger("sendbid.web_panels.auth_panel")


@router.post("/web/{role}/login", dependencies=[Depends(rate_limit("panel:login", 8, 60))])
async def panel_login(role: str, request: Request, email: str = Form(...), password: str = Form(...)):
    if role not in ALLOWED_ROLES_BY_PANEL:
        raise HTTPException(404)
    user = await db.users.find_one({"email": email.lower().strip()})
    # Même mapping de template que _login_page — sinon un échec de login
    # sur superadmin/partner/agency/internal rend un TemplateNotFound → 500.
    template_role = role
    if role in ("superadmin", "partner", "agency"):
        template_role = "admin"
    elif role in ("compliance", "finance", "sav", "manager", "guichetier"):
        template_role = "internal"
    err_resp = lambda msg: templates.TemplateResponse(
        f"panels/{template_role}.html",
        _panel_base_ctx(request, role, user=None, error=msg, email_prefill=email),
        status_code=401,
    )
    if not user or not user.get("password_hash") or not verify_password(password, user["password_hash"]):
        return err_resp("Identifiants invalides")
    allowed = ALLOWED_ROLES_BY_PANEL[role]
    if (user.get("role") or "user") not in allowed:
        return err_resp("Acc\u00e8s refus\u00e9 : compte non autoris\u00e9 pour ce panel")
    token = create_access_token(user["id"])
    prefix = _url_prefix(request)
    resp = RedirectResponse(url=f"{prefix}/{role}", status_code=303)
    resp.set_cookie(
        key=COOKIE_PREFIX + role,
        value=token,
        max_age=12 * 3600,
        httponly=True,
        secure=True,
        samesite="lax",
        path="/",
    )
    # super_admin est autorisé sur le panel admin — on pose aussi ce cookie
    # pour que les pages partagées (/admin/support, /admin/settings, chat
    # transfert) fonctionnent depuis la sidebar superadmin sans ré-auth.
    if user.get("role") == "super_admin" and role != "admin":
        resp.set_cookie(
            key=COOKIE_PREFIX + "admin",
            value=token,
            max_age=12 * 3600,
            httponly=True,
            secure=True,
            samesite="lax",
            path="/",
        )
    return resp


@router.post("/web/{role}/logout")
async def panel_logout(role: str, request: Request):
    if role not in ALLOWED_ROLES_BY_PANEL:
        raise HTTPException(404)
    prefix = _url_prefix(request)
    resp = RedirectResponse(url=f"{prefix}/{role}" or f"/{role}", status_code=303)
    resp.delete_cookie(COOKIE_PREFIX + role, path="/")
    if role == "superadmin":
        # Cookie admin posé au login superadmin — on le retire aussi.
        resp.delete_cookie(COOKIE_PREFIX + "admin", path="/")
    return resp
