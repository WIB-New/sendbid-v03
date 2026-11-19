"""Pydantic models for the Transfers package."""
from typing import Optional
from pydantic import BaseModel, Field


class TransferDraftIn(BaseModel):
    destination_country: str
    destination_currency: str
    send_currency: Optional[str] = None  # Devise du wallet expéditeur (ex. EUR, XAF)
    # Plafonds volontairement larges : le contrôle réel des limites passe par
    # les seuils KYC (require_kyc_for_amount) — un cap fixe à 1 M bloquait les
    # transferts légitimes en devises à gros chiffres (XAF, XOF, NGN…).
    send_amount: float = Field(gt=0, le=1_000_000_000)
    receive_amount: float = Field(gt=0, le=1_000_000_000)
    fx_rate: float = Field(gt=0, le=100_000)
    fee_percent: float = Field(ge=0, le=10)
    delivery_mode: str
    beneficiary: dict
    delivery_details: Optional[dict] = None
    purpose: str
    source_of_funds: str
    vip_delivery: bool = False
    vip_express: bool = False
    vip_fee_amount: float = 0.0  # Frais VIP séparés (max 1% min 15€ ou 1,5% min 20€)


class ConfirmTransferIn(BaseModel):
    draft_id: str
    pin: Optional[str] = None
    transaction_token: Optional[str] = None


class BidIn(BaseModel):
    transfer_id: str
    bid_id: str


class ValidateCodeIn(BaseModel):
    code: str


class ExtendPickupIn(BaseModel):
    days: int


class RelaunchIn(BaseModel):
    fee_percent: float  # nouveau pourcentage de frais pour attirer les agents
