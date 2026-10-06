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
