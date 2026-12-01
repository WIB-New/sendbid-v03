"""Validation téléphone côté serveur — port Python de libphonenumber.

Ne jamais faire confiance au front : tout numéro entrant est revalidé ici
et normalisé en E.164 avant stockage.
"""
import logging
import phonenumbers
from phonenumbers import NumberParseException

logger = logging.getLogger("sendbid.phone")


class PhoneValidationError(ValueError):
    """Erreur de validation téléphone — message en français pour l'API."""


def validate_phone(raw: str, country_iso: str | None = None) -> tuple[str, str]:
    """Valide `raw` et retourne (e164, iso_country).

    - `country_iso` (ISO-2, ex "FR") sert de contexte de parsing pour les
      numéros saisis au format national, et de pays attendu.
    - Si le numéro est au format international (+...), son pays doit
      correspondre à `country_iso` quand celui-ci est fourni.

    Raises:
        PhoneValidationError: message français exploitable en HTTP 400.
    """
    value = (raw or "").strip()
    if not value or not any(c.isdigit() for c in value):
        raise PhoneValidationError("Numéro invalide")

    # Numéros de test (+33000…, +1555…) : structurellement invalides pour
    # libphonenumber — c'est précisément ce qui garantit qu'ils ne peuvent
    # JAMAIS appartenir à un vrai utilisateur. Sans ce bypass, aucun compte
    # de test ne peut être créé (QA multi-appareils impossible). Aucun envoi
    # réel n'est tenté sur ces numéros (voir services/notify.py).
    from services.notify import TEST_PHONE_PREFIXES
    compact = "+" + "".join(ch for ch in value if ch.isdigit())
    if any(compact.startswith(p) for p in TEST_PHONE_PREFIXES):
        return compact, (country_iso or "").upper()[:2] or ""

    region = (country_iso or "").upper()[:2] or None
    try:
        parsed = phonenumbers.parse(value, region)
    except NumberParseException:
        raise PhoneValidationError("Numéro invalide")

    detected = phonenumbers.region_code_for_number(parsed)

    # Numéro international dont le pays détecté ≠ pays sélectionné.
    if region and detected and detected != region:
        raise PhoneValidationError("Le numéro ne correspond pas au pays sélectionné")

    if not phonenumbers.is_valid_number(parsed):
        raise PhoneValidationError(
            "Numéro incorrect pour ce pays" if region else "Numéro invalide"
        )

    e164 = phonenumbers.format_number(parsed, phonenumbers.PhoneNumberFormat.E164)
    iso = detected or region or ""
    return e164, iso


def phone_match_digits(raw: str | None) -> str:
    """Retourne les chiffres du numéro en E.164 (sans '+') pour le matching
    bénéficiaire↔compte. Fallback : digits only si parsing impossible."""
    value = (raw or "").strip()
    if not value:
        return ""
    try:
        parsed = phonenumbers.parse(value, None)
        if phonenumbers.is_valid_number(parsed):
            return phonenumbers.format_number(parsed, phonenumbers.PhoneNumberFormat.E164).lstrip("+")
    except Exception:
        pass
    return "".join(ch for ch in value if ch.isdigit())


def phones_match(a: str | None, b: str | None, min_suffix: int = 8) -> bool:
    """Deux numéros matchent si leurs chiffres normalisés sont égaux ou
    suffixe-identiques (≥ min_suffix) — couvre indicatif présent/absent."""
    da, db_ = phone_match_digits(a), phone_match_digits(b)
    if not da or not db_:
        return False
    if da == db_:
        return True
    shorter, longer = (da, db_) if len(da) <= len(db_) else (db_, da)
    return len(shorter) >= min_suffix and longer.endswith(shorter)
