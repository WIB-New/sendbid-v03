"""SENDBID — FastAPI entry point.
The monolithic server.py was split into modular packages:
- core/  — config, db, security, deps, websocket manager
- routers/ — auth, wallet, transfers, chat, beneficiaries, payment_methods, kyc, notifications, profile, misc
- seed.py — admin/demo/agent seeding
"""
import asyncio
import logging
import os
from fastapi import APIRouter, Depends, FastAPI, Request, HTTPException
from starlette.middleware.cors import CORSMiddleware

from core.config import ALLOWED_ORIGINS, IS_PROD
from core.csrf_middleware import CSRFMiddleware
from core.panel_rewrite_middleware import PanelHostRewriteMiddleware
from core.db import db, now_utc, iso
from core.permissions import require_universe
from routers import auth, wallet, transfers, chat, beneficiaries, payment_methods, kyc, notifications, profile, misc, maps, payments, corridors, agent, sessions, kyc_corporate, agent_float, admin, admin_ops, support_chat, contacts, paypal, web_panels, calls, momo, commissions as commissions_router, interface_contract as interface_router
from routers import diag
from seed import seed_demo_data
from routers.mobile_links import router as mobile_links_router

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger("sendbid")

app = FastAPI(title="SENDBID API", version="1.0.0")

# CORS — strict in prod (read from ALLOWED_ORIGINS), permissive in dev
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# CSRF — protects /api/web/* HTML panels only (mobile API keeps stateless JWT flow)
app.add_middleware(CSRFMiddleware)

# Rewrite bare paths (/admin, /superadmin, /sendbid, /paybid, /partner, /agency,
# /mobile-agent, /features, /pricing, /about, /faq, /download) to their
# /api/web/* backend routes. Runs BEFORE CSRF so both work together.
# Middleware order in Starlette is LIFO for requests (last added = first).
app.add_middleware(PanelHostRewriteMiddleware)


@app.exception_handler(HTTPException)
async def localized_http_exception_handler(request: Request, exc: HTTPException):
    """Traduit le `detail` métier selon Accept-Language envoyé par l'app.

    Les messages inconnus passent inchangés (dégradé = français, comme
    aujourd'hui). Les details non-textuels (listes de validation…) passent
    aussi inchangés."""
    from fastapi.responses import JSONResponse
    from services.messages import tr

    detail = exc.detail
    if isinstance(detail, str):
        detail = tr(detail, request.headers.get("accept-language"))
    return JSONResponse(status_code=exc.status_code, content={"detail": detail}, headers=exc.headers or {})


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    """Filet de sécurité global — aucune fuite interne vers le client.

    - DuplicateKeyError (courses check-then-insert, index uniques) → 409 propre
    - Tout le reste → 500 avec message générique + traceback logué côté serveur
      (au lieu du 500 muet de Starlette, on garde la trace dans les logs uvicorn).
    """
    from fastapi.responses import JSONResponse
    from pymongo.errors import DuplicateKeyError
    from services.messages import tr

    if isinstance(exc, DuplicateKeyError):
        return JSONResponse(status_code=409,
                            content={"detail": tr("Cet élément existe déjà", request.headers.get("accept-language"))})
    logger.exception(f"[unhandled] {request.method} {request.url.path}: {exc!r}")
    return JSONResponse(status_code=500,
                        content={"detail": tr("Une erreur interne est survenue. Réessayez.", request.headers.get("accept-language"))})


app.include_router(mobile_links_router)


# Mount HTTP routers under /api
api = APIRouter(prefix="/api")
api.include_router(auth.router)
api.include_router(wallet.router)
api.include_router(transfers.router)
api.include_router(chat.router)
api.include_router(beneficiaries.router)
api.include_router(payment_methods.router)
api.include_router(kyc.router)
api.include_router(notifications.router)
api.include_router(profile.router)
api.include_router(misc.router)
api.include_router(momo.router)  # mobile money — collect + callback
api.include_router(maps.router)
api.include_router(payments.router)
api.include_router(corridors.router)
api.include_router(agent.router)
api.include_router(sessions.router)
api.include_router(kyc_corporate.router)
api.include_router(agent_float.router, dependencies=[Depends(require_universe("paybid", "interne"))])
api.include_router(admin.router)
api.include_router(admin_ops.router)
api.include_router(admin_ops.super_router)
api.include_router(support_chat.router)
api.include_router(contacts.router)
api.include_router(paypal.router)
api.include_router(diag.router)
api.include_router(web_panels.router)
api.include_router(calls.router)  # Panels web HTML — sous /api/web/* pour passer par l'ingress Kubernetes
api.include_router(commissions_router.router)  # L5 — cotation frais pilotée par config
api.include_router(interface_router.router)  # L3 — contrat d'interface QR versionné


# Stripe webhook (mounted at /api/webhook/stripe per playbook conventions)
@api.post("/webhook/stripe")
async def stripe_webhook(request: Request):
    """Stripe webhook — verification de signature OBLIGATOIRE.

    Sans signature valide, n'importe qui pourrait poster un session_id + paid
    et créditer un wallet arbitraire. Le secret est dans STRIPE_WEBHOOK_SECRET.
    """
    from services import payments as payments_service, payconfig
    import stripe

    cfg = payconfig.card()
    wh_secret = cfg.get("webhook_secret") or os.environ.get("STRIPE_WEBHOOK_SECRET")
    if cfg.get("provider") != "stripe" or not wh_secret:
        raise HTTPException(status_code=503, detail="Stripe webhook non configuré")
    body = await request.body()
    signature = request.headers.get("Stripe-Signature", "")
    try:
        event = stripe.Webhook.construct_event(body, signature, wh_secret)
    except stripe.SignatureVerificationError:
        raise HTTPException(status_code=400, detail="Signature webhook invalide")
    except Exception as exc:  # noqa: BLE001
        logger.exception("[stripe] webhook processing failed: %s", exc)
        raise HTTPException(status_code=400, detail="Webhook invalide")

    # Seul l'evenement checkout.session.completed nous interesse
    if event.get("type") != "checkout.session.completed":
        return {"received": True}
    session = event["data"]["object"]
    session_id = session.get("id")
    if session.get("payment_status") == "paid" and session_id:
        # Update transaction + credit wallet (idempotent) — conversion FX
        # en devise du wallet, identique au polling /checkout/status.
        tx = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
        if tx and not tx.get("credited"):
            # Wallet vérifié AVANT le marker — credited=True sans wallet =
            # crédit perdu (cf. services/payments.py même garde).
            from services.wallets import primary_wallet
            wallet = await primary_wallet(tx["user_id"], {"_id": 0, "id": 1, "currency": 1})
            if not wallet:
                logger.critical(f"[stripe-webhook] WALLET MANQUANT user={tx['user_id']} session={session_id} — crédit non appliqué")
            marker = await db.payment_transactions.find_one_and_update(
                {"session_id": session_id, "credited": {"$ne": True}},
                {"$set": {
                    "credited": True,
                    "credited_at": iso(now_utc()),
                    "payment_status": "paid",
                    "status": "complete",
                    "updated_at": iso(now_utc()),
                }},
            ) if wallet else None
            if marker:
                from services import fx
                wallet_ccy = (wallet or {}).get("currency", "EUR")
                credit_amount = tx["amount"]
                if wallet_ccy != "EUR":
                    try:
                        credit_amount = round(tx["amount"] * await fx.cross_rate("EUR", wallet_ccy), 2)
                    except Exception:
                        pass
                await db.wallets.update_one(
                    {"id": (wallet or {}).get("id")},
                    {"$inc": {"balance": credit_amount}},
                )
                await db.wallet_tx.insert_one({
                    "id": tx["id"] + "-wh",
                    "user_id": tx["user_id"],
                    "type": "recharge_card",
                    "amount": credit_amount,
                    "currency": wallet_ccy,
                    "charged_amount": tx["amount"], "charged_currency": "EUR",
                    "counterparty": "Carte bancaire (Stripe)",
                    "note": tx.get("label"),
                    "session_id": session_id,
                    "via": "webhook",
                    "created_at": iso(now_utc()),
                })
                logger.info("[stripe] webhook credited %.2f %s to user=%s", credit_amount, wallet_ccy, tx["user_id"])

        # Stepper « payer par carte » : le webhook doit aussi finaliser le
        # transfert — sinon la course webhook→poll laissait le wallet crédité
        # sans créer le transfert (le poll sautait tout le bloc credited).
        # Idempotent : si le poll a déjà finalisé, le draft n'existe plus.
        if tx and (tx.get("metadata") or {}).get("type") == "transfer_payment" and tx["metadata"].get("draft_id"):
            try:
                from routers.transfers.core import finalize_transfer_from_draft
                tr = await finalize_transfer_from_draft(tx["metadata"]["draft_id"], tx["user_id"])
                logger.info("[stripe-webhook] transfer finalized draft=%s ok=%s", tx["metadata"]["draft_id"], bool(tr))
            except Exception:  # noqa: BLE001 — crédit wallet déjà acquis
                logger.exception("[stripe-webhook] transfer_payment finalize failed session=%s", session_id)
    return {"received": True}


@api.get("/")
async def root():
    return {"name": "SENDBID API", "version": "1.0.0", "status": "ok", "env": "prod" if IS_PROD else "dev"}


@api.get("/health")
async def health():
    """Healthcheck endpoint pour Dokploy/Traefik/Docker — vérifie la connectivité MongoDB."""
    try:
        from core.db import db
        await db.command("ping")
        return {"status": "ok", "mongo": "up"}
    except Exception as e:
        from fastapi.responses import JSONResponse
        return JSONResponse(status_code=503, content={"status": "error", "mongo": "down", "detail": str(e)})


@api.get("/health/providers")
async def health_providers():
    """État de configuration des services externes — aucune clé exposée,
    seulement configuré oui/non. Permet de vérifier Didit/PhoneVerify/Twilio
    sur le serveur déployé sans ouvrir les variables d'environnement."""
    from services import didit
    phoneverify = bool(os.getenv("PHONEVERIFY_API_KEY", "").strip())
    twilio = bool(os.getenv("TWILIO_ACCOUNT_SID", "").strip() and os.getenv("TWILIO_AUTH_TOKEN", "").strip())
    return {
        "env": "prod" if IS_PROD else "dev",
        "providers": {
            "didit_kyc": {"configured": didit.is_configured(), "mode": "live" if didit.is_configured() else ("blocked" if IS_PROD else "mock")},
            "phoneverify_otp": {"configured": phoneverify},
            "twilio_sms": {"configured": twilio},
        },
    }


app.include_router(api)


@app.get("/pay/{tag}", include_in_schema=False)
async def pay_landing(tag: str):
    """Page publique de paiement — cible des liens SBTag/PBTag partagés.

    Le lien https://{domain}/pay/SBxxxxxx est envoyé via WhatsApp/SMS. Cette
    page tente d'ouvrir l'app (deep link), sinon affiche les instructions :
    le destinataire voit le tag à saisir dans l'app.
    """
    import re
    tag = re.sub(r"[^A-Za-z0-9]", "", tag).upper()[:16]
    is_pb = tag.startswith("PB")
    app_name = "PAYBID" if is_pb else "SENDBID"
    scheme = "paybid" if is_pb else "sendbid"
    # Deep link → écran d'envoi P2P pré-rempli avec le destinataire du tag
    # (contact-scan accepte profile_id et route vers /wallet/p2p).
    deep = f"{scheme}://contact-scan?sbtag={tag}"
    from fastapi.responses import HTMLResponse
    html = f"""<!doctype html><html lang="fr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Payer {tag} — {app_name}</title>
<style>
body{{font-family:-apple-system,Segoe UI,Roboto,sans-serif;margin:0;background:#022a6b;color:#fff;min-height:100vh;display:flex;align-items:center;justify-content:center}}
.card{{background:#fff;color:#0f172a;border-radius:20px;padding:32px 24px;max-width:380px;margin:16px;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.3)}}
.tag{{font-size:26px;font-weight:800;letter-spacing:1px;color:#022a6b;background:#eef3fb;border-radius:12px;padding:12px;margin:16px 0}}
.btn{{display:block;background:#022a6b;color:#fff;text-decoration:none;padding:14px;border-radius:12px;font-weight:700;margin-top:16px}}
.muted{{color:#64748b;font-size:13px;margin-top:16px;line-height:1.5}}
</style></head><body>
<div class="card">
  <div style="font-size:15px;font-weight:800;color:#022a6b;letter-spacing:2px">{app_name}</div>
  <h2 style="margin:8px 0 4px">Payer ce destinataire</h2>
  <div class="muted" style="margin-top:0">{'PBTag' if is_pb else 'SBTag'}</div>
  <div class="tag">{tag}</div>
  <a class="btn" href="{deep}">Ouvrir dans l'app {app_name}</a>
  <p class="muted">Vous n'avez pas l'app ? Installez {app_name}, ouvrez <b>Scanner un contact</b>
  et saisissez le code <b>{tag}</b> — ou demandez à un agent {app_name} de vous assister.</p>
</div>
<script>setTimeout(function(){{ window.location.href = "{deep}"; }}, 300);</script>
</body></html>"""
    return HTMLResponse(html)


# ── Page publique de réinitialisation mot de passe ────────────────────────────
# L'email contient {BASE}/reset?token=… — servie par le backend (pas de domaine
# fictif), redirige vers l'app si installée ou affiche le formulaire web.
@app.get("/reset", include_in_schema=False)
async def reset_password_page(token: str = ""):
    from fastapi.responses import HTMLResponse
    html = f"""<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>SENDBID — Réinitialisation</title>
<style>
body{{font-family:-apple-system,Segoe UI,sans-serif;background:#0a1a3a;color:#e8ecf8;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px}}
.card{{background:#122456;border-radius:20px;padding:32px 24px;max-width:420px;width:100%;text-align:center}}
h1{{font-size:20px;margin:0 0 4px}}p{{color:#9aa8d0;font-size:14px;line-height:1.5}}
.btn{{display:block;background:#22c55e;color:#062c12;font-weight:700;padding:14px;border-radius:12px;text-decoration:none;margin:16px 0 8px;border:0;width:100%;font-size:15px;cursor:pointer}}
input{{width:100%;padding:13px;border-radius:10px;border:1px solid #2a3a6e;background:#0d1d45;color:#fff;font-size:15px;margin:6px 0;box-sizing:border-box}}
.msg{{margin-top:12px;font-size:14px}} .err{{color:#f87171}} .ok{{color:#4ade80}}
</style></head><body><div class="card">
<h1>SENDBID</h1><p>Réinitialisation du mot de passe</p>
<a class="btn" id="applink" href="sendbid://reset-password?token={token}">Ouvrir dans l'application</a>
<div id="form"><input type="password" id="pw" placeholder="Nouveau mot de passe (8 caractères min)">
<input type="password" id="pw2" placeholder="Confirmer le mot de passe">
<button class="btn" onclick="go()">Réinitialiser</button></div>
<div class="msg" id="m"></div>
<script>
const token={token!r};
async function go(){{
 const m=document.getElementById('m'),a=document.getElementById('pw').value,b=document.getElementById('pw2').value;
 if(a!==b){{m.className='msg err';m.textContent='Les mots de passe ne correspondent pas';return}}
 try{{
  const r=await fetch('/api/auth/reset-password',{{method:'POST',headers:{{'Content-Type':'application/json'}},body:JSON.stringify({{token,new_password:a}})}});
  if(r.ok){{m.className='msg ok';m.textContent='Mot de passe mis à jour — vous pouvez vous connecter.';document.getElementById('form').style.display='none'}}
  else{{const d=await r.json();m.className='msg err';m.textContent=d.detail||'Lien expiré ou invalide'}}
 }}catch(e){{m.className='msg err';m.textContent='Erreur réseau — réessayez'}}
}}
</script></div></body></html>"""
    return HTMLResponse(html)

# WebSocket: registered on the app (not the /api APIRouter, since k8s ingress already
# forwards /api/* to this service). The path stays /api/ws/auction/{transfer_id}.
transfers.register_websocket(app)


async def _ensure_indexes():
    """Crée les indexes MongoDB critiques — idempotent (no-op si existants).
    Sans eux, chaque requête = scan complet de la collection : c'est LE
    goulot de performance en production quand les volumes grandissent."""
    specs = [
        # auth / identité — lu à CHAQUE requête via get_current_user
        ("users", [("id", 1)], {"unique": True}),
        ("users", [("email", 1)], {"unique": True}),
        ("users", [("phone", 1)], {"unique": True}),
        # wallet + ledger
        # NB: PAS d'index unique sur wallets.user_id — le modèle
        # multi-devises autorise plusieurs wallets par utilisateur.
        # La contrainte réelle (user_id, currency) UNIQUE est gérée par
        # services.wallets.ensure_wallet_indexes() au démarrage.
        ("wallets", [("user_id", 1)], {}),
        ("wallet_tx", [("user_id", 1), ("created_at", -1)], {}),
        # transferts — listes client, file agent, enchères, codes retrait
        ("transfers", [("user_id", 1), ("created_at", -1)], {}),
        ("transfers", [("agent_id", 1), ("status", 1)], {}),
        ("transfers", [("status", 1), ("destination_city", 1)], {}),
        ("transfers", [("withdrawal_code", 1)], {}),
        ("transfers", [("qr_token", 1)], {}),
        ("transfers", [("beneficiary_user_id", 1), ("created_at", -1)], {}),
        # notifications — liste paginée par user
        ("notifications", [("user_id", 1), ("created_at", -1)], {}),
        # OTP / vérifications — lookups par user
        ("otp_codes", [("user_id", 1)], {"unique": True}),
        # bénéficiaires — dédup téléphone + liste par user
        ("beneficiaries", [("user_id", 1), ("phone_digits", 1)], {}),
        # enchères — offres par transfert et par agent
        ("bids", [("transfer_id", 1), ("created_at", -1)], {}),
        ("bids", [("agent_id", 1)], {}),
        # agents — zone géographique pour le ciblage des enchères
        # user_id partiellement unique : la base contient des docs legacy
        # avec user_id=null — un unique strict échouerait (E11000). Le
        # filtre partiel n'indexe que les valeurs réelles.
        ("agents", [("user_id", 1)], {"unique": True, "partialFilterExpression": {"user_id": {"$type": "string"}}}),
        ("agents", [("city", 1), ("country", 1)], {}),
        # anti-rejeu QR — lookup par token
        ("used_qr_tokens", [("token", 1)], {"unique": True}),
        # moyens de paiement / payouts / dépôts
        ("payment_methods", [("user_id", 1)], {}),
        ("payout_requests", [("status", 1), ("created_at", -1)], {}),
        ("cash_deposits", [("user_id", 1), ("status", 1)], {}),
    ]
    for coll, keys, opts in specs:
        try:
            await db[coll].create_index(keys, background=True, **opts)
        except Exception as e:
            logger.warning(f"[indexes] {coll} {keys}: {e}")


@app.on_event("startup")
async def on_startup():
    # uvicorn --workers N => startup runs in N processes. A MongoDB lock doc
    # ensures only one worker seeds, avoiding duplicate-key races.
    from pymongo import ReturnDocument
    try:
        await _ensure_indexes()
    except Exception:
        logger.exception("[indexes] création au démarrage impossible")
    try:
        from services.wallets import ensure_primary_flags, ensure_wallet_indexes
        await ensure_wallet_indexes()
        marked = await ensure_primary_flags()
        if marked:
            logger.info(f"[wallets] {marked} portefeuille(s) marqué(s) principal(aux)")
    except Exception:
        logger.exception("[wallets] migration is_primary impossible")
    try:
        lock = await db.seed_state.find_one_and_update(
            {"_id": "seed_lock"},
            {"$setOnInsert": {"at": now_utc()}},
            upsert=True, return_document=ReturnDocument.BEFORE)
        if lock is None:
            try:
                await seed_demo_data()
            except Exception:
                logger.exception("[seed] seeding failed")
            finally:
                await db.seed_state.delete_one({"_id": "seed_lock"})
    except Exception:
        logger.exception("[seed] lock acquisition failed")
    # Charge les paramètres plateforme (limites personnalisables admin) en cache
    try:
        from services import settings as _settings
        await _settings.refresh()
    except Exception:
        logger.exception("[settings] refresh au démarrage impossible")
    # Charge la config des providers de paiement (choix admin card/momo)
    try:
        from services import payconfig as _payconfig
        await _payconfig.refresh()
    except Exception:
        logger.exception("[payconfig] refresh au démarrage impossible")
    asyncio.create_task(_verification_reminder_loop())
    asyncio.create_task(_auction_watchdog_loop())
    asyncio.create_task(_marketing_push_loop())
    asyncio.create_task(_fxp_keepalive_loop())
    asyncio.create_task(_scheduled_transfers_loop())


async def _scheduled_transfers_loop():
    """Exécute les virements programmés arrivés à échéance (toutes les 30s)."""
    from routers.misc import run_due_scheduled
    import asyncio as _asyncio
    await _asyncio.sleep(20)  # laisser le boot se finir
    while True:
        try:
            n = await run_due_scheduled()
            if n:
                logger.info(f"[scheduled] {n} virement(s) programmé(s) déclenché(s)")
        except Exception:
            logger.exception("[scheduled] cycle en échec")
        await _asyncio.sleep(30)


async def _auction_watchdog_loop():
    """Répare les enchères/assignations bloquées (crash worker, redeploy, agent muet).

    1) BIDDING plus vieux que BIDDING_TTL_MIN (5 rounds × 60s + marge) → le
       worker asyncio est mort (restart/redeploy) → fallback ABSORBED/EXPIRED.
    2) AGENT_ASSIGNED plus vieux que ASSIGNED_TTL_MIN → l'agent n'a jamais
       remis le cash → une ré-enchère est tentée UNE fois (reauctioned),
       puis fallback si elle échoue aussi.
    """
    import asyncio as _asyncio
    from datetime import timedelta as _td
    from core.db import db as _db, now_utc as _now, iso as _iso
    from routers.transfers.auction import _run_fallback, start_auction
    from routers.notifications import create_notification

    BIDDING_TTL_MIN = 8    # 5 rounds × 60s = 5min + marge
    ASSIGNED_TTL_MIN = 45  # délai max pour une remise cash

    await _asyncio.sleep(30)  # laisser le boot se finir
    while True:
        try:
            now = _now()
            # 1) Enchères BIDDING fantômes
            bcut = _iso(now - _td(minutes=BIDDING_TTL_MIN))
            stuck = _db.transfers.find(
                {"status": "BIDDING", "$or": [
                    {"bidding_started_at": {"$lt": bcut}},
                    {"bidding_started_at": {"$exists": False}, "created_at": {"$lt": bcut}},
                ]},
                {"_id": 0, "id": 1, "send_amount": 1, "fee_percent": 1, "searching": 1},
            ).limit(50)
            async for t in stuck:
                if t.get("searching"):
                    # Recherche prolongée dont la tâche de relance est morte
                    # (redeploy/crash) → on relance directement un cycle.
                    logger.warning(f"[watchdog] searching auction stalled {t['id']} → re-auction")
                    await start_auction(t["id"])
                else:
                    logger.warning(f"[watchdog] stuck BIDDING {t['id']} → fallback")
                    await _run_fallback(t["id"], float(t.get("send_amount") or 0), float(t.get("fee_percent") or 2.0))
            # 2) Agents assignés muets
            acut = _iso(now - _td(minutes=ASSIGNED_TTL_MIN))
            muted = _db.transfers.find(
                {"status": "AGENT_ASSIGNED", "agent_assigned_at": {"$lt": acut}},
                {"_id": 0, "id": 1, "agent_id": 1, "send_amount": 1, "fee_percent": 1, "reauctioned": 1, "user_id": 1},
            ).limit(50)
            async for t in muted:
                if t.get("reauctioned"):
                    logger.warning(f"[watchdog] re-auction also failed {t['id']} → fallback")
                    await _run_fallback(t["id"], float(t.get("send_amount") or 0), float(t.get("fee_percent") or 2.0))
                else:
                    logger.warning(f"[watchdog] assigned agent never paid {t['id']} → re-auction")
                    await _db.bids.delete_many({"transfer_id": t["id"]})
                    await _db.transfers.update_one({"id": t["id"]}, {
                        "$set": {"status": "BIDDING", "reauctioned": True,
                                 "bidding_started_at": iso(now), "auction_round": 0},
                        "$unset": {"agent_id": "", "agent_snapshot": "",
                                   "selected_bid": "", "agent_assigned_at": "",
                                   "simulated_assignment": ""},
                    })
                    try:
                        await create_notification(t.get("user_id"), "Nouvel agent recherché",
                                                  "L'agent assigné n'a pas pu honorer la remise — nous cherchons un autre agent.")
                    except Exception:
                        pass
                    await start_auction(t["id"])
            # 3) Recherches prolongées — paliers : nudge frais (1 h) puis
            #    escalade interne (24 h). Jamais d'échec visible côté client.
            esc_cut = _iso(now - _td(hours=24))
            escal = _db.transfers.find(
                {"status": "BIDDING", "searching": True, "escalated": {"$ne": True},
                 "search_started_at": {"$lt": esc_cut}},
                {"_id": 0, "id": 1, "user_id": 1, "reference": 1, "send_amount": 1, "send_currency": 1},
            ).limit(20)
            async for t in escal:
                await _db.transfers.update_one({"id": t["id"]}, {"$set": {"escalated": True}})
                await create_notification(
                    t["user_id"], "Votre transfert est entre nos mains",
                    "La recherche d'un agent prend plus de temps que prévu — nos équipes interviennent pour le mener à bien. "
                    "Vous pouvez aussi annuler pour être remboursé.",
                    "transfer", {"transfer_id": t["id"]},
                )
                ref = t.get("reference") or t["id"][:8]
                async for adm in _db.users.find({"role": {"$in": ["admin", "support", "compliance"]}}, {"_id": 0, "id": 1}):
                    await create_notification(
                        adm["id"], "Escalade — recherche d'agent > 24 h",
                        f"Transfert {ref} ({t.get('send_amount')} {t.get('send_currency')}) : aucun agent trouvé après 24 h de recherche continue. "
                        "Assigner manuellement un agent ou absorber le transfert.",
                        "admin", {"transfer_id": t["id"]},
                    )
                logger.warning(f"[watchdog] search escalated after 24h {t['id']}")
            nudge_cut = _iso(now - _td(minutes=60))
            nudges = _db.transfers.find(
                {"status": "BIDDING", "searching": True,
                 "fee_nudge_sent": {"$ne": True}, "escalated": {"$ne": True},
                 "search_started_at": {"$lt": nudge_cut}},
                {"_id": 0, "id": 1, "user_id": 1},
            ).limit(20)
            async for t in nudges:
                await _db.transfers.update_one({"id": t["id"]}, {"$set": {"fee_nudge_sent": True}})
                await create_notification(
                    t["user_id"], "Accélérez votre transfert",
                    "Nous continuons la recherche d'un agent. Pour l'accélérer, vous pouvez augmenter les frais "
                    "— sinon patientez, nous revenons vers vous dès qu'un agent est assigné.",
                    "transfer", {"transfer_id": t["id"]},
                )
        except Exception as e:
            logger.warning(f"[watchdog] loop error: {e}")
        await _asyncio.sleep(60)


async def _verification_reminder_loop():
    """Envoie périodiquement un email de rappel aux comptes non vérifiés.

    Tourne toutes les 12h ; chaque utilisateur concerné reçoit au plus
    un rappel par 24h (champ `last_verif_reminder_at`). Limité aux comptes
    créés depuis moins de 30 jours pour ne pas spammer les vieux comptes.
    """
    import asyncio as _asyncio
    from datetime import timedelta as _td
    from core.db import db as _db, now_utc as _now, iso as _iso
    from services.notify import notify_verification_reminder

    await _asyncio.sleep(60)  # laisser le boot se finir
    while True:
        try:
            cutoff_inactive = _now() - _td(days=30)
            cutoff_remind = _now() - _td(hours=24)
            cursor = _db.users.find({
                "$or": [{"email_verified": {"$ne": True}}, {"phone_verified": {"$ne": True}}],
                "email": {"$exists": True, "$ne": None},
            }, {"id": 1, "email": 1, "full_name": 1, "created_at": 1, "last_verif_reminder_at": 1}).limit(200)
            sent = 0
            async for u in cursor:
                try:
                    created = u.get("created_at")
                    if created and created < _iso(cutoff_inactive):
                        continue
                    last = u.get("last_verif_reminder_at")
                    if last and last > _iso(cutoff_remind):
                        continue
                    if await notify_verification_reminder(u["email"], u.get("full_name") or ""):
                        await _db.users.update_one(
                            {"id": u["id"]},
                            {"$set": {"last_verif_reminder_at": _iso(_now())}},
                        )
                        sent += 1
                    if sent >= 50:
                        break
                except Exception as e:
                    logger.warning(f"[verif-reminder] user={u.get('id')}: {e}")
            if sent:
                logger.info(f"[verif-reminder] {sent} rappel(s) envoyé(s)")
        except Exception as e:
            logger.warning(f"[verif-reminder] loop error: {e}")
        await _asyncio.sleep(12 * 3600)


async def _marketing_push_loop():
    """Push marketing intelligent ciblant le statut du profil (SENDBID).

    Tourne toutes les 6h ; un utilisateur reçoit au plus un push marketing
    par 7 jours (`last_marketing_push_at`). Priorité : KYC incomplet,
    puis points fidélité disponibles.
    """
    import asyncio as _asyncio
    from datetime import timedelta as _td
    from core.db import db as _db, now_utc as _now, iso as _iso
    from services import push as _push

    await _asyncio.sleep(90)  # laisser le boot se finir
    while True:
        try:
            cutoff_push = _iso(_now() - _td(days=7))
            sent = 0
            # Priorité 1 : KYC incomplet — inciter à débloquer les plafonds
            cursor = _db.users.find({
                "kyc_status": {"$nin": ["verified", "approved"]},
                "$or": [{"last_marketing_push_at": {"$exists": False}}, {"last_marketing_push_at": {"$lt": cutoff_push}}],
            }, {"id": 1, "full_name": 1}).limit(100)
            async for u in cursor:
                try:
                    res = await _push.send_to_user(
                        _db, u["id"],
                        "Débloquez vos limites",
                        "Vérifiez votre identité pour envoyer jusqu'à 10 000 € par mois.",
                        {"type": "marketing_kyc"},
                    )
                    await _db.users.update_one({"id": u["id"]}, {"$set": {"last_marketing_push_at": _iso(_now())}})
                    if any(r.get("ok") for r in res):
                        sent += 1
                except Exception as e:
                    logger.warning(f"[marketing-push] user={u.get('id')}: {e}")
            # Priorité 2 : points fidélité à utiliser
            cursor = _db.users.find({
                "loyalty_points": {"$gte": 100},
                "kyc_status": {"$in": ["verified", "approved"]},
                "$or": [{"last_marketing_push_at": {"$exists": False}}, {"last_marketing_push_at": {"$lt": cutoff_push}}],
            }, {"id": 1, "loyalty_points": 1}).limit(100)
            async for u in cursor:
                try:
                    res = await _push.send_to_user(
                        _db, u["id"],
                        "Vos récompenses vous attendent",
                        f"Vous avez {u.get('loyalty_points', 0)} points fidélité — utilisez-les sur votre prochain transfert.",
                        {"type": "marketing_loyalty"},
                    )
                    await _db.users.update_one({"id": u["id"]}, {"$set": {"last_marketing_push_at": _iso(_now())}})
                    if any(r.get("ok") for r in res):
                        sent += 1
                except Exception as e:
                    logger.warning(f"[marketing-push] user={u.get('id')}: {e}")
            if sent:
                logger.info(f"[marketing-push] {sent} push marketing envoyé(s)")
        except Exception as e:
            logger.warning(f"[marketing-push] loop error: {e}")
        await _asyncio.sleep(6 * 3600)


async def _fxp_keepalive_loop():
    """Keep-alive du microservice FX (hébergement qui se met en veille) :
    ping léger toutes les 5 min pour éviter le cold-start et les 503 FX.
    Aucun impact fonctionnel — lecture seule d'un taux."""
    import asyncio as _asyncio
    from services import fx as _fx
    await _asyncio.sleep(60)  # laisser le boot se finir
    while True:
        try:
            await _fx._fxp_rate("EUR", "XAF")
        except Exception:
            pass
        await _asyncio.sleep(300)


@app.on_event("shutdown")
async def on_shutdown():
    from core.db import mongo
    mongo.close()
