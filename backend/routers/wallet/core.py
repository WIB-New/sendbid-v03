"""Wallet operations module."""
import logging
import math
from datetime import timedelta
from typing import Optional

from fastapi import Depends, HTTPException
from pymongo.errors import DuplicateKeyError

logger = logging.getLogger("sendbid.wallet")

from core.db import db, now_utc, iso
from core.deps import get_current_user, require_verified_user, require_transaction_auth
from core.security import gen_id, sign_qr_payload
from routers.notifications import create_notification
from services.labels import enrich_tx
from services import fx

from services.wallets import primary_wallet, list_wallets, open_wallet

from . import router

import re
_CURRENCY_RE = re.compile(r"^[A-Z]{3}$")


def _valid_currency(ccy: str) -> str:
    c = (ccy or "").strip().upper()
    if not _CURRENCY_RE.match(c):
        raise HTTPException(status_code=400, detail="Code devise invalide")
    return c


@router.get("")
async def get_wallet(user: dict = Depends(get_current_user)):
    wallet = await primary_wallet(user["id"])
    if not wallet:
        return wallet
    # Devise préférée d'affichage : le solde reste libellé dans la devise réelle
    # du wallet ; on joint seulement une estimation dans la devise choisie en
    # paramètres (jamais un solde de substitution).
    pref = (user.get("secondary_currency") or user.get("default_currency") or "").upper()
    if pref and pref != wallet.get("currency"):
        try:
            wallet["preferred_currency"] = pref
            wallet["preferred_estimate"] = round(
                await fx.convert(float(wallet.get("balance") or 0), wallet.get("currency"), pref), 2)
        except Exception:
            pass  # FX indisponible → on renvoie le solde réel seul
    # Multi-devises : la liste complète de ses wallets (principal en premier).
    try:
        wallet["wallets"] = await list_wallets(user["id"])
    except Exception:
        wallet["wallets"] = [wallet]
    return wallet


@router.get("/list")
async def get_wallets(user: dict = Depends(get_current_user)):
    """Tous les portefeuilles de l'utilisateur (un par devise), principal d'abord."""
    return await list_wallets(user["id"])


@router.post("/open")
async def open_currency_wallet(payload: dict, user: dict = Depends(get_current_user)):
    """Ouvre un portefeuille dans une nouvelle devise (solde 0, non principal).

    Le wallet principal (celui créé à l'inscription) reste le seul utilisé
    pour les opérations ; les wallets additionnels se nourrissent par
    conversion interne."""
    ccy = _valid_currency(payload.get("currency"))
    existing = await db.wallets.find_one({"user_id": user["id"], "currency": ccy}, {"_id": 0})
    if existing:
        raise HTTPException(status_code=409, detail=f"Vous avez déjà un portefeuille en {ccy}")
    # Taux doit exister pour cette devise — sinon le wallet serait inutilisable
    await fx.rate_per_eur(ccy)
    try:
        doc = await open_wallet(user["id"], ccy)
    except DuplicateKeyError:
        # Course : une 2e requête /open simultanée a inséré entre le check et l'insert
        raise HTTPException(status_code=409, detail=f"Vous avez déjà un portefeuille en {ccy}")
    return {"ok": True, "wallet": doc}


@router.get("/convert-quote")
async def convert_quote(from_: str = "", to: str = "", amount: float = 0,
                        user: dict = Depends(get_current_user)):
    """Cotation de conversion interne : taux réel + montant crédité, sans rien débiter."""
    src, dst = _valid_currency(from_ or ""), _valid_currency(to or "")
    if src == dst:
        raise HTTPException(status_code=400, detail="Choisissez deux devises différentes")
    if not amount or amount <= 0:
        raise HTTPException(status_code=400, detail="Montant invalide")
    rate = await fx.cross_rate(src, dst)
    credited = await fx.convert(amount, src, dst)
    return {"from": src, "to": dst, "amount": amount, "rate": rate, "credited": credited}


@router.post("/convert")
async def convert_between_wallets(payload: dict, user: dict = Depends(require_verified_user)):
    """Conversion interne entre DEUX portefeuilles du MÊME utilisateur.

    Débit atomique du wallet source (solde suffisant exigé), crédit du wallet
    destination (créé à la volée si absent), deux écritures de journal
    (convert_out / convert_in) pour la traçabilité comptable. Aucune somme
    ne quitte la plateforme : c'est un échange entre ses propres soldes."""
    src, dst = _valid_currency(payload.get("from_currency")), _valid_currency(payload.get("to_currency"))
    if src == dst:
        raise HTTPException(status_code=400, detail="Choisissez deux devises différentes")
    try:
        amount = float(payload.get("amount") or 0)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Montant invalide")
    if not math.isfinite(amount) or amount <= 0:
        raise HTTPException(status_code=400, detail="Montant invalide")
    await require_transaction_auth(user["id"], payload.get("pin"), payload.get("transaction_token"))

    src_wallet = await db.wallets.find_one({"user_id": user["id"], "currency": src})
    if not src_wallet:
        raise HTTPException(status_code=404, detail=f"Aucun portefeuille en {src}")

    rate = await fx.cross_rate(src, dst)
    credited_amount = await fx.convert(amount, src, dst)
    if credited_amount <= 0:
        raise HTTPException(status_code=400, detail="Montant trop faible après conversion")

    # Débit conditionnel atomique du wallet SOURCE (devise incluse dans le filtre)
    debited = await db.wallets.find_one_and_update(
        {"user_id": user["id"], "currency": src, "balance": {"$gte": amount}},
        {"$inc": {"balance": -amount}, "$set": {"updated_at": iso(now_utc())}},
        return_document=True,
    )
    if not debited:
        raise HTTPException(status_code=400, detail="Solde insuffisant")

    try:
        if not await db.wallets.find_one({"user_id": user["id"], "currency": dst}):
            await open_wallet(user["id"], dst)
        credited = await db.wallets.find_one_and_update(
            {"user_id": user["id"], "currency": dst},
            {"$inc": {"balance": credited_amount}, "$set": {"updated_at": iso(now_utc())}},
            return_document=True,
        )
    except Exception:
        # Recrédit du wallet source — l'échange n'a pas eu lieu
        await db.wallets.update_one(
            {"user_id": user["id"], "currency": src}, {"$inc": {"balance": amount}})
        raise HTTPException(status_code=503, detail="Conversion incertaine — réessayez")
    if not credited:
        await db.wallets.update_one(
            {"user_id": user["id"], "currency": src}, {"$inc": {"balance": amount}})
        raise HTTPException(status_code=500, detail="Crédit échoué — conversion annulée")

    # À partir d'ici l'argent A bougé — journal et notification sont
    # best-effort : un échec ne doit PAS renvoyer 500 (mensonger) mais être logué.
    tx_id = gen_id()
    try:
        await db.wallet_tx.insert_many([
            {"id": tx_id + "-o", "user_id": user["id"], "type": "convert_out", "amount": -amount,
             "currency": src, "fx_rate": rate,
             "counterpart_amount": credited_amount, "counterpart_currency": dst,
             "created_at": iso(now_utc())},
            {"id": tx_id + "-i", "user_id": user["id"], "type": "convert_in", "amount": credited_amount,
             "currency": dst, "fx_rate": rate,
             "counterpart_amount": amount, "counterpart_currency": src,
             "created_at": iso(now_utc())},
        ])
    except Exception:
        logger.exception(f"[convert] JOURNAL MANQUANT user={user['id']} {amount} {src} -> {credited_amount} {dst}")
    try:
        await create_notification(user["id"], "Conversion effectuée",
                                  f"{amount:.2f} {src} → {credited_amount:.2f} {dst} (taux {rate:g})")
    except Exception:
        logger.exception(f"[convert] notification échouée user={user['id']}")
    return {"ok": True, "debited": {"amount": amount, "currency": src,
                                    "balance": debited.get("balance")},
            "credited": {"amount": credited_amount, "currency": dst,
                         "balance": credited.get("balance")},
            "rate": rate}


@router.get("/transactions")
async def wallet_transactions(user: dict = Depends(get_current_user), limit: int = 50, page: int = 0):
    """Historique wallet. Sans ?page → liste brute (rétrocompatible).
    Avec ?page=N → payload paginé {items,page,total,has_more} pour le scroll
    infini de l'écran Mes opérations."""
    if page:
        size = min(max(1, limit), 50)
        page = max(1, page)
        total = await db.wallet_tx.count_documents({"user_id": user["id"]})
        items = await (db.wallet_tx.find({"user_id": user["id"]}, {"_id": 0})
                       .sort("created_at", -1).skip((page - 1) * size).to_list(size))
        lang = user.get("language") or "fr"
        return {"items": [enrich_tx(tx, lang) for tx in items], "page": page,
                "total": total, "has_more": page * size < total}
    lang = user.get("language") or "fr"
    items = await db.wallet_tx.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(min(limit, 50))
    return [enrich_tx(tx, lang) for tx in items]


@router.get("/transactions/{tx_id}")
async def wallet_transaction_detail(tx_id: str, user: dict = Depends(get_current_user)):
    """Retourne le détail d'une opération wallet précise (utilisé par l'écran wise-style /wallet/op/[id]).
    
    Sécurité : l'opération ne peut être consultée que par son propriétaire.
    Si l'opération est rattachée à un transfert (transfer_id), on enrichit la réponse
    avec un sous-objet 'transfer' contenant le détail complet du transfert.
    """
    tx = await db.wallet_tx.find_one({"id": tx_id, "user_id": user["id"]}, {"_id": 0})
    if not tx:
        raise HTTPException(status_code=404, detail="Opération introuvable")
    # Enrichissement transfert si rattachée
    if tx.get("transfer_id"):
        tr = await db.transfers.find_one({"id": tx["transfer_id"]}, {"_id": 0})
        if tr:
            tx["transfer"] = tr
    return enrich_tx(tx, user.get("language") or "fr")


