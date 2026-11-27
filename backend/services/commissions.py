"""Moteur de commissions — L5 refonte (Avenant §7, §10).

Piloté par backend/config/commissions.json : aucune valeur codée en dur.
- compute_fee(op_type, amount, currency, country, method) -> frais + décomposition
- distribute_fee(fee_amount, shares_cfg) -> réseau : la somme <= frais total
- suggested_transfer_fee_pct(country) -> suggestion affichée côté client

Hypothèses documentées (HYPOTHESES.md) : les niveaux holding/partenaire/guichet
n'ont pas encore de règles de partage propres — le schéma par défaut réplique
l'existant (agent 80 % / plateforme 20 % sur les transferts enchéris).
"""
import json
import os
from decimal import Decimal, ROUND_HALF_UP
from typing import Optional

from fastapi import HTTPException

_CONFIG_PATH = os.path.join(os.path.dirname(__file__), "..", "config", "commissions.json")
_cache: Optional[dict] = None


def _config() -> dict:
    global _cache
    if _cache is None:
        with open(_CONFIG_PATH, encoding="utf-8") as f:
            _cache = json.load(f)
    return _cache


def reload() -> None:
    global _cache
    _cache = None


def _op_config(op_type: str, country: Optional[str] = None) -> dict:
    cfg = dict(_config().get("defaults", {}).get(op_type, {}))
    if country:
        overrides = _config().get("country_overrides", {}).get(country.upper(), {})
        cfg.update(overrides.get(op_type, {}))
    return cfg


def _round(amount: float, decimals: int = 2) -> float:
    return float(Decimal(str(amount)).quantize(Decimal("0." + "0" * decimals), rounding=ROUND_HALF_UP))


def distribute_fee(fee_amount: float, shares: Optional[dict] = None) -> list:
    """Répartition du frais entre les niveaux du réseau.

    La somme des shares ne dépasse jamais 1.0 — le reliquat éventuel
    revient à la plateforme (`company`). Retourne [{role, pct, amount}].
    """
    shares = shares or {"company": 1.0}
    total_share = min(sum(float(v) for v in shares.values()), 1.0)
    out, distributed = [], 0.0
    for role, pct in shares.items():
        part = _round(fee_amount * float(pct))
        distributed += part
        out.append({"role": role, "pct": float(pct), "amount": part})
    remainder = _round(fee_amount - distributed)
    if remainder > 0:
        for e in out:
            if e["role"] == "company":
                e["amount"] = _round(e["amount"] + remainder)
                break
        else:
            out.append({"role": "company", "pct": 1.0 - total_share, "amount": remainder})
    return out


def compute_fee(op_type: str, amount: float, currency: str = "EUR",
                country: Optional[str] = None) -> dict:
    """Frais d'une opération, piloté par la configuration.

    op_type : transfer | withdraw_momo | withdraw_paypal | withdraw_bank |
              recharge_card | recharge_momo
    Retourne {fee_amount, fee_pct, currency, provider_fee, shares:[...], op_type}.
    `provider_fee` est informatif (coût fournisseur, non refacturé en plus).
    """
    cfg = _op_config(op_type, country)
    if not cfg:
        raise HTTPException(status_code=400, detail="Type d'opération inconnu.")

    fee = 0.0
    provider_fee = 0.0
    if "fee_flat_eur" in cfg:
        # Frais fixe exprimé en EUR (converti par l'appelant si devise ≠ EUR)
        fee = float(cfg["fee_flat_eur"])
    else:
        pct = float(cfg.get("fee_pct", 0.0))
        fee = amount * pct / 100
        if "min_fee" in cfg and fee > 0:
            fee = max(float(cfg["min_fee"]), fee)
    if cfg.get("provider_fee_pct"):
        provider_fee += amount * float(cfg["provider_fee_pct"]) / 100
    if cfg.get("provider_fee_fixed_eur"):
        provider_fee += float(cfg["provider_fee_fixed_eur"])

    floor = float(_config().get("rules", {}).get("fee_floor_eur", 0.0))
    fee = _round(max(floor, fee))
    provider_fee = _round(provider_fee)

    return {
        "op_type": op_type,
        "fee_amount": fee,
        "fee_currency_basis": "EUR" if "fee_flat_eur" in cfg or provider_fee else currency,
        "provider_fee_estimate_eur": provider_fee,
        "provider_fee_fixed_eur": float(cfg.get("provider_fee_fixed_eur") or 0.0),
        "shares": distribute_fee(fee, cfg.get("shares")),
    }


def suggested_transfer_fee_pct(country: Optional[str] = None) -> dict:
    """Suggestion de pourcentage pour l'écran d'envoi (enchères incluses)."""
    cfg = _op_config("transfer", country)
    return {
        "suggested_fee_pct": float(cfg.get("suggested_fee_pct", 2.0)),
        "min_fee_pct": float(cfg.get("min_fee_pct", 0.5)),
        "max_fee_pct": float(cfg.get("max_fee_pct", 15.0)),
        "fx_margin_pct": float(cfg.get("fx_margin_pct", 0.0)),
    }


def transfer_fee_breakdown(fee_amount: float, country: Optional[str] = None) -> list:
    """Répartition réseau pour un frais de transfert encaissé."""
    cfg = _op_config("transfer", country)
    return distribute_fee(fee_amount, cfg.get("shares"))


def validate_config() -> list:
    """Contrôles d'intégrité — utilisé au démarrage / par les tests."""
    problems = []
    for op, cfg in _config().get("defaults", {}).items():
        shares = cfg.get("shares", {})
        s = sum(float(v) for v in shares.values())
        if s > 1.0 + 1e-9:
            problems.append(f"{op}: somme des shares {s:.3f} > 1.0")
    return problems
