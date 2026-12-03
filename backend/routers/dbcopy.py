"""Utilitaire one-shot staging — copie la DB production vers le staging.

SÉCURITÉ : protégé par DB_COPY_TOKEN (env). Présent uniquement sur la branche
V4/staging — ne jamais merger tel quel vers la production V3.
Une fois la copie faite, ce fichier doit être supprimé.
"""
import os
import logging
from fastapi import APIRouter, HTTPException
from pymongo import MongoClient

logger = logging.getLogger("sendbid.dbcopy")
router = APIRouter(prefix="/dbcopy", tags=["dbcopy"])

BATCH = 500


@router.post("/run")
async def run_copy(token: str):
    expected = os.getenv("DB_COPY_TOKEN", "")
    if not expected or token != expected:
        raise HTTPException(status_code=403, detail="forbidden")

    src_url = os.getenv("COPY_SOURCE_MONGO_URL", "")
    src_db_name = os.getenv("COPY_SOURCE_DB", "sendbid")
    dst_url = os.getenv("MONGO_URL", "")
    dst_db_name = os.getenv("DB_NAME", "sendbid_staging")
    if not src_url or not dst_url:
        raise HTTPException(status_code=400, detail="COPY_SOURCE_MONGO_URL ou MONGO_URL manquant")

    import asyncio

    def _copy():
        # pymongo synchrone volontairement (one-shot, indépendant du driver async)
        src = MongoClient(src_url, serverSelectionTimeoutMS=8000)[src_db_name]
        dst = MongoClient(dst_url, serverSelectionTimeoutMS=8000)[dst_db_name]
        report = {}
        for name in src.list_collection_names():
            if name.startswith("system."):
                continue
            try:
                dst[name].drop()
                total = 0
                batch = []
                for doc in src[name].find({}):
                    batch.append(doc)
                    if len(batch) >= BATCH:
                        dst[name].insert_many(batch)
                        total += len(batch)
                        batch = []
                if batch:
                    dst[name].insert_many(batch)
                    total += len(batch)
                report[name] = total
                logger.info(f"[dbcopy] {name}: {total} docs")
            except Exception as e:
                report[name] = f"ERREUR: {e}"
                logger.error(f"[dbcopy] {name}: {e}")
        return report

    report = await asyncio.to_thread(_copy)
    return {"status": "done", "collections": report}
