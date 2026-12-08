"""Pydantic models for Agent."""
from typing import Optional, List
from pydantic import BaseModel, EmailStr, Field
from fastapi import HTTPException


def effective_agent_type(agent: dict) -> str:
    kind = agent.get("agent_type") or "own"
    # « independent » est l'ancien nom de « own » (agent indépendant) — des
    # comptes créés avant le renommage restent en base ; sans cet alias ils
    # échouent require_agent_operator alors que l'UI leur montre les opérations.
    if kind == "independent":
        kind = "own"
    return "mobile" if kind == "partner" and agent.get("parent_agent_id") else kind


def require_agent_operator(agent: dict) -> None:
    if effective_agent_type(agent) not in {"own", "super_agent", "agency", "guichet", "commerce", "mobile"}:
        raise HTTPException(status_code=403, detail="Ce profil dispose d'un accès de supervision en lecture seule.")
    status = agent.get("status")
    if status == "suspended" or agent.get("suspended"):
        raise HTTPException(status_code=403, detail="Compte agent suspendu — contactez le support.")
    if status == "rejected":
        raise HTTPException(status_code=403, detail="Vérification du compte refusée — contactez le support pour régulariser votre dossier.")
    if status == "pending_verification" or agent.get("kyc_tier") != 3:
        raise HTTPException(status_code=403, detail="La validation de votre compte agent (KYC niveau 3) est requise pour cette opération.")


class AgentSignupIn(BaseModel):
    full_name: str
    email: EmailStr
    phone: str
    city: str
    country: str
    password: str
    # v6 — PAYBID acteurs métiers : personnes morales
    agent_type: str = "own"  # own (agent propre) | partner (partenaire) | super_agent
    parent_agent_id: Optional[str] = None  # pour les sub-agents rattachés à un super-agent
    legal_name: Optional[str] = None
    registration_number: Optional[str] = None  # SIRET/RCS
    float_currency: str = "XOF"


class BidIn(BaseModel):
    transfer_id: str
    bid_fee_percent: float = Field(..., gt=0, allow_inf_nan=False)
    eta_minutes: int = Field(30, gt=0, le=1440)
    pin: Optional[str] = None
    transaction_token: Optional[str] = None


class CompleteIn(BaseModel):
    code: str  # withdrawal_code or qr_token
    amount: float | None = None  # retrait partiel — montant remis si < receive_amount
    pin: str | None = None  # preuve d'identité agent (vérifiée côté serveur)
    transaction_token: str | None = None  # token biométrie valide 5 min

