"""Web panel — actions opérationnelles du guichet/agent PAYBID sur PC.

Le panel `/web/agent` était historiquement en lecture seule (dashboards). Les
guichetiers d'agence travaillent sur PC — ce module expose les mêmes actions
que l'app PAYBID, en appelant DIRECTEMENT les fonctions métier des routers
`routers/agent/*` (la session panel restitue le même objet `user` que le JWT).

Actions couvertes :
- Enchères : enchérir / accepter / décliner (à l'aveugle — le plafond client
  n'est JAMAIS transmis au template, même règle que sur mobile).
- Remise : vérifier le code (identité bénéficiaire) → confirmer la remise.
- Scan unifié : code 10 chiffres transfert, QR retrait wallet, QR recharge.
- Caisse : encaissement client (cash-in) et décaissement par code (cash-out) —
  PIN agent requis comme dans l'app (require_transaction_auth côté métier).

Flash léger : les POST redirigent vers la page d'origine avec ?ok= / ?err=
qui sont affichés en bandeau par le template.
"""
from __future__ import annotations

import logging
from typing import Optional
from urllib.parse import quote

from fastapi import HTTPException, Request, Form
from fastapi.responses import HTMLResponse, RedirectResponse

from core.db import db

from . import router, templates
from .utils import _resolve_session, _panel_base_ctx, _login_page, _u, _agent_record

logger = logging.getLogger("sendbid.web_panels.agent_ops")

# Statuts où la remise est possible (aligné routers/agent/transfers.py)
_REMITTABLE = {"AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP"}


def _redir(request: Request, path: str, ok: Optional[str] = None, err: Optional[str] = None) -> RedirectResponse:
    q = ""
    if ok:
        q = f"?ok={quote(ok)}"
    elif err:
        q = f"?err={quote(err)}"
    return RedirectResponse(url=_u(request, path) + q, status_code=303)


async def _session_agent(request: Request):
    """Session panel + fiche agent — None si non connecté."""
    user = await _resolve_session("agent", request)
    if not user:
        return None, None
    return user, (await _agent_record(user) or {})


def _flash(request: Request) -> dict:
    return {"ok": request.query_params.get("ok"), "err": request.query_params.get("err")}


# ─────────────────────────────────────────────────────────────────────────────
# Page comptoir — scan + caisse
# ─────────────────────────────────────────────────────────────────────────────

@router.get("/web/agent/operations", response_class=HTMLResponse)
async def agent_operations(request: Request):
    user, agent = await _session_agent(request)
    if not user:
        return _login_page(request, "agent")
    floats = await db.agent_floats.find({"agent_id": agent.get("id", "_")}, {"_id": 0}).to_list(20)
    ctx = _panel_base_ctx(request, "agent", user, section="operations",
                          section_title="Comptoir", agent=agent, floats=floats, **_flash(request))
    return templates.TemplateResponse("panels/agent.html", ctx)


@router.post("/web/agent/scan/resolve", response_class=HTMLResponse)
async def agent_scan_resolve(request: Request, code: str = Form(...)):
    """Résout le code scanné/saisi → page de confirmation adaptée au type."""
    user, agent = await _session_agent(request)
    if not user:
        return _login_page(request, "agent")
    from routers.agent.wallet_qr import resolve_scanned_code
    try:
        res = await resolve_scanned_code({"code": code}, user)
    except HTTPException as e:
        return _redir(request, "/agent/operations", err=str(e.detail))

    kind = res.get("kind")
    if kind == "transfer":
        # Un transfert : on bascule sur le flux de remise classique
        return _redir(request, f"/agent/remise/{res['id']}?code={quote(code.strip())}")
    ctx = _panel_base_ctx(request, "agent", user, section="scan_confirm",
                          section_title="Confirmer l'opération", agent=agent,
                          resolved=res, code=code.strip(), **_flash(request))
    return templates.TemplateResponse("panels/agent.html", ctx)


@router.post("/web/agent/wallet-qr/complete")
async def agent_wallet_qr_complete(request: Request, qr_token: str = Form(...), pin: str = Form("")):
    user, agent = await _session_agent(request)
    if not user:
        return _login_page(request, "agent")
    from routers.agent.wallet_qr import complete_wallet_qr
    try:
        res = await complete_wallet_qr({"qr_token": qr_token, "pin": pin or None}, user)
    except HTTPException as e:
        return _redir(request, "/agent/operations", err=str(e.detail))
    return _redir(request, "/agent/operations",
                  ok=f"Opération confirmée — {res.get('amount', '')} {res.get('currency', '')}.".strip())


# ─────────────────────────────────────────────────────────────────────────────
# Remise d'un transfert — vérifier le code (identité) → confirmer
# ─────────────────────────────────────────────────────────────────────────────

@router.get("/web/agent/remise/{transfer_id}", response_class=HTMLResponse)
async def agent_remise_page(request: Request, transfer_id: str, code: str = ""):
    user, agent = await _session_agent(request)
    if not user:
        return _login_page(request, "agent")
    t = await db.transfers.find_one({"id": transfer_id}, {"_id": 0})
    if not t:
        return _redir(request, "/agent/transfers", err="Transfert introuvable.")
    ctx = _panel_base_ctx(request, "agent", user, section="remise",
                          section_title="Remise au bénéficiaire", agent=agent,
                          tx=t, prefill_code=code, **_flash(request))
    return templates.TemplateResponse("panels/agent.html", ctx)


@router.post("/web/agent/remise/{transfer_id}/verify", response_class=HTMLResponse)
async def agent_remise_verify(request: Request, transfer_id: str, code: str = Form(...)):
    """Étape 1 : vérifie le code → affiche l'identité du bénéficiaire."""
    user, agent = await _session_agent(request)
    if not user:
        return _login_page(request, "agent")
    from routers.agent.transfers import verify_withdrawal_code
    from routers.agent.models import CompleteIn
    try:
        res = await verify_withdrawal_code(transfer_id, CompleteIn(code=code), user)
    except HTTPException as e:
        return _redir(request, f"/agent/remise/{transfer_id}", err=str(e.detail))
    t = await db.transfers.find_one({"id": transfer_id}, {"_id": 0})
    ctx = _panel_base_ctx(request, "agent", user, section="remise_confirm",
                          section_title="Confirmer la remise", agent=agent,
                          tx=t, verified=res, code=code.strip(), **_flash(request))
    return templates.TemplateResponse("panels/agent.html", ctx)


@router.post("/web/agent/remise/{transfer_id}/complete")
async def agent_remise_complete(request: Request, transfer_id: str, code: str = Form(...), pin: str = Form("")):
    """Étape 2 : remise effective — débit caisse + statut COMPLETED (atomique)."""
    user, agent = await _session_agent(request)
    if not user:
        return _login_page(request, "agent")
    from routers.agent.transfers import complete_transfer
    from routers.agent.models import CompleteIn
    try:
        await complete_transfer(transfer_id, CompleteIn(code=code), user)
    except HTTPException as e:
        return _redir(request, f"/agent/remise/{transfer_id}", err=str(e.detail))
    return _redir(request, "/agent/transfers", ok="Remise confirmée — transfert complété et commission créditée.")


# ─────────────────────────────────────────────────────────────────────────────
# Enchères — enchérir / accepter / décliner (à l'aveugle)
# ─────────────────────────────────────────────────────────────────────────────

@router.post("/web/agent/auctions/{transfer_id}/bid")
async def agent_web_bid(request: Request, transfer_id: str,
                        bid_fee_percent: float = Form(..., gt=0, allow_inf_nan=False), eta_minutes: int = Form(30, gt=0, le=1440), pin: str = Form(...)):
    user, agent = await _session_agent(request)
    if not user:
        return _login_page(request, "agent")
    from routers.agent.auctions import place_bid
    from routers.agent.models import BidIn
    try:
        await place_bid(transfer_id, BidIn(transfer_id=transfer_id,
                                           bid_fee_percent=bid_fee_percent,
                                           eta_minutes=eta_minutes, pin=pin), user)
    except HTTPException as e:
        return _redir(request, "/agent/auctions", err=str(e.detail))
    return _redir(request, "/agent/auctions", ok=f"Offre envoyée à {bid_fee_percent}% — en attente de sélection.")


@router.post("/web/agent/auctions/{transfer_id}/accept")
async def agent_web_accept(request: Request, transfer_id: str, pin: str = Form(...)):
    user, agent = await _session_agent(request)
    if not user:
        return _login_page(request, "agent")
    from routers.agent.auctions import accept_auction
    try:
        await accept_auction(transfer_id, user, {"pin": pin})
    except HTTPException as e:
        return _redir(request, "/agent/auctions", err=str(e.detail))
    return _redir(request, "/agent/transfers", ok="Offre acceptée — vous êtes assigné au transfert.")


@router.post("/web/agent/auctions/{transfer_id}/decline")
async def agent_web_decline(request: Request, transfer_id: str):
    user, agent = await _session_agent(request)
    if not user:
        return _login_page(request, "agent")
    from routers.agent.auctions import decline_auction
    try:
        await decline_auction(transfer_id, user)
    except HTTPException as e:
        return _redir(request, "/agent/auctions", err=str(e.detail))
    return _redir(request, "/agent/auctions", ok="Offre déclinée.")


# ─────────────────────────────────────────────────────────────────────────────
# Caisse — encaissement client (cash-in) / décaissement par code (cash-out)
# ─────────────────────────────────────────────────────────────────────────────

@router.post("/web/agent/cashin")
async def agent_web_cashin(request: Request, profile_id: str = Form(...),
                           amount: float = Form(...), pin: str = Form(...)):
    user, agent = await _session_agent(request)
    if not user:
        return _login_page(request, "agent")
    from routers.agent.agency import agency_cashin
    try:
        await agency_cashin({"profile_id": profile_id, "amount": amount, "pin": pin}, user)
    except HTTPException as e:
        return _redir(request, "/agent/operations", err=str(e.detail))
    return _redir(request, "/agent/operations", ok=f"Encaissement de {amount} enregistré — en attente de la validation PIN du client {profile_id.upper()}.")


@router.post("/web/agent/cashout")
async def agent_web_cashout(request: Request, withdrawal_code: str = Form(...), pin: str = Form(...)):
    user, agent = await _session_agent(request)
    if not user:
        return _login_page(request, "agent")
    from routers.agent.agency import agency_cashout
    try:
        res = await agency_cashout({"withdrawal_code": withdrawal_code, "pin": pin}, user)
    except HTTPException as e:
        return _redir(request, "/agent/operations", err=str(e.detail))
    return _redir(request, "/agent/operations",
                  ok=f"Décaissement confirmé — {res.get('amount')} {res.get('currency')} remis.")
