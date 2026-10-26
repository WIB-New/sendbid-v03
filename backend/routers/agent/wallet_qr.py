"""Traitement des QR wallet SENDBID scannés par les agents PAYBID.

L'app SENDBID génère plusieurs types de QR signés (HMAC) :
- type "transfer_pickup" → retrait d'un transfert (géré par /transfers/validate-code)
- type "withdraw"        → retrait d'espèces du wallet chez l'agent
- type "recharge"        → dépôt d'espèces sur le wallet chez l'agent

POST /agent/scan/resolve   → identifie le type de QR scanné (détection auto)
POST /agent/wallet-qr/complete → exécute le dépôt/retrait wallet

Anti-rejeu : chaque token scanné est enregistré dans used_qr_tokens — un QR
ne peut être honoré qu'une seule fois.
"""
from datetime import datetime
from typing import Any, Dict, Optional

from fastapi import Depends, HTTPException

from core.db import db, now_utc, iso
from core.deps import get_current_user
from core.rate_limit import rate_limit
from core.security import gen_id, verify_qr_payload
from routers.notifications import create_notification
from routers.agent_float import record_float_movement, _get_or_create_float

from . import router
from .agency import _get_agent

TRANSFER_PICKABLE = {"AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP", "VIP_DELIVERY", "ABSORBED"}
PAYOUTABLE = {"AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP", "VIP_DELIVERY", "ABSORBED"}


def _expired(exp_iso: Optional[str]) -> bool:
    if not exp_iso:
        return False
    try:
        return datetime.fromisoformat(str(exp_iso).replace("Z", "+00:00")) < now_utc()
    except Exception:
        return False


async def _token_already_used(token: str) -> bool:
    return bool(await db.used_qr_tokens.find_one({"token": token}))


async def _mark_token_used(token: str, kind: str, user_id: str, agent_id: str):
    await db.used_qr_tokens.insert_one({
        "id": gen_id(), "token": token, "kind": kind,
        "user_id": user_id, "agent_id": agent_id,
        "used_at": iso(now_utc()),
    })


@router.post("/scan/resolve", dependencies=[Depends(rate_limit("agent:scan", 20, 60))])
async def resolve_scanned_code(payload: Dict[str, Any], user: dict = Depends(get_current_user)):
    """Détection automatique du type de code scanné par l'agent.

    Retourne {kind, ...} — kind ∈ transfer | withdraw | recharge.
    Le frontend route ensuite vers le bon flux de confirmation.
    """
    await _get_agent(user)
    code = (payload.get("code") or "").strip()
    if len(code) < 6:
        raise HTTPException(status_code=400, detail="Code invalide")

    # 1) Retrait de transfert : code à 10 chiffres ou token de transfert
    t = await db.transfers.find_one({"withdrawal_code": code}, {"_id": 0})
    if not t:
        t = await db.transfers.find_one({"qr_token": code}, {"_id": 0})
    if t:
        if t.get("status") not in TRANSFER_PICKABLE:
            raise HTTPException(status_code=409, detail=f"Transfert non disponible (statut : {t.get('status')})")
        return {
            "kind": "transfer",
            "id": t.get("id"),
            "beneficiary": t.get("beneficiary"),
            "destination_country": t.get("destination_country"),
            "destination_currency": t.get("destination_currency"),
            "receive_amount": t.get("receive_amount"),
            "send_currency": t.get("send_currency"),
            "delivery_mode": t.get("delivery_mode"),
            "status": t.get("status"),
            "agent_snapshot": t.get("agent_snapshot"),
        }

    # 2) QR signé wallet (retrait / dépôt)
    decoded = verify_qr_payload(code)
    if not decoded:
        raise HTTPException(
            status_code=404,
            detail="Aucun transfert trouvé pour ce code — vérifiez qu'il s'agit d'un QR SENDBID (retrait transfert, recharge ou retrait wallet).",
        )
    if _expired(decoded.get("exp")):
        raise HTTPException(status_code=410, detail="QR expiré — demandez au client d'en régénérer un (validité 15 min).")
    if await _token_already_used(code):
        raise HTTPException(status_code=409, detail="Ce QR a déjà été utilisé.")

    qtype = decoded.get("type")
    if qtype == "withdraw":
        client = await db.users.find_one({"id": decoded.get("user_id")}, {"_id": 0, "full_name": 1, "profile_id": 1})
        return {
            "kind": "withdraw",
            "amount": decoded.get("amount"),
            "currency": decoded.get("currency", "EUR"),
            "client_name": (client or {}).get("full_name"),
            "client_profile_id": (client or {}).get("profile_id") or decoded.get("profile_id"),
        }
    if qtype == "recharge":
        client = await db.users.find_one({"id": decoded.get("user_id")}, {"_id": 0, "full_name": 1, "profile_id": 1})
        deposit = await db.cash_deposits.find_one(
            {"user_id": decoded.get("user_id"), "amount": decoded.get("amount"), "status": "PENDING"},
            {"_id": 0},
        )
        return {
            "kind": "recharge",
            "amount": decoded.get("amount"),
            "currency": decoded.get("currency", "EUR"),
            "deposit_id": (deposit or {}).get("id"),
            "client_name": (client or {}).get("full_name"),
            "client_profile_id": (client or {}).get("profile_id") or decoded.get("profile_id"),
        }
    if qtype == "transfer_pickup" and decoded.get("transfer_id"):
        t = await db.transfers.find_one({"id": decoded["transfer_id"]}, {"_id": 0})
        if t and t.get("status") in TRANSFER_PICKABLE:
            return {
                "kind": "transfer", "id": t.get("id"), "beneficiary": t.get("beneficiary"),
                "destination_country": t.get("destination_country"), "destination_currency": t.get("destination_currency"),
                "receive_amount": t.get("receive_amount"), "send_currency": t.get("send_currency"),
                "delivery_mode": t.get("delivery_mode"), "status": t.get("status"),
                "agent_snapshot": t.get("agent_snapshot"),
            }
    raise HTTPException(status_code=400, detail="Type de QR non pris en charge par le scanner agent.")


@router.post("/wallet-qr/complete")
async def complete_wallet_qr(payload: Dict[str, Any], user: dict = Depends(get_current_user)):
    """Exécute un dépôt (recharge) ou retrait (withdraw) wallet scanné en QR.

    - withdraw : le client reçoit des espèces → wallet client débité,
      mouvement de caisse agent enregistré.
    - recharge : l'agent reçoit des espèces → wallet client crédité,
      mouvement de caisse agent enregistré, cash_deposit marqué COMPLETED.
    Usage unique : le token est invalidé après exécution.
    """
    agent = await _get_agent(user)
    code = (payload.get("qr_token") or "").strip()
    decoded = verify_qr_payload(code)
    if not decoded:
        raise HTTPException(status_code=400, detail="QR invalide")
    if _expired(decoded.get("exp")):
        raise HTTPException(status_code=410, detail="QR expiré — demandez au client d'en régénérer un.")
    if await _token_already_used(code):
        raise HTTPException(status_code=409, detail="Ce QR a déjà été utilisé.")

    qtype = decoded.get("type")
    client_id = decoded.get("user_id")
    amount = float(decoded.get("amount") or 0)
    if amount <= 0 or not client_id:
        raise HTTPException(status_code=400, detail="QR invalide")

    wallet = await db.wallets.find_one({"user_id": client_id})
    if not wallet:
        raise HTTPException(status_code=404, detail="Portefeuille client introuvable")

    if qtype == "withdraw":
        # Débit atomique du wallet client — échoue si solde insuffisant
        upd = await db.wallets.find_one_and_update(
            {"user_id": client_id, "balance": {"$gte": amount}},
            {"$inc": {"balance": -amount}, "$set": {"updated_at": iso(now_utc())}},
        )
        if not upd:
            raise HTTPException(status_code=400, detail="Solde client insuffisant pour ce retrait.")
        # Débit ATOMIQUE de la caisse agent — l'agent remet physiquement les
        # espèces, son float doit donc baisser (et on refuse s'il n'a pas
        # assez de caisse). Rollback du wallet client si échec.
        currency = wallet.get("currency") or agent.get("currency", "XOF")
        fupd = await db.agent_floats.find_one_and_update(
            {"agent_id": agent["id"], "currency": currency, "balance": {"$gte": amount}},
            {"$inc": {"balance": -amount}, "$set": {"updated_at": iso(now_utc())}},
            return_document=True,
        )
        if not fupd:
            await db.wallets.update_one(
                {"user_id": client_id},
                {"$inc": {"balance": amount}, "$set": {"updated_at": iso(now_utc())}},
            )
            cur = await _get_or_create_float(agent["id"], currency)
            raise HTTPException(
                status_code=400,
                detail=f"Caisse insuffisante : {cur['balance']:.0f} {currency} disponibles, {amount:.0f} requis.",
            )
        await db.wallet_tx.insert_one({
            "id": gen_id(), "user_id": client_id, "wallet_id": wallet["id"],
            "type": "withdraw_cash_agent", "amount": -amount, "amount_signed": -amount,
            "currency": currency,
            "counterparty": agent.get("full_name") or "Agent PAYBID",
            "note": "Retrait espèces chez agent PAYBID",
            "status": "completed", "created_at": iso(now_utc()),
        })
        # Mouvement de caisse négatif, tracé dans le float de l'agent
        await record_float_movement(
            agent_id=agent["id"], movement_type="wallet_withdraw",
            amount_signed=-amount, currency=currency,
            reason=f"Retrait espèces wallet — client {decoded.get('profile_id', '')}",
            balance_after=fupd.get("balance"),
        )
        # Marquer le retrait client COMPLETED (le client polle son statut)
        if decoded.get("withdraw_id"):
            await db.cash_withdrawals.update_one(
                {"id": decoded["withdraw_id"], "user_id": client_id},
                {"$set": {"status": "COMPLETED", "completed_by_agent_id": agent["id"], "completed_at": iso(now_utc())}},
            )
        await _mark_token_used(code, "withdraw", client_id, agent["id"])
        await create_notification(client_id, "Retrait effectué",
                                  f"Votre retrait de {amount:.2f} {wallet.get('currency', 'EUR')} a été remis par l'agent.", "wallet")
        return {"ok": True, "kind": "withdraw", "amount": amount, "currency": wallet.get("currency", "EUR")}

    if qtype == "recharge":
        await db.wallets.update_one(
            {"id": wallet["id"]},
            {"$inc": {"balance": amount}, "$set": {"updated_at": iso(now_utc())}},
        )
        await db.wallet_tx.insert_one({
            "id": gen_id(), "user_id": client_id, "wallet_id": wallet["id"],
            "type": "recharge_cash_agent", "amount": amount, "amount_signed": amount,
            "currency": wallet.get("currency", "EUR"),
            "counterparty": agent.get("full_name") or "Agent PAYBID",
            "note": "Dépôt espèces chez agent PAYBID",
            "status": "completed", "created_at": iso(now_utc()),
        })
        # L'agent a reçu les espèces du client → sa caisse augmente
        currency = decoded.get("currency") or wallet.get("currency") or agent.get("currency", "XOF")
        await _get_or_create_float(agent["id"], currency)
        fupd = await db.agent_floats.find_one_and_update(
            {"agent_id": agent["id"], "currency": currency},
            {"$inc": {"balance": amount}, "$set": {"updated_at": iso(now_utc())}},
            return_document=True,
        )
        await record_float_movement(
            agent_id=agent["id"], movement_type="wallet_recharge",
            amount_signed=amount, currency=currency,
            reason=f"Dépôt espèces wallet — client {decoded.get('profile_id', '')}",
            balance_after=(fupd or {}).get("balance"),
        )
        # Marquer le dépôt : priorité au deposit_id embarqué dans le QR signé
        # (plus fiable que le match par montant — deux dépôts du même montant
        # ne doivent pas être marqués ensemble).
        if decoded.get("deposit_id"):
            await db.cash_deposits.update_one(
                {"id": decoded["deposit_id"], "user_id": client_id},
                {"$set": {"status": "COMPLETED", "completed_by_agent_id": agent["id"], "completed_at": iso(now_utc())}},
            )
        else:
            await db.cash_deposits.update_many(
                {"user_id": client_id, "amount": amount, "status": "PENDING"},
                {"$set": {"status": "COMPLETED", "completed_by_agent_id": agent["id"], "completed_at": iso(now_utc())}},
            )
        await _mark_token_used(code, "recharge", client_id, agent["id"])
        await create_notification(client_id, "Dépôt confirmé",
                                  f"Votre dépôt de {amount:.2f} {wallet.get('currency', 'EUR')} a été crédité par l'agent.", "wallet")
        return {"ok": True, "kind": "recharge", "amount": amount, "currency": wallet.get("currency", "EUR")}

    raise HTTPException(status_code=400, detail="Type de QR non pris en charge.")
