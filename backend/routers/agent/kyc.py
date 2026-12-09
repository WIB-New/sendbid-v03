"""Dossier KYC agent — pièces justificatives (maquette « Dossier KYC »).

Pièces attendues : CNI recto, CNI verso, selfie avec pièce, justificatif
d'adresse. Upload en base64 JSON (web + natif, sans multipart) — même stockage
`kyc_documents` que le KYC corporate, référencé par `doc://{id}` côté agent.
La lecture des octets passe par l'endpoint existant GET /kyc/corporate/document/{id}
(owner ou staff). Quand les 4 pièces sont présentes, `kyc_docs_complete`
passe à True : l'équipe conformité sait que le dossier est examinable.

Endpoints :
- GET  /agent/kyc            → état du dossier (tier, statut, pièces déposées)
- POST /agent/kyc/document   → déposer/remplacer une pièce
"""
import base64
from typing import Any, Dict

from fastapi import Depends, HTTPException
from pydantic import BaseModel, Field

from core.db import db, now_utc, iso
from core.deps import get_current_user
from core.security import gen_id

from . import router

_MAX_DOC_BYTES = 5 * 1024 * 1024  # 5 Mo — même garde-fou que le KYC corporate
_ALLOWED_MIME = {"application/pdf", "image/jpeg", "image/png"}

# Ordre d'affichage = ordre de la maquette
DOC_KINDS = ("id_front", "id_back", "selfie", "proof_address")
_KIND_LABELS = {
    "id_front": "Pièce d'identité — recto",
    "id_back": "Pièce d'identité — verso",
    "selfie": "Selfie avec la pièce",
    "proof_address": "Justificatif d'adresse",
}


async def _get_agent(user: Dict[str, Any]) -> Dict[str, Any]:
    agent = await db.agents.find_one({"user_id": user["id"]}, {"_id": 0})
    if not agent:
        raise HTTPException(status_code=403, detail="Compte agent introuvable")
    return agent


class AgentDocIn(BaseModel):
    kind: str = Field(..., description="|".join(DOC_KINDS))
    filename: str = ""
    content_type: str
    data_base64: str


@router.get("/kyc")
async def get_agent_kyc(user: Dict[str, Any] = Depends(get_current_user)):
    """État du dossier agent : niveau, statut de modération et pièces déposées."""
    agent = await _get_agent(user)
    docs = agent.get("kyc_docs") or {}
    return {
        "kyc_tier": agent.get("kyc_tier", 0),
        "kyc_status": agent.get("kyc_status"),
        "status": agent.get("status"),
        "suspended": bool(agent.get("suspended")),
        "docs_complete": all(k in docs for k in DOC_KINDS),
        "required": [
            {"kind": k, "label": _KIND_LABELS[k],
             "uploaded": k in docs,
             "filename": (docs.get(k) or {}).get("filename"),
             "uploaded_at": (docs.get(k) or {}).get("uploaded_at")}
            for k in DOC_KINDS
        ],
    }


@router.post("/kyc/document")
async def upload_agent_kyc_document(payload: AgentDocIn, user: Dict[str, Any] = Depends(get_current_user)):
    """Dépose (ou remplace) une pièce du dossier agent."""
    if payload.kind not in DOC_KINDS:
        raise HTTPException(status_code=400, detail="Type de pièce inconnu")
    if payload.content_type not in _ALLOWED_MIME:
        raise HTTPException(status_code=400, detail="Format accepté : PDF, JPG ou PNG")
    try:
        raw = base64.b64decode(payload.data_base64, validate=True)
    except Exception:
        raise HTTPException(status_code=400, detail="Fichier illisible (base64 invalide)")
    if not raw or len(raw) > _MAX_DOC_BYTES:
        raise HTTPException(status_code=400, detail="Fichier trop lourd — 5 Mo maximum")

    agent = await _get_agent(user)
    doc_id = gen_id()
    await db.kyc_documents.insert_one({
        "id": doc_id, "user_id": user["id"], "agent_id": agent["id"],
        "kind": payload.kind, "label": _KIND_LABELS[payload.kind],
        "filename": (payload.filename or "document")[:200],
        "content_type": payload.content_type,
        "data": payload.data_base64,
        "size": len(raw),
        "created_at": iso(now_utc()),
    })
    await db.agents.update_one(
        {"id": agent["id"]},
        {"$set": {
            f"kyc_docs.{payload.kind}": {
                "url": f"doc://{doc_id}",
                "filename": (payload.filename or "document")[:200],
                "uploaded_at": iso(now_utc()),
            },
            "kyc_docs_submitted_at": iso(now_utc()),
        }},
    )
    docs = (agent.get("kyc_docs") or {})
    docs[payload.kind] = True
    return {
        "ok": True, "id": doc_id, "url": f"doc://{doc_id}",
        "docs_complete": all(k in docs for k in DOC_KINDS),
    }
