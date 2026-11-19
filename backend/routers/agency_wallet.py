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
from services.safe import best_effort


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
    # Best-effort : l'argent a déjà bougé quand _log est appelé — un échec
    # d'insert ne doit pas casser l'opération, mais il est logué critical
    # pour la réconciliation (piste d'audit trouée = incident).
    await best_effort(
        db.agency_wallet_movements.insert_one({
            "id": gen_id(), "agency_id": root_id, "type": movement_type,
            "amount_signed": amount_signed, "currency": currency, "reason": reason,
            "balance_after": balance_after, "actor_agent_id": actor_agent_id,
            "ref_id": ref_id, "created_at": iso(now_utc()),
        }),
        f"agency_movement agency={root_id} type={movement_type} {amount_signed} {currency} ref={ref_id}",
    )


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


async def central_reserve(root_id: str, currency: str, amount: float,
                          reason: str, actor_agent_id: Optional[str] = None,
                          ref_id: Optional[str] = None) -> tuple[bool, float]:
    """Réservation atomique : déplace `amount` du solde vers `reserved`.
    Deux opérations simultanées ne peuvent plus passer le check solde pour
    les mêmes fonds — supprime la course init→finalize du dépôt espèces."""
    upd = await db.agency_wallets.find_one_and_update(
        {"agency_id": root_id, "currency": currency, "balance": {"$gte": amount}},
        {"$inc": {"balance": -amount, "reserved": amount}, "$set": {"updated_at": iso(now_utc())}},
        return_document=True,
    )
    if not upd:
        cur = await get_or_create_central(root_id, currency)
        return False, float(cur.get("balance") or 0)
    bal = float(upd.get("balance") or 0)
    await _log(root_id, "reserve", -amount, currency, reason, bal, actor_agent_id, ref_id)
    return True, bal


async def central_release(root_id: str, currency: str, amount: float,
                          reason: str, actor_agent_id: Optional[str] = None,
                          ref_id: Optional[str] = None) -> float:
    """Libère une réservation : rend les fonds au solde (annulation/expiration)."""
    upd = await db.agency_wallets.find_one_and_update(
        {"agency_id": root_id, "currency": currency, "reserved": {"$gte": amount}},
        {"$inc": {"reserved": -amount, "balance": amount}, "$set": {"updated_at": iso(now_utc())}},
        return_document=True,
    )
    if not upd:
        # Réservation absente (données d'avant le hold) — recrédite le solde
        # pour ne jamais perdre les fonds.
        upd = await db.agency_wallets.find_one_and_update(
            {"agency_id": root_id, "currency": currency},
            {"$inc": {"balance": amount}, "$set": {"updated_at": iso(now_utc())}},
            return_document=True,
        )
    bal = float((upd or {}).get("balance") or 0)
    await _log(root_id, "release", amount, currency, reason, bal, actor_agent_id, ref_id)
    return bal


async def central_consume(root_id: str, currency: str, amount: float,
                          reason: str, actor_agent_id: Optional[str] = None,
                          ref_id: Optional[str] = None) -> tuple[bool, float]:
    """Consomme une réservation à la finalisation — les fonds ont déjà quitté
    le solde au moment du hold, on solde juste la partie `reserved`."""
    upd = await db.agency_wallets.find_one_and_update(
        {"agency_id": root_id, "currency": currency, "reserved": {"$gte": amount}},
        {"$inc": {"reserved": -amount}, "$set": {"updated_at": iso(now_utc())}},
        return_document=True,
    )
    if not upd:
        cur = await get_or_create_central(root_id, currency)
        return False, float(cur.get("balance") or 0)
    bal = float(upd.get("balance") or 0)
    await _log(root_id, "consume", -amount, currency, reason, bal, actor_agent_id, ref_id)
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
