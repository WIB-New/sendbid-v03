"""Notifications router (also exposes create_notification helper used by other routers)."""
import logging
from typing import Optional

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from datetime import timedelta

from core.db import db, now_utc, iso
from core.deps import get_current_user
from core.security import gen_id
from services import push as push_service

router = APIRouter(prefix="/notifications", tags=["notifications"])


class RegisterTokenIn(BaseModel):
    token: str
    platform: Optional[str] = None      # "ios" | "android" | "web"
    device_name: Optional[str] = None
    provider: Optional[str] = None      # "expo" | "fcm"


async def create_notification(user_id: str, title: str, body: str, type_: str = "info", data: Optional[dict] = None):
    """Persist an in-app notification AND dispatch a push notification (best-effort).

    Jamais d'exception propagée : une notification ne doit pas transformer
    une opération financière réussie en erreur 500 mensongère."""
    # Normalisation : plusieurs callers passent l'ID en string (ex.
    # create_notification(..., "transfer", transfer_id)). Sans ça, le
    # frontend énumère les caractères de la chaîne dans la carte DÉTAILS.
    if isinstance(data, str):
        data = {"transfer_id": data}
    try:
        # Dédup globale : le même événement appelé 2× (race accept/bid, retry
        # client, double transition de statut) ne produit qu'une seule notif.
        # Fenêtre 60 s sur (user_id, title, body) strictement identiques —
        # les vrais événements distincts (montant/code différents) passent.
        recent = await db.notifications.find_one(
            {"user_id": user_id, "title": title, "body": body,
             "created_at": {"$gte": iso(now_utc() - timedelta(seconds=60))}},
            {"_id": 0, "id": 1},
        )
        if recent:
            return recent["id"]
        nid = gen_id()
        await db.notifications.insert_one({
            "id": nid, "user_id": user_id,
            "title": title, "body": body, "type": type_,
            "data": data or {},
            "read": False, "created_at": iso(now_utc()),
        })
    except Exception:  # noqa: BLE001
        logging.getLogger("sendbid.notifications").critical(
            f"[notif] ÉCRITURE MANQUANTE user={user_id} title={title!r}")
        return None
    try:
        await push_service.send_to_user(db, user_id, title, body, data or {"type": type_})
    except Exception:  # noqa: BLE001
        # Push is best-effort; never block the in-app notification on a push failure
        pass


@router.get("")
async def list_notifs(request: Request, user: dict = Depends(get_current_user)):
    """Notifications : sans ?page → liste brute 30 dernières (rétrocompatible
    avec l'app qui attend un tableau). Avec ?page=N → payload paginé."""
    SIZE = 30
    if "page" in request.query_params:
        try:
            page = max(1, int(request.query_params.get("page", 1)))
        except ValueError:
            page = 1
        total = await db.notifications.count_documents({"user_id": user["id"]})
        items = await (db.notifications.find({"user_id": user["id"]}, {"_id": 0})
                       .sort("created_at", -1).skip((page - 1) * SIZE).to_list(SIZE))
        return {"items": items, "page": page, "total": total,
                "has_more": page * SIZE < total}
    return await (db.notifications.find({"user_id": user["id"]}, {"_id": 0})
                  .sort("created_at", -1).to_list(SIZE))


@router.delete("/{nid}")
async def delete_notif(nid: str, user: dict = Depends(get_current_user)):
    """Supprimer une notification de sa boîte (soft = suppression réelle côté
    compte utilisateur uniquement)."""
    await db.notifications.delete_one({"id": nid, "user_id": user["id"]})
    return {"ok": True}


@router.delete("")
async def delete_all_notifs(user: dict = Depends(get_current_user)):
    """Tout effacer — vidage complet de la boîte de l'utilisateur."""
    r = await db.notifications.delete_many({"user_id": user["id"]})
    return {"ok": True, "deleted": r.deleted_count}


@router.post("/{nid}/read")
async def read_notif(nid: str, user: dict = Depends(get_current_user)):
    await db.notifications.update_one({"id": nid, "user_id": user["id"]}, {"$set": {"read": True}})
    return {"ok": True}


@router.post("/read-all")
async def read_all(user: dict = Depends(get_current_user)):
    await db.notifications.update_many({"user_id": user["id"]}, {"$set": {"read": True}})
    return {"ok": True}


@router.post("/register-token")
async def register_token(payload: RegisterTokenIn, user: dict = Depends(get_current_user)):
    """Upsert a push token for the current user (per device)."""
    provider = payload.provider or ("expo" if push_service.is_expo_token(payload.token) else "fcm")
    await db.push_tokens.update_one(
        {"token": payload.token},
        {"$set": {
            "user_id": user["id"],
            "token": payload.token,
            "provider": provider,
            "platform": payload.platform,
            "device_name": payload.device_name,
            "active": True,
            "updated_at": iso(now_utc()),
        }, "$setOnInsert": {"created_at": iso(now_utc())}},
        upsert=True,
    )
    return {"ok": True, "provider": provider}


@router.post("/unregister-token")
async def unregister_token(payload: RegisterTokenIn, user: dict = Depends(get_current_user)):
    await db.push_tokens.update_one(
        {"token": payload.token, "user_id": user["id"]},
        {"$set": {"active": False, "updated_at": iso(now_utc())}},
    )
    return {"ok": True}


@router.post("/test-push")
async def test_push(user: dict = Depends(get_current_user)):
    """Send a test push to all of the current user's registered tokens.

    Useful for QA after registering an Expo or FCM token. Returns per-token results.
    """
    results = await push_service.send_to_user(
        db,
        user["id"],
        title="🔔 SENDBID — Test push",
        body="Si vous voyez ce message, vos notifications sont bien configurées.",
        data={"type": "test"},
        respect_prefs=False,
    )
    return {"ok": True, "sent": len(results), "results": results}
