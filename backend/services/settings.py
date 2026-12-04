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
    # Plafonds par moyen de paiement, en équivalent EUR (affichés convertis)
    "cap_card_per_tx_eur": 500.0, "cap_card_daily_eur": 1_500.0,
    "cap_paypal_per_tx_eur": 500.0, "cap_paypal_daily_eur": 1_500.0,
    "cap_momo_per_tx_eur": 1_000.0, "cap_momo_daily_eur": 3_000.0,
    "cap_cash_per_tx_eur": 2_000.0, "cap_cash_daily_eur": 5_000.0,
}

_cache: dict[str, float] = dict(DEFAULTS)

# Paramètres texte (non numériques) — contact support, liens publics…
STR_DEFAULTS: dict[str, str] = {
    "support_phone": "+237687087960",
    "support_email": "support@sendbid.app",
    "support_whatsapp": "237687087960",
    # PayPal : "1" actif / "0" masqué partout ; liste ISO des pays où PayPal est proposé
    "paypal_enabled": "1",
    # PayPal proposé où le retrait/envoi fonctionne réellement (matrice
    # cartographie marchés) : Europe SEPA, Amérique du Nord, Océanie,
    # marchés PayPal confirmés Afrique/Asie. Modifiable via admin platform_settings.
    "paypal_countries": "FR,BE,CH,DE,ES,IT,PT,NL,LU,IE,AT,GB,US,CA,AU,NZ,JP,SG,HK,KR,IL,AE,SA,MX,BR,CL,AR,CO,PE,IN,PH,MY,TH,SN,CI,KE,NG,ZA,MA,TN,DZ,CM,GA,BJ,TG,ML,BF,NE,GN,CG,CD,EG,RW,UG,TZ,ZW,MU",
}

_str_cache: dict[str, str] = dict(STR_DEFAULTS)


def get(key: str) -> float:
    """Lecture synchrone depuis le cache — valeur par défaut si absente."""
    return float(_cache.get(key, DEFAULTS[key]))


def get_str(key: str) -> str:
    """Lecture synchrone d'un paramètre texte — défaut si absent."""
    return _str_cache.get(key, STR_DEFAULTS.get(key, ""))


async def refresh() -> dict[str, float]:
    """Recharge le cache depuis MongoDB (démarrage + écritures admin)."""
    try:
        doc = await db.platform_settings.find_one({"id": "platform"})
        if doc:
            for k in DEFAULTS:
                v = doc.get(k)
                if isinstance(v, (int, float)) and v > 0:
                    _cache[k] = float(v)
            for k in STR_DEFAULTS:
                v = doc.get(k)
                if isinstance(v, str) and v.strip():
                    _str_cache[k] = v.strip()
    except Exception as exc:  # noqa: BLE001 — cache résilient sur DB down
        logger.warning("[settings] refresh impossible, valeurs en cache conservées: %s", exc)
    return dict(_cache)


async def update(values: dict) -> dict[str, float]:
    """Valide et persiste les paramètres fournis (clés inconnues ignorées)."""
    clean: dict[str, float] = {}
    for k, v in values.items():
        if k in DEFAULTS and isinstance(v, (int, float)) and 0 < float(v) <= 100_000_000:
            clean[k] = float(v)
    str_clean: dict[str, str] = {}
    for k, v in values.items():
        if k in STR_DEFAULTS and isinstance(v, str) and 0 < len(v.strip()) <= 200:
            str_clean[k] = v.strip()
    if clean or str_clean:
        await db.platform_settings.update_one({"id": "platform"}, {"$set": {**clean, **str_clean}}, upsert=True)
        _cache.update(clean)
        _str_cache.update(str_clean)
        logger.info("[settings] paramètres mis à jour: %s %s", clean, str_clean)
    return dict(_cache)
