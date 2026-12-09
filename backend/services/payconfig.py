"""Configuration des providers de paiement — pilotée depuis le dashboard admin.

Le super-admin choisit le provider carte et le provider mobile money depuis le
panel (sans redéploiement ni modification de code). Les credentials sont
persistés dans la collection `platform_settings` (doc id="payments") et JAMAIS
renvoyés en clair à l'API — seuls les 4 derniers caractères sont exposés.

Priorité de résolution :
  1. platform_settings (DB) — si l'admin a configuré le provider
  2. variables d'environnement — fallback historique (STRIPE_API_KEY, MOMO_*)

Lecture synchrone via cache pour les helpers non-async ; `refresh()` est appelé
au démarrage, à chaque écriture admin et périodiquement via `ensure_fresh()`
(TTL) depuis les endpoints async.
"""
from __future__ import annotations

import logging
import os
import time
from typing import Any, Dict

from core.db import db

logger = logging.getLogger("sendbid.payconfig")

CARD_PROVIDERS = ("stripe", "cinetpay", "saspay", "custom")
MOMO_PROVIDERS = ("cinetpay", "mtn", "wave", "campay", "saspay", "custom")

# Champs éditables par canal (clés de la config persistée)
CARD_FIELDS = ("api_key", "secret", "webhook_secret", "provider_url", "charge_currency")
MOMO_FIELDS = ("api_key", "secret", "provider_url", "callback_url", "webhook_secret",
               "charge_currency", "country", "network")

_cache: Dict[str, Dict[str, Any]] = {"card": {}, "momo": {}}
_refreshed_at = 0.0
_REFRESH_TTL = 30.0  # secondes — borne de fraîcheur pour les lectures lazy


def _env(name: str, default: str = "") -> str:
    return (os.getenv(name) or default).strip()


def _truthy(v: Any) -> bool:
    return str(v).strip().lower() in ("1", "true", "yes", "on")


# ---------------------------------------------------------------------------
# Persistance / cache
# ---------------------------------------------------------------------------

async def refresh() -> None:
    """Recharge le cache depuis MongoDB (démarrage + écritures admin)."""
    global _refreshed_at
    try:
        doc = await db.platform_settings.find_one({"id": "payments"}, {"_id": 0})
    except Exception as exc:  # noqa: BLE001 — cache résilient sur DB down
        logger.warning("[payconfig] refresh impossible: %s", exc)
        return
    _refreshed_at = time.time()
    if not doc:
        return
    for kind in ("card", "momo"):
        sub = doc.get(kind)
        if isinstance(sub, dict):
            _cache[kind] = sub


async def ensure_fresh() -> None:
    """Refresh lazy — appelé par les endpoints async avant de lire la config."""
    if time.time() - _refreshed_at > _REFRESH_TTL:
        await refresh()


async def save(kind: str, values: Dict[str, Any]) -> Dict[str, Any]:
    """Persiste la config d'un canal (card|momo) — validation + merge partiel.

    Les champs secret laissés à chaîne vide conservent la valeur existante
    (l'UI n'affiche jamais les secrets, elle renvoie "" ou un masque)."""
    if kind not in ("card", "momo"):
        raise ValueError("Canal inconnu")
    cur = dict(_cache.get(kind) or {})
    fields = CARD_FIELDS if kind == "card" else MOMO_FIELDS

    provider = str(values.get("provider", cur.get("provider") or "")).strip().lower()
    allowed = CARD_PROVIDERS if kind == "card" else MOMO_PROVIDERS
    if provider and provider not in allowed:
        raise ValueError(f"Provider inconnu : {provider} (attendu : {', '.join(allowed)})")

    secret_fields = ("api_key", "secret", "webhook_secret")
    for f in fields:
        if f not in values:
            continue
        v = values[f]
        if isinstance(v, str):
            v = v.strip()
            # Chaîne vide sur un champ secret = conserver l'existant
            if f in secret_fields and not v:
                continue
            cur[f] = v
    if provider:
        cur["provider"] = provider
    if "enabled" in values and values["enabled"] is not None:
        cur["enabled"] = bool(values["enabled"])
    if kind == "momo":
        for flag in ("collect_enabled", "payouts_enabled"):
            if flag in values and values[flag] is not None:
                cur[flag] = bool(values[flag])

    await db.platform_settings.update_one(
        {"id": "payments"}, {"$set": {kind: cur, "id": "payments"}}, upsert=True)
    _cache[kind] = cur
    _redacted = {k: ("***" if k in secret_fields and v else v) for k, v in cur.items()}
    logger.info("[payconfig] %s mis à jour: %s", kind, _redacted)
    return cur


# ---------------------------------------------------------------------------
# Lecture — DB d'abord, env en fallback
# ---------------------------------------------------------------------------

def card() -> Dict[str, Any]:
    """Config carte effective : {provider, api_key, secret, webhook_secret,
    provider_url, charge_currency, configured}."""
    c = dict(_cache.get("card") or {})
    provider = (c.get("provider") or "").strip().lower()

    if not provider:
        # Aucune config admin → comportement historique : Stripe si la clé
        # env existe, sinon rien.
        if _env("STRIPE_API_KEY"):
            return {"provider": "stripe", "api_key": _env("STRIPE_API_KEY"),
                    "webhook_secret": _env("STRIPE_WEBHOOK_SECRET"),
                    "enabled": bool(c.get("enabled", True)),
                    "configured": bool(c.get("enabled", True)), "source": "env"}
        return {"provider": "", "configured": False, "source": "none"}

    # Compléter les credentials manquants depuis l'env (migration douce)
    if provider == "stripe":
        if not c.get("api_key"):
            c["api_key"] = _env("STRIPE_API_KEY")
        if not c.get("webhook_secret"):
            c["webhook_secret"] = _env("STRIPE_WEBHOOK_SECRET")
    elif provider == "saspay":
        if not c.get("api_key"):
            c["api_key"] = _env("SASPAY_API_KEY")
        if not c.get("webhook_secret"):
            c["webhook_secret"] = _env("SASPAY_WEBHOOK_SECRET")
    elif provider == "cinetpay":
        if not c.get("api_key"):
            c["api_key"] = _env("CINETPAY_API_KEY")
        if not c.get("secret"):
            c["secret"] = _env("CINETPAY_SITE_ID") or _env("MOMO_AGGREGATOR_SECRET")

    c["configured"] = bool(c.get("api_key")) and bool(c.get("enabled", True))
    c["source"] = "db"
    return c


def momo() -> Dict[str, Any]:
    """Config momo effective : {provider, api_key, secret, provider_url,
    callback_url, webhook_secret, collect_enabled, payouts_enabled, configured}."""
    c = dict(_cache.get("momo") or {})
    provider = (c.get("provider") or "").strip().lower()

    if not provider:
        # Fallback env historique
        env_p = _env("MOMO_PROVIDER").lower()
        if not env_p:
            return {"provider": "", "configured": False, "source": "none"}
        return {
            "provider": env_p,
            "api_key": _env("MOMO_AGGREGATOR_KEY"),
            "secret": _env("MOMO_AGGREGATOR_SECRET"),
            "provider_url": _env("MOMO_PROVIDER_URL"),
            "callback_url": _env("MOMO_CALLBACK_URL"),
            "webhook_secret": _env("MOMO_WEBHOOK_SECRET"),
            "api_user": _env("MOMO_API_USER"),
            "api_key_secondary": _env("MOMO_API_KEY_SECONDARY"),
            "target_env": _env("MOMO_TARGET_ENV", "production"),
            "charge_currency": "",
            "country": "", "network": "",
            "collect_enabled": _truthy(_env("MOMO_COLLECT_ENABLED")),
            "payouts_enabled": _truthy(_env("MOMO_PAYOUTS_ENABLED")),
            "enabled": bool(c.get("enabled", True)),
            "configured": bool(_env("MOMO_AGGREGATOR_KEY")) and bool(c.get("enabled", True)),
            "source": "env",
        }

    # Config DB : compléter depuis l'env quand les champs sont vides
    for field, env_name in (
        ("api_key", "MOMO_AGGREGATOR_KEY"), ("secret", "MOMO_AGGREGATOR_SECRET"),
        ("provider_url", "MOMO_PROVIDER_URL"), ("callback_url", "MOMO_CALLBACK_URL"),
        ("webhook_secret", "MOMO_WEBHOOK_SECRET"), ("api_user", "MOMO_API_USER"),
        ("api_key_secondary", "MOMO_API_KEY_SECONDARY"),
    ):
        if not c.get(field):
            c[field] = _env(env_name)
    if provider == "saspay":
        if not c.get("api_key"):
            c["api_key"] = _env("SASPAY_API_KEY")
        if not c.get("webhook_secret"):
            c["webhook_secret"] = _env("SASPAY_WEBHOOK_SECRET")
    if provider == "cinetpay":
        if not c.get("api_key"):
            c["api_key"] = _env("CINETPAY_API_KEY")
        if not c.get("secret"):
            c["secret"] = _env("CINETPAY_SITE_ID")
    if not c.get("target_env"):
        c["target_env"] = _env("MOMO_TARGET_ENV", "production")

    c["configured"] = bool(c.get("api_key")) and bool(c.get("enabled", True))
    c["source"] = "db"
    return c


# ---------------------------------------------------------------------------
# Exposition admin — secrets masqués, jamais renvoyés en clair
# ---------------------------------------------------------------------------

def _mask(v: Any) -> str:
    s = str(v or "")
    return ("••••" + s[-4:]) if len(s) > 4 else ("••••" if s else "")


def masked() -> Dict[str, Any]:
    """Vue admin : providers actifs + champs non secrets en clair, secrets masqués."""
    c, m = card(), momo()
    def _view(cfg: Dict[str, Any], fields: tuple, secret_fields: tuple) -> Dict[str, Any]:
        out = {"provider": cfg.get("provider") or "", "configured": bool(cfg.get("configured")),
               "source": cfg.get("source", "db")}
        for f in fields:
            if f in secret_fields:
                out[f] = _mask(cfg.get(f))
                out[f + "_set"] = bool(cfg.get(f))
            else:
                out[f] = cfg.get(f) or ""
        return out
    return {
        "card": {
            **_view(c, CARD_FIELDS, ("api_key", "secret", "webhook_secret")),
            "enabled": bool(c.get("enabled", True)),
        },
        "momo": {
            **_view(m, MOMO_FIELDS, ("api_key", "secret", "webhook_secret")),
            "enabled": bool(m.get("enabled", True)),
            "collect_enabled": bool(m.get("collect_enabled")),
            "payouts_enabled": bool(m.get("payouts_enabled")),
        },
        "card_providers": list(CARD_PROVIDERS),
        "momo_providers": list(MOMO_PROVIDERS),
    }
