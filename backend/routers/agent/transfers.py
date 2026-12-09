"""Agent operations module."""
import asyncio
import logging
from datetime import datetime, timedelta
from typing import Optional

from fastapi import Depends, HTTPException
from pydantic import BaseModel

from core.db import db, now_utc, iso, clean_doc
from core.deps import get_current_user
from core.manager import manager
from core.rate_limit import rate_limit
from core.security import gen_id
from routers.notifications import create_notification
from services.safe import best_effort

logger = logging.getLogger("sendbid.agent.transfers")

from . import router
from .core import _require_agent, public_transfer_for_agent
from .models import AgentSignupIn, BidIn, CompleteIn, require_agent_operator


async def _require_operating_agent(user: dict) -> dict:
    """Agent authentifié ET approuvé — requis pour toute remise d'argent.
    `_require_agent` (core) reste ouvert aux lectures (/me, disponibilité) :
    un compte pending doit pouvoir voir son statut, pas encaisser."""
    agent = await _require_agent(user)
    require_agent_operator(agent)
    if agent.get("status") in ("pending_verification", "rejected", "suspended"):
        raise HTTPException(
            status_code=403,
            detail="Compte agent en attente de validation par nos équipes — les opérations sont désactivées jusqu'à l'approbation.",
        )
    return agent


class CounterTransferIn(BaseModel):
    """Transfert initié par l'agent au guichet — le client n'a pas de compte
    SendBid : il donne ses espèces à l'agent, qui crée le transfert à sa place."""
    destination_country: str
    destination_currency: str
    send_amount: float           # espèces remises par le client (devise caisse agent)
    fee_percent: float           # frais % proposés (bornés par le corridor)
    beneficiary: dict            # {full_name, phone, city}
    sender_name: str             # identité du client walk-in (reçu + conformité)
    sender_phone: Optional[str] = None
    purpose: Optional[str] = "Transfert au comptoir"
    pin: Optional[str] = None
    transaction_token: Optional[str] = None


@router.post("/transfers/create", dependencies=[Depends(rate_limit("agent:transfer-create", 10, 60))])
async def create_counter_transfer(payload: CounterTransferIn, user: dict = Depends(get_current_user)):
    """Demande boss : « quelqu'un vient dire je veux faire un transfert — il faut
    pouvoir faire le transfert ». L'agent encaisse les espèces (montant + frais),
    sa caisse augmente, et le transfert part en enchère chez les agents du pays
    de destination. Règlement inter-agences via le central, comme cashout."""
    agent = await _require_operating_agent(user)
    if payload.send_amount <= 0:
        raise HTTPException(status_code=400, detail="Montant invalide.")
    if not (payload.beneficiary or {}).get("full_name") or not (payload.beneficiary or {}).get("phone"):
        raise HTTPException(status_code=400, detail="Nom et téléphone du bénéficiaire obligatoires.")
    if not (payload.sender_name or "").strip():
        raise HTTPException(status_code=400, detail="Nom de l'expéditeur obligatoire.")
    from core.deps import require_transaction_auth
    await require_transaction_auth(user["id"], payload.pin, payload.transaction_token)

    from services import fx
    from services.countries import country_label
    from core.security import gen_withdrawal_code, gen_reference, sign_qr_payload
    from services.phone import phone_match_digits

    send_ccy = (agent.get("float_currency") or agent.get("currency") or "XOF").upper()
    dest_country = str(payload.destination_country or "").upper()
    dest_ccy = str(payload.destination_currency or "").upper()

    # Corridor : pays actif + remise espèces possible + frais dans les bornes
    corridor = await db.corridors.find_one({"country_code": dest_country, "active": True}, {"_id": 0})
    if not corridor:
        raise HTTPException(status_code=400, detail=f"Destination {country_label(dest_country)} non desservie.")
    from routers.corridors import _capabilities
    if "cash" not in _capabilities(corridor):
        raise HTTPException(status_code=400, detail=f"La remise en espèces n'est pas disponible vers {country_label(dest_country)}.")
    fmin = float(corridor.get("fee_percent_min", 0.5))
    fmax = float(corridor.get("fee_percent_max", 10))
    if not (fmin <= payload.fee_percent <= fmax):
        raise HTTPException(status_code=400, detail=f"Les frais pour cette destination doivent être entre {fmin:g}% et {fmax:g}%.")
    from services import countries as _countries
    await _countries.assert_destination_allowed(dest_country)

    rate = await fx.cross_rate(send_ccy, dest_ccy)
    if not rate:
        raise HTTPException(status_code=400, detail="Taux de change indisponible pour ce corridor.")
    from decimal import Decimal, ROUND_HALF_UP
    _ZERO_DEC = {"XAF", "XOF", "JPY", "KRW", "VND", "CLP", "GNF", "RWF", "BIF", "DJF"}
    _q = Decimal("1") if dest_ccy in _ZERO_DEC else Decimal("0.01")
    receive_amount = float((Decimal(str(payload.send_amount)) * Decimal(str(rate))).quantize(_q, rounding=ROUND_HALF_UP))
    fee_amount = round(payload.send_amount * payload.fee_percent / 100, 2)
    total_collected = round(payload.send_amount + fee_amount, 2)

    transfer_id = gen_id()
    withdrawal_code = gen_withdrawal_code()
    qr_token = sign_qr_payload({
        "type": "transfer_pickup", "transfer_id": transfer_id,
        "withdrawal_code": withdrawal_code,
        "amount": receive_amount, "currency": dest_ccy,
    })
    transfer = {
        "id": transfer_id,
        # Le « user » du transfert = l'agent (compte opérationnel) — le client
        # walk-in n'a pas de compte ; son identité est dans sender_snapshot.
        "user_id": user["id"],
        "origin": "agent_counter",
        "counter_agent_id": agent["id"],
        "destination_country": dest_country,
        "destination_currency": dest_ccy,
        "destination_city": (payload.beneficiary or {}).get("city"),
        "send_currency": send_ccy,
        "send_amount": payload.send_amount,
        "receive_amount": receive_amount,
        "fx_rate": rate,
        "fee_percent": payload.fee_percent,
        "fee_amount": fee_amount,
        "total_amount": total_collected,
        "delivery_mode": "cash",
        "beneficiary": payload.beneficiary,
        "delivery_details": {},
        "purpose": payload.purpose,
        "source_of_funds": "cash_counter",
        "sender_snapshot": {
            "full_name": payload.sender_name.strip(),
            "phone": payload.sender_phone,
            "country": agent.get("country_code") or agent.get("country"),
            "via_agent": agent.get("full_name"),
            "agency": agent.get("agency_name"),
        },
        "reference": gen_reference(),
        "withdrawal_code": withdrawal_code,
        "qr_token": qr_token,
        "status": "BIDDING",
        "agent_id": None, "agent_assigned_at": None, "completed_at": None,
        "auction_round": 0,
        "created_at": iso(now_utc()),
        "confirmed_at": iso(now_utc()),
    }
    ben_phone = (payload.beneficiary or {}).get("phone") or ""
    ben_digits = phone_match_digits(ben_phone) if ben_phone else ""
    if ben_digits:
        transfer["beneficiary_phone_digits"] = ben_digits

    # Encaissement : la caisse de l'agent augmente du total collecté (montant +
    # frais) — les espèces entrent physiquement au guichet.
    from routers.agent_float import record_float_movement, _get_or_create_float
    await _get_or_create_float(agent["id"], send_ccy)
    fupd = await db.agent_floats.find_one_and_update(
        {"agent_id": agent["id"], "currency": send_ccy},
        {"$inc": {"balance": total_collected}, "$set": {"updated_at": iso(now_utc())}},
        return_document=True,
    )
    await db.transfers.insert_one(transfer)
    await record_float_movement(
        agent_id=agent["id"], movement_type="counter_transfer_in",
        amount_signed=total_collected, currency=send_ccy,
        reason=f"Transfert comptoir {transfer.get('reference')} — {payload.sender_name.strip()}",
        ref_transfer_id=transfer_id, balance_after=(fupd or {}).get("balance"),
    )
    if agent.get("parent_agent_id"):
        from routers.agency_wallet import agency_root_id, central_credit
        await central_credit(agency_root_id(agent), send_ccy, total_collected,
            f"Encaissement transfert comptoir {transfer.get('reference')}",
            actor_agent_id=agent["id"], ref_id=transfer_id)

    # SMS au bénéficiaire avec son code de retrait (best-effort)
    try:
        from routers.transfers.core import _notify_beneficiary_sms
        asyncio.create_task(_notify_beneficiary_sms(dict(transfer)))
    except Exception:
        pass

    from routers.transfers.auction import start_auction
    asyncio.create_task(start_auction(transfer_id))
    return {
        "ok": True, "transfer_id": transfer_id, "reference": transfer["reference"],
        "receive_amount": receive_amount, "destination_currency": dest_ccy,
        "fee_amount": fee_amount, "total_collected": total_collected, "send_currency": send_ccy,
        "withdrawal_code": withdrawal_code,
    }


@router.get("/transfers")
async def list_my_transfers(user: dict = Depends(get_current_user), status: Optional[str] = None, limit: int = 100):
    agent = await _require_agent(user)
    q: dict = {"agent_id": agent["id"]}
    if status:
        q["status"] = status
    items = await db.transfers.find(q, {"_id": 0}).sort("created_at", -1).to_list(min(max(int(limit), 1), 200))
    return [public_transfer_for_agent(t) for t in items]


@router.post("/transfers/{transfer_id}/start")
async def start_pickup(transfer_id: str, user: dict = Depends(get_current_user)):
    agent = await _require_operating_agent(user)
    t = await db.transfers.find_one({"id": transfer_id}, {"_id": 0})
    if not t:
        raise HTTPException(status_code=404, detail="Transfert introuvable")
    if t.get("agent_id") != agent["id"]:
        raise HTTPException(status_code=403, detail="Ce transfert est pris en charge par un autre agent.")
    # Garde de statut : sans elle, un agent pouvait ressusciter un transfert
    # annulé/remboursé ou déjà complété → double sortie de fonds.
    if t.get("status") not in {"AGENT_ASSIGNED", "PARTIALLY_PAID"}:
        raise HTTPException(status_code=409, detail=f"Ce transfert n'est pas en attente de prise en charge ({t.get('status')}).")
    new_status = "READY_FOR_PICKUP"
    await db.transfers.update_one(
        {"id": transfer_id},
        {"$set": {"status": new_status, "processing_at": iso(now_utc())}},
    )
    await manager.broadcast(transfer_id, {"event": "agent_started", "status": new_status})
    return {"ok": True, "status": new_status}




@router.post("/transfers/{transfer_id}/verify-code", dependencies=[Depends(rate_limit("agent:verify-code", 12, 60))])
async def verify_withdrawal_code(transfer_id: str, payload: CompleteIn, user: dict = Depends(get_current_user)):
    """Étape 1 — vérifie le code sans compléter : retourne l'identité du
    bénéficiaire pour que l'agent confirme visuellement avant la remise."""
    agent = await _require_operating_agent(user)
    t = await db.transfers.find_one({"id": transfer_id}, {"_id": 0})
    if not t:
        raise HTTPException(status_code=404, detail="Transfert introuvable")
    if t.get("agent_id") != agent["id"]:
        raise HTTPException(status_code=403, detail="Ce transfert est pris en charge par un autre agent.")
    if t.get("status") not in {"AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP", "PARTIALLY_PAID"}:
        raise HTTPException(status_code=409, detail="Ce transfert n'est pas en attente de remise.")
    code = (payload.code or "").strip()
    if code != t.get("withdrawal_code") and code != t.get("qr_token"):
        raise HTTPException(status_code=400, detail="Code de retrait incorrect — vérifiez le code affiché par le bénéficiaire.")
    ben = t.get("beneficiary") or {}
    return {
        "ok": True,
        "beneficiary": {
            "full_name": ben.get("full_name"),
            "phone": ben.get("phone"),
            "city": ben.get("city") or (t.get("delivery_details") or {}).get("city"),
        },
        "amount": t.get("receive_amount"),
        "currency": t.get("destination_currency"),
        "transfer_id": transfer_id,
    }


@router.post("/transfers/{transfer_id}/complete")
async def complete_transfer(transfer_id: str, payload: CompleteIn, user: dict = Depends(get_current_user)):
    agent = await _require_operating_agent(user)
    t = await db.transfers.find_one({"id": transfer_id}, {"_id": 0})
    if not t:
        raise HTTPException(status_code=404, detail="Transfert introuvable")
    if t.get("agent_id") != agent["id"]:
        raise HTTPException(status_code=403, detail="Ce transfert est pris en charge par un autre agent.")
    if t.get("status") not in {"AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP", "PARTIALLY_PAID"}:
        raise HTTPException(status_code=409, detail="Ce transfert n'est pas en attente de remise.")
    code = (payload.code or "").strip()
    if code != t.get("withdrawal_code") and code != t.get("qr_token"):
        raise HTTPException(status_code=400, detail="Code de retrait incorrect — vérifiez le code affiché par le bénéficiaire.")
    # PIN agent : remise d'espèces = opération financière — exige la preuve
    # d'identité (le frontend l'envoie mais le serveur ne le vérifiait pas).
    from core.deps import require_transaction_auth
    await require_transaction_auth(user["id"], getattr(payload, "pin", None), getattr(payload, "transaction_token", None))
    # Retrait partiel : montant remis < montant à recevoir → statut PARTIALLY_PAID
    total_due = float(t.get("receive_amount") or 0)
    paid_before = float(t.get("paid_amount") or 0)
    remaining = round(total_due - paid_before, 2)
    partial_amt = payload.amount
    if partial_amt is not None:
        if partial_amt <= 0 or partial_amt > remaining:
            raise HTTPException(status_code=400, detail=f"Montant invalide — reste à retirer : {remaining} {t.get('destination_currency')}")
        if partial_amt < remaining:
            # Paiement partiel : trace la remise, le transfert reste retirable
            payouts = list(t.get("partial_payouts") or [])
            payouts.append({"amount": partial_amt, "currency": t.get("destination_currency"),
                            "agent_id": agent["id"], "at": iso(now_utc())})
            upd = await db.transfers.update_one(
                {"id": transfer_id, "status": {"$in": ["AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP", "PARTIALLY_PAID"]}},
                {"$set": {"status": "PARTIALLY_PAID", "paid_amount": round(paid_before + partial_amt, 2),
                          "remaining_amount": round(remaining - partial_amt, 2),
                          "partial_payouts": payouts, "updated_at": iso(now_utc())}},
            )
            if not upd.modified_count:
                raise HTTPException(status_code=409, detail="Transfert déjà complété")
            from routers.agent_float import debit_agent_float_for_transfer
            ok, msg = await debit_agent_float_for_transfer(agent["id"], {**t, "receive_amount": partial_amt})
            if not ok:
                raise HTTPException(status_code=409, detail=msg)
            await create_notification(t["user_id"], "Retrait partiel effectué",
                f"{partial_amt} {t.get('destination_currency')} remis — il reste {round(remaining - partial_amt, 2)} à retirer.")
            return {"ok": True, "status": "PARTIALLY_PAID", "paid": partial_amt, "remaining": round(remaining - partial_amt, 2)}
    # Passage COMPLETED ATOMIQUE : la condition status empêche un double paiement
    # si deux appels concurrents arrivent (seul le premier passe).
    upd = await db.transfers.find_one_and_update(
        {"id": transfer_id, "status": {"$in": ["AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP", "PARTIALLY_PAID"]}},
        {"$set": {"status": "COMPLETED", "completed_at": iso(now_utc())}},
    )
    if not upd:
        raise HTTPException(status_code=409, detail="Transfert déjà complété")
    # v6 — Débit du cash_float agent en devise locale (espèces remises au
    # bénéficiaire) — sur le restant si le transfert était PARTIALLY_PAID.
    from routers.agent_float import debit_agent_float_for_transfer
    remaining_due = round(float(t.get("receive_amount") or 0) - float(t.get("paid_amount") or 0), 2)
    ok, msg = await debit_agent_float_for_transfer(agent["id"], {**t, "receive_amount": remaining_due})
    if not ok:
        # Rollback du statut si float insuffisant (cas edge — agent aurait dû vérifier)
        await db.transfers.update_one(
            {"id": transfer_id},
            {"$set": {"status": "AGENT_ASSIGNED"}, "$unset": {"completed_at": ""}},
        )
        raise HTTPException(status_code=400, detail=msg)
    # Credit agent earnings — converti en devise locale du wallet agent
    fee_pct = (t.get("selected_bid") or {}).get("bid_fee_percent", 0)
    # send_amount est en send_currency — la commission se calcule dans cette
    # devise puis se convertit vers la devise du wallet agent (sinon un
    # transfert XAF créditait ~656× trop via un faux passage par l'EUR).
    send_ccy = t.get("send_currency") or "EUR"
    earned_gross_send = round((fee_pct / 100.0) * float(t.get("send_amount") or 0), 2)
    # Part société déduite — cohérent avec la promesse faite à l'enchère
    # (« votre gain net » = fee − ~20 % plateforme). Sans ça l'agent était
    # crédité du frais BRUT : ~25 % de plus que le net annoncé.
    from services import commissions as _comm
    _shares = {e["role"]: e["amount"] for e in _comm.transfer_fee_breakdown(earned_gross_send)}
    company_share_send = round(_shares.get("company", 0.0), 2)
    earned_send = round(earned_gross_send - company_share_send, 2)
    if send_ccy != "EUR":
        from services import fx as _fx
        earned_eur = round(earned_send * await _fx.cross_rate(send_ccy, "EUR"), 2)
    else:
        earned_eur = earned_send
    from services.wallets import primary_wallet
    agent_wallet = await primary_wallet(user["id"], {"_id": 0, "id": 1, "currency": 1})
    wallet_ccy = (agent_wallet or {}).get("currency", send_ccy)
    if wallet_ccy != send_ccy:
        from services import fx
        earned = round(earned_send * await fx.cross_rate(send_ccy, wallet_ccy), 2)
    else:
        earned = earned_send
    # Commission : le transfert est COMPLETED et le float débité — un échec
    # de crédit agent est un incident de réconciliation, pas un 500 mensonger.
    try:
        await db.wallets.update_one({"id": (agent_wallet or {}).get("id")}, {"$inc": {"balance": earned}})
    except Exception:
        logger.critical(
            f"[agent-earnings] CRÉDIT COMMISSION MANQUANT transfer={transfer_id} "
            f"agent={agent['id']} earned={earned} {wallet_ccy} — réconciliation requise")
    await best_effort(
        db.wallet_tx.insert_one({
            "id": gen_id(), "user_id": user["id"], "type": "agent_earnings",
            "amount": earned, "currency": wallet_ccy,
            "counterpart_amount": earned_eur, "counterpart_currency": "EUR",
            "counterparty": t.get("beneficiary", {}).get("full_name", "Bénéficiaire"),
            "note": f"Commission transfert {transfer_id[:8].upper()}",
            "transfer_id": transfer_id,
            "method": "transfer",
            "status": "completed",
            "created_at": iso(now_utc()),
        }),
        f"agent_earnings journal transfer={transfer_id} agent={agent['id']}",
    )
    # Bump rating count + broadcast : cosmétique, best-effort.
    await best_effort(
        db.agents.update_one({"id": agent["id"]}, {"$inc": {"transfers_count": 1}}),
        f"transfers_count agent={agent['id']}",
    )
    await best_effort(
        manager.broadcast(transfer_id, {"event": "completed"}),
        f"broadcast completed transfer={transfer_id}",
    )
    return {"ok": True, "earned_eur": earned_eur, "earned": earned, "currency": wallet_ccy}

