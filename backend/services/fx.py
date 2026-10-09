"""FX helpers — devise locale du portefeuille + taux croisés pivot EUR.

La collection `corridors` stocke pour chaque pays :
  - `currency`    : devise du pays (ex. "XAF" pour CM)
  - `fx_rate_eur` : nombre d'unités de cette devise pour 1 EUR

Tous les taux sont exprimés en pivot EUR :
  rate(from → to) = fx_rate_eur(to) / fx_rate_eur(from)

Ex. Cameroun (XAF) → Sénégal (XOF) : 655.957 / 655.957 = 1.0
"""
import logging
import os
import time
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
    "BWP": 15.6,
    "BND": 1.39,
    "KPW": 972.0,
    "CUC": 1.08,
    "GYD": 225.6,
    "LSL": 19.3,
    "NAD": 19.3,
    "SSP": 5400.0,
    "SRD": 36.4,
    "SZL": 19.3,
    "ZMW": 26.9,
    "CVE": 110.265,
}

# Plateforme FX externe (FOREX_API_BASE / FOREX_API_KEY) — utilisée pour combler
# les corridors sans taux en base. Contrat tolérant : GET {base}/rates?base=EUR
# (ou /latest, /rates/EUR) doit renvoyer {"rates": {"XAF": 655.9, ...}} ou un
# objet plat {devise: taux}. Toute erreur → fallback silencieux.
FOREX_API_BASE = os.getenv("FOREX_API_BASE", "").rstrip("/")
FOREX_API_KEY = os.getenv("FOREX_API_KEY", "")
_FOREX_CACHE = {"ts": 0.0, "rates": {}}
_FOREX_TTL_S = 300  # 5 min


async def _external_rates_eur() -> dict:
    """Taux pivot EUR depuis la plateforme FX externe, ou {} si indisponible."""
    if not FOREX_API_BASE:
        return {}
    now = time.time()
    if _FOREX_CACHE["rates"] and now - _FOREX_CACHE["ts"] < _FOREX_TTL_S:
        return _FOREX_CACHE["rates"]
    import httpx
    headers = {}
    if FOREX_API_KEY:
        headers = {"Authorization": f"Bearer {FOREX_API_KEY}", "x-api-key": FOREX_API_KEY}
    for path in ("/rates?base=EUR", "/latest?base=EUR", "/rates/EUR"):
        try:
            async with httpx.AsyncClient(timeout=4.0) as client:
                resp = await client.get(FOREX_API_BASE + path, headers=headers)
            if resp.status_code != 200:
                continue
            data = resp.json()
            rates = data.get("rates") if isinstance(data, dict) else None
            if rates is None and isinstance(data, dict):
                rates = {k: v for k, v in data.items() if isinstance(v, (int, float))}
            if isinstance(rates, dict) and rates:
                out = {str(k).upper(): float(v) for k, v in rates.items()}
                _FOREX_CACHE["ts"] = now
                _FOREX_CACHE["rates"] = out
                return out
        except Exception:
            continue
    logger.warning("[fx] external FOREX_API unreachable — fallback DB/static")
    return {}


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
    ext = await _external_rates_eur()
    if ext.get(ccy):
        return float(ext[ccy])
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
