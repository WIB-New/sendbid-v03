"""Wallet operations module."""
from datetime import timedelta
from typing import Optional

from fastapi import Depends, HTTPException

from core.db import db, now_utc, iso
from core.deps import get_current_user, require_transaction_auth, require_verified_user
from core.security import gen_id, sign_qr_payload
from routers.notifications import create_notification

from . import router
from .models import P2PTransferIn


@router.post("/recharge-qr")
async def wallet_recharge_qr(body: dict, user: dict = Depends(require_verified_user)):
    """Génère un QR code de dépôt en espèces (signé HMAC, 15 min).
    PIN obligatoire pour confirmer l'intention de dépôt côté client.
    L'agent scannera ce QR depuis PAYBID puis encaissera les fonds en présence.
    """
    amount = float(body.get("amount", 0))
    await require_transaction_auth(user["id"], body.get("pin"), body.get("transaction_token"))
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Montant invalide")
    wallet = await db.wallets.find_one({"user_id": user["id"]})
    wallet_ccy = (wallet or {}).get("currency", "EUR")
    deposit_id = gen_id()
    payload = {
        "type": "recharge", "user_id": user["id"], "profile_id": user["profile_id"],
        "amount": amount, "currency": wallet_ccy, "deposit_id": deposit_id,
        "exp": iso(now_utc() + timedelta(minutes=15)),
    }
    # Persist a pending deposit record so the agent can list/validate
    await db.cash_deposits.insert_one({
        "id": deposit_id, "user_id": user["id"], "profile_id": user["profile_id"],
        "full_name": user.get("full_name"),
        "amount": amount, "currency": wallet_ccy, "status": "PENDING",
        "created_at": iso(now_utc()),
        "expires_at": payload["exp"],
    })
    return {
        "qr_token": sign_qr_payload(payload),
        "expires_at": payload["exp"],
        "amount": amount,
        "deposit_id": deposit_id,
    }


@router.get("/cash-deposit/{deposit_id}")
async def cash_deposit_status(deposit_id: str, user: dict = Depends(get_current_user)):
    """Statut d'un dépôt espèces — le client polle pendant que le QR est affiché
    pour basculer automatiquement en écran de succès quand l'agent encaisse."""
    dep = await db.cash_deposits.find_one(
        {"id": deposit_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not dep:
        raise HTTPException(status_code=404, detail="Dépôt introuvable")
    return {"status": dep.get("status"), "amount": dep.get("amount"), "currency": dep.get("currency")}




# ────────────────────────────────────────────────────────────────────
# Côté CLIENT — scan du QR généré par l'agent, puis validation PIN.
# ────────────────────────────────────────────────────────────────────
@router.post("/cashin/resolve")
async def cashin_resolve(body: dict, user: dict = Depends(get_current_user)):
    """Le client scanne le QR agent → récap pré-rempli (montant, agent, guichet)."""
    from core.security import verify_qr_payload
    decoded = verify_qr_payload((body.get("token") or "").strip())
    if not decoded or decoded.get("type") != "agent_cashin":
        raise HTTPException(status_code=400, detail="QR invalide — scannez le code affiché par l'agent.")
    exp = decoded.get("exp")
    if exp and exp < iso(now_utc()):
        raise HTTPException(status_code=410, detail="QR expiré — demandez à l'agent d'en générer un nouveau.")
    it = await db.cashin_intents.find_one({"id": decoded["intent_id"], "status": "PENDING"}, {"_id": 0})
    if not it:
        raise HTTPException(status_code=409, detail="Ce QR a déjà été utilisé ou annulé.")
    agent = await db.agents.find_one({"id": decoded.get("agent_id")}, {"_id": 0})
    return {
        "intent_id": it["id"], "amount": it["amount"], "currency": it["currency"],
        "agent_name": (agent or {}).get("full_name"),
        "agency_name": (agent or {}).get("agency_name"),
        "guichet_label": (agent or {}).get("guichet_label"),
    }


@router.post("/cashin/confirm")
async def cashin_confirm(body: dict, user: dict = Depends(require_verified_user)):
    """Validation PIN du client → crédit wallet + espèces en caisse agent (atomique)."""
    from core.security import verify_qr_payload
    decoded = verify_qr_payload((body.get("token") or "").strip())
    if not decoded or decoded.get("type") != "agent_cashin":
        raise HTTPException(status_code=400, detail="QR invalide")
    exp = decoded.get("exp")
    if exp and exp < iso(now_utc()):
        raise HTTPException(status_code=410, detail="QR expiré")
    await require_transaction_auth(user["id"], body.get("pin"), body.get("transaction_token"))
    # Passage atomique PENDING→COMPLETED : anti double-validation
    it = await db.cashin_intents.find_one_and_update(
        {"id": decoded["intent_id"], "status": "PENDING"},
        {"$set": {"status": "COMPLETED", "client_id": user["id"],
                  "client_name": user.get("full_name"), "completed_at": iso(now_utc())}},
    )
    if not it:
        raise HTTPException(status_code=409, detail="Ce QR a déjà été utilisé ou annulé.")
    amount = float(it["amount"])
    currency = it["currency"]
    wallet = await db.wallets.find_one({"user_id": user["id"]}, {"_id": 0})
    if not wallet:
        raise HTTPException(status_code=404, detail="Portefeuille introuvable")
    credit = amount
    if (wallet.get("currency") or currency) != currency:
        from services import fx as _fx
        credit = round(amount * await _fx.cross_rate(currency, wallet.get("currency", "EUR")), 2)
    await db.wallets.update_one({"user_id": user["id"]}, {"$inc": {"balance": credit}, "$set": {"updated_at": iso(now_utc())}})
    await db.wallet_tx.insert_one({
        "id": gen_id(), "user_id": user["id"], "wallet_id": wallet.get("id"),
        "type": "cashin_agent", "amount": credit, "currency": wallet.get("currency", currency),
        "counterpart_amount": amount, "counterpart_currency": currency,
        "note": "Dépôt espèces chez agent PAYBID", "status": "completed", "created_at": iso(now_utc()),
    })
    # L'agent a reçu les espèces → sa caisse augmente
    from routers.agent_float import record_float_movement, _get_or_create_float
    fupd = await db.agent_floats.find_one_and_update(
        {"agent_id": it["agent_id"], "currency": currency},
        {"$inc": {"balance": amount}, "$set": {"updated_at": iso(now_utc())}},
        return_document=True,
    )
    if not fupd:
        fupd = await _get_or_create_float(it["agent_id"], currency)
        await db.agent_floats.update_one({"agent_id": it["agent_id"], "currency": currency},
                                       {"$inc": {"balance": amount}, "$set": {"updated_at": iso(now_utc())}})
    await record_float_movement(agent_id=it["agent_id"], movement_type="agent_cashin",
        amount_signed=amount, currency=currency, reason=f"Dépôt client {user.get('profile_id')}",
        balance_after=(fupd or {}).get("balance"))
    await create_notification(user["id"], "Dépôt confirmé",
        f"Votre dépôt de {credit:.2f} {wallet.get('currency', currency)} a été crédité.", "wallet")
    return {"ok": True, "amount": credit, "currency": wallet.get("currency", currency)}
