"""Panels internes — L6 refonte (console interne).

Rôles : compliance (Conformité), finance (Finance), sav (Support), manager
(Manager opérations), guichetier (poste de travail guichet/commerce).

Chaque rôle ne voit que son périmètre ; super_admin garde un accès de secours.
Le template panels/internal.html est mutualisé ; la distinction visuelle
passe par les design tokens (ROLE_COLORS) et les sections servies.
"""
import datetime as _dt
import json
import os

from fastapi import Request, HTTPException
from fastapi.responses import HTMLResponse

from core.db import db, now_utc, iso

from . import router, templates
from .utils import (
    _resolve_session, _panel_base_ctx, _login_page, _paginate, _q_filter,
)

_COMM_CFG = os.path.join(os.path.dirname(__file__), "..", "..", "config", "commissions.json")


async def _ctx(request: Request, role: str, section: str, **extra):
    user = await _resolve_session(role, request)
    if not user:
        return None, None
    ctx = _panel_base_ctx(request, role, user, section=section, **extra)
    return user, ctx


async def _guichetier_agent(user: dict) -> dict:
    agent = await db.agents.find_one({"user_id": user["id"]}, {"_id": 0})
    if not agent or agent.get("agent_type") not in ("guichet", "commerce", "controller"):
        raise HTTPException(status_code=403, detail="Réservé aux guichetiers et agents commerce")
    return agent


# ──────────────────────────────────────────────────────────────────────
# CONFORMITÉ — file de dossiers : KYC, KYB agents, registre pays, audit
# ──────────────────────────────────────────────────────────────────────

@router.get("/web/compliance", response_class=HTMLResponse)
async def compliance_dashboard(request: Request):
    user, ctx = await _ctx(request, "compliance", "dashboard")
    if not user:
        return _login_page(request, "compliance")
    kyc_pending = await db.users.count_documents({"kyc_status": {"$in": ["pending", "submitted", "in_review"]}})
    kyb_pending = await db.agents.count_documents({"status": "pending_verification"})
    audits_24h = await db.admin_audit_log.count_documents(
        {"created_at": {"$gte": iso(now_utc() - _dt.timedelta(hours=24))}})
    from services import countries as _countries
    registry = await _countries.list_countries()
    blocked = [c for c in registry if c.get("status") == "blocked"]
    study = [c for c in registry if c.get("status") == "study"]
    aml_open = await db.compliance_alerts.count_documents({"status": "open"})
    ctx.update(
        section_title="Conformité — vue d'ensemble",
        kpis=[
            {"label": "Dossiers KYC en attente", "value": kyc_pending, "sub": "clients SENDBID"},
            {"label": "Dossiers KYB en attente", "value": kyb_pending, "sub": "agents PAYBID"},
            {"label": "Alertes AML ouvertes", "value": aml_open, "sub": "dépôts espèces suspects"},
            {"label": "Actions auditées (24 h)", "value": audits_24h, "sub": "journal append-only"},
            {"label": "Pays bloqués / en étude", "value": f"{len(blocked)} / {len(study)}", "sub": "registre L4"},
        ],
        alerts=[
            {"level": "err", "text": f"{aml_open} alerte(s) AML ouverte(s) — dépôts espèces ≥ 1 000 € ou cumul ≥ 3 000 €/jour à examiner dans « Alertes AML »."} if aml_open else None,
            {"level": "warn", "text": f"{len(blocked)} pays bloqués : " + ", ".join(c["code"] for c in blocked) + " — avis juridique requis avant toute activation."} if blocked else None,
            {"level": "info", "text": f"{len(study)} pays en étude : " + ", ".join(c["code"] for c in study)} if study else None,
        ],
    )
    return templates.TemplateResponse("panels/internal.html", ctx)


@router.get("/web/compliance/alerts", response_class=HTMLResponse)
async def compliance_alerts(request: Request):
    user, ctx = await _ctx(request, "compliance", "alerts")
    if not user:
        return _login_page(request, "compliance")
    status = request.query_params.get("status", "open")
    query = {} if status == "all" else {"status": status}
    docs, pager = await _paginate(db.compliance_alerts, query, request,
        {"_id": 0}, sort_field="created_at")
    ctx.update(
        section_title="Alertes AML — dépôts espèces",
        columns=["Date", "Client", "Montant", "Équiv. EUR", "Cumul jour", "Motif", "Statut"],
        rows=[[
            str(d.get("created_at") or "")[:16],
            f"{d.get('client_name') or '—'} ({d.get('client_profile_id') or '—'})",
            f"{d.get('amount', 0):,.0f} {d.get('currency') or ''}".replace(",", " "),
            f"{d.get('amount_eur', 0):,.0f} €".replace(",", " "),
            f"{d.get('day_total_eur', 0):,.0f} €".replace(",", " "),
            d.get("reason") or "—",
            {"pill": d.get("status") or "open"},
        ] for d in docs],
        pager=pager, empty_text="Aucune alerte AML.",
    )
    return templates.TemplateResponse("panels/internal.html", ctx)


@router.get("/web/compliance/kyc", response_class=HTMLResponse)
async def compliance_kyc(request: Request):
    user, ctx = await _ctx(request, "compliance", "kyc")
    if not user:
        return _login_page(request, "compliance")
    query = {"kyc_status": {"$in": ["pending", "submitted", "in_review"]}}
    query.update(_q_filter(request, ["full_name", "email", "profile_id"]))
    docs, pager = await _paginate(db.users, query, request,
        {"_id": 0, "password_hash": 0, "pin_hash": 0, "biometric_token": 0})
    ctx.update(
        section_title="File KYC — dossiers en attente",
        columns=["Utilisateur", "Email", "SBTag", "Palier", "Statut", "Soumis le"],
        rows=[[
            d.get("full_name") or "—", d.get("email") or "—",
            d.get("profile_id") or "—", str(d.get("kyc_tier") or 0),
            {"pill": d.get("kyc_status") or "pending"},
            str(d.get("kyc_submitted_at") or d.get("created_at") or "")[:16],
        ] for d in docs],
        pager=pager, empty_text="Aucun dossier KYC en attente.",
        search_q=request.query_params.get("q", ""),
        search_placeholder="Nom, email ou SBTag…",
    )
    return templates.TemplateResponse("panels/internal.html", ctx)


@router.get("/web/compliance/kyb", response_class=HTMLResponse)
async def compliance_kyb(request: Request):
    user, ctx = await _ctx(request, "compliance", "kyb")
    if not user:
        return _login_page(request, "compliance")
    query = {"status": "pending_verification"}
    query.update(_q_filter(request, ["full_name", "agency_name", "email"]))
    docs, pager = await _paginate(db.agents, query, request)
    ctx.update(
        section_title="File KYB — agents en attente de validation",
        columns=["Agent", "Agence", "Type", "Ville", "Pays", "Statut", "Inscrit le"],
        rows=[[
            d.get("full_name") or "—", d.get("agency_name") or d.get("legal_name") or "—",
            {"pill": d.get("agent_type") or "own"},
            d.get("city") or "—", d.get("country_code") or d.get("country") or "—",
            {"pill": d.get("status") or "pending"},
            str(d.get("created_at") or "")[:16],
        ] for d in docs],
        pager=pager, empty_text="Aucun agent en attente de validation.",
        search_q=request.query_params.get("q", ""),
        search_placeholder="Nom ou agence…",
    )
    return templates.TemplateResponse("panels/internal.html", ctx)


@router.get("/web/compliance/countries", response_class=HTMLResponse)
async def compliance_countries(request: Request):
    user, ctx = await _ctx(request, "compliance", "countries")
    if not user:
        return _login_page(request, "compliance")
    from services import countries as _countries
    registry = sorted(await _countries.list_countries(),
                      key=lambda c: (c.get("status") != "blocked", c.get("status") != "study", c.get("code", "")))
    ctx.update(
        section_title="Registre des pays — statuts réglementaires",
        columns=["Code", "Pays", "Devise", "Statut", "Vague", "Licence", "Sanctions", "Revue"],
        rows=[[
            c.get("code") or "—", c.get("name") or "—", c.get("currency") or "—",
            {"pill": c.get("status") or "—"},
            str(c.get("wave") or "—"), c.get("license") or "—",
            ", ".join(c.get("sanctions_lists") or []) or "—",
            "⚠ à revoir" if c.get("review_required") else ("📋 " + (c.get("legal_review") or ""))[:60] or "—",
        ] for c in registry],
        empty_text="Registre vide.",
    )
    return templates.TemplateResponse("panels/internal.html", ctx)


@router.get("/web/compliance/audit", response_class=HTMLResponse)
async def compliance_audit(request: Request):
    user, ctx = await _ctx(request, "compliance", "audit")
    if not user:
        return _login_page(request, "compliance")
    # Collection réelle des écrits : admin_audit_log (audit_logs n'est
    # jamais alimentée — la page était vide à vie).
    docs, pager = await _paginate(db.admin_audit_log, {}, request)
    ctx.update(
        section_title="Journal d'audit — actions sensibles (append-only)",
        columns=["Date", "Acteur", "Rôle", "Action", "Ressource", "Détail"],
        rows=[[
            str(d.get("created_at") or "")[:19],
            d.get("actor_email") or d.get("actor_id") or "—", d.get("actor_role") or "—",
            {"pill": d.get("action") or "—"},
            f"{d.get('target_type') or '—'}:{d.get('target_id') or '—'}",
            str(d.get("reason") or "")[:80],
        ] for d in docs],
        pager=pager, empty_text="Aucun événement audité pour le moment.",
    )
    return templates.TemplateResponse("panels/internal.html", ctx)


# ──────────────────────────────────────────────────────────────────────
# FINANCE — volumes, frais, payouts, configuration des commissions
# ──────────────────────────────────────────────────────────────────────

@router.get("/web/finance", response_class=HTMLResponse)
async def finance_dashboard(request: Request):
    user, ctx = await _ctx(request, "finance", "dashboard")
    if not user:
        return _login_page(request, "finance")
    vol = fees = 0.0
    async for x in db.transfers.aggregate([
        {"$match": {"status": "COMPLETED"}},
        {"$group": {"_id": None, "v": {"$sum": "$send_amount"}, "f": {"$sum": "$fee_amount"}}},
    ]):
        vol, fees = float(x.get("v") or 0), float(x.get("f") or 0)
    payouts_pending = await db.payout_requests.count_documents({"status": "PENDING"})
    payout_amt = 0.0
    async for x in db.payout_requests.aggregate([
        {"$match": {"status": "PENDING"}}, {"$group": {"_id": None, "t": {"$sum": "$amount"}}}]):
        payout_amt = float(x.get("t") or 0)
    float_total = 0.0
    async for x in db.agent_floats.aggregate([{"$group": {"_id": None, "t": {"$sum": "$balance"}}}]):
        float_total += float(x.get("t") or 0)
    ctx.update(
        section_title="Finance — vue d'ensemble",
        kpis=[
            {"label": "Volume transféré", "value": f"{vol:,.0f}".replace(",", " "), "sub": "transferts COMPLETED"},
            {"label": "Frais encaissés", "value": f"{fees:,.2f}".replace(",", " "), "sub": "revenus plateforme + réseau"},
            {"label": "Payouts en attente", "value": payouts_pending, "sub": f"{payout_amt:,.2f} à traiter".replace(",", " ")},
            {"label": "Float agents déclaré", "value": f"{float_total:,.0f}".replace(",", " "), "sub": "caisses du réseau"},
        ],
    )
    return templates.TemplateResponse("panels/internal.html", ctx)


@router.get("/web/finance/payouts", response_class=HTMLResponse)
async def finance_payouts(request: Request):
    user, ctx = await _ctx(request, "finance", "payouts")
    if not user:
        return _login_page(request, "finance")
    query = _q_filter(request, ["method", "currency"])
    docs, pager = await _paginate(db.payout_requests, query, request)
    ctx.update(
        section_title="Payouts — retraits et versements",
        columns=["Date", "Utilisateur", "Méthode", "Montant", "Frais", "Devise", "Statut"],
        rows=[[
            str(d.get("created_at") or "")[:16], d.get("user_id") or "—",
            {"pill": d.get("method") or "—"},
            f"{float(d.get('amount') or 0):,.2f}".replace(",", " "),
            f"{float(d.get('fee') or 0):,.2f}".replace(",", " "),
            d.get("currency") or "—", {"pill": d.get("status") or "—"},
        ] for d in docs],
        pager=pager, empty_text="Aucun payout enregistré.",
    )
    return templates.TemplateResponse("panels/internal.html", ctx)


@router.get("/web/finance/commissions", response_class=HTMLResponse)
async def finance_commissions(request: Request):
    user, ctx = await _ctx(request, "finance", "commissions")
    if not user:
        return _login_page(request, "finance")
    try:
        with open(_COMM_CFG, encoding="utf-8") as f:
            cfg = json.load(f)
    except Exception:
        cfg = {}
    defaults = cfg.get("defaults", {})
    ctx.update(
        section_title="Commissions — configuration en vigueur (config/commissions.json)",
        columns=["Opération", "Frais %", "Min", "Fixe (EUR)", "Fournisseur", "Répartition"],
        rows=[[
            {"pill": op},
            f"{c.get('fee_pct', c.get('suggested_fee_pct', 0))} %" if "fee_flat_eur" not in c else "—",
            f"{c.get('min_fee', '—')}",
            f"{c.get('fee_flat_eur', '—')}",
            f"{c.get('provider_fee_pct', 0)} % + {c.get('provider_fee_fixed_eur', 0)} €" if c.get("provider_fee_pct") or c.get("provider_fee_fixed_eur") else "—",
            " · ".join(f"{r} {int(p*100)}%" for r, p in (c.get("shares") or {}).items()),
        ] for op, c in defaults.items()],
        alerts=[{"level": "info", "text": "Lecture seule — la modification passe par config/commissions.json + redémarrage, ou par l'endpoint admin dédié (lot suivant)."}],
        empty_text="Configuration absente.",
    )
    return templates.TemplateResponse("panels/internal.html", ctx)


# ──────────────────────────────────────────────────────────────────────
# SAV — file de tickets séparée client/agent (L9), litiges
# ──────────────────────────────────────────────────────────────────────

async def _ticket_queue(queue: str) -> list:
    """Tickets ouverts d'une file (L9 : champ queue posé à la création du ticket ;
    repli sur le rôle utilisateur pour les tickets antérieurs au champ)."""
    if queue == "agent":
        agent_ids = [u["id"] async for u in db.users.find(
            {"role": {"$in": ["agent", "super_agent"]}}, {"id": 1})]
        q = {"status": "open", "$or": [{"queue": "agent"}, {"queue": {"$exists": False}, "user_id": {"$in": agent_ids}}]}
    else:
        agent_ids = [u["id"] async for u in db.users.find(
            {"role": {"$in": ["agent", "super_agent"]}}, {"id": 1})]
        q = {"status": "open", "$or": [{"queue": "client"}, {"queue": {"$exists": False}, "user_id": {"$nin": agent_ids}}]}
    return await db.support_tickets.find(q, {"_id": 0}).sort("created_at", -1).to_list(100)


@router.get("/web/sav", response_class=HTMLResponse)
async def sav_dashboard(request: Request):
    user, ctx = await _ctx(request, "sav", "dashboard")
    if not user:
        return _login_page(request, "sav")
    client_tickets = await _ticket_queue("client")
    agent_tickets = await _ticket_queue("agent")
    escalated = await db.support_tickets.count_documents({"status": "open", "escalation_level": {"$gt": 0}})
    disputes_open = await db.disputes.count_documents({"status": {"$in": ["open", "OPEN", "pending"]}})
    ctx.update(
        section_title="SAV — files d'attente",
        kpis=[
            {"label": "Tickets clients", "value": len(client_tickets), "sub": "file SENDBID"},
            {"label": "Tickets agents", "value": len(agent_tickets), "sub": "file PAYBID"},
            {"label": "Escalades actives", "value": escalated, "sub": "niveau > 0"},
            {"label": "Litiges ouverts", "value": disputes_open, "sub": "disputes"},
        ],
    )
    return templates.TemplateResponse("panels/internal.html", ctx)


@router.get("/web/sav/tickets", response_class=HTMLResponse)
async def sav_tickets(request: Request):
    user, ctx = await _ctx(request, "sav", "tickets")
    if not user:
        return _login_page(request, "sav")
    queue = request.query_params.get("queue", "client")
    tickets = await _ticket_queue(queue if queue in ("client", "agent") else "client")
    user_ids = {t.get("user_id") for t in tickets}
    users = {u["id"]: u async for u in db.users.find(
        {"id": {"$in": list(user_ids)}}, {"_id": 0, "id": 1, "full_name": 1, "profile_id": 1, "role": 1})}
    ctx.update(
        section_title=f"Tickets — file {queue.upper()}",
        tabs=[{"label": "Clients SENDBID", "href": "?queue=client", "active": queue == "client"},
              {"label": "Agents PAYBID", "href": "?queue=agent", "active": queue == "agent"}],
        columns=["Ouvert le", "Utilisateur", "SBTag", "File", "Niveau", "Statut"],
        rows=[[
            str(t.get("created_at") or "")[:16],
            (users.get(t.get("user_id")) or {}).get("full_name") or t.get("user_id") or "—",
            (users.get(t.get("user_id")) or {}).get("profile_id") or "—",
            {"pill": queue},
            str(t.get("escalation_level") or 0),
            {"pill": t.get("status") or "open"},
        ] for t in tickets],
        empty_text="Aucun ticket ouvert dans cette file.",
    )
    return templates.TemplateResponse("panels/internal.html", ctx)


# ──────────────────────────────────────────────────────────────────────
# MANAGER — supervision réseau : agents en attente, escalades, floats
# ──────────────────────────────────────────────────────────────────────

@router.get("/web/manager", response_class=HTMLResponse)
async def manager_dashboard(request: Request):
    user, ctx = await _ctx(request, "manager", "dashboard")
    if not user:
        return _login_page(request, "manager")
    total_agents = await db.agents.count_documents({})
    active_agents = await db.agents.count_documents({"status": "approved", "available": True})
    pending_agents = await db.agents.count_documents({"status": "pending_verification"})
    escalated = await db.support_tickets.count_documents({"status": "open", "escalation_level": {"$gt": 0}})
    ctx.update(
        section_title="Manager — supervision du réseau PAYBID",
        kpis=[
            {"label": "Agents au total", "value": total_agents, "sub": "tous types"},
            {"label": "Agents actifs", "value": active_agents, "sub": "approved + disponibles"},
            {"label": "En attente de validation", "value": pending_agents, "sub": "dossiers KYB"},
            {"label": "Escalades à traiter", "value": escalated, "sub": "tickets niveau > 0"},
        ],
    )
    return templates.TemplateResponse("panels/internal.html", ctx)


@router.get("/web/manager/agents", response_class=HTMLResponse)
async def manager_agents(request: Request):
    user, ctx = await _ctx(request, "manager", "agents")
    if not user:
        return _login_page(request, "manager")
    query = _q_filter(request, ["full_name", "agency_name", "profile_id"])
    docs, pager = await _paginate(db.agents, query, request)
    ctx.update(
        section_title="Réseau d'agents",
        columns=["Agent", "Type", "Agence", "Ville", "Pays", "Disponible", "Statut"],
        rows=[[
            d.get("full_name") or "—", {"pill": d.get("agent_type") or "own"},
            d.get("agency_name") or "—", d.get("city") or "—",
            d.get("country_code") or d.get("country") or "—",
            "✅" if d.get("available") else "—",
            {"pill": d.get("status") or "—"},
        ] for d in docs],
        pager=pager, empty_text="Aucun agent.",
        search_q=request.query_params.get("q", ""),
        search_placeholder="Nom, agence ou PBTag…",
    )
    return templates.TemplateResponse("panels/internal.html", ctx)


@router.get("/web/manager/escalations", response_class=HTMLResponse)
async def manager_escalations(request: Request):
    user, ctx = await _ctx(request, "manager", "escalations")
    if not user:
        return _login_page(request, "manager")
    docs = await db.support_tickets.find(
        {"status": "open", "escalation_level": {"$gt": 0}}, {"_id": 0}
    ).sort("escalated_at", -1).to_list(100)
    user_ids = {t.get("user_id") for t in docs}
    users = {u["id"]: u async for u in db.users.find(
        {"id": {"$in": list(user_ids)}}, {"_id": 0, "id": 1, "full_name": 1, "role": 1})}
    ctx.update(
        section_title="Escalades — tickets remontés au manager",
        columns=["Escaladé le", "Utilisateur", "Rôle", "Niveau", "Ticket"],
        rows=[[
            str(t.get("escalated_at") or t.get("updated_at") or "")[:16],
            (users.get(t.get("user_id")) or {}).get("full_name") or t.get("user_id") or "—",
            {"pill": (users.get(t.get("user_id")) or {}).get("role") or "user"},
            str(t.get("escalation_level") or 0),
            t.get("id") or "—",
        ] for t in docs],
        empty_text="Aucune escalade en cours.",
    )
    return templates.TemplateResponse("panels/internal.html", ctx)


# ──────────────────────────────────────────────────────────────────────
# GUICHETIER — poste de travail : caisse propre, mouvements du jour
# ──────────────────────────────────────────────────────────────────────

@router.get("/web/guichetier", response_class=HTMLResponse)
async def guichetier_dashboard(request: Request):
    user = await _resolve_session("guichetier", request)
    if not user:
        return _login_page(request, "guichetier")
    agent = await _guichetier_agent(user)
    floats = await db.agent_floats.find({"agent_id": agent["id"]}, {"_id": 0}).to_list(20)
    today = iso(now_utc().replace(hour=0, minute=0, second=0, microsecond=0))
    moves = await db.agent_float_movements.find(
        {"agent_id": agent["id"], "created_at": {"$gte": today}}, {"_id": 0}
    ).sort("created_at", -1).to_list(50)
    ctx = _panel_base_ctx(request, "guichetier", user, section="dashboard",
        section_title=f"Poste guichet — {agent.get('guichet_label') or agent.get('full_name')}",
        kpis=[
            {"label": "Caisse", "value": f"{float(f['balance']):,.0f} {f['currency']}".replace(",", " "), "sub": f.get("currency")}
            for f in (floats or [{"balance": 0, "currency": "XOF"}])
        ] + [{"label": "Mouvements aujourd'hui", "value": len(moves), "sub": "caisse"}],
        columns=["Heure", "Type", "Montant", "Motif", "Solde après"],
        rows=[[
            str(m.get("created_at") or "")[11:19],
            {"pill": m.get("movement_type") or "—"},
            f"{float(m.get('amount_signed') or 0):+,.2f}".replace(",", " "),
            str(m.get("reason") or "")[:60],
            f"{float(m.get('balance_after') or 0):,.2f}".replace(",", " "),
        ] for m in moves],
        empty_text="Aucun mouvement de caisse aujourd'hui.",
    )
    return templates.TemplateResponse("panels/internal.html", ctx)
