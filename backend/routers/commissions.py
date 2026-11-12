"""Endpoints de cotation des frais — L5 refonte.

Le frontend interroge ces routes pour afficher les frais réels issus de
config/commissions.json (aucune valeur codée en dur côté client).
"""
from fastapi import APIRouter, Depends, Query
from typing import Optional

from core.deps import get_current_user
from services import commissions, countries

router = APIRouter(tags=["commissions"])


@router.get("/commissions/quote")
async def commission_quote(
    op_type: str = Query(..., description="transfer|withdraw_momo|withdraw_paypal|withdraw_bank|recharge_card|recharge_momo"),
    amount: float = Query(..., gt=0),
    currency: str = Query("EUR"),
    country: Optional[str] = Query(None),
    user: dict = Depends(get_current_user),
):
    q = commissions.compute_fee(op_type, amount, currency.upper(), country)
    return {
        **q,
        "amount": amount,
        "currency": currency.upper(),
        "country": (country or "").upper() or None,
    }


@router.get("/commissions/transfer-fee-suggestion")
async def transfer_fee_suggestion(
    country: Optional[str] = Query(None),
    user: dict = Depends(get_current_user),
):
    s = commissions.suggested_transfer_fee_pct(country)
    dst = await countries.destination_status(country) if country else None
    return {
        **s,
        "country": (country or "").upper() or None,
        "destination_status": dst.get("status") if dst else None,
    }
