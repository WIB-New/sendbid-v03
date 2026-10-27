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


async def _fxp_rate(from_currency: str, to_currency: str) -> Optional[float]:
    """Taux de marché `from → to` via le microservice FX propriétaire, ou None."""
    if not FXP_API_URL:
        return None
    src, dst = from_currency.upper(), to_currency.upper()
    if src == dst:
        return 1.0
    now = time.time()
    key = f"{src}:{dst}"
    cached = _FXP_CACHE.get(key)
    if cached and now - cached[0] < _FXP_TTL_S:
        return cached[1]
    import httpx
    headers = {"Content-Type": "application/json"}
    if FXP_API_KEY:
        headers["X-API-Key"] = FXP_API_KEY
    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            # 1) GET /rates/{FROM}/{TO}/ — lecture pure, plus léger
            resp = await client.get(
                f"{FXP_API_URL}/api/v1/rates/{src}/{dst}/", headers=headers,
            )
            if resp.status_code == 200:
                data = resp.json()
                rate = (data.get("rate") or {}).get("market_rate")
                if rate is not None:
                    out = float(rate)
                    _FXP_CACHE[key] = (now, out)
                    return out
            # 2) POST /convert/ — secours si l'endpoint GET n'existe pas
            resp = await client.post(
                f"{FXP_API_URL}/api/v1/convert/",
                json={"from_currency": src, "to_currency": dst, "amount": 1},
                headers=headers,
            )
        if resp.status_code != 200:
            logger.warning("[fx] FXP %s->%s HTTP %s", src, dst, resp.status_code)
            return None
        data = resp.json()
        rate = (data.get("conversion") or {}).get("market_rate")
        if rate is None:
            return None
        out = float(rate)
        _FXP_CACHE[key] = (now, out)
        return out
    except Exception as e:
        logger.warning("[fx] FXP unreachable %s->%s: %s", src, dst, e)
        return None


async def _fxp_rate_eur(currency: str) -> Optional[float]:
    """Taux EUR→ccy via le microservice — utilise le bulk /rates?base=EUR
    (un seul appel pour toutes les devises) puis cache individuellement."""
    if not FXP_API_URL:
        return None
    ccy = currency.upper()
    if ccy == "EUR":
        return 1.0
    now = time.time()
    cached = _FXP_CACHE.get(f"EUR:{ccy}")
    if cached and now - cached[0] < _FXP_TTL_S:
        return cached[1]
    import httpx
    headers = {"Content-Type": "application/json"}
    if FXP_API_KEY:
        headers["X-API-Key"] = FXP_API_KEY
    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            resp = await client.get(f"{FXP_API_URL}/api/v1/rates/?base=EUR", headers=headers)
        if resp.status_code != 200:
            # Secours : appel direct à la paire
            return await _fxp_rate("EUR", ccy)
        data = resp.json()
        rates = data.get("rates") or {}
        # Cache tout le bulk pour éviter les appels répétés
        for k, v in rates.items():
            mr = (v or {}).get("market_rate")
            if mr is not None:
                _FXP_CACHE[f"EUR:{k.upper()}"] = (now, float(mr))
        got = rates.get(ccy)
        if got and got.get("market_rate") is not None:
            return float(got["market_rate"])
        # Devise absente du bulk — secours sur la paire directe
        return await _fxp_rate("EUR", ccy)
    except Exception as e:
        logger.warning("[fx] FXP bulk EUR failed for %s: %s", ccy, e)
        return await _fxp_rate("EUR", ccy)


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
    """Unités de `currency` pour 1 EUR (ex. XOF → 655.957). EUR → 1.0.

    Source de vérité : le microservice FX propriétaire. Le corridor DB et le
    tableau statique ne servent que de secours si l'API est indisponible.
    """
    if not currency:
        return 1.0
    ccy = currency.upper()
    if ccy == "EUR":
        return 1.0
    fxp = await _fxp_rate_eur(ccy)
    if fxp:
        return fxp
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
    """Taux de change `from → to`. Microservice en direct d'abord,
    pivot EUR en secours."""
    src_ccy, dst_ccy = (from_currency or "").upper(), (to_currency or "").upper()
    if src_ccy == dst_ccy:
        return 1.0
    # 1) Paire directe via le microservice (gère aussi les paires non-EUR)
    direct = await _fxp_rate(src_ccy, dst_ccy)
    if direct:
        return direct
    # 2) Pivot EUR via les sources de secours
    src = await rate_per_eur(src_ccy)
    dst = await rate_per_eur(dst_ccy)
    if not src:
        return dst
    return dst / src


async def convert(amount: float, from_currency: Optional[str], to_currency: Optional[str]) -> float:
    """Convertit `amount` de `from_currency` vers `to_currency`, arrondi à 2 décimales."""
    rate = await cross_rate(from_currency, to_currency)
    return round(amount * rate, 2)
