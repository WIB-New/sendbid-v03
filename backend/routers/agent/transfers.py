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


@router.get("/transfers")
async def list_my_transfers(user: dict = Depends(get_current_user), status: Optional[str] = None):
    agent = await _require_agent(user)
    q: dict = {"agent_id": agent["id"]}
    if status:
        q["status"] = status
    items = await db.transfers.find(q, {"_id": 0}).sort("created_at", -1).to_list(100)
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

