"""Wallet Central Agence — ledger partagé consommé par tous les guichets.

Modèle métier (confirmé) :
- L'agence (racine = agent `super_agent`) possède UN wallet central pré-financé.
- Chaque guichet/agent mobile a sa caisse d'ESPÈCES (`agent_floats`) — la
  monnaie physique qu'il manipule.
- DÉPÔT client : -central, +espèces guichet, +wallet client.
- DÉCAISSEMENT : +central, -espèces guichet (espèces remises).
- Central à zéro → dépôts bloqués jusqu'à réapprovisionnement par le chef.

L'agent indépendant (sans parent) a son propre "central" = lui-même.
"""
from __future__ import annotations

from typing import Any, Dict, Optional

from core.db import db, now_utc, iso
from core.security import gen_id


def agency_root_id(agent: Dict[str, Any]) -> str:
    """Racine de l'agence : le super_agent lui-même, ou son parent pour un
    guichet/agent mobile/contrôleur. Un indépendant est sa propre racine."""
    return agent.get("parent_agent_id") or agent["id"]


async def get_or_create_central(root_id: str, currency: str) -> Dict[str, Any]:
    doc = await db.agency_wallets.find_one_and_update(
        {"agency_id": root_id, "currency": currency},
        {"$setOnInsert": {
            "id": gen_id(), "agency_id": root_id, "currency": currency,
            "balance": 0.0, "created_at": iso(now_utc()),
        }, "$set": {"updated_at": iso(now_utc())}},
        upsert=True, return_document=True,
    )
    return doc


async def _log(root_id: str, movement_type: str, amount_signed: float, currency: str,
               reason: str, balance_after: Optional[float] = None,
               actor_agent_id: Optional[str] = None, ref_id: Optional[str] = None):
    await db.agency_wallet_movements.insert_one({
        "id": gen_id(), "agency_id": root_id, "type": movement_type,
        "amount_signed": amount_signed, "currency": currency, "reason": reason,
        "balance_after": balance_after, "actor_agent_id": actor_agent_id,
        "ref_id": ref_id, "created_at": iso(now_utc()),
    })


async def central_debit(root_id: str, currency: str, amount: float,
                        reason: str, actor_agent_id: Optional[str] = None,
                        ref_id: Optional[str] = None) -> tuple[bool, float]:
    """Débit atomique du central — refuse si solde insuffisant.
    Retourne (ok, balance_after)."""
    upd = await db.agency_wallets.find_one_and_update(
        {"agency_id": root_id, "currency": currency, "balance": {"$gte": amount}},
        {"$inc": {"balance": -amount}, "$set": {"updated_at": iso(now_utc())}},
        return_document=True,
    )
    if not upd:
        cur = await get_or_create_central(root_id, currency)
        return False, float(cur.get("balance") or 0)
    bal = float(upd.get("balance") or 0)
    await _log(root_id, "debit", -amount, currency, reason, bal, actor_agent_id, ref_id)
    return True, bal


async def central_credit(root_id: str, currency: str, amount: float,
                         reason: str, actor_agent_id: Optional[str] = None,
                         ref_id: Optional[str] = None) -> float:
    """Crédit du central (décaissement : l'agence récupère le débit client)."""
    upd = await get_or_create_central(root_id, currency)
    upd = await db.agency_wallets.find_one_and_update(
        {"agency_id": root_id, "currency": currency},
        {"$inc": {"balance": amount}, "$set": {"updated_at": iso(now_utc())}},
        return_document=True,
    )
    bal = float((upd or {}).get("balance") or 0)
    await _log(root_id, "credit", amount, currency, reason, bal, actor_agent_id, ref_id)
    return bal
