"""Wallet operations module."""
import logging
from datetime import timedelta
from typing import Optional

from fastapi import Depends, HTTPException

from core.db import db, now_utc, iso
from core.deps import get_current_user, require_kyc_for_amount, require_transaction_auth, require_verified_user
from core.security import gen_id, sign_qr_payload
from routers.notifications import create_notification
from services import fx
from services.safe import best_effort
from services.wallets import primary_wallet, wallet_for

logger = logging.getLogger("sendbid.p2p")

from . import router
from .models import P2PTransferIn


@router.post("/p2p")
async def wallet_p2p(payload: P2PTransferIn, user: dict = Depends(require_verified_user)):
    # Plafond KYC par tier — norme AML
    sender_wallet = await wallet_for(user["id"], payload.currency)
    if not sender_wallet or not sender_wallet.get("currency"):
        raise HTTPException(status_code=400, detail="Portefeuille ou devise introuvable")
    sender_ccy = sender_wallet["currency"]
    require_kyc_for_amount(user, await fx.convert(payload.amount, sender_ccy, "EUR"))
    # PIN APRÈS les validations — vérifier le PIN avant rejetait des requêtes
    # invalides tout en brûlant un pin_attempt (5 → lock 15 min).
    if payload.amount <= 0:
        raise HTTPException(status_code=400, detail="Montant invalide")

    ident = payload.recipient_identifier.strip().lstrip("@").strip()
    import re as _re
    recipient = await db.users.find_one({"$or": [
        {"email": ident.lower()}, {"phone": ident},
        {"profile_id": {"$regex": f"^{_re.escape(ident)}$", "$options": "i"}},
    ]})
    if not recipient:
        raise HTTPException(status_code=404, detail="Destinataire introuvable")
    if recipient["id"] == user["id"]:
        raise HTTPException(status_code=400, detail="Impossible de s'envoyer à soi-même")

    recip_wallet = await primary_wallet(recipient["id"])
    if not recip_wallet or not recip_wallet.get("currency"):
        raise HTTPException(status_code=400, detail="Portefeuille destinataire indisponible")
    recip_ccy = recip_wallet["currency"]
    rate = await fx.cross_rate(sender_ccy, recip_ccy)
    credited_amount = round(payload.amount * rate, 2)
    if credited_amount <= 0:
        raise HTTPException(status_code=400, detail="Montant trop faible après conversion")

    await require_transaction_auth(user["id"], payload.pin, payload.transaction_token)

    # Atomic conditional debit: only succeeds if balance >= amount
    debited = await db.wallets.find_one_and_update(
        {"id": sender_wallet["id"], "balance": {"$gte": payload.amount}},
        {"$inc": {"balance": -payload.amount}},
        return_document=True,
    )
    if not debited:
        raise HTTPException(status_code=400, detail="Solde insuffisant")

    sender_ccy = sender_wallet["currency"]

    # Conversion vers la devise du wallet destinataire (ex. EUR → XAF pour le Cameroun)
    if debited.get("currency") != sender_ccy:
        await db.wallets.update_one({"id": sender_wallet["id"]}, {"$inc": {"balance": payload.amount}})
        raise HTTPException(status_code=409, detail="La devise du portefeuille a changé. Réessayez.")

    # Credit recipient (en devise destinataire)
    try:
        credited = await db.wallets.find_one_and_update(
            {"id": recip_wallet["id"], "currency": recip_ccy},
            {"$inc": {"balance": credited_amount}},
            return_document=True,
        )
    except Exception:
        # État INCERTAIN : le débit est commité, le crédit a peut-être réussi
        # ou non. On ne rollback PAS (risque de double dépense) — log critical
        # pour réconciliation manuelle et message honnête à l'utilisateur.
        logger.critical(
            f"[p2p] CRÉDIT INCERTAIN sender={user['id']} wallet={sender_wallet['id']} "
            f"-{payload.amount} {sender_ccy} → recipient={recipient['id']} +{credited_amount} {recip_ccy}")
        raise HTTPException(status_code=503, detail="Résultat du virement incertain. Ne renvoyez pas le paiement ; contactez le support.")
    if not credited:
        # Rollback sender
        await db.wallets.update_one({"id": sender_wallet["id"]}, {"$inc": {"balance": payload.amount}})
        raise HTTPException(status_code=500, detail="Crédit destinataire échoué — débit annulé")

    tx_id = gen_id()
    await best_effort(
        db.wallet_tx.insert_many([
            {"id": tx_id + "-s", "user_id": user["id"], "type": "p2p_out", "amount": -payload.amount,
             "currency": sender_ccy, "counterparty": recipient["full_name"], "note": payload.note,
             "fx_rate": rate, "counterpart_amount": credited_amount, "counterpart_currency": recip_ccy,
             "status": "COMPLETED", "created_at": iso(now_utc())},
            {"id": tx_id + "-r", "user_id": recipient["id"], "type": "p2p_in", "amount": credited_amount,
             "currency": recip_ccy, "counterparty": user["full_name"], "note": payload.note,
             "fx_rate": rate, "counterpart_amount": payload.amount, "counterpart_currency": sender_ccy,
             "status": "COMPLETED", "created_at": iso(now_utc())},
        ]),
        f"p2p journal sender={user['id']} recipient={recipient['id']} tx={tx_id}",
    )
    await create_notification(recipient["id"], "Virement P2P reçu",
                              f"{user['full_name']} vous a envoyé {credited_amount:.2f} {recip_ccy}")
    new_balance = debited.get("balance", 0)  # find_one_and_update returns AFTER document
    return {
        "ok": True, "new_balance": new_balance,
        "sent_amount": payload.amount, "sent_currency": sender_ccy,
        "received_amount": credited_amount, "received_currency": recip_ccy,
        "fx_rate": rate,
    }
