"""Journal d'audit append-only — L1/P1 de la refonte.

Une entrée par action sensible : qui, quoi, quand, univers, scope, cible,
avant/après, appareil/IP. La collection `audit_log` n'est jamais mise à jour
ni purgée par l'application (rétention gérée par la politique pays — L4).
"""
import logging
from typing import Any, Optional

from core.db import db, now_utc, iso
from core.security import gen_id

logger = logging.getLogger("sendbid.audit")


async def audit(
    actor_id: str,
    action: str,
    *,
    universe: Optional[str] = None,
    scope: Optional[str] = None,
    target_type: Optional[str] = None,
    target_id: Optional[str] = None,
    before: Any = None,
    after: Any = None,
    ip: Optional[str] = None,
    device: Optional[str] = None,
    meta: Optional[dict] = None,
) -> None:
    """Insère une entrée d'audit. Ne lève jamais d'exception métier —
    un échec d'audit est logué mais ne bloque pas l'opération."""
    try:
        await db.audit_log.insert_one({
            "id": gen_id(),
            "ts": iso(now_utc()),
            "actor_id": actor_id,
            "action": action,
            "universe": universe,
            "scope": scope,
            "target_type": target_type,
            "target_id": target_id,
            "before": before,
            "after": after,
            "ip": ip,
            "device": device,
            "meta": meta or {},
        })
    except Exception as e:  # noqa: BLE001 — l'audit ne doit jamais casser le flux
        logger.error(f"[audit] insert failed action={action}: {type(e).__name__}: {e}")


async def audit_user(actor: dict, action: str, **kwargs) -> None:
    """Raccourci : audit depuis le document utilisateur résolu."""
    from core.permissions import user_universe, user_scope, SCOPE_LABELS

    await audit(
        actor.get("id", "?"),
        action,
        universe=user_universe(actor),
        scope=SCOPE_LABELS.get(user_scope(actor)),
        **kwargs,
    )
