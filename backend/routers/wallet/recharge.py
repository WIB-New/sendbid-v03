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


