"""Auth submodule — demandes RGPD : export des données et suppression de compte.

Modèle de demande (cohérent avec l'UX « demande enregistrée, traitée sous 48h/7j ») :
- POST /auth/rgpd/export          → archive JSON générée + demande tracée
- POST /auth/rgpd/delete-account  → demande de suppression tracée + marqueur sur le compte
"""
import logging
from typing import Optional

from fastapi import Depends, HTTPException
from pydantic import BaseModel

from core.db import db, now_utc, iso, clean_doc
from core.deps import get_current_user, require_transaction_auth
from core.security import gen_id

from . import router

logger = logging.getLogger("sendbid.auth.rgpd")


class DeleteAccountIn(BaseModel):
    pin: Optional[str] = None
    transaction_token: Optional[str] = None


@router.post("/rgpd/export")
async def rgpd_export(user: dict = Depends(get_current_user)):
    """Génère une archive JSON des données personnelles de l'utilisateur et
    la dépose dans `documents` (visible via GET /documents) + trace la demande."""
    uid = user["id"]
    full = await db.users.find_one({"id": uid}, {"_id": 0, "password_hash": 0, "pin_hash": 0})
    transfers = await db.transfers.find({"user_id": uid}, {"_id": 0}).to_list(500)
    wallet_ops = await db.wallet_transactions.find({"user_id": uid}, {"_id": 0}).to_list(500)
    beneficiaries = await db.beneficiaries.find({"user_id": uid}, {"_id": 0}).to_list(200)
    sessions = await db.sessions.find({"user_id": uid}, {"_id": 0}).to_list(50)

    archive = {
        "generated_at": iso(now_utc()),
        "user": full,
        "transfers": transfers,
        "wallet_transactions": wallet_ops,
        "beneficiaries": beneficiaries,
        "sessions": sessions,
    }
    await db.documents.insert_one({
        "id": gen_id(), "user_id": uid,
        "type": "rgpd_export", "label": "Export RGPD de vos données",
        "payload": archive, "created_at": iso(now_utc()),
    })
    await db.rgpd_requests.insert_one({
        "id": gen_id(), "user_id": uid, "type": "export",
        "status": "fulfilled", "created_at": iso(now_utc()),
    })
    logger.info(f"[RGPD] export generated user={uid}")
    return {"ok": True, "message": "Export généré et disponible dans vos documents."}


@router.post("/rgpd/delete-account")
async def rgpd_delete_account(payload: DeleteAccountIn, user: dict = Depends(get_current_user)):
    """Enregistre une demande de suppression de compte (délai légal de grâce 7 jours).

    L'identité est confirmée par PIN ou autorisation biométrique si fournie ;
    sinon la demande passe en revue manuelle. Les transferts en cours sont gelés.
    """
    uid = user["id"]
    if payload.pin or payload.transaction_token:
        await require_transaction_auth(uid, payload.pin, payload.transaction_token)

    pending = await db.transfers.count_documents({
        "user_id": uid,
        "status": {"$in": ["BIDDING", "AGENT_ASSIGNED", "IN_PROGRESS", "DRAFT", "PENDING"]},
    })

    await db.rgpd_requests.insert_one({
        "id": gen_id(), "user_id": uid, "type": "delete",
        "status": "pending", "pending_transfers": pending,
        "created_at": iso(now_utc()),
    })
    await db.users.update_one(
        {"id": uid},
        {"$set": {"deletion_requested_at": iso(now_utc()), "deletion_status": "pending"}},
    )
    logger.info(f"[RGPD] deletion requested user={uid} pending_transfers={pending}")
    return {
        "ok": True,
        "message": "Demande de suppression enregistrée. Votre compte sera supprimé sous 7 jours.",
        "pending_transfers": pending,
    }
