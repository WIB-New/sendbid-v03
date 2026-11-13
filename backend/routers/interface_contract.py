"""Endpoints du contrat d'interface QR versionné — L3 refonte.

qr_scanned → client_confirmed → agent_finalized.

- L'agent scanne → /agent/scan/resolve crée la session (state qr_scanned).
- Le client confirme depuis SENDBID → /interface/sessions/{id}/confirm.
- L'agent finalise → /interface/sessions/{id}/finalize, qui délègue
  l'exécution aux endpoints existants (wallet-qr/complete).

Compatibilité : les anciens clients peuvent toujours appeler
wallet-qr/complete directement — le contrat est proposé, pas imposé,
jusqu'à la mise à jour des deux apps.
"""
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException

from core.deps import get_current_user
from services import interface_contract as ic

router = APIRouter(tags=["interface-contract"])


@router.get("/interface/sessions/pending")
async def pending_sessions(user: dict = Depends(get_current_user)):
    """Sessions QR en attente de confirmation — côté client SENDBID."""
    return {"sessions": await ic.pending_for_client(user["id"])}


@router.get("/interface/sessions/{session_id}")
async def get_session(session_id: str, user: dict = Depends(get_current_user)):
    sess = await ic.get_session(session_id)
    if not sess or user["id"] not in (sess.get("client_id"), sess.get("agent_id")):
        raise HTTPException(status_code=404, detail="Session introuvable")
    sess.pop("qr_token", None)
    return sess


@router.post("/interface/sessions/{session_id}/confirm")
async def confirm_session(session_id: str, user: dict = Depends(get_current_user)):
    """Le client confirme l'opération depuis son app — qr_scanned → client_confirmed."""
    sess = await ic.get_session(session_id)
    if not sess or sess.get("client_id") != user["id"]:
        raise HTTPException(status_code=404, detail="Session introuvable")
    return await ic.transition(session_id, "client_confirmed", actor_id=user["id"])


@router.post("/interface/sessions/{session_id}/cancel")
async def cancel_session(session_id: str, user: dict = Depends(get_current_user)):
    sess = await ic.get_session(session_id)
    if not sess or user["id"] not in (sess.get("client_id"), sess.get("agent_id")):
        raise HTTPException(status_code=404, detail="Session introuvable")
    return await ic.transition(session_id, "cancelled", actor_id=user["id"])


@router.post("/interface/sessions/{session_id}/finalize")
async def finalize_session(session_id: str, payload: Dict[str, Any] = None,
                           user: dict = Depends(get_current_user)):
    """L'agent exécute l'opération — exige client_confirmed.

    Délègue aux endpoints existants selon le kind : withdraw/recharge →
    wallet-qr/complete. Idempotent : renvoie la session déjà finalisée.
    """
    sess = await ic.get_session(session_id)
    if not sess or sess.get("agent_id") != user["id"]:
        raise HTTPException(status_code=404, detail="Session introuvable")
    if sess["state"] == "agent_finalized":
        return sess
    if sess["state"] != "client_confirmed":
        raise HTTPException(
            status_code=409,
            detail="En attente de la confirmation du client (qr_scanned → client_confirmed requis).",
        )
    kind = sess.get("kind")
    if kind in ("withdraw", "recharge"):
        from routers.agent.wallet_qr import complete_wallet_qr
        result = await complete_wallet_qr({"qr_token": sess["qr_token"]}, user)
    else:
        raise HTTPException(status_code=400, detail=f"Kind non finalisable ici : {kind}")
    sess = await ic.transition(session_id, "agent_finalized", actor_id=user["id"])
    return {**sess, "execution": result, "qr_token": None}
