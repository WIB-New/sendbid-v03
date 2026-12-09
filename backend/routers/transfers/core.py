"""Core transfer endpoints : fx-rate, draft, confirm, list, get, validate-code, extend-pickup."""
import asyncio
from services.countries import country_label
import logging
from datetime import timedelta, datetime
from decimal import Decimal, ROUND_HALF_UP
from services import fx
from services.safe import best_effort
from services.wallets import primary_wallet, wallet_for
from html import escape
from typing import Optional

from fastapi import Depends, HTTPException, Request

from core.config import public_base_url
from core.db import db, now_utc, iso, clean_doc
from core.deps import get_current_user, require_transaction_auth, require_verified_user, require_kyc_for_amount
from core.security import gen_id, gen_withdrawal_code, gen_reference, sign_qr_payload, verify_qr_payload
from core.rate_limit import rate_limit
from routers.notifications import create_notification
from services.phone import phone_match_digits, phones_match

from . import router
from .models import TransferDraftIn, ConfirmTransferIn, ValidateCodeIn, ExtendPickupIn

PICKUP_ELIGIBLE_STATUSES = {"AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP", "NOTIFIED", "ABSORBED"}
TERMINAL_STATUSES = {"COMPLETED", "FAILED", "EXPIRED", "CANCELLED_USER", "CANCELLED_ADMIN"}

# Montant minimum d'envoi selon la devise du portefeuille (plancher AML/ops).
# Toute devise absente de la table tombe sur DEFAULT_MIN_SEND.
MIN_SEND_AMOUNTS = {
    "EUR": 5.0, "USD": 5.0, "GBP": 5.0, "CHF": 5.0, "CAD": 5.0,
    "XAF": 500.0, "XOF": 500.0, "NGN": 2000.0, "GHS": 50.0,
    "KES": 500.0, "MAD": 50.0, "TZS": 10000.0, "UGX": 15000.0,
    "RWF": 5000.0, "DOP": 250.0, "INR": 400.0,
}
DEFAULT_MIN_SEND = 1.0


async def _notify_beneficiary_sms(transfer: dict) -> None:
    """SMS au bénéficiaire (cash) : montant + code de retrait + lien app.
    Best-effort — aucune exception ne doit casser la confirmation."""
    import os
    try:
        ben = transfer.get("beneficiary") or {}
        phone = ben.get("phone")
        email = (ben.get("email") or "").strip()
        if not phone and not email:
            return
        sender = (transfer.get("sender_snapshot") or {}).get("full_name") or "Un expéditeur SENDBID"
        amount = f"{transfer.get('receive_amount', 0):.0f} {transfer.get('destination_currency', '')}".strip()
        url = os.getenv("SENDBID_APP_URL", "https://sendbid.51-195-109-156.sslip.io")
        code = transfer.get("withdrawal_code")
        body = (
            f"SENDBID — {sender} vous a envoyé {amount}.\n"
            f"Votre code de retrait : {code}\n"
            f"Presentez ce code chez un agent PAYBID pour retirer vos especes.\n"
            f"SENDBID : recevez et envoyez de l'argent simplement. Telechargez l'app : {url}"
        )
        if phone:
            from services.twilio_service import send_sms
            await send_sms(phone, body)
        if email:
            # Lien public /pickup : le bénéficiaire sans compte peut afficher
            # son QR de retrait dans le navigateur — scannable par l'agent.
            pickup_url = f"{url}/pickup?t={transfer.get('qr_token')}"
            sender = escape(sender)
            amount = escape(amount)
            pickup_url = escape(pickup_url, quote=True)
            url = escape(url, quote=True)
            html = f"""
            <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px">
              <h2 style="color:#022a6b;margin-bottom:8px">Vous avez reçu de l'argent</h2>
              <p><b>{sender}</b> vous a envoyé <b>{amount}</b> via SENDBID.</p>
              <div style="background:#f1f5f9;border-radius:12px;padding:16px;text-align:center;margin:16px 0">
                <div style="font-size:12px;color:#64748b">VOTRE CODE DE RETRAIT</div>
                <div style="font-size:28px;font-weight:bold;letter-spacing:4px;color:#0f172a">{code}</div>
              </div>
              <p>Présentez ce code (ou votre QR) chez un agent <b>PAYBID</b> pour retirer vos espèces.</p>
              <p><a href="{pickup_url}" style="color:#022a6b">Afficher mon QR de retrait</a></p>
              <p style="color:#64748b;font-size:12px">SENDBID — recevez et envoyez de l'argent simplement.
                 <a href="{url}" style="color:#022a6b">Ouvrir l'application</a></p>
            </div>"""
            from services.notify import send_email
            await send_email(email, "SENDBID — Vous avez reçu de l'argent", html, plain=body)
    except Exception as e:
        logger.warning(f"[transfers] beneficiary notify skipped: {e}")
logger = logging.getLogger("sendbid.transfers.core")


@router.get("/fx-rate")
async def fx_rate(from_currency: str = "EUR", to_currency: str = "XOF"):
    """Dynamic fx-rate driven by the `corridors` collection.

    Each receiving country has its own fx_rate_eur and margin in MongoDB.
    Quand `from_currency` != EUR, le taux est croisé via pivot EUR :
      rate = fx_rate_eur(to) / fx_rate_eur(from)
    Falls back to a sensible default when the corridor is missing (so older
    clients don't break during the migration window).
    """
    from_curr = from_currency.upper()
    to_curr = to_currency.upper()
    if to_curr == from_curr:
        return {"from": from_curr, "to": to_curr, "rate": 1.0, "margin_percent": 0.0, "fixed": False}

    # 1) Taux de marché via le microservice FX propriétaire (source de vérité)
    from services.fx import cross_rate
    rate = await cross_rate(from_curr, to_curr)

    # 2) Corridor : source des paramètres métier (marge, taux fixe, pays)
    c = await db.corridors.find_one({"currency": to_curr, "active": True}, {"_id": 0})
    margin = float(c.get("fx_margin_percent", 1.0)) if c else 1.0
    fixed = bool(c.get("fx_fixed", False)) if c else False

    # 3) Secours uniquement si le microservice n'a rien renvoyé
    if not rate:
        dest_rate = float(c["fx_rate_eur"]) if c and c.get("fx_rate_eur") else 1.0
        if from_curr != "EUR":
            from services.fx import rate_per_eur
            src_rate = await rate_per_eur(from_curr)
            rate = dest_rate / src_rate if src_rate else dest_rate
        else:
            rate = dest_rate

    return {
        "from": from_curr,
        "to": to_curr,
        "rate": rate,
        "margin_percent": margin,
        "fixed": fixed,
        "country": c.get("country_code") if c else None,
    }


@router.post("/draft")
async def create_draft(payload: TransferDraftIn, user: dict = Depends(require_verified_user)):
    # Plafond KYC par tier — norme AML : T0 ≤100€, T1 ≤1000€, T2 ≤10000€, T3 illimité
    wallet = await primary_wallet(user["id"])
    if not wallet or not wallet.get("currency"):
        raise HTTPException(status_code=400, detail="Portefeuille ou devise introuvable")
    send_currency = wallet["currency"].upper()
    if payload.send_currency and payload.send_currency.upper() != send_currency:
        raise HTTPException(status_code=400, detail="La devise d’envoi ne correspond pas à votre portefeuille")
    min_send = MIN_SEND_AMOUNTS.get(send_currency, DEFAULT_MIN_SEND)
    if payload.send_amount < min_send:
        raise HTTPException(status_code=400, detail=f"Le montant minimum d'envoi est de {min_send:g} {send_currency}.")
    require_kyc_for_amount(user, await fx.convert(payload.send_amount, send_currency, "EUR"))
    # Mode de livraison : whitelist + compatibilité corridor (un transfert
    # momo vers un pays sans momo_available créait un payout impossible).
    if payload.delivery_mode not in ("cash", "bank", "momo"):
        raise HTTPException(status_code=400, detail="Mode de livraison non pris en charge")
    corridor = await db.corridors.find_one(
        {"country_code": str(payload.destination_country or "").upper(), "active": True}, {"_id": 0})
    if corridor:
        from routers.corridors import _capabilities
        if payload.delivery_mode not in _capabilities(corridor):
            raise HTTPException(status_code=400,
                detail=f"La remise {payload.delivery_mode} n'est pas disponible vers {country_label(payload.destination_country)}.")
        # Frais : le corridor borne fee_percent_min/max — le frontend le
        # respecte mais l'API acceptait tout (0% = agents non payés).
        fmin = float(corridor.get("fee_percent_min", 0.5))
        fmax = float(corridor.get("fee_percent_max", 10))
        if not (fmin <= payload.fee_percent <= fmax):
            raise HTTPException(status_code=400,
                detail=f"Les frais pour cette destination doivent être entre {fmin:g}% et {fmax:g}%.")
    elif payload.delivery_mode == "cash" and payload.fee_percent < 0.5:
        raise HTTPException(status_code=400, detail="Les frais minimum pour une remise en espèces sont de 0.5%.")
    # L4 : destination opérable ? (registre pays — pays bloqués/en étude refusés)
    from services import countries as _countries
    await _countries.assert_destination_allowed(payload.destination_country)
    # Plafond KYC spécifique au pays s'il est plus restrictif que le global
    _cap_cc = _countries.kyc_cap_eur(payload.destination_country, int(user.get("kyc_tier") or 0))
    if _cap_cc is not None:
        _amt_eur = await fx.convert(payload.send_amount, send_currency, "EUR")
        if _amt_eur > _cap_cc:
            raise HTTPException(
                status_code=403,
                detail=f"Votre niveau de vérification limite les transferts vers cette destination à {_cap_cc:,.0f} EUR.".replace(",", " "),
            )
    rate = await fx.cross_rate(send_currency, payload.destination_currency)
    _ZERO_DEC = {"XAF", "XOF", "JPY", "KRW", "VND", "CLP", "GNF", "RWF", "BIF", "DJF"}
    _q = Decimal("1") if payload.destination_currency in _ZERO_DEC else Decimal("0.01")
    receive_amount = float((Decimal(str(payload.send_amount)) * Decimal(str(rate))).quantize(_q, rounding=ROUND_HALF_UP))
    if abs(receive_amount - payload.receive_amount) > 0.5:
        raise HTTPException(status_code=409, detail="Le taux de change a évolué. Revenez au montant du transfert pour actualiser votre devis.")
    draft_id = gen_id()
    fee_amount = round(payload.send_amount * payload.fee_percent / 100, 2)
    total = round(payload.send_amount + fee_amount, 2)
    draft = {
        "id": draft_id, "user_id": user["id"],
        "destination_country": payload.destination_country,
        "destination_currency": payload.destination_currency,
        "send_currency": send_currency,
        "send_amount": payload.send_amount, "receive_amount": receive_amount,
        "fx_rate": rate, "fee_percent": payload.fee_percent,
        "fee_amount": fee_amount,
        "total_amount": total,
        "delivery_mode": payload.delivery_mode, "beneficiary": payload.beneficiary,
        "delivery_details": payload.delivery_details or {},
        "purpose": payload.purpose, "source_of_funds": payload.source_of_funds,
        "sender_snapshot": {"full_name": user.get("full_name"), "country": user.get("country"),
                            "profile_id": user.get("profile_id")},
        "status": "DRAFT",
        "created_at": iso(now_utc()),
    }
    await db.transfer_drafts.insert_one(draft)
    return clean_doc(draft)


@router.post("/confirm")
async def confirm_transfer(payload: ConfirmTransferIn, user: dict = Depends(require_verified_user)):
    await require_transaction_auth(user["id"], payload.pin, payload.transaction_token)
    existing = await db.transfers.find_one({"draft_id": payload.draft_id, "user_id": user["id"]}, {"_id": 0})
    if existing:
        return clean_doc(existing)
    candidate = await db.transfer_drafts.find_one({"id": payload.draft_id, "user_id": user["id"]})
    if not candidate:
        raise HTTPException(status_code=404, detail="Brouillon introuvable ou déjà utilisé")
    wallet = await primary_wallet(user["id"])
    if not wallet or wallet.get("currency") != candidate.get("send_currency"):
        raise HTTPException(status_code=409, detail="La devise du portefeuille a changé. Recréez le transfert.")
    _ttl = timedelta(hours=48) if candidate.get("scheduled") else timedelta(minutes=5)
    if now_utc() - datetime.fromisoformat(candidate["created_at"]) > _ttl:
        raise HTTPException(status_code=409, detail="Le devis a expiré. Recréez le transfert pour obtenir le taux actuel.")
    require_kyc_for_amount(user, await fx.convert(candidate["send_amount"], wallet["currency"], "EUR"))
    # L4 : la destination peut avoir été bloquée entre le draft et la confirmation
    from services import countries as _countries
    await _countries.assert_destination_allowed(candidate.get("destination_country") or "")
    # Consommer le draft ATOMIQUEMENT avant tout débit — un double-confirm
    # (double-tap, retry réseau) ne débitera qu'une fois.
    draft = await db.transfer_drafts.find_one_and_delete(
        {"id": payload.draft_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not draft:
        raise HTTPException(status_code=404, detail="Brouillon introuvable ou déjà utilisé")

    # Atomic conditional debit
    debited = await db.wallets.find_one_and_update(
        {"id": wallet["id"], "balance": {"$gte": draft["total_amount"]}},
        {"$inc": {"balance": -draft["total_amount"]}},
        return_document=True,
    )
    if not debited:
        await db.transfer_drafts.update_one({"id": draft["id"]}, {"$setOnInsert": draft}, upsert=True)
        raise HTTPException(status_code=400, detail="Solde Floo Money insuffisant. Rechargez votre wallet.")

    transfer_id = gen_id()
    try:
        await db.wallet_tx.insert_one({
            "id": gen_id(), "user_id": user["id"], "type": "transfer_escrow",
            "amount": -draft["total_amount"], "currency": debited.get("currency", "EUR"),
            "counterparty": draft["beneficiary"].get("full_name"),
            "transfer_id": transfer_id,
            "status": "COMPLETED",
            "label": "Fonds bloqués — transfert",
            "note": f"Transfert vers {country_label(draft['destination_country'])}",
            "created_at": iso(now_utc()),
        })
    except Exception:
        # Journal manquant — le débit existe déjà, on le garde (le transfert
        # sera inséré ensuite) mais on trace l'anomalie pour réconciliation.
        logger.exception(f"[transfer] JOURNAL MANQUANT user={user['id']} amount={draft['total_amount']} transfer={transfer_id}")
    withdrawal_code = gen_withdrawal_code()
    qr_payload = {
        "type": "transfer_pickup", "transfer_id": transfer_id,
        "withdrawal_code": withdrawal_code,
        "amount": draft["receive_amount"], "currency": draft["destination_currency"],
    }
    qr_token = sign_qr_payload(qr_payload)

    transfer = {
        **draft, "id": transfer_id, "draft_id": draft["id"],
        "reference": gen_reference(),
        "withdrawal_code": withdrawal_code, "qr_token": qr_token,
        "status": "BIDDING" if draft["delivery_mode"] == "cash" else "PROCESSING",
        "agent_id": None, "agent_assigned_at": None, "completed_at": None,
        "auction_round": 0, "confirmed_at": iso(now_utc()),
    }
    transfer.pop("created_at", None)
    transfer["created_at"] = iso(now_utc())
    ben_phone = (draft.get("beneficiary") or {}).get("phone") or ""
    ben_digits = phone_match_digits(ben_phone) if ben_phone else ""
    if ben_digits:
        transfer["beneficiary_phone_digits"] = ben_digits
        # Cas 1 — bénéficiaire DÉJÀ client : on rattache le transfert à son
        # compte et on le notifie dans l'app (en plus d'apparaître sur son accueil).
        tail = ben_digits[-9:] if len(ben_digits) >= 9 else ben_digits
        import re as _re
        ben_user = await db.users.find_one({"phone": {"$regex": _re.escape(tail) + "$"}})
        if ben_user and ben_user.get("phone_verified"):
            transfer["beneficiary_user_id"] = ben_user["id"]
            mode_txt = {"cash": "en espèces", "bank": "par virement bancaire",
                        "momo": "sur votre portefeuille mobile"}.get(draft["delivery_mode"], "")
            asyncio.create_task(create_notification(
                ben_user["id"], "Vous avez reçu un transfert",
                f"{(draft.get('sender_snapshot') or {}).get('full_name') or 'Un expéditeur'} vous envoie "
                f"{transfer['receive_amount']:.0f} {transfer['destination_currency']} {mode_txt}. "
                f"Retirez-le avec votre code dans l'onglet Transferts reçus.",
            ))
    try:
        await db.transfers.insert_one(transfer)
    except Exception:
        # Rollback : recréditer le wallet si l'insert échoue après le débit.
        await db.wallets.update_one(
            {"id": wallet["id"]},
            {"$inc": {"balance": draft["total_amount"]}},
        )
        logger.exception(f"[transfer] insert failed after debit — wallet refunded user={user['id']}")
        raise

    # Cas 2 — bénéficiaire SANS compte : SMS avec code + lien de téléchargement.
    # (Envoyé aussi aux clients existants — le code y figure, utile hors-ligne.)
    if draft["delivery_mode"] == "cash" and ben_phone:
        asyncio.create_task(_notify_beneficiary_sms(dict(transfer)))

    from .auction import start_auction
    if draft["delivery_mode"] == "cash":
        # Fire-and-forget — start_auction notifie chaque agent éligible (push
        # HTTP ~1-4 s/agent). L'attendre ici faisait tourner le spinner ~20 s
        # et le client timeoutait avant la réponse (crash/pessimiste). Le
        # transfert existe déjà en base : réponse immédiate, l'enchère vit.
        asyncio.create_task(start_auction(transfer_id))
    else:
        # Non-cash (bank/momo) : on inscrit le règlement dans la file
        # payout_requests — la même que les retraits wallet. Sans cela le
        # transfert restait PROCESSING invisible : les ops n'avaient aucun
        # ticket à traiter et la remise n'arrivait jamais.
        try:
            await _register_transfer_payout(dict(transfer))
        except Exception:
            logger.exception(f"[transfer] payout registration failed transfer={transfer_id}")

    asyncio.create_task(create_notification(user["id"], "Transfert créé", f"Code retrait: {withdrawal_code}"))
    return clean_doc(dict(transfer))


async def _register_transfer_payout(t: dict):
    """Inscrit le règlement d'un transfert non-cash dans payout_requests.

    - momo : si le provider payout est configuré → tentative automatique en
      tâche de fond ; sinon → settlement "manual_ops" (un opérateur règle le
      dépôt via /admin/payouts puis le transfert passe COMPLETED).
    - bank : toujours "manual_ops" — pas de rail API, virement réel par les ops.
    """
    dd = t.get("delivery_details") or {}
    mode = t.get("delivery_mode")
    is_momo = mode == "momo"
    auto = False
    if is_momo:
        from services import momo as _momo, payconfig as _payconfig
        await _payconfig.ensure_fresh()
        auto = _momo.payouts_enabled()
    payout = {
        "id": gen_id(),
        "user_id": t["user_id"],
        "transfer_id": t["id"],
        "kind": "transfer",
        "method": mode,
        "amount": t.get("receive_amount"),
        "fee": 0,
        "currency": t.get("destination_currency"),
        "beneficiary": (t.get("beneficiary") or {}).get("full_name"),
        "status": "PENDING",
        "settlement": "auto_momo" if auto else "manual_ops",
        "eta_days": 0 if is_momo else 3,
        "created_at": iso(now_utc()),
        **({"operator": dd.get("momo_operator"), "phone": dd.get("momo_number")}
           if is_momo else
           {"iban": dd.get("bank_account"), "bank": dd.get("bank_name"),
            "holder": (t.get("beneficiary") or {}).get("full_name")}),
    }
    await db.payout_requests.insert_one(payout)
    await db.transfers.update_one(
        {"id": t["id"]},
        {"$set": {"payout_id": payout["id"], "settlement": payout["settlement"]}},
    )
    if auto:
        asyncio.create_task(_momo_transfer_payout(dict(payout)))


async def _momo_transfer_payout(payout: dict):
    """Payout momo réel pour un transfert.

    Refus immédiat du provider → on NE rembourse PAS silencieusement : le
    règlement reste dû au bénéficiaire, le ticket repasse en settlement
    "manual_ops" pour que les ops le traitent (retry ou règlement manuel)."""
    from services import momo as _momo
    res = await _momo.momo_payout(
        phone=str(payout.get("phone") or ""),
        amount=float(payout.get("amount") or 0),
        currency=str(payout.get("currency") or "XAF"),
        tx_id=payout["id"],
    )
    if not res.get("ok"):
        await db.payout_requests.update_one({"id": payout["id"]}, {"$set": {
            "settlement": "manual_ops",
            "auto_error": str(res.get("error") or res.get("detail") or "provider_refused")[:300],
        }})
        await db.transfers.update_one({"id": payout.get("transfer_id")}, {"$set": {"settlement": "manual_ops"}})
        logger.warning(f"[transfer] momo payout auto refusé payout={payout['id']} → règlement manuel ops")
    else:
        await db.payout_requests.update_one(
            {"id": payout["id"]}, {"$set": {"status": "PROCESSING", "provider": res.get("provider"), "provider_ref": res.get("ref"), "auto_dispatched_at": iso(now_utc())}})


@router.post("/validate-code", dependencies=[Depends(rate_limit("transfer:validate-code", 12, 60))])
async def validate_code(payload: ValidateCodeIn, user: dict = Depends(get_current_user)):
    # Réservé aux agents PAYBID — le code de retrait expose les données du
    # bénéficiaire ; un client authentifié ne doit pas pouvoir interroger
    # n'importe quel code.
    from core.permissions import AGENT_APP_ROLES
    if (user.get("role") not in AGENT_APP_ROLES and not user.get("agent_type")
            and not user.get("is_admin") and user.get("role") not in ("admin", "super_admin")):
        raise HTTPException(status_code=403, detail="Accès réservé aux agents")
    """
    PAYBID agent helper: looks up an active transfer by withdrawal_code (10 digits)
    or by signed qr_token, and returns the minimum information needed to perform
    the cash hand-off. Le code reste valide tant que le transfert est dans un
    statut où le retrait est autorisé (usage unique — plus de deadline 48h).
    """
    code = (payload.code or "").strip()
    if len(code) < 6:
        raise HTTPException(status_code=400, detail="Code invalide")
    # Try withdrawal_code first, then qr_token
    t = await db.transfers.find_one({"withdrawal_code": code}, {"_id": 0})
    if not t:
        t = await db.transfers.find_one({"qr_token": code}, {"_id": 0})
    if not t:
        # Décoder le token signé pour distinguer un vrai QR de retrait d'un
        # autre QR de l'app (recharge wallet, retrait wallet, SBTag, lien).
        decoded = verify_qr_payload(code)
        if decoded:
            if decoded.get("type") == "transfer_pickup" and decoded.get("transfer_id"):
                t = await db.transfers.find_one({"id": decoded["transfer_id"]}, {"_id": 0})
            elif decoded.get("withdrawal_code"):
                t = await db.transfers.find_one({"withdrawal_code": decoded["withdrawal_code"]}, {"_id": 0})
            if not t:
                raise HTTPException(
                    status_code=400,
                    detail="Ce QR n'est pas un QR de retrait de transfert (recharge/paiement détecté). Scannez le QR affiché dans « Transferts reçus » ou sur la fiche du transfert.",
                )
        if not t:
            raise HTTPException(
                status_code=404,
                detail="Aucun transfert trouvé pour ce code — vérifiez qu'il s'agit du QR/code de retrait du transfert.",
            )
    if t.get("delivery_mode") != "cash":
        raise HTTPException(status_code=400, detail="Ce transfert se règle par virement/dépôt — pas de retrait chez un agent.")
    if t.get("status") not in {"AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP", "ABSORBED"}:
        raise HTTPException(status_code=409, detail="Ce transfert n'est plus disponible.")
    # Strip out internal/sensitive fields
    ben = dict(t.get("beneficiary") or {})
    ben.pop("address", None)
    ben.pop("po_box", None)
    ben.pop("postal_code", None)
    ben.pop("id_number", None)
    ben.pop("id_type", None)
    ben.pop("account_holder", None)
    ben.pop("iban", None)
    ben.pop("bank_account", None)
    ben.pop("bic_swift", None)
    return {
        "id": t.get("id"),
        "beneficiary": ben,
        "destination_country": t.get("destination_country"),
        "destination_currency": t.get("destination_currency"),
        "receive_amount": t.get("receive_amount"),
        "delivery_mode": t.get("delivery_mode"),
        "status": t.get("status"),
        "agent_snapshot": t.get("agent_snapshot"),
    }


@router.get("")
async def list_transfers(user: dict = Depends(get_current_user), status: Optional[str] = None,
                         limit: int = 50, page: int = 0):
    """Liste des transferts de l'utilisateur. Sans ?page → liste brute
    (rétrocompatible). Avec ?page=N → payload paginé pour le scroll infini."""
    q: dict = {"user_id": user["id"]}
    if status:
        q["status"] = status
    if page:
        size = min(max(1, limit), 50)
        page = max(1, page)
        total = await db.transfers.count_documents(q)
        items = await db.transfers.find(q, {"_id": 0}).sort("created_at", -1).skip((page - 1) * size).to_list(size)
        return {"items": items, "page": page, "total": total, "has_more": page * size < total}
    return await db.transfers.find(q, {"_id": 0}).sort("created_at", -1).to_list(min(limit, 50))


@router.get("/for-me")
async def transfers_for_me(user: dict = Depends(get_current_user)):
    """Transferts adressés au téléphone de l'utilisateur connecté (vue bénéficiaire).

    Match : le numéro du compte (vérifié par OTP à l'inscription) est comparé
    aux numéros des fiches bénéficiaires embarquées dans les transferts.
    Le code de retrait et le QR ne sont exposés QUE si :
      - le téléphone du compte est vérifié, ET
      - le statut autorise physiquement le retrait.
    """
    my_digits = phone_match_digits(user.get("phone"))
    # Filtre EN REQUÊTE : avant, on scannait les 200 derniers transferts
    # globaux — un transfert reçu disparaissait dès que le volume dépassait.
    _or = [{"beneficiary_user_id": user["id"]}]
    if my_digits:
        tail9 = my_digits[-9:] if len(my_digits) >= 9 else my_digits
        _or.append({"beneficiary_phone_digits": {"$regex": tail9 + "$"}})
    cursor = db.transfers.find(
        {"status": {"$nin": list(TERMINAL_STATUSES - {"COMPLETED"})},
         "$or": _or},
        {"_id": 0},
    ).sort("created_at", -1)
    out = []
    phone_verified = bool(user.get("phone_verified"))
    for t in await cursor.to_list(200):
        ben = t.get("beneficiary") or {}
        # Match le plus fort : rattachement direct au compte (posé à la création).
        linked = t.get("beneficiary_user_id") == user["id"]
        # Le numéro destinataire dépend du mode : cash → beneficiary.phone,
        # momo → delivery_details.momo_number, bank → phone s'il existe.
        dd = t.get("delivery_details") or {}
        cand_phone = ben.get("phone") or dd.get("momo_number") or dd.get("phone")
        digits = t.get("beneficiary_phone_digits") or phone_match_digits(cand_phone)
        if not linked and not (digits and (digits == my_digits or
                            (len(my_digits) >= 8 and digits.endswith(my_digits)) or
                            (len(digits) >= 8 and my_digits.endswith(digits)) or
                            phones_match(cand_phone, user.get("phone")))):
            continue
        item = {
            "id": t.get("id"),
            "reference": t.get("reference"),
            "receive_amount": t.get("receive_amount"),
            "destination_currency": t.get("destination_currency"),
            "destination_country": t.get("destination_country"),
            "delivery_mode": t.get("delivery_mode"),
            "status": t.get("status"),
            "created_at": t.get("created_at"),
            "sender_name": (t.get("sender_snapshot") or {}).get("full_name"),
            "beneficiary_name": ben.get("full_name"),
            "agent": {
                "profile_id": (t.get("agent_snapshot") or {}).get("profile_id"),
                "city": (t.get("agent_snapshot") or {}).get("city"),
            },
        }
        if phone_verified and t.get("status") in PICKUP_ELIGIBLE_STATUSES and t.get("delivery_mode") == "cash":
            item["withdrawal_code"] = t.get("withdrawal_code")
            item["qr_token"] = t.get("qr_token")
        elif t.get("status") in PICKUP_ELIGIBLE_STATUSES and t.get("delivery_mode") == "cash" and not phone_verified:
            # Le transfert est prêt MAIS le compte n'a pas vérifié son numéro :
            # on signale à l'app que le code existe — il faut juste vérifier
            # le téléphone pour le débloquer (anti-vol de code).
            item["code_locked"] = "verify_phone"
        out.append(item)
    return out


@router.get("/{transfer_id}")
async def get_transfer(transfer_id: str, user: dict = Depends(get_current_user)):
    """Retourne le détail d'un transfert.
    
    Autorisations :
      - L'expéditeur (user_id)
      - L'agent assigné (agent.user_id == user.id, qu'il soit pending, processing, ou completed)
      - L'admin / super-admin (accès complet)
    """
    role = user.get("role")
    is_admin = role in ("admin", "super_admin", "partner_admin")
    
    # 1) Tentative en tant qu'expéditeur (le cas le plus fréquent).
    # On matche aussi la RÉFÉRENCE (SB-XXXXXX) : l'écran « Vérifier » l'utilise
    # et une vieille référence sortait « introuvable » car la recherche par
    # liste ne lisait que les 50 derniers transferts.
    t = await db.transfers.find_one(
        {"$or": [{"id": transfer_id}, {"reference": transfer_id.upper()}],
         "user_id": user["id"]}, {"_id": 0})
    
    # 2) Si pas trouvé et c'est un agent → tenter en tant qu'agent assigné
    if not t and role in ("agent", "agent_admin", "super_agent"):
        # L'agent_id est stocké directement sur le user (cf core.deps._require_agent)
        agent_id = user.get("agent_id")
        if agent_id:
            t = await db.transfers.find_one(
                {"id": transfer_id, "agent_id": agent_id}, {"_id": 0}
            )
    
    # 3) Si pas trouvé et c'est un admin → accès complet (id OU référence)
    if not t and is_admin:
        t = await db.transfers.find_one(
            {"$or": [{"id": transfer_id}, {"reference": transfer_id.upper()}]}, {"_id": 0})
    
    if not t:
        raise HTTPException(status_code=404, detail="Transfert introuvable")
    # Un agent consultant le transfert ne doit jamais voir les frais fixés
    # par l'expéditeur (plafond de l'enchère) — même après assignation.
    if t.get("user_id") != user["id"] and not is_admin:
        from routers.agent.core import public_transfer_for_agent
        t = public_transfer_for_agent(t)
    # Alias rétrocompatibles pour le frontend : assigned_at == agent_assigned_at.
    # On expose aussi paid_at = created_at quand le statut est postérieur au paiement,
    # de sorte que la timeline de progression affiche TOUJOURS une date sous chaque
    # étape complétée (demande utilisateur explicite, P0 v7).
    if t.get("agent_assigned_at") and not t.get("assigned_at"):
        t["assigned_at"] = t["agent_assigned_at"]
    if t.get("status") not in ("DRAFT", "PENDING_PAYMENT") and not t.get("paid_at"):
        t["paid_at"] = t.get("created_at")
    # Si agent assigné, embarquer ses infos publiques (parcours live offers / receipt)
    if t.get("agent_id"):
        ag = await db.agents.find_one({"id": t["agent_id"]},
            {"_id": 0, "id": 1, "full_name": 1, "profile_id": 1, "city": 1, "country_code": 1,
             "phone": 1, "agency_name": 1, "agency_address": 1, "avatar_url": 1,
             "rating": 1, "lat": 1, "lng": 1})
        if ag:
            t["assigned_agent"] = ag
    return t


@router.post("/{transfer_id}/extend-pickup")
async def extend_pickup(transfer_id: str, payload: ExtendPickupIn, user: dict = Depends(get_current_user)):
    """Prolonger le délai de retrait (Cash uniquement). Frais déduits du paiement bénéficiaire."""
    if payload.days not in (1, 7):
        raise HTTPException(status_code=400, detail="Durée invalide. Choisir 1 ou 7 jours.")
    t = await db.transfers.find_one({"id": transfer_id, "user_id": user["id"]}, {"_id": 0})
    if not t:
        raise HTTPException(status_code=404, detail="Transfert introuvable")
    if str(t.get("delivery_mode", "cash")).lower() != "cash":
        raise HTTPException(status_code=400, detail="Prolongation possible uniquement pour les transferts Espèces")
    if t.get("status") in ("COMPLETED", "FAILED", "CANCELLED_USER"):
        raise HTTPException(status_code=400, detail="Transfert déjà finalisé")
    current_ext = int(t.get("pickup_extension_days") or 0)
    new_ext = current_ext + payload.days
    fee = 1.0 if payload.days == 1 else 3.0
    await db.transfers.update_one(
        {"id": transfer_id, "user_id": user["id"]},
        {"$set": {"pickup_extension_days": new_ext, "pickup_extension_fee": float(t.get("pickup_extension_fee") or 0) + fee, "pickup_extended_at": iso(now_utc())}},
    )
    await create_notification(user["id"], "Délai prolongé", f"Délai de retrait prolongé de {payload.days} jour(s). Frais : {fee:.2f} {t.get('destination_currency') or 'EUR'} déduits du paiement bénéficiaire.", "transfer", transfer_id)
    return {"ok": True, "extension_days": new_ext, "fee_added": fee}


CANCELLABLE_BY_SENDER = {"BIDDING", "PENDING_PAYMENT", "NOTIFIED", "CREATED", "PENDING", "AWAITING_ADJUSTMENT", "PROCESSING"}


@router.post("/{transfer_id}/cancel")
async def cancel_transfer_by_sender(transfer_id: str, user: dict = Depends(get_current_user)):
    """Annulation par l'expéditeur — possible tant qu'aucun agent n'a pris
    le transfert en charge. Remboursement automatique du montant + frais
    sur le wallet. Refusé dès qu'un agent est assigné (il a déjà travaillé)."""
    t = await db.transfers.find_one({"id": transfer_id, "user_id": user["id"]}, {"_id": 0})
    if not t:
        raise HTTPException(status_code=404, detail="Transfert introuvable")
    st = t.get("status")
    if st in ("COMPLETED", "CANCELLED_USER", "CANCELLED_ADMIN", "EXPIRED", "FAILED"):
        raise HTTPException(status_code=400, detail="Ce transfert est déjà en état final")
    if t.get("picked_up_at") or t.get("pickup_confirmed"):
        raise HTTPException(status_code=400, detail="Le bénéficiaire a déjà retiré les fonds — annulation impossible")
    # PROCESSING n'est refusé QUE si un agent travaille dessus (agent_id) —
    # un virement/dépôt en file ops sans agent doit rester annulable, sinon
    # les fonds sont gelés sans recours tant que les ops ne règlent pas.
    if t.get("agent_id") or st in ("AGENT_ASSIGNED", "READY_FOR_PICKUP", "PARTIALLY_PAID"):
        raise HTTPException(
            status_code=409,
            detail="Un agent a déjà pris ce transfert en charge — l'annulation n'est plus possible depuis l'app. Contactez le support.",
        )
    if st not in CANCELLABLE_BY_SENDER:
        raise HTTPException(status_code=409, detail="Annulation impossible à cette étape du transfert. Contactez le support.")

    # Payout déjà dispatché au provider (PROCESSING) : rembourser maintenant
    # ET laisser le payout partir = double sortie de fonds. On refuse tant
    # que le provider n'a pas statué — les ops peuvent le marquer FAILED.
    active_payout = await db.payout_requests.find_one(
        {"transfer_id": transfer_id, "status": {"$in": ["PROCESSING"]}}, {"_id": 0, "id": 1})
    if active_payout:
        raise HTTPException(
            status_code=409,
            detail="Le versement vers le bénéficiaire est déjà en cours — annulation impossible. Contactez le support si le versement échoue.")

    amount = float(t.get("send_amount") or 0) + float(t.get("fee_amount") or 0)
    # Source de financement : un transfert payé par CARTE ne doit PAS être
    # recrédité sur le wallet — sinon le client garde le crédit wallet ET
    # peut faire un chargeback carte (double paiement). Le remboursement
    # passe par le support (Stripe refund sur la carte).
    paid_by_card = bool(t.get("paid_by_card"))
    upd = await db.transfers.find_one_and_update(
        {"id": transfer_id, "user_id": user["id"], "status": st},
        {"$set": {"status": "CANCELLED_USER", "cancelled_by": "sender",
                  "cancelled_at": iso(now_utc()),
                  "refunded": not paid_by_card,
                  "refunded_at": None if paid_by_card else iso(now_utc()),
                  **({"refund_pending": True, "refund_via": "card_support"} if paid_by_card else {})}},
    )
    if not upd:
        raise HTTPException(status_code=409, detail="Le statut du transfert vient de changer — rechargez et réessayez.")
    # Clôturer le ticket de règlement ops s'il est encore en file — sinon un
    # opérateur verserait le payout d'un transfert déjà annulé/remboursé.
    await db.payout_requests.update_many(
        {"transfer_id": transfer_id, "status": "PENDING"},
        {"$set": {"status": "CANCELLED", "cancelled_at": iso(now_utc()),
                  "note": "Transfert annulé par l'expéditeur"}},
    )
    if amount > 0 and not paid_by_card:
        # Remboursement wallet atomique — sur le wallet de la devise du
        # transfert (pas le wallet principal : sinon un user multi-devises
        # recrédite une caisse d'une autre devise).
        _w = await wallet_for(user["id"], t.get("send_currency"))
        await db.wallets.update_one(
            {"id": (_w or {}).get("id")},
            {"$inc": {"balance": amount}, "$set": {"updated_at": iso(now_utc())}},
        )
        await best_effort(
            db.wallet_tx.insert_one({
                "id": gen_id(), "user_id": user["id"], "type": "refund",
                "amount": amount, "currency": t.get("send_currency") or "EUR",
                "status": "completed", "source": "sender_cancel",
                "transfer_id": transfer_id,
                "note": f"Remboursement transfert {t.get('reference') or transfer_id[:8]} — annulé par vous",
                "created_at": iso(now_utc()),
            }),
            f"refund journal user={user['id']} transfer={transfer_id} amount={amount}",
        )
    if paid_by_card:
        # File de remboursement pour le support — traitement manuel du
        # Stripe refund, jamais de crédit wallet automatique ici.
        await best_effort(
            db.refund_requests.insert_one({
                "id": gen_id(), "transfer_id": transfer_id, "user_id": user["id"],
                "user_name": user.get("full_name"), "user_profile_id": user.get("profile_id"),
                "amount": amount, "currency": t.get("send_currency") or "EUR",
                "method": "card", "status": "open",
                "reason": "Annulation par le client — remboursement carte à traiter (Stripe refund, pas de crédit wallet : risque double-spend chargeback).",
                "created_at": iso(now_utc()),
            }),
            f"refund_request insert failed transfer={transfer_id} user={user['id']} amount={amount}",
        )
        async for adm in db.users.find({"role": {"$in": ["admin", "support", "compliance"]}}, {"_id": 0, "id": 1}):
            await create_notification(adm["id"], "Remboursement carte à traiter",
                f"Transfert {t.get('reference') or transfer_id[:8]} annulé — {amount:.2f} {t.get('send_currency') or 'EUR'} payés par carte par {user.get('full_name') or 'un client'}. Traiter le Stripe refund.", "admin")
    await db.bids.delete_many({"transfer_id": transfer_id})
    try:
        await create_notification(
            user["id"], "Transfert annulé",
            f"Votre transfert de {amount:.2f} {t.get('send_currency') or 'EUR'} a été annulé"
            + (" et remboursé sur votre wallet." if not paid_by_card
               else ". Le remboursement vers votre carte est pris en charge par notre support — contactez-le si besoin."),
            "transfer")
    except Exception:
        pass
    return {"ok": True, "status": "CANCELLED_USER",
            "refunded": 0 if paid_by_card else amount,
            "refund_via": "card_support" if paid_by_card else "wallet"}


# ─────────────────────────────────────────────────────────────────────────────
# Stepper CB intégré — "Payer par carte" quand le solde wallet est insuffisant.
# Stripe 3DS devient la signature (le PIN n'est plus requis pour le paiement carte).
# Flux : draft → session Stripe (metadata transfer_payment) → webhook crédite le
# wallet puis finalise le transfert automatiquement.
# ─────────────────────────────────────────────────────────────────────────────
async def finalize_transfer_from_draft(draft_id: str, user_id: str) -> dict | None:
    """Finalise un transfert depuis un draft — débit wallet atomique + création
    transfert + notifications. Partagé entre confirm PIN et paiement carte."""
    existing = await db.transfers.find_one({"draft_id": draft_id, "user_id": user_id}, {"_id": 0})
    if existing:
        return existing
    draft = await db.transfer_drafts.find_one_and_delete({"id": draft_id, "user_id": user_id}, {"_id": 0})
    if not draft:
        return None
    _pw = await primary_wallet(user_id)
    if not _pw:
        await db.transfer_drafts.update_one({"id": draft_id}, {"$setOnInsert": draft}, upsert=True)
        return None
    debited = await db.wallets.find_one_and_update(
        {"id": _pw["id"], "balance": {"$gte": draft["total_amount"]}},
        {"$inc": {"balance": -draft["total_amount"]}},
        return_document=True,
    )
    if not debited:
        await db.transfer_drafts.update_one({"id": draft_id}, {"$setOnInsert": draft}, upsert=True)
        return None
    transfer_id = gen_id()

    async def _undo_debit():
        """Recrédit + restauration du draft si une écriture échoue après débit —
        sinon le paiement carte aurait prélevé sans créer le transfert."""
        await db.wallets.update_one({"id": _pw["id"]}, {"$inc": {"balance": draft["total_amount"]}})
        await db.transfer_drafts.update_one({"id": draft_id}, {"$setOnInsert": draft}, upsert=True)

    try:
        await db.wallet_tx.insert_one({
            "id": gen_id(), "user_id": user_id, "type": "transfer_escrow",
            "amount": -draft["total_amount"], "currency": debited.get("currency", "EUR"),
            "counterparty": draft["beneficiary"].get("full_name"),
            "transfer_id": transfer_id, "status": "COMPLETED",
            "label": "Fonds bloqués — transfert",
            "note": f"Transfert vers {country_label(draft['destination_country'])}",
            "created_at": iso(now_utc()),
        })
    except Exception:
        await _undo_debit()
        logger.exception(f"[transfer] journal escrow failed after debit — refunded user={user_id} draft={draft_id}")
        raise
    withdrawal_code = gen_withdrawal_code()
    qr_token = sign_qr_payload({
        "type": "transfer_pickup", "transfer_id": transfer_id,
        "withdrawal_code": withdrawal_code,
        "amount": draft["receive_amount"], "currency": draft["destination_currency"],
    })
    transfer = {
        **draft, "id": transfer_id, "draft_id": draft["id"],
        "reference": gen_reference(),
        "withdrawal_code": withdrawal_code, "qr_token": qr_token,
        "status": "BIDDING" if draft["delivery_mode"] == "cash" else "PROCESSING",
        "agent_id": None, "agent_assigned_at": None, "completed_at": None,
        "auction_round": 0, "confirmed_at": iso(now_utc()),
        "created_at": iso(now_utc()), "paid_by_card": True,
    }
    ben_phone = (draft.get("beneficiary") or {}).get("phone") or ""
    ben_digits = phone_match_digits(ben_phone) if ben_phone else ""
    if ben_digits:
        transfer["beneficiary_phone_digits"] = ben_digits
        tail = ben_digits[-9:] if len(ben_digits) >= 9 else ben_digits
        import re as _re
        ben_user = await db.users.find_one({"phone": {"$regex": _re.escape(tail) + "$"}})
        if ben_user and ben_user.get("phone_verified"):
            transfer["beneficiary_user_id"] = ben_user["id"]
            mode_txt = {"cash": "en espèces", "bank": "par virement bancaire",
                        "momo": "sur votre portefeuille mobile"}.get(draft["delivery_mode"], "")
            asyncio.create_task(create_notification(
                ben_user["id"], "Vous avez reçu un transfert",
                f"Un expéditeur vous envoie "
                f"{transfer['receive_amount']:.0f} {transfer['destination_currency']} {mode_txt}. "
                f"Retirez-le avec votre code dans l'onglet Transferts reçus.",
            ))
    try:
        await db.transfers.insert_one(transfer)
    except Exception:
        await _undo_debit()
        logger.exception(f"[transfer] insert failed after debit — refunded user={user_id} draft={draft_id}")
        raise
    transfer.pop("_id", None)

    # Bénéficiaire sans compte : SMS code + lien (cash uniquement).
    if draft["delivery_mode"] == "cash" and ben_phone:
        asyncio.create_task(_notify_beneficiary_sms(dict(transfer)))

    # Post-insert identique à confirm_transfer : sans ce bloc, les transferts
    # payés par carte restaient PROCESSING à vie (aucun payout ticket, aucune
    # enchère lancée) — le bénéficiaire n'était jamais payé.
    from .auction import start_auction
    if draft["delivery_mode"] == "cash":
        asyncio.create_task(start_auction(transfer_id))
    else:
        try:
            await _register_transfer_payout(dict(transfer))
        except Exception:
            logger.exception(f"[transfer] payout registration failed transfer={transfer_id}")

    asyncio.create_task(create_notification(user_id, "Transfert payé par carte",
        f"Votre transfert de {draft['send_amount']} {draft['send_currency']} vers {country_label(draft['destination_country'])} est confirmé."))
    return transfer


@router.post("/pay-with-card")
async def transfer_pay_with_card(request: Request, body: dict, user: dict = Depends(require_verified_user)):
    """Débit CB intégré au transfert : crée une session Stripe pour couvrir le
    total du draft — le webhook finalise ensuite le transfert automatiquement."""
    draft = await db.transfer_drafts.find_one({"id": body.get("draft_id"), "user_id": user["id"]})
    if not draft:
        raise HTTPException(status_code=404, detail="Brouillon introuvable ou expiré — recréez le transfert")
    wallet = await primary_wallet(user["id"])
    wallet_ccy = (wallet or {}).get("currency", "EUR")
    # Montant manquant converti en EUR (la carte débite en EUR).
    # Solde suffisant → paiement carte direct du total ; sinon on ne facture
    # QUE le complément (le reste vient du wallet existant).
    balance = (wallet or {}).get("balance") or 0
    charge = draft["total_amount"] if balance >= draft["total_amount"] else draft["total_amount"] - balance
    from services.fx import convert
    missing_eur = await convert(charge, wallet_ccy, "EUR")
    from services.payments import create_recharge_session
    session = await create_recharge_session(
        user, package_id=None, custom_amount=missing_eur,
        origin_url=(body.get("origin_url") or public_base_url(str(request.base_url))).rstrip("/"),
        host_url=public_base_url(str(request.base_url)),
        extra_metadata={"type": "transfer_payment", "draft_id": draft["id"], "user_id": user["id"]},
    )
    return session
