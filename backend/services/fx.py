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

# Microservice FX propriétaire (api-forexplatform.sendbid.app) — utilisé pour
# combler les corridors sans taux en base.
# Contrat : POST {base}/api/v1/convert/  {"from_currency","to_currency","amount"}
# → {"conversion": {"market_rate": "655.957", ...}}. Toute erreur → fallback.
FXP_API_URL = os.getenv("FXP_API_URL", "https://api-forexplatform.sendbid.app").rstrip("/")
FXP_API_KEY = os.getenv("FXP_API_KEY", "")
_FXP_CACHE: dict = {}  # {ccy: (ts, rate_eur)}
_FXP_TTL_S = 60  # 60 s — taux quasi temps réel sans spammer le microservice


async def _fxp_rate_eur(currency: str) -> Optional[float]:
    """Taux pivot EUR→ccy via le microservice FX propriétaire, ou None."""
    if not FXP_API_URL:
        return None
    ccy = currency.upper()
    now = time.time()
    cached = _FXP_CACHE.get(ccy)
    if cached and now - cached[0] < _FXP_TTL_S:
        return cached[1]
    import httpx
    headers = {"Content-Type": "application/json"}
    if FXP_API_KEY:
        headers["X-API-Key"] = FXP_API_KEY
    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            resp = await client.post(
                f"{FXP_API_URL}/api/v1/convert/",
                json={"from_currency": "EUR", "to_currency": ccy, "amount": 1},
                headers=headers,
            )
        if resp.status_code != 200:
            logger.warning("[fx] FXP %s -> HTTP %s", ccy, resp.status_code)
            return None
        data = resp.json()
        rate = (data.get("conversion") or {}).get("market_rate")
        if rate is None:
            return None
        out = float(rate)
        _FXP_CACHE[ccy] = (now, out)
        return out
    except Exception as e:
        logger.warning("[fx] FXP unreachable for %s: %s", ccy, e)
        return None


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
    fxp = await _fxp_rate_eur(ccy)
    if fxp:
        return fxp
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
