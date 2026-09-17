"""
Admin & Super-Admin operations router — Message 676 Point 5.

Fournit tous les endpoints CRUD que le panel web (et l'app mobile privilégiée)
utilisent pour gérer la plateforme. Les autorisations sont scindées en 2 niveaux :

- **admin** : lecture/écriture de la plupart des ressources, MODÉRATION uniquement
  (approuver/refuser KYC, geler un transfert, ajuster manuellement des soldes avec
  raison auditée, marquer un compte comme suspendu).
- **super_admin** : TOUS les droits admin + actions DESTRUCTIVES et OVERRIDE
  (suppression définitive d'un user/transfert, forcer un statut arbitraire,
  accorder manuellement un KYC tier 3 sans dossier, réinitialiser un solde).

Toutes les mutations sont journalisées dans la collection `admin_audit_log`.
"""
from datetime import datetime
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from core.db import db, now_utc, iso
from core.deps import get_current_user
from core.security import gen_id

router = APIRouter(prefix="/admin-ops", tags=["admin-ops"])
super_router = APIRouter(prefix="/superadmin-ops", tags=["superadmin-ops"])


# =====================================================================
# HELPERS
# =====================================================================

async def _require_admin(user: dict) -> dict:
    """Autorise admin + super_admin."""
    role = user.get("role", "")
    if role not in {"admin", "super_admin"}:
        raise HTTPException(status_code=403, detail="Accès réservé aux administrateurs")
    return user


async def _require_super_admin(user: dict) -> dict:
    """Autorise uniquement super_admin."""
    if user.get("role") != "super_admin":
        raise HTTPException(status_code=403, detail="Réservé au super-administrateur")
    return user


async def _log_action(actor: dict, action: str, target_type: str, target_id: str, before: Optional[dict] = None, after: Optional[dict] = None, reason: Optional[str] = None):
    """Journalise une action admin (audit trail)."""
    await db.admin_audit_log.insert_one({
        "id": gen_id(),
        "actor_id": actor.get("id"),
        "actor_role": actor.get("role"),
        "actor_email": actor.get("email"),
        "action": action,
        "target_type": target_type,
        "target_id": target_id,
        "before": before,
        "after": after,
        "reason": reason,
        "created_at": iso(now_utc()),
    })


# =====================================================================
# PYDANTIC MODELS
# =====================================================================

class KycUpdateIn(BaseModel):
    user_id: str
    tier: int = Field(ge=0, le=3)
    status: str  # verified | rejected | pending
    reason: Optional[str] = None


class BalanceAdjustIn(BaseModel):
    user_id: str
    delta: float  # signed
    currency: str = "EUR"
    reason: str


class TransferStatusOverrideIn(BaseModel):
    transfer_id: str
    new_status: str
    reason: str


class UserUpdateIn(BaseModel):
    user_id: str
    full_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    suspended: Optional[bool] = None
    reason: Optional[str] = None


class DeleteIn(BaseModel):
    id: str
    reason: str


class BeneficiaryDeleteIn(BaseModel):
    user_id: str
    beneficiary_id: str
    reason: Optional[str] = None


# =====================================================================
# ADMIN ENDPOINTS (admin + super_admin)
# =====================================================================

@router.get("/dashboard")
async def admin_dashboard_stats(user: dict = Depends(get_current_user)):
    """KPIs enrichis pour le panel admin."""
    await _require_admin(user)
    return {
        "counts": {
            "users": await db.users.count_documents({"role": "user"}),
            "agents": await db.agents.count_documents({}),
            "super_agents": await db.agents.count_documents({"agent_type": "super_agent"}),
            "transfers_total": await db.transfers.count_documents({}),
            "transfers_completed": await db.transfers.count_documents({"status": "COMPLETED"}),
            "transfers_pending": await db.transfers.count_documents({"status": {"$in": ["BIDDING", "AGENT_ASSIGNED", "PROCESSING"]}}),
            "disputes_open": await db.disputes.count_documents({"status": {"$in": ["open", "investigating"]}}),
            "kyc_pending": await db.kyc.count_documents({"status": "pending"}),
        },
        "recent_audit_actions": await db.admin_audit_log.find({}, {"_id": 0}).sort("created_at", -1).limit(10).to_list(10),
    }


@router.post("/kyc/update")
async def admin_kyc_update(payload: KycUpdateIn, user: dict = Depends(get_current_user)):
    """Approuve/refuse le KYC d'un utilisateur."""
    await _require_admin(user)
    before = await db.users.find_one({"id": payload.user_id}, {"_id": 0, "kyc_tier": 1, "kyc_status": 1})
    if not before:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")
    await db.users.update_one({"id": payload.user_id}, {"$set": {"kyc_tier": payload.tier, "kyc_status": payload.status}})
    await db.kyc.update_one({"user_id": payload.user_id}, {"$set": {"tier": payload.tier, "status": payload.status, "reviewed_by": user.get("id"), "reviewed_at": iso(now_utc())}}, upsert=True)
    await _log_action(user, "kyc.update", "user", payload.user_id, before=before, after={"kyc_tier": payload.tier, "kyc_status": payload.status}, reason=payload.reason)
    return {"ok": True, "tier": payload.tier, "status": payload.status}


@router.post("/wallet/adjust")
async def admin_wallet_adjust(payload: BalanceAdjustIn, user: dict = Depends(get_current_user)):
    """Ajuste manuellement le solde d'un wallet (avec raison journalisée)."""
    await _require_admin(user)
    wallet = await db.wallets.find_one({"user_id": payload.user_id, "currency": payload.currency})
    if not wallet:
        # Créer si absent
        await db.wallets.insert_one({"id": gen_id(), "user_id": payload.user_id, "balance": 0, "currency": payload.currency, "created_at": iso(now_utc())})
        wallet = await db.wallets.find_one({"user_id": payload.user_id, "currency": payload.currency})
    old_balance = float(wallet.get("balance", 0))
    new_balance = round(old_balance + payload.delta, 2)
    await db.wallets.update_one({"id": wallet["id"]}, {"$set": {"balance": new_balance, "updated_at": iso(now_utc())}})
    await db.wallet_tx.insert_one({
        "id": gen_id(), "user_id": payload.user_id, "type": "admin_adjustment",
        "amount": payload.delta, "currency": payload.currency,
        "counterparty": f"Admin ({user.get('email')})",
        "note": payload.reason, "status": "completed",
        "created_at": iso(now_utc()),
    })
    await _log_action(user, "wallet.adjust", "wallet", wallet["id"], before={"balance": old_balance}, after={"balance": new_balance}, reason=payload.reason)
    return {"ok": True, "old_balance": old_balance, "new_balance": new_balance}


@router.post("/user/update")
async def admin_user_update(payload: UserUpdateIn, user: dict = Depends(get_current_user)):
    """Édite les infos de profil d'un utilisateur, ou le suspend."""
    await _require_admin(user)
    before = await db.users.find_one({"id": payload.user_id}, {"_id": 0, "full_name": 1, "email": 1, "phone": 1, "suspended": 1})
    if not before:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")
    updates = {}
    for k in ("full_name", "email", "phone", "suspended"):
        v = getattr(payload, k)
        if v is not None:
            updates[k] = v
    if not updates:
        return {"ok": True, "unchanged": True}
    await db.users.update_one({"id": payload.user_id}, {"$set": updates})
    await _log_action(user, "user.update", "user", payload.user_id, before=before, after=updates, reason=payload.reason)
    return {"ok": True, "updated": list(updates.keys())}


@router.post("/transfer/override-status")
async def admin_transfer_override(payload: TransferStatusOverrideIn, user: dict = Depends(get_current_user)):
    """Force le statut d'un transfert (COMPLETED, CANCELLED, FROZEN, etc.)."""
    await _require_admin(user)
    tr = await db.transfers.find_one({"id": payload.transfer_id}, {"_id": 0, "status": 1})
    if not tr:
        raise HTTPException(status_code=404, detail="Transfert introuvable")
    await db.transfers.update_one({"id": payload.transfer_id}, {"$set": {"status": payload.new_status, "admin_override_at": iso(now_utc()), "admin_override_reason": payload.reason}})
    await _log_action(user, "transfer.override", "transfer", payload.transfer_id, before={"status": tr.get("status")}, after={"status": payload.new_status}, reason=payload.reason)
    return {"ok": True, "old_status": tr.get("status"), "new_status": payload.new_status}


@router.post("/beneficiary/delete")
async def admin_beneficiary_delete(payload: BeneficiaryDeleteIn, user: dict = Depends(get_current_user)):
    """Supprime un bénéficiaire lié à un user."""
    await _require_admin(user)
    r = await db.beneficiaries.delete_one({"id": payload.beneficiary_id, "user_id": payload.user_id})
    if r.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Bénéficiaire introuvable")
    await _log_action(user, "beneficiary.delete", "beneficiary", payload.beneficiary_id, reason=payload.reason)
    return {"ok": True}


@router.get("/audit-log")
async def admin_audit_log(user: dict = Depends(get_current_user), limit: int = 100):
    """Retourne l'historique des actions admin."""
    await _require_admin(user)
    items = await db.admin_audit_log.find({}, {"_id": 0}).sort("created_at", -1).limit(limit).to_list(limit)
    return {"items": items, "count": len(items)}


# =====================================================================
# SUPER-ADMIN EXCLUSIVE ENDPOINTS
# =====================================================================

@super_router.delete("/user/{user_id}")
async def superadmin_delete_user(user_id: str, reason: str = "manual deletion", user: dict = Depends(get_current_user)):
    """Suppression définitive d'un utilisateur (DESTRUCTIF)."""
    await _require_super_admin(user)
    target = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not target:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")
    # Empêche l'auto-suppression
    if user_id == user.get("id"):
        raise HTTPException(status_code=400, detail="Vous ne pouvez pas vous supprimer vous-même")
    # Empêche suppression d'un autre super_admin
    if target.get("role") == "super_admin":
        raise HTTPException(status_code=400, detail="Impossible de supprimer un autre super-administrateur")
    # Suppression en cascade
    await db.users.delete_one({"id": user_id})
    await db.wallets.delete_many({"user_id": user_id})
    await db.beneficiaries.delete_many({"user_id": user_id})
    await db.wallet_tx.delete_many({"user_id": user_id})
    await db.kyc.delete_many({"user_id": user_id})
    await db.disputes.delete_many({"user_id": user_id})
    await _log_action(user, "user.hard_delete", "user", user_id, before=target, reason=reason)
    return {"ok": True, "deleted": user_id}


@super_router.delete("/transfer/{transfer_id}")
async def superadmin_delete_transfer(transfer_id: str, reason: str = "manual deletion", user: dict = Depends(get_current_user)):
    """Suppression définitive d'un transfert (DESTRUCTIF)."""
    await _require_super_admin(user)
    target = await db.transfers.find_one({"id": transfer_id}, {"_id": 0})
    if not target:
        raise HTTPException(status_code=404, detail="Transfert introuvable")
    await db.transfers.delete_one({"id": transfer_id})
    await db.bids.delete_many({"transfer_id": transfer_id})
    await db.chat_messages.delete_many({"transfer_id": transfer_id})
    await db.chat_rooms.delete_many({"transfer_id": transfer_id})
    await _log_action(user, "transfer.hard_delete", "transfer", transfer_id, before=target, reason=reason)
    return {"ok": True, "deleted": transfer_id}


@super_router.post("/user/grant-kyc")
async def superadmin_grant_kyc(payload: KycUpdateIn, user: dict = Depends(get_current_user)):
    """Force le KYC d'un user à un tier arbitraire sans dossier."""
    await _require_super_admin(user)
    await db.users.update_one({"id": payload.user_id}, {"$set": {"kyc_tier": payload.tier, "kyc_status": "verified", "kyc_granted_by": user.get("id")}})
    await _log_action(user, "kyc.force_grant", "user", payload.user_id, after={"tier": payload.tier}, reason=payload.reason)
    return {"ok": True}


@super_router.post("/wallet/reset")
async def superadmin_reset_wallet(payload: BalanceAdjustIn, user: dict = Depends(get_current_user)):
    """Force le solde d'un wallet à une valeur absolue (delta = valeur cible)."""
    await _require_super_admin(user)
    wallet = await db.wallets.find_one({"user_id": payload.user_id, "currency": payload.currency})
    if not wallet:
        await db.wallets.insert_one({"id": gen_id(), "user_id": payload.user_id, "balance": payload.delta, "currency": payload.currency, "created_at": iso(now_utc())})
        await _log_action(user, "wallet.reset", "wallet", payload.user_id, after={"balance": payload.delta}, reason=payload.reason)
        return {"ok": True, "new_balance": payload.delta}
    old = float(wallet.get("balance", 0))
    await db.wallets.update_one({"id": wallet["id"]}, {"$set": {"balance": payload.delta, "updated_at": iso(now_utc())}})
    await _log_action(user, "wallet.reset", "wallet", wallet["id"], before={"balance": old}, after={"balance": payload.delta}, reason=payload.reason)
    return {"ok": True, "old_balance": old, "new_balance": payload.delta}


@super_router.get("/system-stats")
async def superadmin_system_stats(user: dict = Depends(get_current_user)):
    """Statistiques système complètes."""
    await _require_super_admin(user)
    collections_stats = {}
    for coll in ["users", "agents", "transfers", "wallets", "wallet_tx", "beneficiaries", "kyc", "disputes", "chat_messages", "admin_audit_log", "float_accounts"]:
        collections_stats[coll] = await db[coll].count_documents({})
    return {"collections": collections_stats, "total_docs": sum(collections_stats.values())}
