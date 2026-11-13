"""Contrat d'interface QR versionné — L3 refonte (Avenant §6).

Cycle de vie d'une interaction client↔agent via QR :

    qr_scanned → client_confirmed → agent_finalized
                  ↘ cancelled / expired

- Chaque session porte `contract_version` (v1) — les changements futurs du
  protocole seront versionnés ici, jamais dans le token.
- Une session par QR scanné (idempotent : re-scan = même session).
- Le client DOIT confirmer depuis SON app avant que l'agent puisse finaliser :
  c'est la garde contre un agent qui monterait une opération sans consentement.
- L'exécution financière reste dans les endpoints existants
  (wallet-qr/complete, validate-code) — le contrat orchestre, il ne débite pas.
"""
from datetime import timedelta
from typing import Optional

from fastapi import HTTPException

from core.db import db, now_utc, iso
from core.security import gen_id

CONTRACT_VERSION = 1
SESSION_TTL = timedelta(minutes=15)

OPEN_STATES = {"qr_scanned", "client_confirmed"}
TERMINAL_STATES = {"agent_finalized", "cancelled", "expired"}


def _now():
    return now_utc()


async def _expire_if_needed(sess: Optional[dict]) -> Optional[dict]:
    if not sess:
        return None
    from datetime import datetime
    try:
        created = datetime.fromisoformat(str(sess["created_at"]).replace("Z", "+00:00"))
    except Exception:
        return sess
    if sess.get("state") in OPEN_STATES and _now() - created > SESSION_TTL:
        await db.interface_sessions.update_one(
            {"id": sess["id"], "state": {"$in": list(OPEN_STATES)}},
            {"$set": {"state": "expired", "expired_at": iso(_now())}},
        )
        sess["state"] = "expired"
    return sess


async def create_session(*, kind: str, qr_token: str, client_id: str, agent_id: str,
                         summary: dict) -> dict:
    """Idempotent : un même QR scanné par le même agent renvoie la session ouverte."""
    existing = await db.interface_sessions.find_one(
        {"qr_token": qr_token, "agent_id": agent_id, "state": {"$in": list(OPEN_STATES)}},
        {"_id": 0},
    )
    if existing:
        return await _expire_if_needed(existing) or existing
    sess = {
        "id": gen_id(),
        "contract_version": CONTRACT_VERSION,
        "kind": kind,
        "qr_token": qr_token,
        "client_id": client_id,
        "agent_id": agent_id,
        "state": "qr_scanned",
        "summary": summary,
        "created_at": iso(_now()),
        "history": [{"state": "qr_scanned", "at": iso(_now()), "by": agent_id}],
    }
    await db.interface_sessions.insert_one(sess)
    return {k: v for k, v in sess.items() if k != "_id"}


async def get_session(session_id: str) -> Optional[dict]:
    sess = await db.interface_sessions.find_one({"id": session_id}, {"_id": 0})
    return await _expire_if_needed(sess)


async def find_open_session(*, qr_token: str, agent_id: str) -> Optional[dict]:
    sess = await db.interface_sessions.find_one(
        {"qr_token": qr_token, "agent_id": agent_id, "state": {"$in": list(OPEN_STATES)}},
        {"_id": 0},
    )
    return await _expire_if_needed(sess)


async def transition(session_id: str, to_state: str, *, actor_id: str) -> dict:
    """Transition d'état avec garde — idempotent si déjà dans l'état cible."""
    sess = await get_session(session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Session d'interface introuvable")
    if sess["state"] == to_state:
        return sess
    allowed = {
        "client_confirmed": {"qr_scanned"},
        "agent_finalized": {"client_confirmed"},
        "cancelled": OPEN_STATES,
    }
    if sess["state"] in TERMINAL_STATES or sess["state"] not in allowed.get(to_state, set()):
        raise HTTPException(
            status_code=409,
            detail=f"Transition impossible : {sess['state']} → {to_state}",
        )
    await db.interface_sessions.update_one(
        {"id": session_id, "state": sess["state"]},
        {
            "$set": {"state": to_state, f"{to_state}_at": iso(_now())},
            "$push": {"history": {"state": to_state, "at": iso(_now()), "by": actor_id}},
        },
    )
    sess["state"] = to_state
    return sess


async def pending_for_client(client_id: str) -> list:
    """Sessions en attente de confirmation côté client (polling app SENDBID)."""
    rows = await db.interface_sessions.find(
        {"client_id": client_id, "state": "qr_scanned"},
        {"_id": 0, "qr_token": 0},
    ).sort("created_at", -1).to_list(20)
    out = []
    for r in rows:
        r = await _expire_if_needed(r)
        if r and r.get("state") == "qr_scanned":
            out.append(r)
    return out
