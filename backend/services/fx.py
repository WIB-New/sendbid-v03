"""FX helpers — devise locale du portefeuille + taux croisés pivot EUR.

La collection `corridors` stocke pour chaque pays :
  - `currency`    : devise du pays (ex. "XAF" pour CM)
  - `fx_rate_eur` : nombre d'unités de cette devise pour 1 EUR

Tous les taux sont exprimés en pivot EUR :
  rate(from → to) = fx_rate_eur(to) / fx_rate_eur(from)

Ex. Cameroun (XAF) → Sénégal (XOF) : 655.957 / 655.957 = 1.0
"""
import logging
from typing import Optional

from core.db import db

logger = logging.getLogger("sendbid.fx")

# Fallback minimal si le corridor est absent de la base (dégradation gracieuse).
_FALLBACK_RATES = {
    "EUR": 1.0,
    "XOF": 655.957,
    "XAF": 655.957,
    "MAD": 10.85,
    "USD": 1.08,
    "NGN": 1750.0,
    "GHS": 17.5,
}


async def currency_for_country(country_code: Optional[str]) -> str:
    """Devise du portefeuille pour un pays de résidence (ISO 3166-1 alpha-2).

    Retourne "EUR" en fallback si le pays est inconnu.
    """
    if not country_code:
        return "EUR"
    c = await db.corridors.find_one(
        {"country_code": country_code.upper()}, {"_id": 0, "currency": 1}
    )
    return str(c.get("currency") or "EUR").upper() if c else "EUR"


async def rate_per_eur(currency: Optional[str]) -> float:
    """Unités de `currency` pour 1 EUR (ex. XOF → 655.957). EUR → 1.0."""
    if not currency:
        return 1.0
    ccy = currency.upper()
    if ccy == "EUR":
        return 1.0
    c = await db.corridors.find_one(
        {"currency": ccy, "active": True}, {"_id": 0, "fx_rate_eur": 1}
    )
    if c and c.get("fx_rate_eur"):
        return float(c["fx_rate_eur"])
    if ccy in _FALLBACK_RATES:
        return _FALLBACK_RATES[ccy]
    logger.warning("[fx] no rate for currency=%s — fallback 1.0", ccy)
    return 1.0


async def cross_rate(from_currency: Optional[str], to_currency: Optional[str]) -> float:
    """Taux de change `from → to` via pivot EUR."""
    if (from_currency or "").upper() == (to_currency or "").upper():
        return 1.0
    src = await rate_per_eur(from_currency)
    dst = await rate_per_eur(to_currency)
    if not src:
        return dst
    return dst / src


async def convert(amount: float, from_currency: Optional[str], to_currency: Optional[str]) -> float:
    """Convertit `amount` de `from_currency` vers `to_currency`, arrondi à 2 décimales."""
    rate = await cross_rate(from_currency, to_currency)
    return round(amount * rate, 2)
