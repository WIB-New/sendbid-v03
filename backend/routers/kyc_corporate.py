"""KYC Corporate (Personnes morales) router — v6.

3 niveaux :
- Niveau 1 : Infos de base (raison sociale, forme, RCS/SIRET, pays, contact)
- Niveau 2 : Documents légaux (Kbis, statuts, attestation fiscale, liste bénéficiaires effectifs)
- Niveau 3 : Représentant légal (ID + selfie + preuve d'adresse)
"""
import base64
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel

from core.db import db, now_utc, iso
from core.deps import get_current_user
from core.security import gen_id
from core.config import IS_PROD
from routers.notifications import create_notification

router = APIRouter(prefix="/kyc/corporate", tags=["kyc-corporate"])

_MAX_DOC_BYTES = 5 * 1024 * 1024  # 5 Mo — PDF/JPG KYC, garde-fou base64 (~6,7 Mo)
_ALLOWED_MIME = {"application/pdf", "image/jpeg", "image/png"}


class Level1In(BaseModel):
    legal_name: str
    entity_type: str  # SAS/SA/SARL/EURL/Association/ONG/Autre
    registration_number: str  # SIRET/RCS/num. association
    country: str  # ISO 2
    registration_date: Optional[str] = None
    legal_address: Optional[str] = None
    legal_city: Optional[str] = None
    legal_postal_code: Optional[str] = None
    activity_code: Optional[str] = None  # NAF/NACE
    contact_email: str
    contact_phone: str


class Level2In(BaseModel):
    kbis_url: str  # base64 ou URL temporaire
    statutes_url: str
    tax_attestation_url: Optional[str] = None
    ubos: List[dict]  # Bénéficiaires effectifs : [{full_name, dob, nationality, ownership_pct}]


class Level3In(BaseModel):
    representative_full_name: str
    representative_dob: str
    representative_nationality: str
    representative_role: str  # président/gérant/directeur
    id_front_url: str
    id_back_url: Optional[str] = None
    selfie_url: str
    address_proof_url: str


class DocumentIn(BaseModel):
    filename: str
    content_type: str  # application/pdf | image/jpeg | image/png
    data_base64: str


async def _get_or_create(user_id: str) -> dict:
    doc = await db.kyc_corporate.find_one({"user_id": user_id}, {"_id": 0})
    if doc:
        return doc
    doc = {
        "id": gen_id(), "user_id": user_id,
        "level": 0, "status": "NOT_STARTED",
        "created_at": iso(now_utc()),
    }
    await db.kyc_corporate.insert_one(dict(doc))
    return doc


@router.get("")
async def get_status(user: dict = Depends(get_current_user)):
    return await _get_or_create(user["id"])


@router.post("/document")
async def upload_document(payload: DocumentIn, user: dict = Depends(get_current_user)):
    """Upload d'une pièce KYC (base64 JSON — marche web + natif sans FormData).
    Stockée en base `kyc_documents`, référencée ensuite par `doc://{id}` dans
    les champs *_url des niveaux 2/3 — fini les `demo://` factices : la revue
    conformité a désormais de vraies pièces à examiner."""
    if payload.content_type not in _ALLOWED_MIME:
        raise HTTPException(status_code=400, detail="Format accepté : PDF, JPG ou PNG")
    try:
        raw = base64.b64decode(payload.data_base64, validate=True)
    except Exception:
        raise HTTPException(status_code=400, detail="Fichier illisible (base64 invalide)")
    if not raw or len(raw) > _MAX_DOC_BYTES:
        raise HTTPException(status_code=400, detail="Fichier trop lourd — 5 Mo maximum")
    doc_id = gen_id()
    await db.kyc_documents.insert_one({
        "id": doc_id, "user_id": user["id"],
        "filename": (payload.filename or "document")[:200],
        "content_type": payload.content_type,
        "data": payload.data_base64,
        "size": len(raw),
        "created_at": iso(now_utc()),
    })
    return {"ok": True, "id": doc_id, "url": f"doc://{doc_id}"}


@router.get("/document/{doc_id}")
async def get_document(doc_id: str, user: dict = Depends(get_current_user)):
    """Lecture d'une pièce — propriétaire ou admin/conformité uniquement."""
    doc = await db.kyc_documents.find_one({"id": doc_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Document introuvable")
    is_owner = doc.get("user_id") == user.get("id")
    is_staff = user.get("role") in ("admin", "super_admin", "compliance") or user.get("is_admin")
    if not (is_owner or is_staff):
        raise HTTPException(status_code=403, detail="Accès refusé")
    raw = base64.b64decode(doc["data"])
    return Response(
        content=raw, media_type=doc["content_type"],
        headers={"Content-Disposition": f'inline; filename="{doc["filename"]}"'},
    )


@router.post("/level1")
async def submit_level1(payload: Level1In, user: dict = Depends(get_current_user)):
    await _get_or_create(user["id"])
    await db.kyc_corporate.update_one(
        {"user_id": user["id"]},
        {"$set": {
            "level1": payload.model_dump(),
            "level": 1,
            "status": "PENDING_REVIEW",
            "level1_submitted_at": iso(now_utc()),
        }},
    )
    return {"ok": True, "level": 1, "status": "PENDING_REVIEW"}


async def _check_doc_url(url: Optional[str], user_id: str, label: str):
    """Vérifie qu'une référence doc:// existe et appartient à l'utilisateur —
    sinon n'importe qui référencerait la pièce d'un autre client."""
    if not url:
        return
    if not url.startswith("doc://"):
        raise HTTPException(status_code=400, detail=f"{label} : téléversez d'abord le document")
    ref = await db.kyc_documents.find_one({"id": url[6:]}, {"_id": 0, "user_id": 1})
    if not ref or ref.get("user_id") != user_id:
        raise HTTPException(status_code=400, detail=f"{label} : document invalide")


@router.post("/level2")
async def submit_level2(payload: Level2In, user: dict = Depends(get_current_user)):
    cur = await _get_or_create(user["id"])
    if (cur.get("level") or 0) < 1:
        raise HTTPException(status_code=400, detail="Complétez d'abord le Niveau 1")
    await _check_doc_url(payload.kbis_url, user["id"], "Kbis")
    await _check_doc_url(payload.statutes_url, user["id"], "Statuts")
    await _check_doc_url(payload.tax_attestation_url, user["id"], "Attestation fiscale")
    await db.kyc_corporate.update_one(
        {"user_id": user["id"]},
        {"$set": {
            "level2": payload.model_dump(),
            "level": 2,
            "status": "PENDING_REVIEW",
            "level2_submitted_at": iso(now_utc()),
        }},
    )
    return {"ok": True, "level": 2, "status": "PENDING_REVIEW"}


@router.post("/level3")
async def submit_level3(payload: Level3In, user: dict = Depends(get_current_user)):
    cur = await _get_or_create(user["id"])
    if (cur.get("level") or 0) < 2:
        raise HTTPException(status_code=400, detail="Complétez d'abord les Niveaux 1 et 2")
    await _check_doc_url(payload.id_front_url, user["id"], "Pièce d'identité")
    await _check_doc_url(payload.id_back_url, user["id"], "Pièce d'identité verso")
    await _check_doc_url(payload.selfie_url, user["id"], "Selfie")
    await _check_doc_url(payload.address_proof_url, user["id"], "Preuve d'adresse")
    await db.kyc_corporate.update_one(
        {"user_id": user["id"]},
        {"$set": {
            "level3": payload.model_dump(),
            "level": 3,
            "status": "PENDING_REVIEW",
            "level3_submitted_at": iso(now_utc()),
        }},
    )
    if IS_PROD:
        # JAMAIS d'auto-approbation en production : un plafond corporate de
        # 500 k€/an ne peut pas être débloqué sur des documents non relus.
        # Le dossier reste PENDING_REVIEW jusqu'à validation par l'équipe
        # conformité (endpoint admin de revue à brancher).
        try:
            await create_notification(
                user["id"], "Dossier entreprise reçu",
                "Votre dossier est en cours d'examen par notre équipe de conformité — réponse sous 48 h.",
                "kyc", user["id"],
            )
        except Exception:
            pass
        return {"ok": True, "level": 3, "status": "PENDING_REVIEW"}
    # Dev/démo uniquement : auto-approbation pour les démonstrations.
    await db.kyc_corporate.update_one(
        {"user_id": user["id"]},
        {"$set": {"status": "APPROVED", "approved_at": iso(now_utc())}},
    )
    # Unlock corporate limits : 500k EUR annuel
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {"corporate_verified": True, "corporate_limit_annual": 500000}},
    )
    return {"ok": True, "level": 3, "status": "APPROVED"}
