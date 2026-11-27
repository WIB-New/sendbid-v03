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
import logging
import math
from datetime import datetime
from typing import Any, Dict, Optional

from fastapi import Body, Depends, HTTPException

from core.db import db, now_utc, iso

logger = logging.getLogger("sendbid.wallet_qr")
from core.deps import get_current_user
from core.rate_limit import rate_limit
from core.security import gen_id, verify_qr_payload
from routers.notifications import create_notification
from routers.agent_float import record_float_movement, _get_or_create_float

from . import router
from .agency import _get_agent

TRANSFER_PICKABLE = {"AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP", "ABSORBED"}
PAYOUTABLE = {"AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP", "ABSORBED"}


def _expired(exp_iso: Optional[str]) -> bool:
    if not exp_iso:
        return False
    try:
        return datetime.fromisoformat(str(exp_iso).replace("Z", "+00:00")) < now_utc()
    except Exception:
        return False


async def _token_already_used(token: str) -> bool:
    return bool(await db.used_qr_tokens.find_one({"token": token}))


async def _claim_token(token: str, kind: str, user_id: str, agent_id: str) -> bool:
    """Claim atomique AVANT tout mouvement de fonds : l'index unique sur
    `token` garantit qu'un seul scan concurrent passe. Si le flow échoue
    ensuite, `_release_token` libère le claim pour permettre un retry."""
    try:
        await db.used_qr_tokens.insert_one({
            "id": gen_id(), "token": token, "kind": kind,
            "user_id": user_id, "agent_id": agent_id,
            "status": "CLAIMED", "used_at": iso(now_utc()),
        })
        return True
    except Exception:
        return False


async def _release_token(token: str):
    await db.used_qr_tokens.delete_one({"token": token, "status": "CLAIMED"})


async def _mark_token_used(token: str, kind: str, user_id: str, agent_id: str):
    await db.used_qr_tokens.update_one(
        {"token": token},
        {"$set": {"token": token, "kind": kind, "user_id": user_id,
                  "agent_id": agent_id, "status": "USED", "used_at": iso(now_utc())},
         "$setOnInsert": {"id": gen_id()}},
        upsert=True,
    )


async def _new_session(kind: str, code: str, decoded: dict, agent: dict, summary: dict):
    """Crée la session du contrat d'interface — échec silencieux : le scan
    reste utilisable via l'ancien flux si la collection n'est pas disponible."""
    try:
        from services import interface_contract as ic
        return await ic.create_session(
            kind=kind, qr_token=code,
            client_id=decoded.get("user_id") or "",
            agent_id=agent["id"], summary=summary,
        )
    except Exception:
        return None


@router.post("/scan/resolve", dependencies=[Depends(rate_limit("agent:scan", 20, 60))])
async def resolve_scanned_code(payload: Dict[str, Any], user: dict = Depends(get_current_user)):
    """Détection automatique du type de code scanné par l'agent.

    Retourne {kind, ...} — kind ∈ transfer | withdraw | recharge.
    Le frontend route ensuite vers le bon flux de confirmation.
    """
    agent = await _get_agent(user, operational=True)
    code = (payload.get("code") or "").strip()
    if len(code) < 6:
        raise HTTPException(status_code=400, detail="Code invalide")

    # 1) Retrait de transfert : code à 10 chiffres ou token de transfert
    t = await db.transfers.find_one({"withdrawal_code": code}, {"_id": 0})
    if not t:
        t = await db.transfers.find_one({"qr_token": code}, {"_id": 0})
    if t:
        st = t.get("status")
        if st == "BIDDING":
            raise HTTPException(status_code=409, detail="Ce transfert est encore en cours d'enchères — acceptez d'abord l'offre correspondante dans votre écran « Offres » avant de procéder à la remise.")
        if st in {"COMPLETED", "READY_FOR_PICKUP_DONE"}:
            raise HTTPException(status_code=409, detail="Ce transfert a déjà été remis au bénéficiaire.")
        if st in {"EXPIRED", "CANCELLED_USER", "FAILED"}:
            raise HTTPException(status_code=409, detail="Ce transfert est clos (expiré, annulé ou échoué) — aucune remise possible.")
        if st not in TRANSFER_PICKABLE:
            raise HTTPException(status_code=409, detail="Ce transfert n'est pas disponible au retrait pour le moment.")
        if t.get("agent_id") and t["agent_id"] != agent["id"]:
            raise HTTPException(status_code=403, detail="Ce transfert est pris en charge par un autre agent — vous ne pouvez pas effectuer la remise.")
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
        agent = await _get_agent(user, operational=True)
        client = await db.users.find_one({"id": decoded.get("user_id")}, {"_id": 0, "full_name": 1, "profile_id": 1})
        amount = float(decoded.get("amount") or 0)
        src_ccy = decoded.get("currency", "EUR")
        # L'agent remet des espèces dans SA devise locale — conversion si besoin
        float_ccy = agent.get("currency") or src_ccy
        cash_amount = amount
        if float_ccy != src_ccy:
            from services import fx as _fx
            cash_amount = round(amount * await _fx.cross_rate(src_ccy, float_ccy), 2)
        # Caisse suffisante ? Contrôlé DÈS LE SCAN — l'agent sait immédiatement
        # s'il ne peut pas remettre les espèces (caisse vide), au lieu de le
        # découvrir à la confirmation après le PIN.
        float_doc = await _get_or_create_float(agent["id"], float_ccy)
        caisse_balance = float((float_doc or {}).get("balance") or 0)
        caisse_ok = caisse_balance >= cash_amount
        # L3 : session du contrat d'interface (qr_scanned) — le client confirmera
        # depuis SENDBID avant que l'agent ne finalise.
        sess = await _new_session("withdraw", code, decoded, agent,
                                {"amount": amount, "currency": src_ccy,
                                 "cash_amount": cash_amount, "cash_currency": float_ccy})
        return {
            "kind": "withdraw",
            "amount": amount,
            "currency": src_ccy,
            "cash_amount": cash_amount,
            "cash_currency": float_ccy,
            "caisse_balance": caisse_balance,
            "caisse_sufficient": caisse_ok,
            "client_name": (client or {}).get("full_name"),
            "client_profile_id": (client or {}).get("profile_id") or decoded.get("profile_id"),
            "session_id": (sess or {}).get("id"),
            "contract_version": (sess or {}).get("contract_version"),
        }
    if qtype == "recharge":
        client = await db.users.find_one({"id": decoded.get("user_id")}, {"_id": 0, "full_name": 1, "profile_id": 1})
        deposit = await db.cash_deposits.find_one(
            {"user_id": decoded.get("user_id"), "amount": decoded.get("amount"), "status": "PENDING"},
            {"_id": 0},
        )
        sess = await _new_session("recharge", code, decoded, agent,
                                  {"amount": decoded.get("amount"),
                                   "currency": decoded.get("currency", "EUR")})
        return {
            "kind": "recharge",
            "amount": decoded.get("amount"),
            "currency": decoded.get("currency", "EUR"),
            "deposit_id": (deposit or {}).get("id"),
            "client_name": (client or {}).get("full_name"),
            "client_profile_id": (client or {}).get("profile_id") or decoded.get("profile_id"),
            "session_id": (sess or {}).get("id"),
            "contract_version": (sess or {}).get("contract_version"),
        }
    if qtype == "transfer_pickup" and decoded.get("transfer_id"):
        t = await db.transfers.find_one({"id": decoded["transfer_id"]}, {"_id": 0})
        if t:
            st = t.get("status")
            if st == "BIDDING":
                raise HTTPException(status_code=409, detail="Ce transfert est encore en cours d'enchères — acceptez d'abord l'offre correspondante dans votre écran « Offres » avant de procéder à la remise.")
            if st in {"COMPLETED", "READY_FOR_PICKUP_DONE"}:
                raise HTTPException(status_code=409, detail="Ce transfert a déjà été remis au bénéficiaire.")
            if st in {"EXPIRED", "CANCELLED_USER", "FAILED"}:
                raise HTTPException(status_code=409, detail="Ce transfert est clos (expiré, annulé ou échoué) — aucune remise possible.")
            if st not in TRANSFER_PICKABLE:
                raise HTTPException(status_code=409, detail="Ce transfert n'est pas disponible au retrait pour le moment.")
            if t.get("agent_id") and t["agent_id"] != agent["id"]:
                raise HTTPException(status_code=403, detail="Ce transfert est pris en charge par un autre agent — vous ne pouvez pas effectuer la remise.")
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
    agent = await _get_agent(user, operational=True)
    from core.deps import require_transaction_auth
    await require_transaction_auth(user["id"], payload.get("pin"), payload.get("transaction_token"))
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

    # Le QR encode la devise — on doit opérer sur le wallet de CETTE devise
    # (sinon un QR 50 XAF débiterait 50 EUR du wallet principal).
    from services.wallets import wallet_for, primary_wallet
    wallet = await wallet_for(client_id, decoded.get("currency"))
    if not wallet:
        raise HTTPException(status_code=404, detail="Portefeuille client introuvable")

    # Claim atomique AVANT tout débit : deux scans concurrents du même QR
    # ne doivent jamais produire un double débit/crédit. Libéré en cas
    # d'échec pour permettre un retry.
    if not await _claim_token(code, qtype or "unknown", client_id, user["id"]):
        raise HTTPException(status_code=409, detail="Ce QR a déjà été utilisé.")

    if qtype == "withdraw":
        # Débit atomique du wallet client — échoue si solde insuffisant
        upd = await db.wallets.find_one_and_update(
            {"id": wallet["id"], "balance": {"$gte": amount}},
            {"$inc": {"balance": -amount}, "$set": {"updated_at": iso(now_utc())}},
        )
        if not upd:
            await _release_token(code)
            raise HTTPException(status_code=400, detail="Solde client insuffisant pour ce retrait.")
        # Débit ATOMIQUE de la caisse agent — l'agent remet physiquement les
        # espèces dans SA devise locale (le client retire en devise wallet).
        # Conversion via le microservice FX si les devises diffèrent.
        # Rollback du wallet client si la caisse est insuffisante.
        from services import fx as _fx
        currency = wallet.get("currency") or "EUR"
        float_ccy = agent.get("currency") or currency
        float_amount = amount if float_ccy == currency else round(amount * await _fx.cross_rate(currency, float_ccy), 2)
        fupd = await db.agent_floats.find_one_and_update(
            {"agent_id": agent["id"], "currency": float_ccy, "balance": {"$gte": float_amount}},
            {"$inc": {"balance": -float_amount}, "$set": {"updated_at": iso(now_utc())}},
            return_document=True,
        )
        if not fupd:
            await db.wallets.update_one(
                {"id": wallet["id"]},
                {"$inc": {"balance": amount}, "$set": {"updated_at": iso(now_utc())}},
            )
            await _release_token(code)
            cur = await _get_or_create_float(agent["id"], float_ccy)
            raise HTTPException(
                status_code=400,
                detail=f"Caisse insuffisante : {cur['balance']:.0f} {float_ccy} disponibles, {float_amount:.0f} requis.",
            )
        await db.wallet_tx.insert_one({
            "id": gen_id(), "user_id": client_id, "wallet_id": wallet["id"],
            "type": "withdraw_cash_agent", "amount": -amount, "amount_signed": -amount,
            "currency": currency,
            "counterparty": agent.get("full_name") or "Agent PAYBID",
            "note": "Retrait espèces chez agent PAYBID",
            "status": "completed", "created_at": iso(now_utc()),
        })
        # Agent d'agence : le débit client retourne au wallet CENTRAL partagé.
        # Indépendant : l'agent rachète l'e-money du client sur SON wallet.
        if agent.get("parent_agent_id"):
            from routers.agency_wallet import agency_root_id, central_credit
            await central_credit(agency_root_id(agent), float_ccy, float_amount,
                f"Retrait espèces client {client_id}", actor_agent_id=agent["id"])
        else:
            agent_wallet = await primary_wallet(user["id"], {"_id": 0, "id": 1, "currency": 1})
            agent_wallet_ccy = (agent_wallet or {}).get("currency", currency)
            earned = amount if agent_wallet_ccy == currency else round(amount * await _fx.cross_rate(currency, agent_wallet_ccy), 2)
            await db.wallets.find_one_and_update(
                {"id": (agent_wallet or {}).get("id")},
                {"$inc": {"balance": earned}, "$set": {"updated_at": iso(now_utc())},
                 "$setOnInsert": {"id": gen_id(), "user_id": user["id"], "currency": agent_wallet_ccy,
                                  "is_primary": True, "created_at": iso(now_utc())}},
                upsert=True, return_document=True,
            )
            await db.wallet_tx.insert_one({
                "id": gen_id(), "user_id": user["id"],
                "type": "agent_cash_withdraw", "amount": earned, "amount_signed": earned,
                "currency": agent_wallet_ccy,
                "counterparty": "Client SENDBID",
                "note": f"Retrait espèces client — {amount:.2f} {currency} remis",
                "status": "completed", "created_at": iso(now_utc()),
            })
        # Mouvement de caisse négatif, tracé dans le float de l'agent
        client_doc = await db.users.find_one({"id": client_id}, {"_id": 0, "full_name": 1, "profile_id": 1}) or {}
        client_ref = client_doc.get("full_name") or decoded.get("profile_id") or client_doc.get("profile_id") or "client"
        await record_float_movement(
            agent_id=agent["id"], movement_type="wallet_withdraw",
            amount_signed=-float_amount, currency=float_ccy,
            reason=f"Retrait espèces wallet — {client_ref} ({amount:.2f} {currency})",
            balance_after=fupd.get("balance"),
        )
        # Marquer le retrait client COMPLETED (le client polle son statut)
        if decoded.get("withdraw_id"):
            await db.cash_withdrawals.update_one(
                {"id": decoded["withdraw_id"], "user_id": client_id},
                {"$set": {"status": "COMPLETED", "completed_by_agent_id": agent["id"], "completed_at": iso(now_utc())}},
            )
        await _mark_token_used(code, "withdraw", client_id, agent["id"])
        await create_notification(
            client_id, "Retrait effectué",
            f"Votre retrait de {amount:.2f} {currency} a été remis par l'agent"
            + (f" ({float_amount:.2f} {float_ccy} en espèces)." if float_ccy != currency else "."),
            "wallet",
        )
        # L'agent voit dans sa réponse le montant ESPÈCES à remettre (sa devise)
        return {"ok": True, "kind": "withdraw", "amount": amount, "currency": currency,
                "cash_amount": float_amount, "cash_currency": float_ccy}

    if qtype == "recharge":
        # Double écriture : le client est crédité en e-money — la source est le
        # wallet CENTRAL agence pour un guichet, ou le wallet propre de l'agent
        # indépendant. Débit AVANT le crédit client, avec rollback en cas d'échec.
        from services import fx as _fx
        is_agency = bool(agent.get("parent_agent_id"))
        wallet_ccy = wallet.get("currency", "EUR")
        if is_agency:
            agent_ccy = agent.get("float_currency") or agent.get("currency") or wallet_ccy
            agent_debit = amount if agent_ccy == wallet_ccy else round(amount * await _fx.cross_rate(wallet_ccy, agent_ccy), 2)
            from routers.agency_wallet import agency_root_id, central_debit, central_credit
            ok_c, bal_c = await central_debit(agency_root_id(agent), agent_ccy, agent_debit,
                f"Dépôt QR client {client_id}", actor_agent_id=agent["id"])
            if not ok_c:
                await _release_token(code)
                raise HTTPException(status_code=400,
                    detail=f"Wallet central agence insuffisant : {bal_c:.2f} {agent_ccy} disponibles, {agent_debit:.2f} requis. Réapprovisionnement requis.")
        else:
            agent_wallet = await primary_wallet(user["id"])
            if not agent_wallet:
                await _release_token(code)
                raise HTTPException(status_code=400, detail="Portefeuille agent introuvable — contactez le support.")
            agent_ccy = agent_wallet.get("currency", wallet_ccy)
            agent_debit = amount if agent_ccy == wallet_ccy else round(amount * await _fx.cross_rate(wallet_ccy, agent_ccy), 2)
            adeb = await db.wallets.find_one_and_update(
                {"id": agent_wallet["id"], "balance": {"$gte": agent_debit}},
                {"$inc": {"balance": -agent_debit}, "$set": {"updated_at": iso(now_utc())}},
                return_document=True,
            )
            if not adeb:
                await _release_token(code)
                cur = await primary_wallet(user["id"], {"_id": 0, "balance": 1, "currency": 1})
                raise HTTPException(
                    status_code=400,
                    detail=f"Solde wallet insuffisant : {(cur or {}).get('balance', 0):.2f} {agent_ccy} disponibles, {agent_debit:.2f} requis. Rechargez votre portefeuille auprès du partenaire.",
                )
        try:
            await db.wallets.update_one(
                {"id": wallet["id"]},
                {"$inc": {"balance": amount}, "$set": {"updated_at": iso(now_utc())}},
            )
        except Exception:
            # Rollback : central pour un guichet, wallet propre pour un indépendant
            if is_agency:
                await central_credit(agency_root_id(agent), agent_ccy, agent_debit,
                    "Rollback crédit client échoué", actor_agent_id=agent["id"])
            else:
                await db.wallets.update_one({"id": agent_wallet["id"]}, {"$inc": {"balance": agent_debit}})
            await _release_token(code)
            raise
        if not is_agency:
            await db.wallet_tx.insert_one({
                "id": gen_id(), "user_id": user["id"],
                "type": "agent_cash_recharge", "amount": -agent_debit, "amount_signed": -agent_debit,
                "currency": agent_ccy,
                "counterparty": "Client SENDBID",
                "note": f"Dépôt espèces client — {amount:.2f} {wallet_ccy} crédités",
                "status": "completed", "created_at": iso(now_utc()),
            })
        await db.wallet_tx.insert_one({
            "id": gen_id(), "user_id": client_id, "wallet_id": wallet["id"],
            "type": "recharge_cash_agent", "amount": amount, "amount_signed": amount,
            "currency": wallet.get("currency", "EUR"),
            "counterparty": agent.get("full_name") or "Agent PAYBID",
            "note": "Dépôt espèces chez agent PAYBID",
            "status": "completed", "created_at": iso(now_utc()),
        })
        # L'agent a reçu les espèces du client → sa caisse augmente EN SA
        # DEVISE LOCALE (conversion FX si le wallet client est dans une
        # autre devise — sinon la caisse se gonfle d'une devise étrangère).
        currency = decoded.get("currency") or wallet.get("currency") or agent.get("currency", "XOF")
        float_ccy = agent.get("float_currency") or agent.get("currency") or currency
        float_amount = amount if float_ccy == currency else round(amount * await _fx.cross_rate(currency, float_ccy), 2)
        await _get_or_create_float(agent["id"], float_ccy)
        fupd = await db.agent_floats.find_one_and_update(
            {"agent_id": agent["id"], "currency": float_ccy},
            {"$inc": {"balance": float_amount}, "$set": {"updated_at": iso(now_utc())}},
            return_document=True,
        )
        client_doc = await db.users.find_one({"id": client_id}, {"_id": 0, "full_name": 1, "profile_id": 1}) or {}
        client_ref = client_doc.get("full_name") or decoded.get("profile_id") or client_doc.get("profile_id") or "client"
        await record_float_movement(
            agent_id=agent["id"], movement_type="wallet_recharge",
            amount_signed=float_amount, currency=float_ccy,
            reason=f"Dépôt espèces wallet — {client_ref} ({amount:.2f} {currency})",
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
        # Alerte conformité espèces — le canal QR client ne remontait aucune
        # alerte AML (seul le canal intents le faisait).
        try:
            dep = await db.cash_deposits.find_one({"id": decoded.get("deposit_id")}, {"_id": 0})
            client_user = await db.users.find_one({"id": client_id}, {"_id": 0})
            if dep and client_user:
                from services.cashin_aml import cashin_aml_alert
                await cashin_aml_alert(client_user,
                    {"amount": dep.get("amount", amount), "currency": dep.get("currency", currency)},
                    float(dep.get("amount_eur") or 0), float(dep.get("day_eur") or 0))
        except Exception:
            logger.warning(f"[wallet_qr] aml alert failed deposit={decoded.get('deposit_id')}")
        await create_notification(client_id, "Dépôt confirmé",
                                  f"Votre dépôt de {amount:.2f} {wallet.get('currency', 'EUR')} a été crédité par l'agent.", "wallet")
        return {"ok": True, "kind": "recharge", "amount": amount, "currency": wallet.get("currency", "EUR")}

    await _release_token(code)
    raise HTTPException(status_code=400, detail="Type de QR non pris en charge.")


# ────────────────────────────────────────────────────────────────────
# Recharge initiée par l'AGENT (flux réciproque — nouvelle logique métier) :
# l'agent génère un QR dynamique, le client le scanne et valide par PIN.
# ────────────────────────────────────────────────────────────────────
async def _assert_single_pending_cashin(agent_id: str):
    """Anti-gel du wallet central : un seul intent PENDING/VALIDATED par agent —
    sinon un agent pourrait réserver les fonds en chaîne sans jamais finaliser."""
    existing = await db.cashin_intents.find_one(
        {"agent_id": agent_id, "status": {"$in": ["PENDING", "VALIDATED"]}}, {"_id": 0})
    if existing:
        raise HTTPException(status_code=409,
            detail="Une opération de dépôt est déjà en cours — finalisez-la ou annulez-la avant d'en créer une nouvelle.")


async def _sweep_stale_cashins():
    """Libère les réservations des intents expirés — chacune sous SON agence
    propriétaire (pas celle de l'agent qui déclenche le balayage)."""
    from routers.agency_wallet import agency_root_id, central_release
    async for stale in db.cashin_intents.find(
        {"status": {"$in": ["PENDING", "VALIDATED"]}, "reserved": True,
         "expires_at": {"$lt": iso(now_utc())}}, {"_id": 0}):
        claimed = await db.cashin_intents.find_one_and_update(
            {"id": stale["id"], "status": {"$in": ["PENDING", "VALIDATED"]}},
            {"$set": {"status": "EXPIRED", "expired_at": iso(now_utc()), "reserved": False}})
        if not claimed:
            continue
        stale_agent = await db.agents.find_one({"id": stale["agent_id"]}, {"_id": 0})
        if stale_agent:
            await central_release(agency_root_id(stale_agent), stale["currency"], float(stale["amount"]),
                "Libération réservation (opération expirée)", ref_id=stale["id"])
        notify_to = stale.get("client_id") or stale.get("intended_client_id")
        if notify_to:
            await create_notification(notify_to, "Dépôt annulé",
                "L'opération de dépôt a expiré.", "wallet")


@router.post("/cashin/init")
async def cashin_init(payload: Dict[str, Any], user: dict = Depends(get_current_user)):
    """Étape 4 métier : l'agent génère le QR de recharge (montant saisi)."""
    from core.security import sign_qr_payload
    from datetime import timedelta
    agent = await _get_agent(user, operational=True)
    await _assert_single_pending_cashin(agent["id"])
    try:
        amount = float(payload.get("amount") or 0)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Montant invalide")
    if not math.isfinite(amount) or amount <= 0:
        raise HTTPException(status_code=400, detail="Montant invalide")
    payment_source = str(payload.get("payment_source") or "Espèces").strip()[:60]
    currency = agent.get("float_currency") or agent.get("currency") or "XOF"
    from routers.agency_wallet import agency_root_id, central_reserve
    root_id = agency_root_id(agent)
    await _sweep_stale_cashins()
    # Réservation atomique — impossible de générer 2 QR couvrant les mêmes fonds
    intent_id = gen_id()
    ok_r, avail = await central_reserve(root_id, currency, amount,
        f"Réservation dépôt client (QR)", actor_agent_id=agent["id"], ref_id=intent_id)
    if not ok_r:
        raise HTTPException(status_code=400,
            detail=f"Wallet central agence insuffisant ({avail:.0f} {currency} disponibles) — demandez un réapprovisionnement au responsable.")
    exp = iso(now_utc() + timedelta(minutes=5))
    await db.cashin_intents.insert_one({
        "id": intent_id, "agent_id": agent["id"], "amount": amount,
        "currency": currency, "status": "PENDING", "client_id": None,
        "payment_source": payment_source,
        "reserved": True,
        "created_at": iso(now_utc()), "expires_at": exp,
    })
    token = sign_qr_payload({
        "type": "agent_cashin", "intent_id": intent_id, "agent_id": agent["id"],
        "amount": amount, "currency": currency, "exp": exp,
    })
    return {"ok": True, "intent_id": intent_id, "qr_token": token,
            "amount": amount, "currency": currency, "expires_at": exp}


@router.post("/cashin/init-direct")
async def cashin_init_direct(payload: Dict[str, Any], user: dict = Depends(get_current_user)):
    """Scénario alternatif (spec) : client sans scan (QR impossible, téléphone
    basique, client connu). L'agent identifie le client par son ID profil —
    mais la DOUBLE SIGNATURE est conservée : le client reçoit une notification
    et doit valider dans SENDBID par son PIN, puis l'agent finalise.

    Remplace l'ancien crédit immédiat agent-only qui contournait la
    validation client (brèche du principe métier)."""
    from datetime import timedelta
    agent = await _get_agent(user, operational=True)
    await _assert_single_pending_cashin(agent["id"])
    try:
        amount = float(payload.get("amount") or 0)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Montant invalide")
    if not math.isfinite(amount) or amount <= 0:
        raise HTTPException(status_code=400, detail="Montant invalide")
    profile_id = str(payload.get("profile_id") or "").strip().upper()
    if not profile_id:
        raise HTTPException(status_code=400, detail="ID profil client requis")
    client = await db.users.find_one(
        {"profile_id": {"$regex": f"^{profile_id}$", "$options": "i"}},
        {"_id": 0, "id": 1, "full_name": 1, "profile_id": 1})
    if not client:
        raise HTTPException(status_code=404, detail="Client introuvable — vérifiez l'ID profil SENDBID.")
    payment_source = str(payload.get("payment_source") or "Espèces").strip()[:60]
    currency = agent.get("float_currency") or agent.get("currency") or "XOF"
    from routers.agency_wallet import agency_root_id, central_reserve
    root_id = agency_root_id(agent)
    await _sweep_stale_cashins()
    intent_id = gen_id()
    ok_r, avail = await central_reserve(root_id, currency, amount,
        f"Réservation dépôt client (direct)", actor_agent_id=agent["id"], ref_id=intent_id)
    if not ok_r:
        raise HTTPException(status_code=400,
            detail=f"Wallet central agence insuffisant ({avail:.0f} {currency} disponibles) — demandez un réapprovisionnement au responsable.")
    exp = iso(now_utc() + timedelta(minutes=15))  # plus long : le client ouvre l'app
    await db.cashin_intents.insert_one({
        "id": intent_id, "agent_id": agent["id"], "amount": amount,
        "currency": currency, "status": "PENDING", "client_id": None,
        "intended_client_id": client["id"], "channel": "direct",
        "payment_source": payment_source,
        "reserved": True,
        "created_at": iso(now_utc()), "expires_at": exp,
    })
    await create_notification(
        client["id"], "Dépôt en attente de votre validation",
        f"{agent.get('full_name') or 'Un agent'} prépare un dépôt de {amount:.0f} {currency} sur votre compte. "
        "Ouvrez Wallet → Ajouter de l'argent → Agent pour valider par votre PIN.",
        "wallet", {"cashin_intent_id": intent_id})
    return {"ok": True, "intent_id": intent_id,
            "amount": amount, "currency": currency, "expires_at": exp,
            "client_name": client.get("full_name"), "client_profile_id": client.get("profile_id")}


@router.get("/cashin/{intent_id}")
async def cashin_status(intent_id: str, user: dict = Depends(get_current_user)):
    """Poll agent — le QR reste affiché jusqu'à validation du client."""
    agent = await _get_agent(user, operational=True)
    it = await db.cashin_intents.find_one({"id": intent_id, "agent_id": agent["id"]}, {"_id": 0})
    if not it:
        raise HTTPException(status_code=404, detail="Opération introuvable")
    # Auto-expiration : QR périmé (PENDING) ou validation client échue (VALIDATED)
    exp = it.get("expires_at")
    if exp and exp < iso(now_utc()) and it.get("status") in {"PENDING", "VALIDATED"}:
        claimed = await db.cashin_intents.find_one_and_update(
            {"id": intent_id, "status": {"$in": ["PENDING", "VALIDATED"]}},
            {"$set": {"status": "EXPIRED", "expired_at": iso(now_utc()), "reserved": False}})
        if claimed and it.get("reserved"):
            from routers.agency_wallet import agency_root_id, central_release
            await central_release(agency_root_id(agent), it["currency"], float(it["amount"]),
                "Libération réservation (QR expiré)", actor_agent_id=agent["id"], ref_id=intent_id)
        notify_to = it.get("client_id") or it.get("intended_client_id")
        if notify_to:
            await create_notification(notify_to, "Dépôt annulé",
                "L'opération de dépôt a expiré avant finalisation par l'agent.", "wallet")
        it["status"] = "EXPIRED"
    return {"status": it.get("status"), "amount": it.get("amount"),
            "currency": it.get("currency"), "client_name": it.get("client_name"),
            "client_profile_id": it.get("client_profile_id"),
            "payment_source": it.get("payment_source")}


@router.post("/cashin/{intent_id}/finalize")
async def cashin_finalize(intent_id: str, payload: Dict[str, Any] = Body(default={}), user: dict = Depends(get_current_user)):
    """Étape 7 métier : l'agent finalise après validation PIN du client —
    crédit wallet client + espèces en caisse agent + notifications.

    Double signature agent+client : le client a signé par son PIN (statut
    VALIDATED), l'agent signe la finalisation par le sien — une session
    agent compromise (PC partagé à l'agence, session ouverte) ne peut pas
    créditer seule."""
    agent = await _get_agent(user, operational=True)
    from core.deps import require_transaction_auth
    await require_transaction_auth(user["id"], (payload or {}).get("pin"), (payload or {}).get("transaction_token"))
    cur = await db.cashin_intents.find_one({"id": intent_id, "agent_id": agent["id"]}, {"_id": 0})
    if cur and cur.get("status") == "COMPLETED" and cur.get("settlement_recorded"):
        return {"ok": True, "already_completed": True, "amount": cur["credited_amount"], "currency": cur["credited_currency"]}
    if cur and cur.get("status") == "FINALIZING":
        raise HTTPException(status_code=409, detail="Finalisation en cours de vérification. Ne recommencez pas le dépôt ; vérifiez son statut ou contactez le support.")
    if cur and cur.get("status") in {"PENDING", "VALIDATED"} and cur.get("expires_at") and cur["expires_at"] < iso(now_utc()):
        claimed = await db.cashin_intents.find_one_and_update(
            {"id": intent_id, "status": {"$in": ["PENDING", "VALIDATED"]}},
            {"$set": {"status": "EXPIRED", "expired_at": iso(now_utc()), "reserved": False}})
        if claimed and cur.get("reserved"):
            from routers.agency_wallet import agency_root_id, central_release
            await central_release(agency_root_id(agent), cur["currency"], float(cur["amount"]),
                "Libération réservation (expiré avant finalisation)", actor_agent_id=agent["id"], ref_id=intent_id)
        notify_to = cur.get("client_id") or cur.get("intended_client_id")
        if notify_to:
            await create_notification(notify_to, "Dépôt annulé",
                "L'opération a expiré avant finalisation par l'agent.", "wallet")
        raise HTTPException(status_code=410, detail="Opération expirée — générez un nouveau QR.")
    it = await db.cashin_intents.find_one_and_update(
        {"id": intent_id, "agent_id": agent["id"], "status": "VALIDATED"},
        {"$set": {"status": "FINALIZING", "finalizing_at": iso(now_utc()), "reserved": False}},
    )
    if not it:
        raise HTTPException(status_code=409, detail="Opération non validée par le client ou déjà finalisée.")
    amount = float(it["amount"]); currency = it["currency"]; client_id = it["client_id"]
    from services.wallets import primary_wallet
    wallet = await primary_wallet(client_id)
    if not wallet:
        await db.cashin_intents.update_one({"id": intent_id}, {"$set": {"status": "VALIDATED", "reserved": it.get("reserved", False)}})
        raise HTTPException(status_code=404, detail="Portefeuille client introuvable")
    credit = amount
    if (wallet.get("currency") or currency) != currency:
        try:
            from services import fx as _fx
            credit = round(amount * await _fx.cross_rate(currency, wallet.get("currency", "EUR")), 2)
        except Exception:
            await db.cashin_intents.update_one({"id": intent_id, "status": "FINALIZING"}, {"$set": {"status": "VALIDATED", "reserved": it.get("reserved", False)}})
            raise
    from routers.agency_wallet import agency_root_id, central_debit, central_consume
    if it.get("reserved"):
        # Fonds déjà sortis du solde à l'init — on solde juste la réservation.
        ok_c, bal_c = await central_consume(agency_root_id(agent), currency, amount,
            f"Dépôt client {it.get('client_name') or client_id}", actor_agent_id=agent["id"], ref_id=intent_id)
    else:
        # Compat : opérations créées avant le mécanisme de réservation.
        ok_c, bal_c = await central_debit(agency_root_id(agent), currency, amount,
            f"Dépôt client {it.get('client_name') or client_id}", actor_agent_id=agent["id"], ref_id=intent_id)
    if not ok_c:
        # Réversible : on repasse l'intent VALIDATED pour permettre un retry
        # après réapprovisionnement — sinon la réservation fuit et l'opération
        # est bloquée à vie avec un client jamais crédité.
        await db.cashin_intents.update_one({"id": intent_id}, {"$set": {"status": "VALIDATED", "reserved": it.get("reserved", False)}})
        raise HTTPException(status_code=400,
            detail=f"Wallet central agence insuffisant ({bal_c:.0f} {currency}) — réapprovisionnement requis.")
    await db.wallets.update_one({"id": wallet["id"]}, {"$inc": {"balance": credit}, "$set": {"updated_at": iso(now_utc())}})
    await db.wallet_tx.insert_one({
        "id": gen_id(), "user_id": client_id, "wallet_id": wallet.get("id"),
        "type": "cashin_agent", "amount": credit, "currency": wallet.get("currency", currency),
        "counterpart_amount": amount, "counterpart_currency": currency,
        "note": "Dépôt espèces chez agent PAYBID", "status": "completed", "created_at": iso(now_utc()),
    })
    from routers.agent_float import record_float_movement, _get_or_create_float
    fupd = await db.agent_floats.find_one_and_update(
        {"agent_id": agent["id"], "currency": currency},
        {"$inc": {"balance": amount}, "$set": {"updated_at": iso(now_utc())}},
        return_document=True,
    )
    if not fupd:
        fupd = await _get_or_create_float(agent["id"], currency)
        await db.agent_floats.update_one({"agent_id": agent["id"], "currency": currency},
                                       {"$inc": {"balance": amount}, "$set": {"updated_at": iso(now_utc())}})
    await record_float_movement(agent_id=agent["id"], movement_type="agent_cashin",
        amount_signed=amount, currency=currency, reason=f"Dépôt client {(it.get('client_name') or '')}",
        balance_after=(fupd or {}).get("balance"))
    credited_currency = wallet.get("currency", currency)
    await db.cashin_intents.update_one(
        {"id": intent_id, "status": "FINALIZING"},
        {"$set": {"status": "COMPLETED", "completed_at": iso(now_utc()), "settlement_recorded": True,
                  "credited_amount": credit, "credited_currency": credited_currency}})
    from services.safe import best_effort
    await best_effort(create_notification(client_id, "Dépôt confirmé",
        f"Votre dépôt de {credit:.2f} {credited_currency} a été crédité.", "wallet"), f"cashin notification intent={intent_id}")
    return {"ok": True, "amount": credit, "currency": credited_currency}


@router.post("/cashin/{intent_id}/cancel")
async def cashin_cancel(intent_id: str, user: dict = Depends(get_current_user)):
    """Annulation agent — refuse une validation client (espèces non reçues,
    montant erroné, client parti) ou abandonne un QR encore en attente."""
    agent = await _get_agent(user, operational=True)
    it = await db.cashin_intents.find_one_and_update(
        {"id": intent_id, "agent_id": agent["id"], "status": {"$in": ["PENDING", "VALIDATED"]}},
        {"$set": {"status": "CANCELLED", "cancelled_at": iso(now_utc()),
                  "cancelled_by": "agent", "reserved": False}},
    )
    if not it:
        raise HTTPException(status_code=409, detail="Opération introuvable ou déjà clôturée.")
    if it.get("reserved"):
        from routers.agency_wallet import agency_root_id, central_release
        await central_release(agency_root_id(agent), it["currency"], float(it["amount"]),
            "Libération réservation (annulation agent)", actor_agent_id=agent["id"], ref_id=intent_id)
    notify_to = it.get("client_id") or it.get("intended_client_id")
    if notify_to:
        await create_notification(notify_to, "Dépôt annulé",
            "L'agent a annulé l'opération de dépôt.", "wallet")
    return {"ok": True, "status": "CANCELLED"}


# ────────────────────────────────────────────────────────────────────
# Canal direct — code de confirmation envoyé au téléphone du client.
# Scénario alternatif de la spec : téléphone basique ou app indisponible,
# le client lit le code à l'agent qui le saisit ici. Le code tient lieu
# de signature client (mêmes contrôles AML que la validation PIN in-app).
# ────────────────────────────────────────────────────────────────────
OTP_RESEND_COOLDOWN_S = 60


@router.post("/cashin/{intent_id}/send-otp",
             dependencies=[Depends(rate_limit("agent:cashin_otp", 10, 300))])
async def cashin_send_otp(intent_id: str, user: dict = Depends(get_current_user)):
    """Envoie un code de confirmation au numéro du client ciblé.

    1) PhoneVerify (Telegram/WhatsApp/Signal/SMS) — le service génère,
       envoie et vérifie le code lui-même.
    2) Repli : code local envoyé par SMS (Twilio) — hash stocké, 5 essais."""
    from datetime import datetime, timedelta
    agent = await _get_agent(user, operational=True)
    it = await db.cashin_intents.find_one(
        {"id": intent_id, "agent_id": agent["id"], "channel": "direct"}, {"_id": 0})
    if not it:
        raise HTTPException(status_code=404, detail="Opération introuvable")
    if it.get("status") != "PENDING":
        raise HTTPException(status_code=409, detail="Opération déjà validée ou clôturée.")
    if it.get("expires_at") and it["expires_at"] < iso(now_utc()):
        raise HTTPException(status_code=410, detail="Opération expirée")
    sent_at = it.get("otp_sent_at")
    if sent_at:
        try:
            last = datetime.fromisoformat(str(sent_at).replace("Z", "+00:00"))
            if (now_utc() - last).total_seconds() < OTP_RESEND_COOLDOWN_S:
                raise HTTPException(status_code=429,
                    detail="Code déjà envoyé — patientez une minute avant de renvoyer.")
        except HTTPException:
            raise
        except Exception:
            pass
    client = await db.users.find_one({"id": it.get("intended_client_id")},
        {"_id": 0, "id": 1, "full_name": 1, "phone": 1})
    if not client or not client.get("phone"):
        raise HTTPException(status_code=400,
            detail="Aucun numéro de téléphone sur le compte client — utilisez le QR ou la validation dans l'app.")
    phone = client["phone"]
    masked = (phone[:4] + "••••" + phone[-2:]) if len(phone) > 6 else "••••"

    # 1) PhoneVerify — envoi + vérification délégués au micro-service.
    from services.phoneverify import pv_send_otp, PVError, CHANNEL_LABELS
    try:
        res = await pv_send_otp(phone)
        channel = res.get("channel_used") or "sms"
        await db.cashin_intents.update_one({"id": intent_id}, {"$set": {
            "otp_pv_request_id": res.get("request_id"),
            "otp_channel_used": channel, "otp_sent_at": iso(now_utc()),
            "otp_hash": None, "otp_attempts": 0,
        }})
        return {"ok": True, "channel": channel,
                "channel_label": CHANNEL_LABELS.get(channel, channel), "phone_masked": masked}
    except PVError as e:
        if e.status in ("rate_limited", "resend_cooldown"):
            raise HTTPException(status_code=429,
                detail=e.detail or "Renvoi trop rapproché — patientez.")
        if e.status == "invalid_phone":
            raise HTTPException(status_code=400,
                detail="Numéro du client invalide — vérifiez son compte.")
        if e.status == "quota_exceeded":
            raise HTTPException(status_code=503,
                detail="Quota de vérification épuisé — réessayez plus tard.")
        # disabled / unavailable / send_failed → repli SMS ci-dessous.

    # 2) Repli : code local envoyé par SMS — hash stocké, jamais en clair.
    import hashlib
    import secrets
    code = f"{secrets.randbelow(1_000_000):06d}"
    body = (f"SENDBID — Code de confirmation de dépôt : {code}\n"
            f"{float(it['amount']):.0f} {it['currency']} chez l'agent "
            f"{agent.get('full_name') or 'PAYBID'}.\n"
            "Ne communiquez ce code que si vous avez remis les espèces.")
    from services.twilio_service import send_sms
    if not await send_sms(phone, body):
        raise HTTPException(status_code=503,
            detail="Service de codes indisponible — utilisez le QR ou la validation dans l'app.")
    await db.cashin_intents.update_one({"id": intent_id}, {"$set": {
        "otp_pv_request_id": None,
        "otp_hash": hashlib.sha256(f"{intent_id}:{code}".encode()).hexdigest(),
        "otp_attempts": 0,
        "otp_expires_at": iso(now_utc() + timedelta(minutes=10)),
        "otp_channel_used": "sms", "otp_sent_at": iso(now_utc()),
    }})
    return {"ok": True, "channel": "sms", "channel_label": "SMS", "phone_masked": masked}


@router.post("/cashin/{intent_id}/verify-otp")
async def cashin_verify_otp(intent_id: str, payload: Dict[str, Any] = Body(default={}),
                            user: dict = Depends(get_current_user)):
    """L'agent saisit le code lu par le client → signature client enregistrée
    (VALIDATED). L'agent finalise ensuite par son PIN — double signature
    conservée, le code remplace uniquement le PIN du client."""
    agent = await _get_agent(user, operational=True)
    code = str((payload or {}).get("code") or "").strip()
    if not (4 <= len(code) <= 8):
        raise HTTPException(status_code=400, detail="Code invalide")
    it = await db.cashin_intents.find_one(
        {"id": intent_id, "agent_id": agent["id"], "channel": "direct"}, {"_id": 0})
    if not it:
        raise HTTPException(status_code=404, detail="Opération introuvable")
    if it.get("status") != "PENDING":
        raise HTTPException(status_code=409, detail="Opération déjà validée ou clôturée.")
    if it.get("expires_at") and it["expires_at"] < iso(now_utc()):
        raise HTTPException(status_code=410, detail="Opération expirée")

    if it.get("otp_pv_request_id"):
        from services.phoneverify import pv_verify_otp, PVError
        try:
            d = await pv_verify_otp(it["otp_pv_request_id"], code)
        except PVError:
            raise HTTPException(status_code=503,
                detail="Service de vérification injoignable — réessayez.")
        st = d.get("status")
        if st == "invalid_code":
            rem = d.get("attempts_remaining")
            raise HTTPException(status_code=400,
                detail="Code incorrect" + (f" — {rem} essai(s) restant(s)." if rem is not None else "."))
        if st == "expired":
            raise HTTPException(status_code=410, detail="Code expiré — renvoyez-en un nouveau.")
        if st == "locked":
            raise HTTPException(status_code=429, detail="Trop de tentatives — renvoyez un nouveau code.")
        if st != "verified":
            raise HTTPException(status_code=502, detail="Réponse du service de vérification inattendue — réessayez.")
    elif it.get("otp_hash"):
        if it.get("otp_expires_at") and it["otp_expires_at"] < iso(now_utc()):
            raise HTTPException(status_code=410, detail="Code expiré — renvoyez-en un nouveau.")
        if int(it.get("otp_attempts") or 0) >= 5:
            raise HTTPException(status_code=429, detail="Trop de tentatives — renvoyez un nouveau code.")
        import hashlib
        import hmac
        candidate = hashlib.sha256(f"{intent_id}:{code}".encode()).hexdigest()
        if not hmac.compare_digest(candidate, it["otp_hash"]):
            await db.cashin_intents.update_one({"id": intent_id}, {"$inc": {"otp_attempts": 1}})
            raise HTTPException(status_code=400, detail="Code incorrect.")
    else:
        raise HTTPException(status_code=400,
            detail="Aucun code envoyé pour cette opération — envoyez-en un d'abord.")

    # Signature client enregistrée — mêmes contrôles AML que le PIN in-app.
    client = await db.users.find_one({"id": it.get("intended_client_id")}, {"_id": 0})
    if not client:
        raise HTTPException(status_code=404, detail="Client introuvable")
    from services.cashin_aml import cashin_aml_alert, cashin_aml_precheck
    amount_eur, day_eur = await cashin_aml_precheck(client, it)
    claimed = await db.cashin_intents.find_one_and_update(
        {"id": intent_id, "status": "PENDING"},
        {"$set": {"status": "VALIDATED", "client_id": client["id"],
                  "client_name": client.get("full_name"),
                  "client_profile_id": client.get("profile_id"),
                  "validated_at": iso(now_utc()), "validated_via": "otp"}},
    )
    if not claimed:
        raise HTTPException(status_code=409, detail="Opération déjà validée ou clôturée.")
    await cashin_aml_alert(client, claimed, amount_eur, day_eur)
    return {"ok": True, "status": "VALIDATED",
            "client_name": client.get("full_name"),
            "client_profile_id": client.get("profile_id")}
