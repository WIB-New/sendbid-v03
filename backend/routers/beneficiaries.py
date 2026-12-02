"""Beneficiaries CRUD (max 100 per user)."""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from core.db import db, now_utc, iso, clean_doc
from core.deps import get_current_user
from core.security import gen_id

router = APIRouter(prefix="/beneficiaries", tags=["beneficiaries"])


class BeneficiaryIn(BaseModel):
    # Identité
    full_name: str
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    # Adresse
    country: str
    city: Optional[str] = None
    address: Optional[str] = None
    po_box: Optional[str] = None
    postal_code: Optional[str] = None
    # Devise / relation
    currency: Optional[str] = None
    relation: Optional[str] = None
    # Mode de remise par défaut
    default_delivery_mode: Optional[str] = "cash"  # cash | bank | momo
    # Coordonnées bancaires
    bank_name: Optional[str] = None
    iban: Optional[str] = None
    bic_swift: Optional[str] = None
    bank_account: Optional[str] = None  # legacy
    account_holder: Optional[str] = None
    # Pièce d'identité du bénéficiaire (retrait espèces)
    id_type: Optional[str] = None
    id_number: Optional[str] = None
    # Mobile money
    momo_operator: Optional[str] = None
    momo_phone: Optional[str] = None
    momo_number: Optional[str] = None  # legacy alias


@router.get("")
async def list_beneficiaries(user: dict = Depends(get_current_user), page: int = 0):
    """Bénéficiaires. Sans ?page → liste brute (rétrocompatible).
    Avec ?page=N → payload paginé (50/page) pour le scroll infini."""
    if page:
        page = max(1, page)
        total = await db.beneficiaries.count_documents({"user_id": user["id"]})
        items = await (db.beneficiaries.find({"user_id": user["id"]}, {"_id": 0})
                       .sort("created_at", -1).skip((page - 1) * 50).to_list(50))
        return {"items": items, "page": page, "total": total, "has_more": page * 50 < total}
    bens = await db.beneficiaries.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)

    # Historique de relation (retour boss) : pour chaque bénéficiaire, nombre
    # d'envois, total envoyé et date du dernier transfert — « est-ce que j'ai
    # déjà envoyé à cette personne, et il y a combien de temps ? ».
    try:
        txs = await db.transfers.find(
            {"user_id": user["id"]},
            {"_id": 0, "beneficiary": 1, "created_at": 1, "send_amount": 1},
        ).to_list(2000)
        stats: dict = {}
        for tx in txs:
            ben = tx.get("beneficiary") or {}
            keys = [k for k in (ben.get("id"), (ben.get("phone") or "").strip()) if k]
            for k in keys:
                st = stats.setdefault(k, {"count": 0, "total": 0.0, "last": None})
                st["count"] += 1
                try:
                    st["total"] += float(tx.get("send_amount") or 0)
                except (TypeError, ValueError):
                    pass
                ca = tx.get("created_at")
                if ca and (st["last"] is None or str(ca) > str(st["last"])):
                    st["last"] = ca
        for b in bens:
            st = stats.get(b.get("id")) or stats.get((b.get("phone") or "").strip())
            if st:
                b["transfer_count"] = st["count"]
                b["total_sent"] = round(st["total"], 2)
                b["last_transfer_at"] = iso(st["last"]) if st["last"] and not isinstance(st["last"], str) else st["last"]
            else:
                b["transfer_count"] = 0
                b["total_sent"] = 0
                b["last_transfer_at"] = None
    except Exception:
        pass  # les stats sont un plus — jamais bloquant pour la liste

    return bens


@router.get("/{bid}")
async def get_beneficiary(bid: str, user: dict = Depends(get_current_user)):
    """v2 — Endpoint manquant qui causait l'écran 'Chargement…' figé côté UI."""
    b = await db.beneficiaries.find_one({"id": bid, "user_id": user["id"]}, {"_id": 0})
    if not b:
        raise HTTPException(status_code=404, detail="Bénéficiaire introuvable")
    return clean_doc(b)


@router.put("/{bid}")
async def update_beneficiary(bid: str, payload: BeneficiaryIn, user: dict = Depends(get_current_user)):
    """v2 — Mise à jour des champs d'un bénéficiaire (les coordonnées modifiables côté UI)."""
    b = await db.beneficiaries.find_one({"id": bid, "user_id": user["id"]})
    if not b:
        raise HTTPException(status_code=404, detail="Bénéficiaire introuvable")
    data = payload.model_dump(exclude_unset=True)
    # Compat momo (mêmes règles que sur create)
    if not data.get("momo_phone") and data.get("momo_number"):
        data["momo_phone"] = data["momo_number"]
    if not data.get("momo_number") and data.get("momo_phone"):
        data["momo_number"] = data["momo_phone"]
    data["updated_at"] = iso(now_utc())
    await db.beneficiaries.update_one({"id": bid, "user_id": user["id"]}, {"$set": data})
    updated = await db.beneficiaries.find_one({"id": bid, "user_id": user["id"]}, {"_id": 0})
    return clean_doc(updated)


@router.post("")
async def create_beneficiary(payload: BeneficiaryIn, user: dict = Depends(get_current_user)):
    count = await db.beneficiaries.count_documents({"user_id": user["id"]})
    if count >= 100:
        raise HTTPException(status_code=400, detail="Limite de 100 bénéficiaires atteinte")
    data = payload.model_dump()
    # Compat momo: accept either momo_phone or momo_number
    if not data.get("momo_phone") and data.get("momo_number"):
        data["momo_phone"] = data["momo_number"]
    if not data.get("momo_number") and data.get("momo_phone"):
        data["momo_number"] = data["momo_phone"]
    if data.get("phone"):
        from services.phone import phone_match_digits
        data["phone_digits"] = phone_match_digits(data["phone"])
        # Déduplication : même téléphone = même bénéficiaire — on renvoie
        # la fiche existante au lieu de créer un doublon (scan SBTag d'un
        # bénéficiaire déjà enregistré).
        existing = await db.beneficiaries.find_one(
            {"user_id": user["id"], "phone_digits": data["phone_digits"]}, {"_id": 0})
        if existing:
            # Le match téléphone peut pointer vers une fiche d'un NOM différent
            # (numéro re-partagé, fiche renommée…) — l'utilisateur ne la
            # reconnaît pas dans sa liste. Dans ce cas on autorise la création.
            ename = (existing.get("name") or existing.get("full_name") or "").strip().lower()
            nname = (data.get("name") or data.get("full_name") or "").strip().lower()
            if ename and nname and ename != nname:
                existing = None
        if existing:
            existing["already_exists"] = True
            return clean_doc(existing)
    doc = {"id": gen_id(), "user_id": user["id"], **data, "favorite": False, "created_at": iso(now_utc())}
    await db.beneficiaries.insert_one(dict(doc))
    return clean_doc(dict(doc))


@router.post("/{bid}/toggle-favorite")
async def toggle_favorite(bid: str, user: dict = Depends(get_current_user)):
    b = await db.beneficiaries.find_one({"id": bid, "user_id": user["id"]})
    if not b:
        raise HTTPException(status_code=404, detail="Bénéficiaire introuvable")
    new_val = not bool(b.get("favorite", False))
    await db.beneficiaries.update_one({"id": bid, "user_id": user["id"]}, {"$set": {"favorite": new_val}})
    return {"ok": True, "favorite": new_val}


@router.delete("/{bid}")
async def delete_beneficiary(bid: str, user: dict = Depends(get_current_user)):
    await db.beneficiaries.delete_one({"id": bid, "user_id": user["id"]})
    return {"ok": True}
