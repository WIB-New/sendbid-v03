"""Web panels submodule (split from web_panels.py)."""
import logging
from typing import Optional

from fastapi import Request, Form, Query, HTTPException
from fastapi.responses import HTMLResponse, RedirectResponse, Response

from core.db import db, now_utc, iso, clean_doc
from core.security import verify_password, create_access_token, gen_id

from . import router, templates
import datetime as _dt
from .utils import (
    _safe_date, _current_year, _url_prefix, _u, _marketing_ctx,
    _resolve_session, _panel_base_ctx, _login_page, _admin_kpis, _paginate, _q_filter,
)


logger = logging.getLogger("sendbid.web_panels.admin")


@router.get("/web/admin", response_class=HTMLResponse)
async def admin_dashboard(request: Request):
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
    kpis = await _admin_kpis()
    recent_transfers = await db.transfers.find({}, {"_id": 0}).sort("created_at", -1).to_list(10)
    recent_agents = await db.agents.find({}, {"_id": 0}).sort("created_at", -1).to_list(8)

    # ── Centre d'alertes consolidé : tout ce qui demande une action admin ──
    pending_q = {"status": {"$nin": ["verified", "rejected", "delivered"]}}
    alerts = {
        "cash_requests": await db.cash_recharge_requests.count_documents(pending_q),
        "loan_requests": await db.loan_requests.count_documents({"status": {"$in": ["pending", "in_progress"]}}),
        "open_disputes": await db.disputes.count_documents({"status": {"$in": ["open", "investigating"]}}),
        "bidding_stuck": await db.transfers.count_documents({"status": "BIDDING", "bidding_started_at": {"$lt": iso(now_utc() - _dt.timedelta(minutes=15))}}),
        "pending_agents": await db.agents.count_documents({"status": "pending_verification"}),
        "pending_kyc": await db.users.count_documents({"kyc_status": "pending"}),
        "limit_requests": await db.limit_upgrade_requests.count_documents({"status": "pending"}),
        "support_tickets": await db.support_tickets.count_documents({"status": "open"}),
    }
    alerts["total"] = sum(v for k, v in alerts.items() if k != "total")
    latest_requests = await db.cash_recharge_requests.find(pending_q, {"_id": 0}).sort("created_at", -1).to_list(5)

    ctx = _panel_base_ctx(request, "admin", user, section="dashboard",
                          kpis=kpis, recent_transfers=recent_transfers, recent_agents=recent_agents,
                          alerts=alerts, latest_requests=latest_requests)
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/admin/users", response_class=HTMLResponse)
async def admin_users(request: Request):
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
    users, pager = await _paginate(db.users, _q_filter(request, ["full_name", "email", "phone", "profile_id"]), request,
        {"_id": 0, "password_hash": 0, "pin_hash": 0, "biometric_token": 0})
    # Coerce datetime fields to ISO string for the template
    for u in users:
        ca = u.get("created_at")
        if isinstance(ca, _dt.datetime):
            u["created_at"] = ca.isoformat()
    ctx = _panel_base_ctx(request, "admin", user, section="users", section_title="Utilisateurs", users=users, pager=pager,
                          search_q=request.query_params.get("q", ""), search_placeholder="Nom, email, téléphone ou SBTag…")
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/admin/users/{user_id}", response_class=HTMLResponse)
async def admin_user_detail(request: Request, user_id: str):
    """Page de gestion complète d'un compte : identité, wallet, actions
    admin (crédit, KYC, PIN, MDP, suspension, suppression) + historiques."""
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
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
        request, "admin", user, section="users",
        section_title=f"Compte — {target.get('full_name') or target.get('email')}",
        target=target, wallet=wallet, transfers=transfers, notifs=notifs,
        flash=request.query_params.get("ok"),
    )
    return templates.TemplateResponse("panels/user_detail.html", ctx)


@router.get("/web/admin/agents", response_class=HTMLResponse)
async def admin_agents(request: Request):
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
    agents, pager = await _paginate(db.agents, {}, request)
    ctx = _panel_base_ctx(request, "admin", user, section="agents", section_title="Agents", agents=agents, pager=pager)
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/admin/transfers", response_class=HTMLResponse)
async def admin_transfers(request: Request):
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
    transfers, pager = await _paginate(db.transfers, _q_filter(request, ["reference", "withdrawal_code", "beneficiary.full_name"]), request)
    ctx = _panel_base_ctx(request, "admin", user, section="transfers", section_title="Transferts", transfers=transfers, pager=pager,
                          search_q=request.query_params.get("q", ""), search_placeholder="Référence ou bénéficiaire…")
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/install", response_class=HTMLResponse)
async def install_page(request: Request):
    """Page publique pour installer/tester SENDBID via Expo Go ou télécharger les APK."""
    host = request.headers.get("host", "192.168.1.113:8081").split(":")[0]
    expo_url = f"exp://{host}:8081"
    web_url = f"http://{host}:8081"
    apk_links: dict = {}
    try:
        from pathlib import Path
        import json
        f = Path("apk_links.json")
        if f.exists():
            apk_links = json.loads(f.read_text(encoding="utf-8"))
    except Exception:
        pass
    return templates.TemplateResponse("panels/install.html", {
        "request": request,
        "expo_url": expo_url,
        "web_url": web_url,
        "apk_links": apk_links,
    })


@router.get("/web/apk-links")
async def apk_links_json():
    """Expose l'état des builds APK (public, utilisé par la page install)."""
    try:
        from pathlib import Path
        import json
        f = Path("apk_links.json")
        if f.exists():
            return json.loads(f.read_text(encoding="utf-8"))
    except Exception:
        pass
    return {}


@router.get("/web/admin/credit", response_class=HTMLResponse)
async def admin_credit_page(request: Request, user_id: str = Query(..., description="ID de l'utilisateur à créditer")):
    """Page dédiée de crédit wallet — fonctionne sans JavaScript."""
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
    target = await db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0, "pin_hash": 0, "biometric_token": 0})
    if not target:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")
    from services.wallets import primary_wallet
    wallet = await primary_wallet(user_id)
    if not wallet:
        wallet = {"balance": 0.0, "currency": "EUR"}
    ctx = _panel_base_ctx(request, "admin", user, section="users", target=target, wallet=wallet, sidebar_role_path="admin")
    return templates.TemplateResponse("panels/credit.html", ctx)


@router.post("/web/admin/credit", response_class=HTMLResponse)
async def admin_credit_submit(request: Request, user_id: str = Form(...), amount: str = Form(...), reason: str = Form(...)):
    """Traite le crédit wallet depuis le formulaire web."""
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
    target = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not target:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")
    try:
        delta = float(amount.replace(",", "."))
    except ValueError:
        raise HTTPException(status_code=400, detail="Montant invalide")
    if delta <= 0:
        raise HTTPException(status_code=400, detail="Le montant doit être positif")

    # Détermine la devise du wallet principal (ou EUR par défaut)
    from services.wallets import primary_wallet
    existing = await primary_wallet(user_id, {"_id": 0, "currency": 1})
    currency = existing.get("currency") if existing else "EUR"

    wallet = await db.wallets.find_one({"user_id": user_id, "currency": currency}, {"_id": 0})
    if not wallet:
        await db.wallets.insert_one({
            "id": gen_id(), "user_id": user_id, "balance": 0.0,
            # is_primary seulement si c'est le premier wallet de l'utilisateur
            "is_primary": not bool(existing), "currency": currency,
            "created_at": iso(now_utc()),
        })
        wallet = await db.wallets.find_one({"user_id": user_id, "currency": currency}, {"_id": 0})

    old_balance = float(wallet.get("balance", 0))
    # Crédit ATOMIQUE via $inc — un débit concurrent ne peut pas écraser
    # le solde (read-then-write race si on faisait un $set calculé).
    upd = await db.wallets.find_one_and_update(
        {"id": wallet["id"]},
        {"$inc": {"balance": delta}, "$set": {"updated_at": iso(now_utc())}},
        return_document=True,
    )
    new_balance = float((upd or {}).get("balance", old_balance + delta))
    await db.wallet_tx.insert_one({
        "id": gen_id(), "user_id": user_id, "type": "admin_adjustment",
        "amount": delta, "currency": currency,
        "counterparty": f"Admin ({user.get('email')})",
        "note": reason, "status": "completed",
        "created_at": iso(now_utc()),
    })
    await db.admin_audit_log.insert_one({
        "id": gen_id(),
        "actor_id": user.get("id"), "actor_role": user.get("role"),
        "actor_email": user.get("email"), "action": "wallet.adjust",
        "target_type": "wallet", "target_id": wallet["id"],
        "before": {"balance": old_balance}, "after": {"balance": new_balance},
        "reason": reason, "created_at": iso(now_utc()),
    })
    # Notification claire au client — aucune opération silencieuse.
    try:
        from routers.notifications import create_notification
        body = f"Votre compte a été crédité de {delta:,.2f} {currency} par l'équipe SENDBID. Motif : {reason}"
        await create_notification(user_id, "Ajustement de votre compte", body, type_="wallet")
    except Exception:
        pass
    prefix = _url_prefix(request)
    return RedirectResponse(url=f"{prefix}/admin/users?credit=ok&user_id={user_id}", status_code=303)


@router.get("/web/admin/verify", response_class=HTMLResponse)
async def admin_verify_page(request: Request, user_id: str = Query(..., description="ID de l'utilisateur à vérifier")):
    """Page dédiée pour marquer email/téléphone comme vérifiés — fonctionne sans JavaScript."""
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
    target = await db.users.find_one(
        {"id": user_id},
        {"_id": 0, "password_hash": 0, "pin_hash": 0, "biometric_token": 0},
    )
    if not target:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")
    ctx = _panel_base_ctx(
        request, "admin", user, section="users", target=target, sidebar_role_path="admin"
    )
    return templates.TemplateResponse("panels/verify.html", ctx)


@router.post("/web/admin/verify", response_class=HTMLResponse)
async def admin_verify_submit(
    request: Request,
    user_id: str = Form(...),
    email_verified: Optional[str] = Form(None),
    phone_verified: Optional[str] = Form(None),
    reason: str = Form("admin manual verification"),
):
    """Traite la mise à jour du statut de vérification depuis le formulaire web."""
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
    target = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not target:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")

    updates: dict = {}
    if email_verified is not None:
        updates["email_verified"] = True
    else:
        updates["email_verified"] = False
    if phone_verified is not None:
        updates["phone_verified"] = True
    else:
        updates["phone_verified"] = False

    before = {
        "email_verified": target.get("email_verified"),
        "phone_verified": target.get("phone_verified"),
    }
    await db.users.update_one({"id": user_id}, {"$set": updates})
    await db.admin_audit_log.insert_one({
        "id": gen_id(),
        "actor_id": user.get("id"),
        "actor_role": user.get("role"),
        "actor_email": user.get("email"),
        "action": "verification.update",
        "target_type": "user",
        "target_id": user_id,
        "before": before,
        "after": updates,
        "reason": reason,
        "created_at": iso(now_utc()),
    })
    prefix = _url_prefix(request)
    return RedirectResponse(url=f"{prefix}/admin/users?verify=ok&user_id={user_id}", status_code=303)


@router.get("/web/admin/kyc-doc/{doc_id}")
async def admin_kyc_document(request: Request, doc_id: str):
    """Visionnage d'une pièce KYC par un admin connecté au panel (session
    cookie — pas de JWT). Les liens 'doc://' du tableau conformité pointent ici."""
    import base64 as _b64
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
    doc = await db.kyc_documents.find_one({"id": doc_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Document introuvable")
    raw = _b64.b64decode(doc["data"])
    return Response(
        content=raw, media_type=doc["content_type"],
        headers={"Content-Disposition": f'inline; filename="{doc["filename"]}"'},
    )


@router.get("/web/admin/requests", response_class=HTMLResponse)
async def admin_requests(request: Request):
    """Centre des requêtes : recharge caisse/wallet, avances, litiges ouverts."""
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
    pending_q = {"status": {"$nin": ["verified", "rejected", "delivered"]}}
    cash_reqs = await db.cash_recharge_requests.find(pending_q, {"_id": 0}).sort("created_at", -1).to_list(100)
    loan_reqs = await db.loan_requests.find({}, {"_id": 0}).sort("created_at", -1).to_list(100)
    open_disputes = await db.disputes.find({"status": {"$in": ["open", "investigating"]}}, {"_id": 0}).sort("created_at", -1).to_list(100)
    limit_reqs = await db.limit_upgrade_requests.find({"status": "pending"}, {"_id": 0}).sort("created_at", -1).to_list(100)
    payouts = await db.payout_requests.find({"status": {"$in": ["PENDING", "PROCESSING"]}}, {"_id": 0}).sort("created_at", -1).to_list(100)
    corp_kyc = await db.kyc_corporate.find({"status": "PENDING_REVIEW"}, {"_id": 0}).sort("created_at", -1).to_list(50)
    # Enrichir avec le nom de l'agent
    agent_ids = {r.get("agent_id") for r in cash_reqs + loan_reqs if r.get("agent_id")}
    names: dict = {}
    if agent_ids:
        async for a in db.agents.find({"id": {"$in": list(agent_ids)}}, {"_id": 0, "id": 1, "full_name": 1, "legal_name": 1, "profile_id": 1}):
            names[a["id"]] = a.get("legal_name") or a.get("full_name") or a.get("profile_id") or "—"
    for r in cash_reqs + loan_reqs:
        r["agent_name"] = names.get(r.get("agent_id"), "—")
    user_ids = {r.get("user_id") for r in limit_reqs if r.get("user_id")}
    unames: dict = {}
    if user_ids:
        async for u in db.users.find({"id": {"$in": list(user_ids)}}, {"_id": 0, "id": 1, "full_name": 1, "phone": 1}):
            unames[u["id"]] = u.get("full_name") or u.get("phone") or "—"
    for r in limit_reqs:
        r["user_name"] = unames.get(r.get("user_id"), "—")
    ctx = _panel_base_ctx(request, "admin", user, section="requests", section_title="Requêtes & Alertes",
                          cash_requests=cash_reqs, loan_requests=loan_reqs, disputes=open_disputes,
                          limit_requests=limit_reqs, payouts=payouts, corp_kyc=corp_kyc)
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/admin/notifications", response_class=HTMLResponse)
async def admin_notifications(request: Request):
    """Journal des notifications émises par la plateforme (push/email/SMS)."""
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
    items, pager = await _paginate(db.notifications, {}, request)
    # Noms des destinataires
    user_ids = {n.get("user_id") for n in items if n.get("user_id")}
    names: dict = {}
    if user_ids:
        async for u in db.users.find({"id": {"$in": list(user_ids)}}, {"_id": 0, "id": 1, "full_name": 1, "email": 1}):
            names[u["id"]] = u.get("full_name") or u.get("email") or "—"
    for n in items:
        n["recipient_name"] = names.get(n.get("user_id"), "—")
    ctx = _panel_base_ctx(request, "admin", user, section="notifications", section_title="Notifications",
                        notifications=items, pager=pager)
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/admin/bids", response_class=HTMLResponse)
async def admin_bids(request: Request):
    """Toutes les offres d'enchères — supervise les mises réelles vs simulées."""
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
    bids, pager = await _paginate(db.bids, {}, request)
    ctx = _panel_base_ctx(request, "admin", user, section="bids", section_title="Offres d'enchères", bids=bids, pager=pager)
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/admin/auctions", response_class=HTMLResponse)
async def admin_auctions(request: Request):
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
    auctions, pager = await _paginate(db.transfers, {"status": "BIDDING"}, request)
    ctx = _panel_base_ctx(request, "admin", user, section="auctions", section_title="Ench\u00e8res live", auctions=auctions, pager=pager)
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/admin/wallets", response_class=HTMLResponse)
async def admin_wallets(request: Request):
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
    raw = await db.wallets.find({}, {"_id": 0}).sort("updated_at", -1).to_list(200)
    # Jointure utilisateur (lookup en Python pour la simplicit\u00e9)
    user_ids = [w.get("user_id") for w in raw if w.get("user_id")]
    users_map = {}
    if user_ids:
        async for u in db.users.find({"id": {"$in": user_ids}}, {"_id": 0, "id": 1, "full_name": 1, "email": 1}):
            users_map[u["id"]] = u
    wallets = []
    for w in raw:
        u = users_map.get(w.get("user_id"), {})
        wallets.append({**w, "user_name": u.get("full_name"), "user_email": u.get("email")})
    ctx = _panel_base_ctx(request, "admin", user, section="wallets", section_title="Wallets", wallets=wallets)
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/admin/audit", response_class=HTMLResponse)
async def admin_audit(request: Request):
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
    movements = []
    async for x in db.agent_float_movements.aggregate([
        {"$group": {
            "_id": {"type": "$type", "currency": "$currency"},
            "total": {"$sum": "$amount_signed"}, "count": {"$sum": 1},
        }},
    ]):
        movements.append({"type": x["_id"]["type"], "currency": x["_id"]["currency"], "total": x["total"], "count": x["count"]})
    ctx = _panel_base_ctx(request, "admin", user, section="audit", section_title="Audit logs", movements=movements)
    return templates.TemplateResponse("panels/admin.html", ctx)



# ────────────────────────────────────────────────────────────────────────
# 3-Party Chat — Admin/SuperAdmin supervision entry point (Iter 32)
# ────────────────────────────────────────────────────────────────────────
async def _load_chat_context(transfer_id: str) -> tuple[dict, list, dict]:
    """Fetch a transfer + its chat messages + participant name map for the
    admin chat template. Raises HTTPException(404) if the transfer does not
    exist."""
    from fastapi import HTTPException
    transfer = await db.transfers.find_one({"id": transfer_id}, {"_id": 0})
    if not transfer:
        raise HTTPException(status_code=404, detail="Transfert introuvable")
    messages = await db.chat_messages.find(
        {"transfer_id": transfer_id}, {"_id": 0}
    ).sort("created_at", 1).to_list(500)
    # Participants
    sender_name = (transfer.get("sender_snapshot") or {}).get("full_name")
    if not sender_name and transfer.get("user_id"):
        u = await db.users.find_one(
            {"id": transfer["user_id"]},
            {"_id": 0, "full_name": 1, "email": 1},
        )
        if u:
            sender_name = u.get("full_name") or u.get("email") or "Expéditeur"
    participants = {
        "sender": {"name": sender_name or "Expéditeur"},
        "agent": {
            "name": (transfer.get("agent_snapshot") or {}).get("full_name") or "Non attribué",
            "phone": (transfer.get("agent_snapshot") or {}).get("phone"),
        },
        "beneficiary": {"name": (transfer.get("beneficiary") or {}).get("full_name") or "Bénéficiaire"},
    }
    return transfer, messages, participants


@router.get("/web/admin/transfers/{transfer_id}/chat", response_class=HTMLResponse)
async def admin_transfer_chat_view(transfer_id: str, request: Request):
    """Admin supervises the 3-party chat of a specific transfer."""
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
    from fastapi import HTTPException
    try:
        transfer, messages, participants = await _load_chat_context(transfer_id)
    except HTTPException as e:
        ctx = _panel_base_ctx(request, "admin", user, section="transfers",
                              section_title="Transferts",
                              error=e.detail, transfers=[])
        return templates.TemplateResponse("panels/admin.html", ctx)
    ctx = _panel_base_ctx(
        request, "admin", user, section="chat",
        section_title=f"Chat #{transfer_id[:8]}",
        transfer=transfer, messages=messages, participants=participants,
        sidebar_role_path="admin",
    )
    return templates.TemplateResponse("panels/admin_chat.html", ctx)


@router.post("/web/admin/transfers/{transfer_id}/chat", response_class=HTMLResponse)
async def admin_transfer_chat_send(
    transfer_id: str,
    request: Request,
    content: str = Form(...),
    csrf_token: str = Form(""),
):
    """Admin posts a message tagged with role='admin' into the 3-party chat."""
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
    # CSRF is validated by the middleware, but double-check the field is present
    if not csrf_token:
        return RedirectResponse(
            url=f"{_url_prefix(request) if False else ''}/admin/transfers/{transfer_id}/chat?err=csrf",
            status_code=303,
        )
    # Verify transfer exists
    transfer = await db.transfers.find_one({"id": transfer_id}, {"_id": 0})
    if not transfer:
        return RedirectResponse(url="/admin/transfers?err=notfound", status_code=303)
    # Ensure a chat room exists (auto-create)
    room = await db.chat_rooms.find_one({"transfer_id": transfer_id})
    if not room:
        await db.chat_rooms.insert_one({
            "transfer_id": transfer_id, "open": True,
            "created_at": iso(now_utc()),
        })
    from core.security import gen_id
    msg = (content or "").strip()
    if msg:
        await db.chat_messages.insert_one({
            "id": gen_id(),
            "transfer_id": transfer_id,
            "role": "admin",
            "author_name": user.get("full_name") or user.get("email") or "Support",
            "content": msg[:500],
            "created_at": iso(now_utc()),
        })
    # Redirect back (PRG pattern) — use the panel URL, PanelHostRewriteMiddleware
    # rewrites /admin/... to /api/web/admin/... internally.
    return RedirectResponse(
        url=f"/admin/transfers/{transfer_id}/chat", status_code=303
    )


@router.get("/web/admin/support", response_class=HTMLResponse)
async def admin_support(request: Request):
    """Tickets support clients (formulaire + chat) — visibles et traitables ici."""
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
    tickets = await db.support_tickets.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)
    uids = {t.get("user_id") for t in tickets if t.get("user_id")}
    us = await db.users.find({"id": {"$in": list(uids)}}, {"_id": 0, "id": 1, "full_name": 1, "email": 1, "profile_id": 1}).to_list(len(uids) or 1)
    umap = {u["id"]: u for u in us}
    for t in tickets:
        u = umap.get(t.get("user_id"), {})
        t["user_name"] = u.get("full_name", "—")
        t["user_email"] = u.get("email", "")
        t["user_tag"] = u.get("profile_id", "")
    ctx = _panel_base_ctx(request, "admin", user, section="support", section_title="Tickets support",
                          tickets=tickets)
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.get("/web/admin/support/{ticket_id}", response_class=HTMLResponse)
async def admin_support_thread(request: Request, ticket_id: str):
    """Vue conversation complète d'un ticket — messages user/bot/staff + formulaire de réponse."""
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
    t = await db.support_tickets.find_one({"id": ticket_id}, {"_id": 0})
    if not t:
        raise HTTPException(404, "Ticket introuvable")
    msgs = await db.support_messages.find({"ticket_id": ticket_id}, {"_id": 0}).sort("created_at", 1).to_list(300)
    u = await db.users.find_one({"id": t.get("user_id")}, {"_id": 0, "full_name": 1, "email": 1, "profile_id": 1, "role": 1}) or {}
    ctx = _panel_base_ctx(request, "admin", user, section="support", section_title=f"Ticket #{ticket_id[:8]}",
                          thread=t, thread_messages=msgs, thread_user=u)
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.post("/web/admin/support/{ticket_id}/reply", response_class=HTMLResponse)
async def admin_support_reply(request: Request, ticket_id: str, message: str = Form(...)):
    """Réponse humaine (sender=staff) — visible dans le chat de l'app + notif push/in-app au client."""
    user = await _resolve_session("admin", request)
    if not user:
        raise HTTPException(403, "Non authentifié")
    t = await db.support_tickets.find_one({"id": ticket_id}, {"_id": 0})
    if not t:
        raise HTTPException(404, "Ticket introuvable")
    text = message.strip()[:2000]
    if not text:
        return RedirectResponse(url=_u(request, f"/admin/support/{ticket_id}"), status_code=303)
    from core.security import gen_id
    await db.support_messages.insert_one({
        "id": gen_id(), "ticket_id": ticket_id, "sender": "staff",
        "staff_name": user.get("full_name") or user.get("email") or "Support",
        "text": text, "created_at": iso(now_utc()),
    })
    await db.support_tickets.update_one(
        {"id": ticket_id},
        {"$set": {"updated_at": iso(now_utc()), "escalation_level": 0, "last_staff_reply_at": iso(now_utc())}},
    )
    if t.get("user_id"):
        from routers.notifications import create_notification
        try:
            await create_notification(t["user_id"], "Réponse du support",
                f"Un conseiller a répondu à votre demande : {(text[:80] + '…') if len(text) > 80 else text}", "support",
                {"type": "support", "ticket_id": ticket_id})
        except Exception:
            pass
    return RedirectResponse(url=_u(request, f"/admin/support/{ticket_id}"), status_code=303)


@router.post("/web/admin/support/{ticket_id}/status", response_class=HTMLResponse)
async def admin_support_status(request: Request, ticket_id: str, status: str = Form("resolved")):
    user = await _resolve_session("admin", request)
    if not user:
        raise HTTPException(403, "Non authentifié")
    if status not in {"open", "resolved", "closed"}:
        status = "resolved"
    await db.support_tickets.update_one(
        {"id": ticket_id},
        {"$set": {"status": status, "handled_by": user["id"], "handled_at": iso(now_utc())}},
    )
    t = await db.support_tickets.find_one({"id": ticket_id})
    if t and t.get("user_id"):
        from routers.notifications import create_notification
        await create_notification(t["user_id"], "Ticket support", f"Votre demande est passée en statut « {status} ».")
    return RedirectResponse(url=_u(request, "/admin/support"), status_code=303)


@router.get("/web/admin/settings", response_class=HTMLResponse)
async def admin_settings(request: Request):
    """Paramètres plateforme — contact support, limites recharge/KYC."""
    user = await _resolve_session("admin", request)
    if not user:
        return _login_page(request, "admin")
    from services import settings as _settings
    await _settings.refresh()
    ctx = _panel_base_ctx(request, "admin", user, section="settings", section_title="Paramètres",
                          platform={k: _settings.get(k) for k in _settings.DEFAULTS},
                          support={k: _settings.get_str(k) for k in _settings.STR_DEFAULTS})
    return templates.TemplateResponse("panels/admin.html", ctx)


@router.post("/web/admin/settings", response_class=HTMLResponse)
async def admin_settings_save(request: Request):
    user = await _resolve_session("admin", request)
    if not user:
        raise HTTPException(403, "Non authentifié")
    from services import settings as _settings
    from urllib.parse import quote
    form = await request.form()
    vals: dict = {}
    for k in _settings.DEFAULTS:
        v = form.get(k)
        if v is not None and str(v).strip():
            try:
                vals[k] = float(v)
            except ValueError:
                pass
    for k in _settings.STR_DEFAULTS:
        v = form.get(k)
        if v is not None and str(v).strip():
            vals[k] = str(v).strip()
    await _settings.update(vals)
    return RedirectResponse(url=_u(request, "/admin/settings?ok=" + quote("Paramètres enregistrés")), status_code=303)
