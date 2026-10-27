"""Wallet operations module."""
from datetime import timedelta
from typing import Optional

from fastapi import Depends, HTTPException

from core.db import db, now_utc, iso
from core.deps import get_current_user, require_kyc_for_amount, require_transaction_auth, require_verified_user
from core.security import gen_id, sign_qr_payload
from routers.notifications import create_notification
from services import fx
import math

from . import router
from .models import P2PTransferIn, BankWithdrawIn


@router.post("/withdraw")
async def wallet_withdraw(payload: BankWithdrawIn, user: dict = Depends(require_verified_user)):
    # Plafond KYC par tier — norme AML
    wallet = await db.wallets.find_one({"user_id": user["id"]})
    if not wallet or not wallet.get("currency"):
        raise HTTPException(status_code=400, detail="Portefeuille ou devise introuvable")
    require_kyc_for_amount(user, await fx.convert(payload.amount, wallet["currency"], "EUR"))
    """v6 — Bank withdraw to IBAN. Used by /wallet/bank-transfer.
    Debits the wallet atomically and creates a pending payout_request doc
    that will be processed by the operations team (SEPA settlement D+1/D+3).
    PIN obligatoire (sécurité : retrait bancaire = opération sensible).
    """
    await require_transaction_auth(user["id"], payload.pin, payload.transaction_token)
    if payload.amount <= 0:
        raise HTTPException(status_code=400, detail="Montant invalide")
    if payload.method not in ("bank", "sepa"):
        raise HTTPException(status_code=400, detail="Méthode non supportée (bank uniquement)")
    details = payload.details or {}
    if not details.get("iban") or not details.get("holder"):
        raise HTTPException(status_code=400, detail="IBAN et titulaire requis")
    fee = 1.0  # 1 EUR flat SEPA fee
    fee = await fx.convert(fee, "EUR", wallet["currency"])
    total = round(payload.amount + fee, 2)
    # Atomic debit — fail if balance insufficient
    upd = await db.wallets.find_one_and_update(
        {"user_id": user["id"], "balance": {"$gte": total}},
        {"$inc": {"balance": -total}},
    )
    if not upd:
        raise HTTPException(status_code=400, detail="Solde insuffisant (frais 1 EUR inclus)")
    wallet_ccy = upd.get("currency", "EUR")
    tx_id = gen_id()
    tx = {
        "id": tx_id,
        "user_id": user["id"],
        "type": "withdraw_bank",
        "amount": -total,
        "amount_signed": -total,
        "currency": wallet_ccy,
        "label": f"Virement bancaire vers {str(details.get('iban'))[-4:]}",
        "meta": {"iban": details.get("iban"), "holder": details.get("holder"), "bank": details.get("bank"), "bic": details.get("bic"), "fee": fee},
        "status": "PROCESSING",
        "created_at": iso(now_utc()),
    }
    await db.wallet_tx.insert_one(tx)
    payout = {
        "id": gen_id(),
        "user_id": user["id"],
        "wallet_tx_id": tx_id,
        "amount": payload.amount,
        "fee": fee,
        "iban": details.get("iban"),
        "holder": details.get("holder"),
        "bank": details.get("bank"),
        "bic": details.get("bic"),
        "status": "PENDING",
        "eta_days": 3,
        "created_at": iso(now_utc()),
    }
    await db.payout_requests.insert_one(payout)
    await create_notification(
        user["id"],
        "Virement bancaire initié",
        f"Votre virement de {payload.amount:.2f} {wallet_ccy} sera crédité sous 1 à 3 jours ouvrés.",
        "wallet",
    )
    return {"ok": True, "tx_id": tx_id, "payout_id": payout["id"], "eta_days": 3, "fee": fee}




@router.post("/withdraw-qr")
async def wallet_withdraw_qr(body: dict, user: dict = Depends(require_verified_user)):
    try:
        amount = float(body.get("amount", 0))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Montant invalide")
    if not math.isfinite(amount) or amount <= 0:
        raise HTTPException(status_code=400, detail="Montant invalide")
    await require_transaction_auth(user["id"], body.get("pin"), body.get("transaction_token"))
    wallet = await db.wallets.find_one({"user_id": user["id"]})
    if not wallet or not wallet.get("currency"):
        raise HTTPException(status_code=400, detail="Portefeuille ou devise introuvable")
    require_kyc_for_amount(user, await fx.convert(amount, wallet["currency"], "EUR"))
    if wallet["balance"] < amount:
        raise HTTPException(status_code=400, detail="Solde insuffisant")
    withdraw_id = gen_id()
    payload = {
        "type": "withdraw", "user_id": user["id"], "profile_id": user["profile_id"],
        "amount": amount, "currency": wallet["currency"], "withdraw_id": withdraw_id,
        "exp": iso(now_utc() + timedelta(minutes=15)),
    }
    # Enregistrement PENDING — le client polle /wallet/cash-withdrawal/{id}
    # pour basculer automatiquement vers l'écran succès quand l'agent remet
    # les espèces. Le débit wallet reste effectué à la complétion (pas ici).
    await db.cash_withdrawals.insert_one({
        "id": withdraw_id, "user_id": user["id"], "profile_id": user["profile_id"],
        "full_name": user.get("full_name"),
        "amount": amount, "currency": wallet["currency"], "status": "PENDING",
        "created_at": iso(now_utc()), "expires_at": payload["exp"],
    })
    return {"qr_token": sign_qr_payload(payload), "expires_at": payload["exp"], "amount": amount, "withdraw_id": withdraw_id}


@router.get("/cash-withdrawal/{withdraw_id}")
async def cash_withdrawal_status(withdraw_id: str, user: dict = Depends(get_current_user)):
    """Statut d'un retrait espèces — polling client pendant l'affichage du QR."""
    w = await db.cash_withdrawals.find_one(
        {"id": withdraw_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not w:
        raise HTTPException(status_code=404, detail="Retrait introuvable")
    return {"status": w.get("status"), "amount": w.get("amount"), "currency": w.get("currency")}


