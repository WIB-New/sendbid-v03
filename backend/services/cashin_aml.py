"""Contrôles AML/KYC partagés du dépôt espèces agent (cashin_intents).

Utilisés par les DEUX chemins de validation client :
- PIN dans l'app (routers/wallet/recharge.py /cashin/confirm)
- Code OTP dicté à l'agent (routers/agent/wallet_qr.py /cashin/{id}/verify-otp)

Les deux chemins doivent appliquer EXACTEMENT les mêmes contrôles — extraits
ici pour éviter toute divergence.
"""
import logging

from fastapi import HTTPException

from core.db import db, now_utc, iso
from core.security import gen_id
from routers.notifications import create_notification

logger = logging.getLogger("sendbid.cashin_aml")


async def cashin_aml_precheck(user: dict, intent: dict) -> tuple[float, float]:
    """Plafond journalier de dépôts espèces selon le palier KYC du pays.

    Retourne (amount_eur, day_total_eur). Lève 403 si le plafond est dépassé."""
    from services import countries as _countries, fx as _fx
    amount_eur = await _fx.convert(float(intent["amount"]), intent["currency"], "EUR")
    cap = _countries.kyc_cap_eur(user.get("country"), int(user.get("kyc_tier") or 0))
    day_eur = amount_eur
    since = iso(now_utc())[:10]
    async for r in db.cashin_intents.aggregate([
        {"$match": {"client_id": user["id"], "status": {"$in": ["VALIDATED", "COMPLETED"]},
                    "validated_at": {"$gte": since}}},
        {"$group": {"_id": "$currency", "t": {"$sum": "$amount"}}},
    ]):
        day_eur += await _fx.convert(float(r["t"] or 0), r["_id"] or intent["currency"], "EUR")
    # Canal QR client (/wallet/recharge-qr → wallet-qr/complete) — écrit dans
    # cash_deposits, pas cashin_intents : il doit compter dans le plafond.
    async for r in db.cash_deposits.aggregate([
        {"$match": {"user_id": user["id"], "status": "COMPLETED",
                    "completed_at": {"$gte": since}}},
        {"$group": {"_id": "$currency", "t": {"$sum": "$amount"}}},
    ]):
        day_eur += await _fx.convert(float(r["t"] or 0), r["_id"] or intent["currency"], "EUR")
    if cap is not None and day_eur > cap:
        raise HTTPException(status_code=403,
            detail=f"Plafond de dépôts espèces atteint pour le niveau de vérification du client ({cap:,.0f} EUR/jour) — KYC à compléter ou revenir demain.".replace(",", " "))
    return amount_eur, day_eur


async def cashin_aml_alert(user: dict, intent: dict, amount_eur: float, day_eur: float):
    """Alerte conformité : dépôt unitaire ≥ 1 000 EUR eq. ou cumul ≥ 3 000 EUR/jour."""
    if amount_eur < 1000 and day_eur < 3000:
        return
    try:
        await db.compliance_alerts.insert_one({
            "id": gen_id(), "type": "cash_deposit", "status": "open",
            "client_id": user["id"], "client_name": user.get("full_name"),
            "client_profile_id": user.get("profile_id"),
            "amount": intent["amount"], "currency": intent["currency"],
            "amount_eur": round(amount_eur, 2), "day_total_eur": round(day_eur, 2),
            "agent_id": intent["agent_id"], "intent_id": intent["id"],
            "reason": ("Dépôt espèces unitaire ≥ 1 000 EUR" if amount_eur >= 1000
                       else "Cumul dépôts espèces ≥ 3 000 EUR/jour"),
            "created_at": iso(now_utc()),
        })
        async for comp in db.users.find({"role": "compliance"}, {"_id": 0, "id": 1}):
            await create_notification(comp["id"], "Alerte AML — dépôt espèces",
                f"{user.get('full_name') or user['id']} : {intent['amount']} {intent['currency']} "
                f"({amount_eur:.0f} EUR, cumul jour {day_eur:.0f} EUR)", "compliance")
    except Exception:
        logger.exception(f"[aml] ALERTE NON ENREGISTRÉE intent={intent['id']} client={user['id']}")
