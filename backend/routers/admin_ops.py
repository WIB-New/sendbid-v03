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
import csv
import io
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from core.db import db, now_utc, iso
from core.deps import get_current_user
from core.security import gen_id, hash_password
from routers.notifications import create_notification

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
    currency: Optional[str] = None  # si absent : devise du wallet existant, sinon EUR
    reason: str


class TransferStatusOverrideIn(BaseModel):
    transfer_id: str
    new_status: str
    reason: str


class TransferCancelRefundIn(BaseModel):
    transfer_id: str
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


class VerificationUpdateIn(BaseModel):
    user_id: str
    email_verified: Optional[bool] = None
    phone_verified: Optional[bool] = None
    reason: Optional[str] = None


class BeneficiaryDeleteIn(BaseModel):
    user_id: str
    beneficiary_id: str
    reason: Optional[str] = None


class CredentialResetIn(BaseModel):
    user_id: str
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
    try:
        msg = ("Votre vérification d'identité a été approuvée (niveau T%d)." % payload.tier) if payload.status == "verified" \
            else ("Votre vérification d'identité a été refusée. Motif : %s" % (payload.reason or "documents non conformes")) if payload.status == "rejected" \
            else "Votre vérification d'identité est en cours de traitement."
        await create_notification(payload.user_id, "Vérification d'identité (KYC)", msg, type_="kyc")
    except Exception:
        pass
    return {"ok": True, "tier": payload.tier, "status": payload.status}


@router.post("/users/reset-pin")
async def admin_reset_pin(payload: CredentialResetIn, user: dict = Depends(get_current_user)):
    """Réinitialise le code PIN d'un utilisateur (support).

    Le PIN est simplement effacé — l'utilisateur devra en recréer un à sa
    prochaine action sensible (clients : écran de création forcé au login ;
    agents : bouton « Créer mon code PIN » dans PinGate). L'admin ne voit
    jamais ni ne choisit le PIN, ce qui évite la transmission d'un secret.
    """
    await _require_admin(user)
    target = await db.users.find_one({"id": payload.user_id}, {"_id": 0, "pin_hash": 1, "email": 1})
    if not target:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")
    await db.users.update_one(
        {"id": payload.user_id},
        {"$set": {"pin_hash": None, "pin_attempts": 0, "pin_locked_until": None}},
    )
    await _log_action(user, "user.reset_pin", "user", payload.user_id, before={"had_pin": bool(target.get("pin_hash"))}, after={"pin_hash": None}, reason=payload.reason)
    try:
        await create_notification(payload.user_id, "Code PIN réinitialisé",
                                  "Votre code PIN a été réinitialisé par l'équipe SENDBID. Vous devrez en créer un nouveau à votre prochaine action sensible.",
                                  type_="security")
    except Exception:
        pass
    return {"ok": True, "pin_cleared": True}


@router.post("/users/reset-password")
async def admin_reset_password(payload: CredentialResetIn, user: dict = Depends(get_current_user)):
    """Réinitialise le mot de passe d'un utilisateur (support).

    Génère un mot de passe temporaire aléatoire, retourné UNE SEULE FOIS à
    l'admin qui le communique à l'utilisateur. Les sessions actives de
    l'utilisateur sont révoquées (il devra se reconnecter).
    """
    await _require_admin(user)
    target = await db.users.find_one({"id": payload.user_id}, {"_id": 0, "email": 1, "full_name": 1})
    if not target:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")
    import secrets, string
    temp = "".join(secrets.choice(string.ascii_letters + string.digits) for _ in range(10)) + "@1"
    await db.users.update_one(
        {"id": payload.user_id},
        {"$set": {"password_hash": hash_password(temp)}},
    )
    # Révoque les sessions actives pour forcer une reconnexion avec le temporaire
    await db.sessions.delete_many({"user_id": payload.user_id})
    await _log_action(user, "user.reset_password", "user", payload.user_id, after={"password_reset": True}, reason=payload.reason)

    # Le mot de passe temporaire part par EMAIL au client — jamais montré
    # en clair à l'admin (le secret ne transite que vers le destinataire).
    email_sent = False
    try:
        from services.notify import send_email
        name = target.get("full_name") or "Client"
        email_sent = await send_email(
            target["email"],
            "SENDBID — Mot de passe temporaire",
            f"""
            <p>Bonjour {name},</p>
            <p>Votre mot de passe a été réinitialisé par l'équipe SENDBID.</p>
            <p>Mot de passe temporaire : <strong style="font-size:18px;letter-spacing:1px">{temp}</strong></p>
            <p>Connectez-vous et changez-le immédiatement depuis votre profil.</p>
            <p style="color:#888;font-size:12px">Si vous n'avez pas demandé cette réinitialisation, contactez le support.</p>
            """,
        )
    except Exception:
        pass
    try:
        await create_notification(payload.user_id, "Mot de passe réinitialisé",
                                  "Votre mot de passe a été réinitialisé par l'équipe SENDBID. Un mot de passe temporaire vous a été envoyé par email — changez-le à votre prochaine connexion.",
                                  type_="security")
    except Exception:
        pass
    return {"ok": True, "email_sent": email_sent, "temporary_password": temp if not email_sent else None}


@router.post("/wallet/adjust")
async def admin_wallet_adjust(payload: BalanceAdjustIn, user: dict = Depends(get_current_user)):
    """Ajuste manuellement le solde d'un wallet (avec raison journalisée).
    Si aucune devise n'est fournie, on utilise celle du wallet existant du client ;
    s'il n'a pas encore de wallet, on tombe en EUR."""
    await _require_admin(user)
    currency = payload.currency
    if not currency:
        from services.wallets import primary_wallet
        existing = await primary_wallet(payload.user_id, {"_id": 0, "currency": 1})
        currency = existing.get("currency") if existing else "EUR"
    wallet = await db.wallets.find_one({"user_id": payload.user_id, "currency": currency})
    if not wallet:
        # Créer si absent — principal seulement s'il n'y a aucun autre wallet
        has_any = bool(await db.wallets.find_one({"user_id": payload.user_id}, {"_id": 0, "id": 1}))
        await db.wallets.insert_one({"id": gen_id(), "user_id": payload.user_id, "balance": 0,
                                     "currency": currency, "is_primary": not has_any,
                                     "created_at": iso(now_utc())})
        wallet = await db.wallets.find_one({"user_id": payload.user_id, "currency": currency})
    old_balance = float(wallet.get("balance", 0))
    new_balance = round(old_balance + payload.delta, 2)
    await db.wallets.update_one({"id": wallet["id"]}, {"$set": {"balance": new_balance, "updated_at": iso(now_utc())}})
    await db.wallet_tx.insert_one({
        "id": gen_id(), "user_id": payload.user_id, "type": "admin_adjustment",
        "amount": payload.delta, "currency": currency,
        "counterparty": f"Admin ({user.get('email')})",
        "note": payload.reason, "status": "completed",
        "created_at": iso(now_utc()),
    })
    # Notification claire au client — zéro opération silencieuse, même admin.
    direction = "crédité" if payload.delta >= 0 else "débité"
    body = f"Votre compte a été {direction} de {abs(payload.delta):,.2f} {currency} par l'équipe SENDBID."
    if payload.reason:
        body += f" Motif : {payload.reason}."
    try:
        await create_notification(payload.user_id, "Ajustement de votre compte", body, type_="wallet")
    except Exception:
        pass
    await _log_action(user, "wallet.adjust", "wallet", wallet["id"], before={"balance": old_balance}, after={"balance": new_balance}, reason=payload.reason)
    return {"ok": True, "old_balance": old_balance, "new_balance": new_balance, "currency": currency}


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
    try:
        if "suspended" in updates:
            body = ("Votre compte a été suspendu par l'équipe SENDBID. Contactez le support si vous pensez qu'il s'agit d'une erreur."
                    if updates["suspended"] else "Votre compte a été réactivé par l'équipe SENDBID. Bon retour !")
            await create_notification(payload.user_id, "Statut de votre compte", body, type_="security")
    except Exception:
        pass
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


@router.post("/transfer/cancel-refund")
async def admin_transfer_cancel_refund(payload: TransferCancelRefundIn, user: dict = Depends(get_current_user)):
    """Annule un transfert et rembourse l'expéditeur sur son wallet.
    Refusé si déjà retiré par le bénéficiaire (COMPLETED/pickup confirmé)."""
    await _require_admin(user)
    tr = await db.transfers.find_one({"id": payload.transfer_id}, {"_id": 0})
    if not tr:
        raise HTTPException(status_code=404, detail="Transfert introuvable")
    if tr.get("status") in ("COMPLETED", "CANCELLED_USER", "CANCELLED_ADMIN", "EXPIRED"):
        raise HTTPException(status_code=400, detail="Ce transfert est déjà finalisé.")
    if tr.get("picked_up_at") or tr.get("pickup_confirmed"):
        raise HTTPException(status_code=400, detail="Le bénéficiaire a déjà retiré les fonds — annulation impossible")

    # Le client a été débité de total_amount = send + frais — le remboursement
    # doit restituer le TOTAL, pas seulement send_amount.
    amount = round(float(tr.get("send_amount") or 0) + float(tr.get("fee_amount") or 0), 2)
    user_id = tr.get("user_id")
    # Transfert payé par CARTE : pas de crédit wallet — le remboursement
    # doit revenir sur la carte (Stripe refund manuel) sinon double-spend
    # possible via chargeback. On marque refund_pending pour la file support.
    paid_by_card = bool(tr.get("paid_by_card"))
    if amount > 0 and user_id and not paid_by_card:
        # Remboursement sur le wallet de la devise du transfert (pas le
        # premier wallet trouvé — sinon un user multi-devises recrédite
        # une caisse d'une autre devise).
        from services.wallets import wallet_for
        _w = await wallet_for(user_id, tr.get("send_currency"))
        await db.wallets.update_one(
            {"id": (_w or {}).get("id")},
            {"$inc": {"balance": amount}, "$set": {"updated_at": iso(now_utc())}},
        )
        await db.wallet_tx.insert_one({
            "id": gen_id(), "user_id": user_id, "type": "refund",
            "amount": amount, "currency": tr.get("send_currency") or "EUR",
            "status": "completed", "source": "admin_cancel_refund",
            "transfer_id": tr["id"],
            "note": f"Remboursement transfert {tr.get('reference') or tr['id'][:8]} — annulé par admin",
            "created_at": iso(now_utc()),
        })
    if paid_by_card and user_id:
        await db.refund_requests.insert_one({
            "id": gen_id(), "transfer_id": tr["id"], "user_id": user_id,
            "amount": amount, "currency": tr.get("send_currency") or "EUR",
            "method": "card", "status": "open",
            "reason": f"Annulé par admin ({payload.reason}) — Stripe refund à traiter, pas de crédit wallet (chargeback).",
            "created_at": iso(now_utc()),
        })
    await db.transfers.update_one({"id": tr["id"]}, {"$set": {
        "status": "CANCELLED_ADMIN", "admin_override_at": iso(now_utc()),
        "admin_override_reason": payload.reason,
        "refunded": not paid_by_card,
        "refunded_at": None if paid_by_card else iso(now_utc()),
        **({"refund_pending": True, "refund_via": "card_support"} if paid_by_card else {}),
    }})
    # Nettoie l'enchère en cours si elle existait
    await db.bids.delete_many({"transfer_id": tr["id"]})
    # Clôturer le ticket de règlement ops — sinon un opérateur verserait le
    # payout d'un transfert déjà annulé/remboursé (double sortie de fonds).
    await db.payout_requests.update_many(
        {"transfer_id": tr["id"], "status": "PENDING"},
        {"$set": {"status": "CANCELLED", "cancelled_at": iso(now_utc()),
                  "note": "Transfert annulé par admin"}})
    await _log_action(user, "transfer.cancel_refund", "transfer", tr["id"],
                      before={"status": tr.get("status")}, after={"status": "CANCELLED_ADMIN", "refunded": 0 if paid_by_card else amount, "refund_via": "card_support" if paid_by_card else "wallet"},
                      reason=payload.reason)
    try:
        await create_notification(
            user_id, "Transfert annulé",
            f"Votre transfert de {amount:.0f} {tr.get('send_currency') or 'EUR'} a été annulé"
            + (" et remboursé sur votre wallet." if not paid_by_card
               else ". Le remboursement vers votre carte est traité par notre support."))
    except Exception:
        pass
    return {"ok": True, "status": "CANCELLED_ADMIN",
            "refunded": 0 if paid_by_card else amount,
            "refund_via": "card_support" if paid_by_card else "wallet",
            "paid_by_card": paid_by_card}


@router.post("/beneficiary/delete")
async def admin_beneficiary_delete(payload: BeneficiaryDeleteIn, user: dict = Depends(get_current_user)):
    """Supprime un bénéficiaire lié à un user."""
    await _require_admin(user)
    r = await db.beneficiaries.delete_one({"id": payload.beneficiary_id, "user_id": payload.user_id})
    if r.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Bénéficiaire introuvable")
    await _log_action(user, "beneficiary.delete", "beneficiary", payload.beneficiary_id, reason=payload.reason)
    return {"ok": True}


@router.post("/verification/update")
async def admin_verification_update(payload: VerificationUpdateIn, user: dict = Depends(get_current_user)):
    """Permet à l'admin de marquer l'email et/ou le téléphone d'un client comme vérifiés."""
    await _require_admin(user)
    before = await db.users.find_one({"id": payload.user_id}, {"_id": 0, "email_verified": 1, "phone_verified": 1})
    if not before:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")
    updates: dict = {}
    if payload.email_verified is not None:
        updates["email_verified"] = payload.email_verified
    if payload.phone_verified is not None:
        updates["phone_verified"] = payload.phone_verified
    if not updates:
        return {"ok": True, "unchanged": True, "email_verified": before.get("email_verified"), "phone_verified": before.get("phone_verified")}
    await db.users.update_one({"id": payload.user_id}, {"$set": updates})
    try:
        parts = [k.replace("_verified", "").capitalize() for k, v in updates.items() if v]
        if parts:
            await create_notification(payload.user_id, "Vérification de votre compte",
                                      f"Votre {' et '.join(parts)} {'a été marqué' if len(parts) == 1 else 'ont été marqués'} comme vérifié par l'équipe SENDBID.",
                                      type_="security")
    except Exception:
        pass
    await _log_action(
        user, "verification.update", "user", payload.user_id,
        before={"email_verified": before.get("email_verified"), "phone_verified": before.get("phone_verified")},
        after=updates,
        reason=payload.reason or "admin manual verification",
    )
    return {
        "ok": True,
        "email_verified": updates.get("email_verified", before.get("email_verified")),
        "phone_verified": updates.get("phone_verified", before.get("phone_verified")),
    }


@router.get("/audit-log")
async def admin_audit_log(user: dict = Depends(get_current_user), limit: int = 100):
    """Retourne l'historique des actions admin."""
    await _require_admin(user)
    items = await db.admin_audit_log.find({}, {"_id": 0}).sort("created_at", -1).limit(limit).to_list(limit)
    return {"items": items, "count": len(items)}


# =====================================================================
# CSV EXPORT (comptabilité)
# =====================================================================

@router.get("/export/transfers.csv")
async def export_transfers_csv(
    user: dict = Depends(get_current_user),
    status: Optional[str] = Query(None, description="Filtre statut (COMPLETED, BIDDING, EXPIRED, ...)"),
    destination_country: Optional[str] = Query(None, description="Code pays ISO destination (SN, CI, ...)"),
    date_from: Optional[str] = Query(None, description="Date ISO min (ex 2026-01-01)"),
    date_to: Optional[str] = Query(None, description="Date ISO max (ex 2026-12-31)"),
    min_amount: Optional[float] = Query(None, description="Montant EUR min"),
    max_amount: Optional[float] = Query(None, description="Montant EUR max"),
    delivery_mode: Optional[str] = Query(None, description="cash | bank | momo"),
    agent_id: Optional[str] = Query(None, description="Filtrer par agent payeur"),
    limit: int = Query(5000, ge=1, le=50000, description="Nombre maximum de lignes"),
):
    """Export CSV filtré des transferts pour la comptabilité.

    Colonnes : id, date, expéditeur, bénéficiaire, pays, ville, mode, montant envoyé,
    devise dest., montant reçu, taux FX, frais %, frais €, commission agent,
    part société, statut, agent, agent_profile_id, code retrait, complété_le.
    Rôles autorisés : admin + super_admin.
    """
    await _require_admin(user)

    q: dict = {}
    if status: q["status"] = status
    if destination_country: q["destination_country"] = destination_country.upper()
    if delivery_mode: q["delivery_mode"] = delivery_mode.lower()
    if agent_id: q["agent_id"] = agent_id
    if date_from or date_to:
        q["created_at"] = {}
        if date_from: q["created_at"]["$gte"] = date_from
        if date_to: q["created_at"]["$lte"] = (date_to + "T23:59:59Z") if len(date_to) == 10 else date_to
    if min_amount is not None or max_amount is not None:
        q["send_amount"] = {}
        if min_amount is not None: q["send_amount"]["$gte"] = min_amount
        if max_amount is not None: q["send_amount"]["$lte"] = max_amount

    cursor = db.transfers.find(q, {"_id": 0}).sort("created_at", -1).limit(limit)
    transfers = await cursor.to_list(limit)

    # Journal d'audit
    filters_summary = {k: v for k, v in {
        "status": status, "destination_country": destination_country,
        "date_from": date_from, "date_to": date_to,
        "min_amount": min_amount, "max_amount": max_amount,
        "delivery_mode": delivery_mode, "agent_id": agent_id, "limit": limit,
    }.items() if v is not None}
    await _log_action(user, "export.transfers_csv", "transfers", f"count={len(transfers)}",
                      after={"filters": filters_summary, "row_count": len(transfers)},
                      reason=f"Export CSV comptabilité ({len(transfers)} lignes)")

    # Génération CSV en mémoire
    buf = io.StringIO()
    buf.write("\ufeff")  # BOM pour compatibilité Excel/UTF-8
    writer = csv.writer(buf, delimiter=";", quotechar='"', quoting=csv.QUOTE_MINIMAL)
    writer.writerow([
        "ID", "Date création", "Date completion",
        "Expéditeur ID", "Bénéficiaire nom", "Bénéficiaire téléphone",
        "Pays destination", "Ville destination",
        "Mode remise", "Montant envoyé (EUR)", "Devise destination", "Montant reçu",
        "Taux FX", "Frais %", "Frais montant (EUR)", "Total facturé (EUR)",
        "Commission agent (EUR)", "Part société (EUR)",
        "Statut", "Agent nom", "Agent profile ID", "Agent niveau",
        "Code retrait",
        "Motif", "Source des fonds",
    ])
    for t in transfers:
        b = t.get("beneficiary") or {}
        snap = t.get("agent_snapshot") or {}
        sb = t.get("selected_bid") or {}
        comm = sb.get("commission") or {}
        _ca = t.get("created_at")
        _co = t.get("completed_at")
        if isinstance(_ca, datetime):
            _ca = iso(_ca)
        if isinstance(_co, datetime):
            _co = iso(_co)
        writer.writerow([
            t.get("id", ""),
            (_ca or "")[:19],
            (_co or "")[:19],
            t.get("user_id", ""),
            b.get("full_name", ""),
            b.get("phone", ""),
            t.get("destination_country", ""),
            b.get("city", "") or t.get("destination_city", ""),
            (t.get("delivery_mode") or "").upper(),
            f"{float(t.get('send_amount') or 0):.2f}",
            t.get("destination_currency", ""),
            f"{float(t.get('receive_amount') or 0):.2f}",
            f"{float(t.get('fx_rate') or 0):.4f}",
            f"{float(t.get('fee_percent') or 0):.2f}",
            f"{float(t.get('fee_amount') or 0):.2f}",
            f"{float(t.get('total_amount') or 0):.2f}",
            f"{float(comm.get('agent_net') or 0):.2f}",
            f"{float(comm.get('company_share') or 0):.2f}",
            t.get("status", ""),
            snap.get("full_name", ""),
            snap.get("profile_id", ""),
            snap.get("agent_level", ""),
            t.get("withdrawal_code", "") or "",
            t.get("purpose", ""),
            t.get("source_of_funds", ""),
        ])

    buf.seek(0)
    filename = f"transferts_{now_utc().strftime('%Y%m%d_%H%M%S')}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Row-Count": str(len(transfers)),
        },
    )


@router.get("/export/users.csv")
async def export_users_csv(
    user: dict = Depends(get_current_user),
    role: Optional[str] = Query(None),
    kyc_status: Optional[str] = Query(None),
    country: Optional[str] = Query(None),
    limit: int = Query(5000, ge=1, le=50000),
):
    """Export CSV des utilisateurs (admin/superadmin uniquement)."""
    await _require_admin(user)
    q: dict = {}
    if role: q["role"] = role
    if kyc_status: q["kyc_status"] = kyc_status
    if country: q["country"] = country.upper()

    users = await db.users.find(q, {"_id": 0, "password_hash": 0, "pin_hash": 0, "biometric_token": 0}).sort("created_at", -1).limit(limit).to_list(limit)

    # Enrichir avec le solde EUR
    user_ids = [u.get("id") for u in users if u.get("id")]
    wallets_map = {}
    if user_ids:
        async for w in db.wallets.find({"user_id": {"$in": user_ids}, "currency": "EUR"}, {"_id": 0, "user_id": 1, "balance": 1}):
            wallets_map[w["user_id"]] = w.get("balance", 0)

    await _log_action(user, "export.users_csv", "users", f"count={len(users)}",
                      after={"row_count": len(users)},
                      reason=f"Export CSV users ({len(users)} lignes)")

    buf = io.StringIO()
    buf.write("\ufeff")
    writer = csv.writer(buf, delimiter=";", quotechar='"', quoting=csv.QUOTE_MINIMAL)
    writer.writerow([
        "ID", "Profile ID", "Nom complet", "Email", "Téléphone",
        "Rôle", "Pays", "Ville", "KYC tier", "KYC statut",
        "Email vérifié", "Téléphone vérifié", "Fidélité",
        "Solde EUR", "Date création",
    ])
    for u in users:
        _ca = u.get("created_at")
        if isinstance(_ca, datetime):
            _ca_str = iso(_ca)
        else:
            _ca_str = _ca or ""
        writer.writerow([
            u.get("id", ""), u.get("profile_id", ""),
            u.get("full_name", ""), u.get("email", ""), u.get("phone", ""),
            u.get("role", "user"), u.get("country", ""), u.get("city", ""),
            u.get("kyc_tier", 0), u.get("kyc_status", ""),
            "Oui" if u.get("email_verified") else "Non",
            "Oui" if u.get("phone_verified") else "Non",
            u.get("loyalty_level", ""),
            f"{float(wallets_map.get(u.get('id'), 0) or 0):.2f}",
            _ca_str[:19],
        ])
    buf.seek(0)
    filename = f"users_{now_utc().strftime('%Y%m%d_%H%M%S')}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"', "X-Row-Count": str(len(users))},
    )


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
        has_any = bool(await db.wallets.find_one({"user_id": payload.user_id}, {"_id": 0, "id": 1}))
        await db.wallets.insert_one({"id": gen_id(), "user_id": payload.user_id, "balance": payload.delta,
                                     "currency": payload.currency, "is_primary": not has_any,
                                     "created_at": iso(now_utc())})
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


# ─────────────────────────────────────────────────────────────────────────────
# Tickets support — les messages "Nous contacter" + chat live arrivent ici.
# Sans ces routes les demandes clients étaient écrites mais jamais visibles.
# ─────────────────────────────────────────────────────────────────────────────
@router.get("/support/tickets")
async def admin_support_tickets(status: str = "", limit: int = 100, user: dict = Depends(get_current_user)):
    await _require_admin(user)
    q = {"status": status} if status else {}
    items = await db.support_tickets.find(q, {"_id": 0}).sort("created_at", -1).to_list(min(limit, 300))
    uids = {t.get("user_id") for t in items if t.get("user_id")}
    us = await db.users.find({"id": {"$in": list(uids)}}, {"_id": 0, "id": 1, "full_name": 1, "email": 1, "profile_id": 1}).to_list(len(uids) or 1)
    umap = {u["id"]: u for u in us}
    for t in items:
        u = umap.get(t.get("user_id"), {})
        t["user_name"] = u.get("full_name", "—")
        t["user_email"] = u.get("email", "")
        t["user_tag"] = u.get("profile_id", "")
    return {"items": items, "open": await db.support_tickets.count_documents({"status": "open"})}


@router.post("/support/tickets/{ticket_id}/status")
async def admin_support_ticket_status(ticket_id: str, body: dict, user: dict = Depends(get_current_user)):
    await _require_admin(user)
    new_status = body.get("status", "resolved")
    if new_status not in {"open", "resolved", "closed"}:
        raise HTTPException(400, "Statut invalide")
    r = await db.support_tickets.update_one(
        {"id": ticket_id},
        {"$set": {"status": new_status, "handled_by": user["id"], "handled_at": iso(now_utc())}},
    )
    if not r.matched_count:
        raise HTTPException(404, "Ticket introuvable")
    t = await db.support_tickets.find_one({"id": ticket_id})
    if t and t.get("user_id"):
        from routers.notifications import create_notification
        await create_notification(t["user_id"], "Ticket support", f"Votre demande est passée en statut « {new_status} ».")
    return {"ok": True, "status": new_status}
