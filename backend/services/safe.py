"""Écritures best-effort après mouvement d'argent.

Règle : une fois que l'argent a bougé (débit/crédit commités), une écriture
de traçabilité (journal, notification, broadcast) ne doit JAMAIS transformer
une opération réussie en 500 mensonger. On logue en critical pour que la
réconciliation manuelle puisse rattraper l'écriture manquante.
"""
import logging
from typing import Any, Awaitable, Optional

logger = logging.getLogger("sendbid.safe")


async def best_effort(coro: Awaitable[Any], label: str) -> bool:
    """Await `coro`; on failure, log critical and return False.

    Usage :
        await best_effort(db.wallet_tx.insert_one(tx),
                          f"wallet_tx user={uid} tx={tx['id']}")
    """
    try:
        await coro
        return True
    except Exception:
        logger.critical(f"[best-effort] ÉCRITURE MANQUANTE — {label}")
        return False
