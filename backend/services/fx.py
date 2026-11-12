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
import math
from decimal import Decimal, ROUND_HALF_UP
from fastapi import HTTPException
from typing import Optional

from core.db import db

logger = logging.getLogger("sendbid.fx")

# Fallback minimal si le corridor est absent de la base (dégradation gracieuse).
_FALLBACK_RATES = {}

# Microservice FX propriétaire (api-forexplatform.sendbid.app) — utilisé pour
# combler les corridors sans taux en base.
# Contrat : POST {base}/api/v1/convert/  {"from_currency","to_currency","amount"}
# → {"conversion": {"market_rate": "655.957", ...}}. Toute erreur → fallback.
FXP_API_URL = os.getenv("FXP_API_URL", "https://api-forexplatform.sendbid.app").rstrip("/")
FXP_API_KEY = os.getenv("FXP_API_KEY", "")
_FXP_CACHE: dict = {}  # {ccy: (ts, rate_eur)}
_FXP_TTL_S = 60  # 60 s — taux quasi temps réel sans spammer le microservice
_FXP_DOWN_UNTIL = 0.0  # circuit breaker : timestamp avant lequel on skip FXP
_FXP_BREAKER_S = 60  # 60 s de coupure après un échec — évite les timeouts en chaîne

if FXP_API_URL and not FXP_API_KEY:
    logger.warning("[fx] FXP_API_KEY absente — le microservice rejettera les requêtes (401)")


def _validated_rate(data: dict, field: str) -> float:
    if not isinstance(data, dict) or data.get("success") is not True:
        raise ValueError("Réponse FX invalide")
    item = data.get(field)
    if not isinstance(item, dict) or item.get("is_stale") is True:
        raise ValueError("Taux FX absent ou périmé")
    rate = float(item["market_rate"])
    if not math.isfinite(rate) or rate <= 0:
        raise ValueError("Taux FX invalide")
    return rate


async def _fxp_rate(from_currency: str, to_currency: str) -> Optional[float]:
    """Taux de marché `from → to` via le microservice FX propriétaire, ou None."""
    global _FXP_DOWN_UNTIL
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
    if now < _FXP_DOWN_UNTIL:
        return None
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
                out = _validated_rate(data, "rate")
                _FXP_CACHE[key] = (now, out)
                return out
            # 2) POST /convert/ — secours si l'endpoint GET n'existe pas
            resp = await client.post(
                f"{FXP_API_URL}/api/v1/convert/",
                json={"from_currency": src, "to_currency": dst, "amount": 1},
                headers=headers,
            )
        if resp.status_code != 200:
            if resp.status_code in (401, 403):
                logger.warning(
                    "[fx] FXP auth refusée %s->%s HTTP %s — vérifier FXP_API_KEY (configurée: %s)",
                    src, dst, resp.status_code, bool(FXP_API_KEY),
                )
            else:
                logger.warning("[fx] FXP %s->%s HTTP %s", src, dst, resp.status_code)
            return None
        data = resp.json()
        out = _validated_rate(data, "conversion")
        _FXP_CACHE[key] = (now, out)
        return out
    except Exception as e:
        # str(e) est vide sur les timeouts httpx — on loggue le type pour
        # distinguer ReadTimeout / ConnectError / DNS en prod.
        logger.warning("[fx] FXP unreachable %s->%s: %s", src, dst, f"{type(e).__name__}: {e}")
        _FXP_DOWN_UNTIL = now + _FXP_BREAKER_S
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
    if now < _FXP_DOWN_UNTIL:
        return None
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
        if not isinstance(data, dict) or data.get("success") is not True:
            return None
        rates = data.get("rates") or {}
        # Cache tout le bulk pour éviter les appels répétés
        for k, v in rates.items():
            try:
                rate = _validated_rate({"success": True, "rate": v}, "rate")
            except (ValueError, TypeError, KeyError):
                continue
            _FXP_CACHE[f"EUR:{k.upper()}"] = (now, rate)
        cached = _FXP_CACHE.get(f"EUR:{ccy}")
        if cached and now - cached[0] < _FXP_TTL_S:
            return cached[1]
        # Devise absente du bulk — secours sur la paire directe
        return await _fxp_rate("EUR", ccy)
    except Exception as e:
        logger.warning("[fx] FXP bulk EUR failed for %s: %s", ccy, f"{type(e).__name__}: {e}")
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
        raise HTTPException(status_code=400, detail="Devise requise")
    ccy = currency.upper()
    if ccy == "EUR":
        return 1.0
    fxp = await _fxp_rate_eur(ccy)
    if fxp:
        return fxp
    # Secours : taux du corridor en base (fx_rate_eur) — évite le 503
    # pendant une indisponibilité transitoire du microservice.
    corridor = await db.corridors.find_one({"currency": ccy}, {"_id": 0, "fx_rate_eur": 1})
    fallback = (corridor or {}).get("fx_rate_eur")
    if fallback and float(fallback) > 0:
        logger.warning("[fx] FXP down — fallback corridor EUR->%s = %s", ccy, fallback)
        return float(fallback)
    raise HTTPException(status_code=503, detail="Taux de change indisponible ou périmé. Réessayez plus tard.")


async def cross_rate(from_currency: Optional[str], to_currency: Optional[str]) -> float:
    """Taux de change `from → to`. Microservice en direct d'abord,
    pivot EUR en secours."""
    src_ccy, dst_ccy = (from_currency or "").upper(), (to_currency or "").upper()
    if len(src_ccy) != 3 or not src_ccy.isalpha() or len(dst_ccy) != 3 or not dst_ccy.isalpha():
        raise HTTPException(status_code=400, detail="Code devise invalide")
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
    if not math.isfinite(amount):
        raise HTTPException(status_code=400, detail="Montant invalide")
    return float((Decimal(str(amount)) * Decimal(str(rate))).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
