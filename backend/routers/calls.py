"""Appel interne masqué — le client appelle l'agent via Twilio Voice
sans jamais voir le numéro réel (privacy, conforme RGPD).

POST /calls/bridge {transfer_id} → Twilio appelle le client, puis
bridge vers l'agent. Les deux numéros restent masqués derrière le
numéro Twilio de la plateforme.
"""
import logging
import os
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from core.db import db
from core.deps import get_current_user

router = APIRouter(tags=["calls"])
logger = logging.getLogger("sendbid.calls")

TWILIO_SID = os.getenv("TWILIO_ACCOUNT_SID")
TWILIO_TOKEN = os.getenv("TWILIO_AUTH_TOKEN")
TWILIO_FROM = os.getenv("TWILIO_FROM_NUMBER") or os.getenv("TWILIO_FROM_PHONE")
BACKEND_URL = os.getenv("BACKEND_URL", "").rstrip("/")


class BridgeIn(BaseModel):
    transfer_id: str


@router.post("/calls/bridge")
async def bridge_call(payload: BridgeIn, user: dict = Depends(get_current_user)):
    """Appel interne : Twilio appelle le client puis bridge vers l'agent.
    Aucun numéro réel n'est exposé côté client (masquage RGPD)."""
    if not (TWILIO_SID and TWILIO_TOKEN and TWILIO_FROM):
        raise HTTPException(status_code=503, detail="Service d'appel non configuré")
    # Client : on appelle son numéro enregistré
    caller_phone = user.get("phone")
    if not caller_phone:
        raise HTTPException(status_code=400, detail="Aucun numéro de téléphone sur votre compte")
    # Agent assigné au transfert
    t = await db.transfers.find_one({"id": payload.transfer_id, "user_id": user["id"]}, {"_id": 0, "agent_id": 1})
    if not t:
        raise HTTPException(status_code=404, detail="Transfert introuvable")
    agent = await db.agents.find_one({"id": t.get("agent_id")}, {"_id": 0, "phone": 1, "user_id": 1})
    agent_phone = (agent or {}).get("phone")
    if not agent_phone:
        raise HTTPException(status_code=400, detail="Numéro de l'agent indisponible")
    try:
        from twilio.rest import Client as TwilioClient
        from twilio.twiml.voice_response import VoiceResponse, Dial
        cli = TwilioClient(TWILIO_SID, TWILIO_TOKEN)
        resp = VoiceResponse()
        resp.say("SENDBID. Connexion à votre agent en cours.", language="fr-FR", voice="alice")
        d = Dial(caller_id=TWILIO_FROM, timeout=25)
        d.number(agent_phone)
        resp.append(d)
        call = cli.calls.create(to=caller_phone, from_=TWILIO_FROM, twiml=str(resp))
        return {"ok": True, "call_sid": call.sid, "status": call.status}
    except Exception as e:
        logger.warning(f"[calls] bridge failed: {e}")
        raise HTTPException(status_code=502, detail="Impossible d'établir l'appel pour le moment")


@router.get("/calls/{call_sid}/status")
async def call_status(call_sid: str, user: dict = Depends(get_current_user)):
    """Statut d'un appel en cours (pour l'UI : ringing / in-progress / completed)."""
    if not (TWILIO_SID and TWILIO_TOKEN):
        raise HTTPException(status_code=503, detail="Service d'appel non configuré")
    try:
        from twilio.rest import Client as TwilioClient
        cli = TwilioClient(TWILIO_SID, TWILIO_TOKEN)
        call = cli.calls(call_sid).fetch()
        return {"status": call.status, "duration": call.duration}
    except Exception:
        return {"status": "unknown"}
