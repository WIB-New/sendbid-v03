"""Sélection du portefeuille principal + multi-devises.

Modèle : un utilisateur peut détenir plusieurs wallets (un par devise).
Un seul est « principal » (`is_primary: True`) — c'est lui qui sert à
TOUTES les opérations financières existantes (recharge, retrait, P2P,
transferts, séquestre, cash agent…). Les autres sont des soldes de
détention dans d'autres devises, alimentés par conversion interne.

Règle d'or : aucun débit/crédit métier ne doit utiliser
`find_one({"user_id": ...})` sans préciser la devise — le résultat serait
arbitraire dès que l'utilisateur détient plusieurs devises.
"""
from typing import Optional

from core.db import db, now_utc, iso
from core.security import gen_id


async def primary_wallet(user_id: str, projection: Optional[dict] = None) -> Optional[dict]:
    """Le wallet principal de l'utilisateur (flag explicite, sinon le plus ancien).

    Le fallback sur `created_at` couvre les documents créés avant
    l'introduction du flag — la migration `ensure_primary_flags` les marque
    au démarrage, mais le code reste correct même si elle n'a pas encore tourné.
    """
    w = await db.wallets.find_one({"user_id": user_id, "is_primary": True}, projection or {"_id": 0})
    if w:
        return w
    return await db.wallets.find_one(
        {"user_id": user_id}, projection or {"_id": 0}, sort=[("created_at", 1)]
    )


def primary_filter(user_id: str) -> dict:
    """Filtre MongoDB ciblant le wallet principal — à utiliser dans les
    find_one_and_update / update_one des opérations financières."""
    return {"user_id": user_id, "is_primary": True}


async def wallet_for(user_id: str, currency: Optional[str] = None, projection: Optional[dict] = None) -> Optional[dict]:
    """Wallet dans `currency` si précisée (doit exister chez l'utilisateur),
    sinon le wallet principal. Permet aux opérations (recharge, retrait, P2P)
    d'agir sur la devise choisie par l'utilisateur tout en restant 100 %
    rétrocompatible quand aucune devise n'est fournie."""
    if currency:
        return await db.wallets.find_one(
            {"user_id": user_id, "currency": currency.upper()}, projection or {"_id": 0}
        )
    return await primary_wallet(user_id, projection)


async def list_wallets(user_id: str) -> list:
    """Tous les wallets de l'utilisateur, principal en premier."""
    ws = await db.wallets.find({"user_id": user_id}, {"_id": 0}).sort("created_at", 1).to_list(50)
    return sorted(ws, key=lambda w: 0 if w.get("is_primary") else 1)


async def open_wallet(user_id: str, currency: str, is_primary: bool = False) -> dict:
    """Crée un wallet dans une devise si absent. Idempotent."""
    existing = await db.wallets.find_one(
        {"user_id": user_id, "currency": currency}, {"_id": 0}
    )
    if existing:
        return existing
    doc = {
        "id": gen_id(), "user_id": user_id, "balance": 0.0,
        "currency": currency, "is_primary": is_primary,
        "created_at": iso(now_utc()),
    }
    await db.wallets.insert_one(doc)
    doc.pop("_id", None)
    return doc


async def ensure_wallet_indexes() -> None:
    """Aligne les index `wallets` avec le modèle multi-devises.

    L'ancien schéma imposait `user_id` UNIQUE (un seul wallet par
    utilisateur) — chaque insertion d'un second wallet provoquait un
    DuplicateKeyError (500). Le nouvel index est (user_id, currency)
    UNIQUE : un wallet par devise, plusieurs devises par utilisateur.
    Idempotent, appelé au démarrage."""
    try:
        existing = {idx["name"]: idx async for idx in db.wallets.list_indexes()}
        if "user_id_1" in existing:
            # Cet index legacy bloque tout second wallet — on le retire
            # même si la création du composé échoue ensuite.
            try:
                await db.wallets.drop_index("user_id_1")
            except Exception:
                pass
        await db.wallets.create_index(
            [("user_id", 1), ("currency", 1)], unique=True, name="user_id_currency_1"
        )
    except Exception as e:
        # Non bloquant : on loggue, l'app démarre quand même.
        import logging
        logging.getLogger("sendbid.wallets").warning("[wallets] migration index impossible: %s", e)


async def ensure_primary_flags() -> int:
    """Marque le wallet le plus ancien de chaque utilisateur comme principal.

    Idempotent : ne touche que les utilisateurs n'ayant AUCUN wallet
    avec `is_primary: True`. Appelé au démarrage du serveur.
    """
    cursor = db.wallets.aggregate([
        {"$sort": {"created_at": 1}},
        {"$group": {"_id": "$user_id", "first": {"$first": "$id"},
                    "has_primary": {"$max": {"$cond": [{"$eq": ["$is_primary", True]}, 1, 0]}}}},
        {"$match": {"has_primary": 0}},
    ])
    marked = 0
    async for row in cursor:
        if row.get("first"):
            await db.wallets.update_one({"id": row["first"]}, {"$set": {"is_primary": True}})
            marked += 1
    return marked
