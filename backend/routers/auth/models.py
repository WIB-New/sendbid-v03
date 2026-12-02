"""Pydantic models for Auth (extracted from auth.py)."""
import re
from typing import Optional
from pydantic import BaseModel, EmailStr, field_validator


class RegisterIn(BaseModel):
    email: EmailStr
    phone: str
    password: str
    full_name: str
    country: Optional[str] = None  # ISO 3166-1 alpha-2 (ex: "FR", "SN")
    city: Optional[str] = None
    accept_terms: Optional[bool] = True  # CGU acceptance
    us_person: Optional[bool] = False  # Déclaration FATCA — « U.S. Person » (citoyen US, résident fiscal US, Green Card)
    referral_code: Optional[str] = None  # Code de parrainage optionnel (SB-XXXXXX)

    @field_validator("phone")
    @classmethod
    def _phone_shape(cls, v: str) -> str:
        v = v.strip()
        # Forme seulement — la validation métier complète (E.164 + pays)
        # est faite dans services/phone.validate_phone.
        if not re.fullmatch(r"\+?[0-9()\s.\-]{5,20}", v):
            raise ValueError("Numéro invalide")
        return v

    @field_validator("country")
    @classmethod
    def _country_shape(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        v = v.strip().upper()
        if not re.fullmatch(r"[A-Z]{2}", v):
            raise ValueError("Code pays ISO invalide")
        return v

class VerifyOtpIn(BaseModel):
    user_id: str
    email_code: str
    phone_code: str

class LoginIn(BaseModel):
    identifier: str
    password: str

class BiometricLoginIn(BaseModel):
    biometric_token: str

class CreatePinIn(BaseModel):
    pin: str

class ForgotPasswordIn(BaseModel):
    email: EmailStr

class ResetPasswordIn(BaseModel):
    token: str
    new_password: str

class ChannelOtpIn(BaseModel):
    code: str

class UpdateMeIn(BaseModel):
    full_name: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    country: Optional[str] = None
    language: Optional[str] = None
    theme: Optional[str] = None  # "light" | "dark" | "system"
    secondary_currency: Optional[str] = None
    notifications_prefs: Optional[dict] = None
    otp: Optional[str] = None  # requis si un champ d'identité est modifié

class PhoneOtpIn(BaseModel):
    phone: str
    channel: Optional[str] = None  # canal OTP préféré : telegram | whatsapp | signal

class EmailChangeIn(BaseModel):
    new_email: EmailStr

class ConfirmEmailChangeIn(BaseModel):
    new_email: Optional[EmailStr] = None
    otp: Optional[str] = None
    token: Optional[str] = None


class ChangeVerificationContactIn(BaseModel):
    contact_type: str
    value: str
    channel: Optional[str] = None  # canal OTP préféré pour l'envoi du code téléphone


class ChangePinIn(BaseModel):
    current_pin: Optional[str] = None
    new_pin: str
    transaction_token: Optional[str] = None

class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str

class VerifyPinIn(BaseModel):
    pin: Optional[str] = None
    transaction_token: Optional[str] = None


class BiometricVerifyIn(BaseModel):
    biometric_token: str
