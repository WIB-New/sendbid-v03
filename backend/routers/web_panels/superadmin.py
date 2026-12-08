"""Web panels submodule (split from web_panels.py)."""
import logging
import datetime as _dt
from typing import Optional

from fastapi import Request, Form, Query, HTTPException
from fastapi.responses import HTMLResponse, RedirectResponse

from core.db import db, now_utc, iso, clean_doc
from core.security import verify_password, create_access_token, gen_id

from . import router, templates
from .utils import (
    _safe_date, _current_year, _url_prefix, _u, _marketing_ctx,
    _resolve_session, _panel_base_ctx, _login_page, _admin_kpis,
)


logger = logging.getLogger("sendbid.web_panels.superadmin")



from .utils import _paginate  # pagination partagée (utils.py, PAGE_SIZE=50)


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
    from services.wallets import primary_wallet
    wallet = await primary_wallet(user_id)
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


def _q_filter(request: Request, fields: list[str]) -> dict:
    """Filtre de recherche générique : ?q= → regex insensible à la casse
    sur une liste de champs. Retourne {} si pas de q."""
    q = (request.query_params.get("q") or "").strip()
    if not q:
        return {}
    import re as _re
    safe = _re.escape(q)
    return {"$or": [{f: {"$regex": safe, "$options": "i"}} for f in fields]}


@router.get("/web/superadmin/users", response_class=HTMLResponse)
async def superadmin_users(request: Request):
    query = _q_filter(request, ["full_name", "email", "phone", "profile_id"])
    users, pager = await _paginate(
        db.users, query, request,
        {"_id": 0, "password_hash": 0, "pin_hash": 0, "biometric_token": 0})
    ctx = await _super_ctx(request, "users", section_title="Utilisateurs",
                           users=_coerce_dates(users, "created_at"), pager=pager,
                           search_q=request.query_params.get("q", ""), search_placeholder="Nom, email, téléphone ou SBTag…")
    if not ctx:
        return _login_page(request, "superadmin")
    return templates.TemplateResponse("panels/admin.html", ctx)


def _coerce_dates(docs: list, *fields: str):
    """datetime → ISO string pour les templates qui slicent [:16]."""
    for d in docs:
        for f in fields:
            v = d.get(f)
            if isinstance(v, _dt.datetime):
                d[f] = v.isoformat()
    return docs


@router.get("/web/superadmin/agents", response_class=HTMLResponse)
async def superadmin_agents(request: Request):
    agents, pager = await _paginate(db.agents, {}, request)
    ctx = await _super_ctx(request, "agents", section_title="Agents",
                           agents=_coerce_dates(agents, "created_at", "approved_at"), pager=pager)
    if not ctx:
        return _login_page(request, "superadmin")
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/superadmin/transfers", response_class=HTMLResponse)
async def superadmin_transfers(request: Request):
    query = _q_filter(request, ["reference", "withdrawal_code", "beneficiary.full_name"])
    transfers, pager = await _paginate(db.transfers, query, request)
    ctx = await _super_ctx(request, "transfers", section_title="Transferts",
                           transfers=_coerce_dates(transfers, "created_at", "updated_at", "completed_at"), pager=pager,
                           search_q=request.query_params.get("q", ""), search_placeholder="Référence ou bénéficiaire…")
    if not ctx:
        return _login_page(request, "superadmin")
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/superadmin/auctions", response_class=HTMLResponse)
async def superadmin_auctions(request: Request):
    auctions, pager = await _paginate(db.transfers, {"status": "BIDDING"}, request)
    ctx = await _super_ctx(request, "auctions", section_title="Enchères live",
                           auctions=_coerce_dates(auctions, "created_at"), pager=pager)
    if not ctx:
        return _login_page(request, "superadmin")
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/superadmin/bids", response_class=HTMLResponse)
async def superadmin_bids(request: Request):
    bids, pager = await _paginate(db.bids, {}, request)
    ctx = await _super_ctx(request, "bids", section_title="Offres d'enchères",
                           bids=_coerce_dates(bids, "created_at"), pager=pager)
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
    notifications, pager = await _paginate(db.notifications, {}, request)
    ctx = await _super_ctx(request, "notifications", section_title="Notifications",
                           notifications=_coerce_dates(notifications, "created_at"), pager=pager)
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


@router.get("/web/superadmin/credit", response_class=HTMLResponse)
async def superadmin_credit_page(request: Request, user_id: str = Query(..., description="ID de l'utilisateur à créditer")):
    """Page de crédit wallet — miroir admin pour le superadmin."""
    user = await _resolve_session("superadmin", request)
    if not user:
        return _login_page(request, "superadmin")
    target = await db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0, "pin_hash": 0, "biometric_token": 0})
    if not target:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")
    from services.wallets import primary_wallet
    wallet = await primary_wallet(user_id) or {"balance": 0.0, "currency": "EUR"}
    ctx = _panel_base_ctx(request, "superadmin", user, section="wallets", target=target, wallet=wallet, sidebar_role_path="superadmin")
    return templates.TemplateResponse("panels/credit.html", ctx)


@router.post("/web/superadmin/credit", response_class=HTMLResponse)
async def superadmin_credit_submit(request: Request, user_id: str = Form(...), amount: str = Form(...), reason: str = Form(...)):
    """Crédit wallet atomique — miroir de l'endpoint admin pour superadmin."""
    user = await _resolve_session("superadmin", request)
    if not user:
        return _login_page(request, "superadmin")
    target = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not target:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")
    try:
        delta = float(amount.replace(",", "."))
    except ValueError:
        raise HTTPException(status_code=400, detail="Montant invalide")
    if delta <= 0:
        raise HTTPException(status_code=400, detail="Le montant doit être positif")
    from services.wallets import primary_wallet
    existing = await primary_wallet(user_id)
    currency = existing.get("currency") if existing else "EUR"
    if not existing:
        await db.wallets.insert_one({
            "id": gen_id(), "user_id": user_id, "balance": 0.0,
            "currency": currency, "is_primary": True, "created_at": iso(now_utc()),
        })
        existing = {"id": (await db.wallets.find_one({"user_id": user_id, "currency": currency}, {"_id": 0, "id": 1}) or {}).get("id")}
    old_balance = float((existing or {}).get("balance", 0))
    upd = await db.wallets.find_one_and_update(
        {"id": existing.get("id")},
        {"$inc": {"balance": delta}, "$set": {"updated_at": iso(now_utc())}},
        return_document=True,
    )
    new_balance = float((upd or {}).get("balance", old_balance + delta))
    await db.wallet_tx.insert_one({
        "id": gen_id(), "user_id": user_id, "type": "admin_adjustment",
        "amount": delta, "currency": currency,
        "counterparty": f"SuperAdmin ({user.get('email')})",
        "note": reason, "status": "completed",
        "created_at": iso(now_utc()),
    })
    await db.admin_audit_log.insert_one({
        "id": gen_id(), "actor_id": user.get("id"), "actor_role": user.get("role"),
        "actor_email": user.get("email"), "action": "wallet.adjust",
        "target_type": "wallet", "target_id": user_id,
        "before": {"balance": old_balance}, "after": {"balance": new_balance},
        "reason": reason, "created_at": iso(now_utc()),
    })
    try:
        from routers.notifications import create_notification
        await create_notification(user_id, "Ajustement de votre compte",
            f"Votre compte a été crédité de {delta:,.2f} {currency} par l'équipe SENDBID. Motif : {reason}", type_="wallet")
    except Exception:
        pass
    return RedirectResponse(url=f"{_url_prefix(request)}/superadmin/users?credit=ok&user_id={user_id}", status_code=303)


@router.get("/web/superadmin/audit", response_class=HTMLResponse)
async def superadmin_audit(request: Request):
    # Même page que /admin/audit : la table est alimentée en JS par
    # /admin-ops/audit-log — `movements` (docs bruts) n'était jamais rendu.
    ctx = await _super_ctx(request, "audit", section_title="Audit logs")
    if not ctx:
        return _login_page(request, "superadmin")
    return templates.TemplateResponse("panels/admin.html", ctx)
