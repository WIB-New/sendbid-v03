"""Paramètres plateforme — limites personnalisables depuis le dashboard admin.

Persistés dans la collection `platform_settings` (doc id="platform").
Cache en mémoire rafraîchi au démarrage et à chaque écriture admin —
lecture synchrone gratuite pour les dépendances non-async (deps.py).
"""
import logging

from core.db import db

logger = logging.getLogger("sendbid.settings")

# Valeurs par défaut (identiques aux constantes historiques — zéro régression).
DEFAULTS: dict[str, float] = {
    # Recharge par carte (Stripe, débit EUR)
    "card_recharge_min_eur": 5.0,
    "card_recharge_max_eur": 500.0,
    # Plafonds KYC par opération, en équivalent EUR (tier 3 = illimité)
    "kyc_cap_tier0_eur": 100.0,
    "kyc_cap_tier1_eur": 1_000.0,
    "kyc_cap_tier2_eur": 10_000.0,
}

_cache: dict[str, float] = dict(DEFAULTS)


def get(key: str) -> float:
    """Lecture synchrone depuis le cache — valeur par défaut si absente."""
    return float(_cache.get(key, DEFAULTS[key]))


async def refresh() -> dict[str, float]:
    """Recharge le cache depuis MongoDB (démarrage + écritures admin)."""
    try:
        doc = await db.platform_settings.find_one({"id": "platform"})
        if doc:
            for k in DEFAULTS:
                v = doc.get(k)
                if isinstance(v, (int, float)) and v > 0:
                    _cache[k] = float(v)
    except Exception as exc:  # noqa: BLE001 — cache résilient sur DB down
        logger.warning("[settings] refresh impossible, valeurs en cache conservées: %s", exc)
    return dict(_cache)


async def update(values: dict) -> dict[str, float]:
    """Valide et persiste les paramètres fournis (clés inconnues ignorées)."""
    clean: dict[str, float] = {}
    for k, v in values.items():
        if k in DEFAULTS and isinstance(v, (int, float)) and 0 < float(v) <= 100_000_000:
            clean[k] = float(v)
    if clean:
        await db.platform_settings.update_one({"id": "platform"}, {"$set": clean}, upsert=True)
        _cache.update(clean)
        logger.info("[settings] paramètres mis à jour: %s", clean)
    return dict(_cache)
