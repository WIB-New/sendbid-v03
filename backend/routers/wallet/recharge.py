"""Wallet operations module."""
import math
from datetime import timedelta
from typing import Optional

from fastapi import Depends, HTTPException

from core.db import db, now_utc, iso
from core.deps import get_current_user, require_transaction_auth, require_verified_user
from core.security import gen_id, sign_qr_payload
from routers.notifications import create_notification
from services.wallets import primary_wallet

from . import router
from .models import P2PTransferIn


@router.post("/recharge-qr")
async def wallet_recharge_qr(body: dict, user: dict = Depends(require_verified_user)):
    """Génère un QR code de dépôt en espèces (signé HMAC, 15 min).
    PIN obligatoire pour confirmer l'intention de dépôt côté client.
    L'agent scannera ce QR depuis PAYBID puis encaissera les fonds en présence.
    """
    try:
        amount = float(body.get("amount", 0))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Montant invalide")
    if not math.isfinite(amount) or amount <= 0:
        raise HTTPException(status_code=400, detail="Montant invalide")
    await require_transaction_auth(user["id"], body.get("pin"), body.get("transaction_token"))
    wallet = await primary_wallet(user["id"])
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
@router.get("/cashin/pending")
async def cashin_pending(user: dict = Depends(get_current_user)):
    """Dépôts préparés par un agent en attente de validation client
    (canal direct — le client n'a pas scanné de QR)."""
    items = await db.cashin_intents.find(
        {"intended_client_id": user["id"], "status": "PENDING"},
        {"_id": 0, "id": 1, "amount": 1, "currency": 1, "agent_id": 1,
         "payment_source": 1, "expires_at": 1, "created_at": 1,
         "status": 1, "reserved": 1},
    ).sort("created_at", -1).to_list(10)
    out = []
    now = iso(now_utc())
    for it in items:
        agent = await db.agents.find_one({"id": it.get("agent_id")}, {"_id": 0})
        if it.get("expires_at") and it["expires_at"] < now:
            # Balayage : libère la réservation si personne n'a jamais repolu.
            if it.get("status") == "PENDING":
                await db.cashin_intents.update_one({"id": it["id"], "status": "PENDING"},
                    {"$set": {"status": "EXPIRED", "expired_at": now}})
                if it.get("reserved") and agent:
                    from routers.agency_wallet import agency_root_id, central_release
                    await central_release(agency_root_id(agent), it["currency"], float(it["amount"]),
                        "Libération réservation (dépôt expiré)", ref_id=it["id"])
            continue
        out.append({**it, "agent_name": (agent or {}).get("full_name"),
                    "agency_name": (agent or {}).get("agency_name")})
    return {"items": out}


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
    """Validation PIN du client → crédit wallet + espèces en caisse agent (atomique).

    Deux entrées :
    - `token` : QR signé scanné chez l'agent (canal nominal)
    - `intent_id` : dépôt préparé par l'agent sur votre ID (canal direct —
      la signature client est exigée pareil)."""
    from core.security import verify_qr_payload
    intent_id = None
    if body.get("intent_id"):
        intent_id = str(body["intent_id"]).strip()
        it0 = await db.cashin_intents.find_one(
            {"id": intent_id, "intended_client_id": user["id"]}, {"_id": 0})
        if not it0:
            raise HTTPException(status_code=404, detail="Opération introuvable")
        exp = it0.get("expires_at")
        if exp and exp < iso(now_utc()):
            raise HTTPException(status_code=410, detail="Opération expirée")
    else:
        decoded = verify_qr_payload((body.get("token") or "").strip())
        if not decoded or decoded.get("type") != "agent_cashin":
            raise HTTPException(status_code=400, detail="QR invalide")
        exp = decoded.get("exp")
        if exp and exp < iso(now_utc()):
            raise HTTPException(status_code=410, detail="QR expiré")
        intent_id = decoded["intent_id"]
    # Contrôle AML avant PIN : plafond journalier de dépôts espèces par palier
    # KYC (paliers pays L4) + cumul des dépôts déjà validés aujourd'hui.
    from services import countries as _countries, fx as _fx
    it0 = await db.cashin_intents.find_one({"id": intent_id}, {"_id": 0})
    if not it0:
        raise HTTPException(status_code=404, detail="Opération introuvable")
    amount_eur = await _fx.convert(float(it0["amount"]), it0["currency"], "EUR")
    cap = _countries.kyc_cap_eur(user.get("country"), int(user.get("kyc_tier") or 0))
    day_eur = amount_eur
    since = iso(now_utc())[:10]
    async for r in db.cashin_intents.aggregate([
        {"$match": {"client_id": user["id"], "status": {"$in": ["VALIDATED", "COMPLETED"]},
                    "validated_at": {"$gte": since}}},
        {"$group": {"_id": "$currency", "t": {"$sum": "$amount"}}},
    ]):
        day_eur += await _fx.convert(float(r["t"] or 0), r["_id"] or it0["currency"], "EUR")
    if cap is not None and day_eur > cap:
        raise HTTPException(status_code=403,
            detail=f"Plafond de dépôts espèces atteint pour votre niveau de vérification ({cap:,.0f} EUR/jour) — complétez votre KYC ou revenez demain.".replace(",", " "))

    await require_transaction_auth(user["id"], body.get("pin"), body.get("transaction_token"))
    # PIN validé → VALIDATED : l'agent est notifié et FINALISE (crédit effectif)
    it = await db.cashin_intents.find_one_and_update(
        {"id": intent_id, "status": "PENDING"},
        {"$set": {"status": "VALIDATED", "client_id": user["id"],
                  "client_name": user.get("full_name"), "client_profile_id": user.get("profile_id"),
                  "validated_at": iso(now_utc())}},
    )
    if not it:
        raise HTTPException(status_code=409, detail="Ce QR a déjà été utilisé ou annulé.")
    agent_user = await db.agents.find_one({"id": it["agent_id"]}, {"_id": 0, "user_id": 1})
    if agent_user and agent_user.get("user_id"):
        await create_notification(agent_user["user_id"], "Encaissement à finaliser",
            f"{user.get('full_name') or 'Un client'} a validé {it['amount']} {it['currency']} — confirmez pour créditer.", "agent")
    # Alerte AML : dépôt espèces unitaire ≥ 1 000 EUR eq. ou cumul journalier ≥ 3 000 EUR eq.
    if amount_eur >= 1000 or day_eur >= 3000:
        await db.compliance_alerts.insert_one({
            "id": gen_id(), "type": "cash_deposit", "status": "open",
            "client_id": user["id"], "client_name": user.get("full_name"),
            "client_profile_id": user.get("profile_id"),
            "amount": it["amount"], "currency": it["currency"],
            "amount_eur": round(amount_eur, 2), "day_total_eur": round(day_eur, 2),
            "agent_id": it["agent_id"], "intent_id": it["id"],
            "reason": ("Dépôt espèces unitaire ≥ 1 000 EUR" if amount_eur >= 1000
                       else "Cumul dépôts espèces ≥ 3 000 EUR/jour"),
            "created_at": iso(now_utc()),
        })
        async for comp in db.users.find({"role": "compliance"}, {"_id": 0, "id": 1}):
            await create_notification(comp["id"], "Alerte AML — dépôt espèces",
                f"{user.get('full_name') or user['id']} : {it['amount']} {it['currency']} "
                f"({amount_eur:.0f} EUR, cumul jour {day_eur:.0f} EUR)", "compliance")
    return {"ok": True, "status": "VALIDATED", "amount": it["amount"], "currency": it["currency"]}
