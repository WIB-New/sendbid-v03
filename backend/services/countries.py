"""Registre des pays — L4 refonte (Avenant §8-9).

Statuts : active | study | blocked. Un pays bloqué ou en étude refuse toute
nouvelle opération ; un pays absent du registre retombe sur le comportement
hérité du corridor (`corridors.active`) marqué `review_required`.

La Russie et la Chine sont bloquées dans config/countries.json jusqu'à avis
juridique écrit — aucun contournement côté code.
"""
import json
import logging
import os
from typing import Optional

from fastapi import HTTPException

from core.db import db

logger = logging.getLogger("sendbid.countries")

_CONFIG_PATH = os.path.join(os.path.dirname(__file__), "..", "config", "countries.json")
_cache: Optional[dict] = None


def _registry() -> dict:
    global _cache
    if _cache is None:
        with open(_CONFIG_PATH, encoding="utf-8") as f:
            _cache = json.load(f)
    return _cache


def reload() -> None:
    """Force le rechargement du registre (tests / modif admin)."""
    global _cache
    _cache = None


def country_entry(code: Optional[str]) -> Optional[dict]:
    if not code:
        return None
    code = code.upper()
    for c in _registry().get("countries", []):
        if c["code"] == code:
            return c
    return None


def is_sanctioned(code: Optional[str]) -> bool:
    """Vrai si le pays est explicitement bloqué (sanctions/interdiction)."""
    e = country_entry(code)
    return bool(e and e.get("status") == "blocked")


async def destination_status(code: str) -> dict:
    """Statut effectif d'une destination : registre > corridor DB > inconnu."""
    e = country_entry(code)
    if e:
        return e
    c = await db.corridors.find_one(
        {"country_code": code.upper()}, {"_id": 0, "active": 1, "country_name": 1, "currency": 1}
    )
    if c:
        # Pays opéré mais pas encore classé dans le registre — à revoir.
        return {
            "code": code.upper(),
            "name": c.get("country_name") or code.upper(),
            "currency": c.get("currency"),
            "status": "active" if c.get("active") else "study",
            "review_required": True,
        }
    return {"code": code.upper(), "name": code.upper(), "status": "blocked", "review_required": True}


async def assert_destination_allowed(code: str) -> dict:
    """Refuse 403 si la destination n'est pas opérable. Retourne l'entrée."""
    st = await destination_status(code)
    status = st.get("status")
    if status == "blocked":
        detail = "Cette destination n'est pas disponible pour le moment."
        if st.get("legal_review"):
            detail = "Destination non disponible (restrictions réglementaires)."
        raise HTTPException(status_code=403, detail=detail)
    if status == "study":
        raise HTTPException(
            status_code=403,
            detail="Cette destination est en cours d'ouverture. Réessayez plus tard.",
        )
    return st


def kyc_tier_caps(code: Optional[str]) -> dict:
    """Plafonds EUR par palier pour un pays (défauts globaux sinon)."""
    e = country_entry(code)
    defaults = _registry().get("defaults", {}).get("kyc_tiers", {})
    tiers = dict(defaults)
    if e and e.get("kyc_tiers"):
        tiers.update(e["kyc_tiers"])
    return tiers


def kyc_cap_eur(code: Optional[str], tier: int) -> Optional[float]:
    """Plafond EUR du palier pour un pays — None = illimité."""
    cap = kyc_tier_caps(code).get(str(tier))
    return None if cap is None else float(cap)


async def list_countries() -> list:
    """Registre + corridors DB non classés — pour le panel conformité."""
    reg = _registry().get("countries", [])
    known = {c["code"] for c in reg}
    extra = await db.corridors.find(
        {"country_code": {"$nin": list(known)}},
        {"_id": 0, "country_code": 1, "country_name": 1, "currency": 1, "active": 1},
    ).to_list(200)
    out = list(reg)
    for c in extra:
        out.append({
            "code": c["country_code"], "name": c.get("country_name") or c["country_code"],
            "currency": c.get("currency"),
            "status": "active" if c.get("active") else "study",
            "review_required": True,
        })
    return out


# ---------------------------------------------------------------------------
# Noms lisibles des pays — règle produit : jamais d'ISO dans les textes
# visibles par les utilisateurs ("Transfert vers Cameroun", pas "vers CM").
# ---------------------------------------------------------------------------

# Secours statique pour les pays hors registre (mêmes corridors que l'app).
_FALLBACK_NAMES = {
    "MA": "Maroc", "DZ": "Algérie", "TN": "Tunisie", "LY": "Libye", "GM": "Gambie",
    "SN": "Sénégal", "MR": "Mauritanie", "ML": "Mali", "GN": "Guinée", "CI": "Côte d'Ivoire",
    "BF": "Burkina Faso", "NE": "Niger", "TG": "Togo", "BJ": "Bénin", "MU": "Maurice",
    "LR": "Libéria", "SL": "Sierra Leone", "GH": "Ghana", "NG": "Nigeria", "TD": "Tchad",
    "CF": "Centrafrique", "CM": "Cameroun", "CV": "Cap-Vert", "ST": "São Tomé-et-Principe",
    "GQ": "Guinée équatoriale", "GA": "Gabon", "CG": "Congo", "CD": "RD Congo", "AO": "Angola",
    "GW": "Guinée-Bissau", "SC": "Seychelles", "SD": "Soudan", "RW": "Rwanda", "ET": "Éthiopie",
    "SO": "Somalie", "DJ": "Djibouti", "KE": "Kenya", "TZ": "Tanzanie", "UG": "Ouganda",
    "BI": "Burundi", "MZ": "Mozambique", "ZM": "Zambie", "MG": "Madagascar", "RE": "La Réunion",
    "ZW": "Zimbabwe", "NA": "Namibie", "MW": "Malawi", "LS": "Lesotho", "BW": "Botswana",
    "SZ": "Eswatini", "ZA": "Afrique du Sud", "EG": "Égypte",
    "FR": "France", "ES": "Espagne", "IT": "Italie", "GB": "Royaume-Uni", "DE": "Allemagne",
    "NL": "Pays-Bas", "BE": "Belgique", "PT": "Portugal", "CH": "Suisse", "AT": "Autriche",
    "DK": "Danemark", "SE": "Suède", "NO": "Norvège", "PL": "Pologne", "GR": "Grèce",
    "IE": "Irlande", "FI": "Finlande", "LU": "Luxembourg", "MT": "Malte", "CY": "Chypre",
    "CZ": "Tchéquie", "SK": "Slovaquie", "HU": "Hongrie", "RO": "Roumanie", "BG": "Bulgarie",
    "HR": "Croatie", "SI": "Slovénie", "EE": "Estonie", "LV": "Lettonie", "LT": "Lituanie",
    "IS": "Islande",
    "US": "États-Unis", "CA": "Canada", "MX": "Mexique",
    "AR": "Argentine", "BR": "Brésil", "CL": "Chili", "CO": "Colombie", "VE": "Venezuela",
    "PE": "Pérou", "EC": "Équateur", "PY": "Paraguay", "UY": "Uruguay", "BO": "Bolivie",
    "CN": "Chine", "IN": "Inde", "JP": "Japon", "KR": "Corée du Sud", "ID": "Indonésie",
    "PH": "Philippines", "TH": "Thaïlande", "VN": "Viêt Nam", "MY": "Malaisie", "SG": "Singapour",
    "PK": "Pakistan", "BD": "Bangladesh", "LK": "Sri Lanka", "MM": "Birmanie", "IR": "Iran",
    "TR": "Turquie",
    "SA": "Arabie saoudite", "AE": "Émirats arabes unis", "IL": "Israël", "LB": "Liban",
    "JO": "Jordanie", "SY": "Syrie", "IQ": "Irak", "KW": "Koweït", "OM": "Oman",
    "PS": "Palestine", "BH": "Bahreïn", "QA": "Qatar", "YE": "Yémen",
    "AU": "Australie", "NZ": "Nouvelle-Zélande",
}


def country_label(code: Optional[str]) -> str:
    """Nom lisible du pays pour les textes utilisateurs.

    Registre d'abord (source admin), puis table statique des corridors.
    Ultime recours : le code lui-même (ne devrait jamais arriver).
    """
    if not code:
        return ""
    code = str(code).strip().upper()
    if not code:
        return ""
    entry = country_entry(code)
    if entry and entry.get("name"):
        return entry["name"]
    return _FALLBACK_NAMES.get(code, code)
