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
