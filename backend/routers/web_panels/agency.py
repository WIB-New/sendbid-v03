"""
Web panel — Agence Manager (Message 676 Point 5).

Vue dédiée au gestionnaire d'agence (rôle `agent_admin` ou `super_agent`) qui pilote :
- L'agence-mère (établissement physique)
- Ses guichets (sous-caisses / cash-boxes)
- Les opérations en entrée/sortie de chaque guichet
- Les transferts assignés à son réseau

Path : `/api/web/agency` (protégé par session role=agent_admin ou super_agent).
"""
import logging
from typing import Optional

from fastapi import Request
from fastapi.responses import HTMLResponse

from core.db import db

from . import router, templates
from .utils import _resolve_session, _panel_base_ctx, _login_page, _paginate

logger = logging.getLogger("sendbid.web_panels.agency")


async def _agency_ctx(request: Request, section: str, section_title: str, **extra):
    """Résout la session agency et prépare le contexte de template."""
    user = await _resolve_session("agency", request)
    if not user:
        return None, _login_page(request, "agency")
    # Charge les guichets rattachés (agents dont parent_agent_id = current user)
    guichets = await db.agents.find({"parent_agent_id": user.get("id")}, {"_id": 0}).sort("created_at", -1).to_list(200)
    # Métriques rapides
    total_cash = sum(float(g.get("cash_balance", 0)) for g in guichets)
    kpis = {
        "guichets_total": len(guichets),
        "guichets_available": sum(1 for g in guichets if g.get("available")),
        "cash_total": round(total_cash, 2),
    }
    ctx = _panel_base_ctx(request, "agency", user, section=section, section_title=section_title,
                          guichets=guichets, kpis=kpis, **extra)
    return ctx, None


@router.get("/web/agency", response_class=HTMLResponse)
async def agency_dashboard(request: Request):
    ctx, redir = await _agency_ctx(request, "dashboard", "Tableau de bord agence")
    if redir:
        return redir
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/agency/guichets", response_class=HTMLResponse)
async def agency_guichets(request: Request):
    ctx, redir = await _agency_ctx(request, "guichets", "Guichets de l'agence")
    if redir:
        return redir
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/agency/operations", response_class=HTMLResponse)
async def agency_operations(request: Request):
    ctx, redir = await _agency_ctx(request, "operations", "Opérations")
    if redir:
        return redir
    # Récupère toutes les opérations récentes des guichets rattachés
    guichet_ids = [g["id"] for g in ctx["guichets"]]
    if guichet_ids:
        operations, pager = await _paginate(db.agent_float_movements, {"agent_id": {"$in": guichet_ids}}, request)
        ctx["pager"] = pager
    else:
        operations = []
    ctx["operations"] = operations
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/agency/transfers", response_class=HTMLResponse)
async def agency_transfers(request: Request):
    ctx, redir = await _agency_ctx(request, "transfers", "Transferts du réseau")
    if redir:
        return redir
    guichet_ids = [g["id"] for g in ctx["guichets"]]
    if guichet_ids:
        transfers, pager = await _paginate(db.transfers, {"agent_id": {"$in": guichet_ids}}, request)
        ctx["pager"] = pager
    else:
        transfers = []
    ctx["transfers"] = transfers
    return templates.TemplateResponse("panels/admin.html", ctx)
