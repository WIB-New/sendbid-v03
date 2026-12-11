"""Endpoints opérations agence — 12/06/2026 (items 1, 5 du lot).

Fournit les routes backend pour les nouvelles pages frontend :

Fournit les routes backend pour les nouvelles pages frontend :
- POST /agent/cash-recharge       → demande de recharge de caisse (item 1)
- POST /agent/loan-request        → demande d'encours (item 1)
- POST /agent/agency/cashin       → encaissement client (recharge wallet)
- POST /agent/agency/cashout      → décaissement client (paiement code retrait)
- GET  /agent/agency/operations   → opérations consolidées (super-agent)
- GET  /agent/agency/cashboxes    → liste des caisses (super-agent — item 5)
- GET  /agent/agency/cashboxes/{cashbox_id}
                                  → détail d'une caisse (super-agent — item 5)

Tous ces endpoints reposent sur les collections existantes (agents, wallets,
transfers, float_movements) sans modèle additionnel obligatoire.
"""
from typing import Optional, Dict, Any, List

from fastapi import Depends, HTTPException
from pydantic import BaseModel, Field

from core.db import db, now_utc, iso, clean_doc
from core.deps import get_current_user
from core.security import gen_id
from core.rate_limit import rate_limit
from routers.notifications import create_notification
from services.labels import enrich_movement

from . import router
from .models import effective_agent_type, require_agent_operator


import math


def _parse_amount(payload: Dict[str, Any], field: str = "amount") -> float:
    """Montant saisi par l'agent — 400 propre au lieu de ValueError/500."""
    try:
        v = float(payload.get(field) or 0)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Montant invalide")
    if not math.isfinite(v) or v <= 0:
        raise HTTPException(status_code=400, detail="Montant invalide")
    return v


_BLOCKED_AGENT_STATUSES = {"pending_verification", "rejected", "suspended"}


async def _get_agent(user: Dict[str, Any], *, operational: bool = False) -> Dict[str, Any]:
    agent = await db.agents.find_one({"user_id": user.get("id")})
    if not agent:
        raise HTTPException(status_code=403, detail="Compte agent introuvable")
    # Un agent NON APPROUVÉ (pending_verification/rejected/suspended) ne doit
    # toucher aucune opération d'argent : scan QR, encaissement client,
    # cashout agence passent tous par ici. Sans ce garde-fou, n'importe quel
    # auto-inscrit pouvait encaisser des espèces avant modération admin.
    # Statut absent = agent legacy (avant le champ) → considéré approuvé.
    if agent.get("status") in _BLOCKED_AGENT_STATUSES:
        raise HTTPException(
            status_code=403,
            detail="Compte agent en attente de validation par nos équipes — les opérations sont désactivées jusqu'à l'approbation.",
        )
    agent["agent_type"] = effective_agent_type(agent)
    if operational:
        require_agent_operator(agent)
    return agent


# ────────────────────────────────────────────────────────────────────
# 1) Demande de recharge de caisse (item 1)
# ────────────────────────────────────────────────────────────────────
@router.post("/cash-recharge")
async def cash_recharge_request(payload: Dict[str, Any], user=Depends(get_current_user)):
    """Demande de trésorerie poussée au partenaire de zone (v02).

    kind   : "cash"   = besoin en espèces (livraison à l'agence)
             "wallet" = recharge du portefeuille mobile (dépôt espèces au partenaire)
    target : "zone_partner" (défaut) — le siège route la demande au partenaire.
    auto   : True si déclenchée automatiquement (seuil 20 % de la caisse).
    Statuts : pending (envoyée) → in_progress → delivered → verified.
    """
    agent = await _get_agent(user, operational=True)
    amount = _parse_amount(payload)
    method = (payload.get("method") or "cash").lower()
    if method not in ("bank", "cash", "momo"):
        raise HTTPException(status_code=400, detail="Méthode invalide")
    kind = (payload.get("kind") or "cash").lower()
    if kind not in ("cash", "wallet"):
        kind = "cash"
    doc = {
        "id": gen_id(),
        "agent_id": agent["id"],
        "user_id": user["id"],
        "amount": amount,
        "currency": agent.get("float_currency") or agent.get("currency") or "XOF",
        "method": method,
        "kind": kind,
        "target": (payload.get("target") or "zone_partner"),
        "auto": bool(payload.get("auto")),
        "note": (payload.get("note") or "").strip() or None,
        "status": "pending",
        "created_at": iso(now_utc()),
    }
    await db.cash_recharge_requests.insert_one(doc)
    return {"ok": True, "id": doc["id"], "status": "pending", "currency": doc["currency"]}


@router.get("/cash-recharge")
async def list_cash_recharges(user=Depends(get_current_user)):
    """Suivi des demandes de trésorerie de l'agent (statuts visibles)."""
    agent = await _get_agent(user)
    items = await db.cash_recharge_requests.find(
        {"agent_id": agent["id"]}, {"_id": 0}
    ).sort("created_at", -1).limit(50).to_list(50)
    return {"items": items}


@router.get("/loan-request")
async def list_loan_requests(user=Depends(get_current_user)):
    """Suivi des demandes d'encours de l'agent (statuts visibles)."""
    agent = await _get_agent(user)
    items = await db.loan_requests.find(
        {"agent_id": agent["id"]}, {"_id": 0}
    ).sort("created_at", -1).limit(50).to_list(50)
    return {"items": items}


# ────────────────────────────────────────────────────────────────────
# 2) Demande d'encours (item 1)
# ────────────────────────────────────────────────────────────────────
@router.post("/loan-request")
async def loan_request(payload: Dict[str, Any], user=Depends(get_current_user)):
    agent = await _get_agent(user, operational=True)
    amount = _parse_amount(payload)
    doc = {
        "id": gen_id(),
        "agent_id": agent["id"],
        "user_id": user["id"],
        "amount": amount,
        "currency": agent.get("float_currency") or agent.get("currency") or "XOF",
        "reason": (payload.get("reason") or "").strip() or None,
        "status": "pending",
        "created_at": iso(now_utc()),
    }
    await db.loan_requests.insert_one(doc)
    return {"ok": True, "id": doc["id"], "status": "pending"}


# ────────────────────────────────────────────────────────────────────
# 3) Encaissement client (Agency CASH-IN) — LEGACY
# Délègue au flux « intent » sécurisé : l'ancien comportement créditait
# le client sur simple PIN agent, ce qui contournait la double signature
# agent+client exigée par la spec métier. Conservé pour rétro-compatibilité
# des anciens builds : la réponse est identique en forme, mais le crédit
# n'intervient qu'après validation PIN du client puis finalisation agent.
# ────────────────────────────────────────────────────────────────────
@router.post("/agency/cashin")
async def agency_cashin(payload: Dict[str, Any], user=Depends(get_current_user)):
    from routers.agent.wallet_qr import cashin_init_direct
    res = await cashin_init_direct(payload, user)
    return {**res, "status": "PENDING", "requires_client_validation": True}


# ────────────────────────────────────────────────────────────────────
# 4) Décaissement client (Agency CASH-OUT par code de retrait)
# ────────────────────────────────────────────────────────────────────
@router.post("/agency/cashout", dependencies=[Depends(rate_limit("agent:cashout", 10, 60))])
async def agency_cashout(payload: Dict[str, Any], user=Depends(get_current_user)):
    agent = await _get_agent(user, operational=True)
    code = (payload.get("withdrawal_code") or "").strip().upper()
    if not code or len(code) < 6:
        raise HTTPException(status_code=400, detail="Code de retrait invalide")
    tx = await db.transfers.find_one({"withdrawal_code": code})
    if not tx:
        raise HTTPException(status_code=404, detail="Code introuvable ou expiré")
    if tx.get("status") not in ("AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP", "ABSORBED", "PARTIALLY_PAID"):
        raise HTTPException(status_code=400, detail="Statut du transfert incompatible avec cette opération.")
    # Seul l'agent ASSIGNE peut encaisser — sinon n'importe quel agent avec le
    # code pourrait voler la commission du vrai agent assigné.
    if tx.get("agent_id") and tx["agent_id"] != agent["id"]:
        raise HTTPException(status_code=403, detail="Transfert assigné à un autre agent")

    # PIN de l'agent requis — payer un transfert = opération financière
    from core.deps import require_transaction_auth
    await require_transaction_auth(user["id"], payload.get("pin"), payload.get("transaction_token"))

    # Montant RESTANT à remettre — un transfert PARTIALLY_PAID ne paie que le
    # reliquat, sinon double sortie des espèces déjà versées.
    total_due = float(tx.get("receive_amount") or 0)
    amount = round(total_due - float(tx.get("paid_amount") or 0), 2)
    if amount <= 0:
        raise HTTPException(status_code=409, detail="Ce transfert est déjà intégralement remis.")
    currency = tx.get("destination_currency") or agent.get("float_currency") or "XOF"

    # Complétion ATOMIQUE d'abord : sans condition de statut, deux appels
    # concurrents (ou un doublon avec complete_transfer) passaient tous les
    # deux le contrôle et débitaient la caisse DEUX FOIS pour une seule remise.
    claim = await db.transfers.find_one_and_update(
        {"id": tx["id"], "status": {"$in": ["AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP", "ABSORBED", "PARTIALLY_PAID"]}},
        {"$set": {"status": "COMPLETED", "completed_at": iso(now_utc()), "completed_by_agent_id": agent["id"]}},
    )
    if not claim:
        raise HTTPException(status_code=409, detail="Transfert déjà remis — rafraîchissez la liste.")

    # Débit ATOMIQUE de la caisse de l'agent/guichet — espèces remises au client
    from routers.agent_float import record_float_movement, _get_or_create_float
    fupd = await db.agent_floats.find_one_and_update(
        {"agent_id": agent["id"], "currency": currency, "balance": {"$gte": amount}},
        {"$inc": {"balance": -amount}, "$set": {"updated_at": iso(now_utc())}},
        return_document=True,
    )
    if not fupd:
        # Rollback de la complétion — l'agent n'a pas les espèces, la remise
        # ne peut pas avoir lieu : on rend le transfert à son statut antérieur.
        await db.transfers.update_one(
            {"id": tx["id"], "completed_by_agent_id": agent["id"]},
            {"$set": {"status": tx.get("status")}, "$unset": {"completed_at": "", "completed_by_agent_id": ""}},
        )
        cur = await _get_or_create_float(agent["id"], currency)
        raise HTTPException(
            status_code=400,
            detail=f"Caisse insuffisante : {cur['balance']:.0f} {currency} disponibles, {amount:.0f} requis.",
        )

    # Commission agent — alignée sur complete_transfer (net plateforme déduit,
    # converti en devise du wallet). Sans ça, le cashout agence payait le
    # bénéficiaire mais ne versait JAMAIS la commission à l'agent.
    try:
        fee_pct = (tx.get("selected_bid") or {}).get("bid_fee_percent", 0)
        send_ccy = tx.get("send_currency") or "EUR"
        gross_send = round((fee_pct / 100.0) * float(tx.get("send_amount") or 0), 2)
        from services import commissions as _comm
        _sh = {e["role"]: e["amount"] for e in _comm.transfer_fee_breakdown(gross_send)}
        net_send = round(gross_send - round(_sh.get("company", 0.0), 2), 2)
        if net_send > 0:
            from services.wallets import primary_wallet
            aw = await primary_wallet(user["id"], {"_id": 0, "id": 1, "currency": 1})
            wccy = (aw or {}).get("currency", send_ccy)
            if wccy != send_ccy:
                from services import fx as _fx
                net_send = round(net_send * await _fx.cross_rate(send_ccy, wccy), 2)
            await db.wallets.update_one({"id": (aw or {}).get("id")}, {"$inc": {"balance": net_send}})
            await db.wallet_tx.insert_one({
                "id": gen_id(), "user_id": user["id"], "type": "agent_earnings",
                "amount": net_send, "currency": wccy,
                "counterparty": (tx.get("beneficiary") or {}).get("full_name", "Bénéficiaire"),
                "note": f"Commission cashout {tx['id'][:8].upper()}",
                "transfer_id": tx["id"], "method": "transfer", "status": "completed",
                "created_at": iso(now_utc()),
            })
    except Exception:
        import logging
        logging.getLogger("sendbid.agent.agency").critical(
            f"[agency-cashout] commission non créditée transfer={tx['id']} agent={agent['id']} — réconciliation requise")
    await record_float_movement(
        agent_id=agent["id"], movement_type="agency_cashout",
        amount_signed=-amount, currency=currency,
        reason=f"Décaissement code {code}",
        ref_transfer_id=tx["id"], balance_after=fupd.get("balance"),
    )
    if agent.get("parent_agent_id"):
        from routers.agency_wallet import agency_root_id, central_credit
        await central_credit(agency_root_id(agent), currency, amount,
            f"Décaissement code {code}", actor_agent_id=agent["id"], ref_id=tx["id"])
    # Notifier l'expéditeur que la remise est faite (best-effort)
    try:
        await create_notification(
            tx["user_id"], "Transfert remis",
            f"{amount:.0f} {currency} remis à {(tx.get('beneficiary') or {}).get('full_name', 'votre bénéficiaire')} par un agent PAYBID.",
            "transfer",
        )
    except Exception:
        pass
    return {"ok": True, "transfer_id": tx["id"], "amount": amount, "currency": currency}


# ────────────────────────────────────────────────────────────────────
# 5) Opérations consolidées de l'agence (super-agent)
# ────────────────────────────────────────────────────────────────────
def _monitor_root(agent: Dict[str, Any]) -> str:
    """Racine supervisée : soi-même (holding/agence), parent si contrôleur."""
    if agent.get("agent_type") in ("super_agent", "agency"):
        return agent["id"]
    return agent.get("parent_agent_id") or agent["id"]


async def _descendant_ids(agent: Dict[str, Any]) -> list:
    """Tous les agents sous la racine supervisée — transitif :
    holding (super_agent) → ses agences → leurs guichets/agents mobiles ;
    agence → ses guichets directement."""
    root = _monitor_root(agent)
    ids = {root}
    children = await db.agents.find({"parent_agent_id": root}, {"id": 1, "_id": 0}).to_list(200)
    child_ids = [c["id"] for c in children]
    ids.update(child_ids)
    if child_ids:  # 2e niveau : guichets des agences filles (holding)
        grands = await db.agents.find({"parent_agent_id": {"$in": child_ids}}, {"id": 1, "_id": 0}).to_list(500)
        grand_ids = [g["id"] for g in grands]
        ids.update(grand_ids)
        if grand_ids:  # 3e niveau : guichets des agences (partenaire de zone → SA → agence → guichet)
            great = await db.agents.find({"parent_agent_id": {"$in": grand_ids}}, {"id": 1, "_id": 0}).to_list(500)
            ids.update(g["id"] for g in great)
    return list(ids)


@router.get("/agency/operations")
async def agency_operations(limit: int = 50, user=Depends(get_current_user)):
    agent = await _get_agent(user)
    if agent.get("agent_type") not in ("super_agent", "controller", "agency", "partner"):
        raise HTTPException(status_code=403, detail="Réservé au responsable ou contrôleur de l'agence")
    sub_ids = await _descendant_ids(agent)
    # Ledger canonique agent_float_movements + legacy float_movements fusionnés
    items = [clean_doc(d) async for d in
             db.agent_float_movements.find({"agent_id": {"$in": sub_ids}}).sort("created_at", -1).limit(limit)]
    legacy = [clean_doc(d) async for d in
              db.float_movements.find({"agent_id": {"$in": sub_ids}}).sort("created_at", -1).limit(limit)]
    items += legacy
    items.sort(key=lambda d: str(d.get("created_at") or ""), reverse=True)
    items = items[:limit]
    # Enrichir avec le nom de l'agent
    agent_names: Dict[str, str] = {}
    async for a in db.agents.find({"id": {"$in": sub_ids}}, {"id": 1, "full_name": 1, "legal_name": 1, "_id": 0}):
        agent_names[a["id"]] = a.get("legal_name") or a.get("full_name") or "—"
    _lang = (user.get("language") or "fr") if isinstance(user, dict) else "fr"
    for it in items:
        it["agent_name"] = agent_names.get(it.get("agent_id"), "—")
        enrich_movement(it, _lang)
    return {"items": items}


# ────────────────────────────────────────────────────────────────────
# 6) Liste & détail des caisses (super-agent — item 5)
# ────────────────────────────────────────────────────────────────────
@router.get("/agency/cashboxes")
async def list_cashboxes(user=Depends(get_current_user)):
    """Renvoie la liste des caisses (sub-agents) sous la responsabilité du super-agent."""
    agent = await _get_agent(user)
    if agent.get("agent_type") not in ("super_agent", "controller", "agency", "partner"):
        raise HTTPException(status_code=403, detail="Réservé au responsable ou contrôleur de l'agence")
    cursor = db.agents.find(
        {"parent_agent_id": _monitor_root(agent)},
        {"_id": 0, "id": 1, "full_name": 1, "city": 1, "country": 1, "profile_id": 1, "available": 1}
    )
    sub_agents = await cursor.to_list(200)
    # Pour chaque sub-agent, récupérer son solde float principal
    result: List[Dict[str, Any]] = []
    total_balance = 0.0
    currency = agent.get("currency", "XOF")
    for sa in sub_agents:
        floats = await db.agent_floats.find({"agent_id": sa["id"]}, {"_id": 0}).to_list(10)
        balance = sum(float(f.get("balance") or 0) for f in floats)
        total_balance += balance
        cur = (floats[0].get("currency") if floats else currency) or currency
        result.append({
            **sa,
            "balance": balance,
            "currency": cur,
            "label": f"Caisse {(sa.get('profile_id') or sa['id'])[-4:].upper()}",
        })
    return {"total_balance": total_balance, "currency": currency, "cashboxes": result}


@router.get("/agency/cashboxes/{cashbox_id}")
async def get_cashbox_detail(cashbox_id: str, user=Depends(get_current_user)):
    agent = await _get_agent(user)
    if agent.get("agent_type") not in ("super_agent", "controller", "agency", "partner"):
        raise HTTPException(status_code=403, detail="Réservé au responsable ou contrôleur de l'agence")
    # La caisse doit appartenir à la zone supervisée (descendants transitifs —
    # couvre le partenaire dont les guichets sont à 3 niveaux).
    sub_ids = await _descendant_ids(agent)
    sa = await db.agents.find_one({"id": cashbox_id, "parent_agent_id": {"$in": sub_ids}}, {"_id": 0, "password_hash": 0})
    if not sa:
        raise HTTPException(status_code=404, detail="Caisse introuvable")
    floats = await db.agent_floats.find({"agent_id": cashbox_id}, {"_id": 0}).to_list(10)
    movements = await db.agent_float_movements.find({"agent_id": cashbox_id}, {"_id": 0}).sort("created_at", -1).limit(50).to_list(50)
    # Fusionner l'historique legacy (anciens mouvements pré-unification)
    movements += await db.float_movements.find({"agent_id": cashbox_id}, {"_id": 0}).sort("created_at", -1).limit(50).to_list(50)
    movements.sort(key=lambda m: str(m.get("created_at") or ""), reverse=True)
    movements = movements[:50]
    return {
        "cashbox": clean_doc(sa),
        "floats": [clean_doc(f) for f in floats],
        "movements": [enrich_movement(clean_doc(m), (user.get("language") or "fr") if isinstance(user, dict) else "fr") for m in movements],
    }


# ────────────────────────────────────────────────────────────────────
# Wallet Central Agence — monitoring + réapprovisionnement (responsable)
# ────────────────────────────────────────────────────────────────────
@router.get("/agency/central")
async def agency_central(user=Depends(get_current_user)):
    """Solde + mouvements du wallet central partagé (responsable + contrôleur)."""
    agent = await _get_agent(user)
    if agent.get("agent_type") not in {"super_agent", "controller", "agency"}:
        raise HTTPException(status_code=403, detail="Réservé au responsable de l'agence")
    from routers.agency_wallet import agency_root_id, get_or_create_central
    root = agency_root_id(agent)
    wallets = await db.agency_wallets.find({"agency_id": root}, {"_id": 0}).to_list(20)
    movements = await db.agency_wallet_movements.find({"agency_id": root}, {"_id": 0}).sort("created_at", -1).to_list(50)
    return {"wallets": wallets, "movements": movements}


@router.post("/agency/central/fund")
async def agency_central_fund(payload: Dict[str, Any], user=Depends(get_current_user)):
    """Réapprovisionnement du central — le responsable déclare les fonds reçus
    (versement plateforme / apport espèces). Montant > 0."""
    agent = await _get_agent(user)
    if agent.get("agent_type") != "super_agent":
        raise HTTPException(status_code=403, detail="Réservé au responsable de l'agence")
    amount = _parse_amount(payload)
    currency = (payload.get("currency") or agent.get("float_currency") or agent.get("currency") or "XOF").upper()
    from routers.agency_wallet import agency_root_id, central_credit
    bal = await central_credit(agency_root_id(agent), currency, amount,
        payload.get("reason") or "Réapprovisionnement déclaré", actor_agent_id=agent["id"])
    return {"ok": True, "balance": bal, "currency": currency}


# ────────────────────────────────────────────────────────────────────
# Super Agence (holding) → crée et supervise ses AGENCES physiques
# ────────────────────────────────────────────────────────────────────
class AgencyCreateIn(BaseModel):
    agency_name: str = Field(..., min_length=2, max_length=80)
    manager_name: str = Field(..., min_length=2)
    email: str
    phone: str = ""
    password: str = Field(..., min_length=8)
    city: str = ""
    float_currency: str = "XOF"


@router.post("/agencies", status_code=201)
async def create_agency(payload: AgencyCreateIn, user=Depends(get_current_user)):
    """La Super Agence crée une agence physique + le compte de son responsable.
    Chaque agence a son propre wallet central et ses guichets."""
    agent = await _get_agent(user)
    if agent.get("agent_type") != "super_agent":
        raise HTTPException(status_code=403, detail="Seule une Super Agence crée des agences")
    from routers.agent.guichets import _create_agent_user
    ids = await _create_agent_user(
        email=payload.email, phone=payload.phone, password=payload.password,
        full_name=payload.manager_name, parent=agent,
        agent_type="agency", guichet_label=None,
    )
    await db.users.update_one({"id": ids["user_id"]}, {"$set": {"role": "super_agent"}})
    await db.agents.update_one(
        {"id": ids["agent_id"]},
        {"$set": {
            "legal_name": payload.agency_name.strip(), "agency_name": payload.agency_name.strip(),
            "city": payload.city.strip() or agent.get("city"),
            "float_currency": payload.float_currency.upper() or "XOF",
        }},
    )
    # Caisse physique de l'agence
    from routers.agent_float import _get_or_create_float
    await _get_or_create_float(ids["agent_id"], payload.float_currency.upper() or "XOF")
    return {"ok": True, **ids, "agency_name": payload.agency_name.strip()}


@router.get("/agencies")
async def list_agencies(user=Depends(get_current_user)):
    """Agences de la holding + KPIs (central, guichets) — super_agent seul."""
    agent = await _get_agent(user)
    if agent.get("agent_type") != "super_agent":
        raise HTTPException(status_code=403, detail="Réservé à la Super Agence")
    agencies = await db.agents.find(
        {"parent_agent_id": agent["id"], "agent_type": "agency"}, {"_id": 0}
    ).sort("created_at", 1).to_list(100)
    out = []
    for a in agencies:
        guichets = await db.agents.count_documents({"parent_agent_id": a["id"]})
        central = await db.agency_wallets.find({"agency_id": a["id"]}, {"_id": 0, "currency": 1, "balance": 1}).to_list(10)
        out.append({
            "id": a["id"], "agency_name": a.get("agency_name") or a.get("legal_name") or a.get("full_name"),
            "manager": a.get("full_name"), "city": a.get("city"), "status": a.get("status"),
            "guichets": guichets, "central_wallets": central, "created_at": a.get("created_at"),
        })
    return {"items": out, "count": len(out)}


# ────────────────────────────────────────────────────────────────────
# 7) Transferts de l'agence + assignation guichet (maquette R05)
# ────────────────────────────────────────────────────────────────────
_PAYABLE_STATUSES = ["AGENT_ASSIGNED", "READY_FOR_PICKUP", "PROCESSING", "PARTIALLY_PAID"]
_DONE_STATUSES = ["COMPLETED"]


@router.get("/agency/transfers")
async def agency_transfers(tab: str = "payable", limit: int = 50, user=Depends(get_current_user)):
    """Transferts pris en charge par l'agence et ses collaborateurs.
    tab=payable → en attente de remise cash ; tab=done → terminés."""
    agent = await _get_agent(user)
    if agent.get("agent_type") not in ("super_agent", "agency", "controller", "partner"):
        raise HTTPException(status_code=403, detail="Réservé au responsable ou contrôleur de l'agence")
    sub_ids = await _descendant_ids(agent)
    statuses = _DONE_STATUSES if tab == "done" else _PAYABLE_STATUSES
    items = [clean_doc(t) async for t in db.transfers.find(
        {"agent_id": {"$in": sub_ids}, "status": {"$in": statuses}}, {"_id": 0}
    ).sort("created_at", -1).limit(min(max(int(limit), 1), 200))]
    # Nom de l'agent assigné (guichet / responsable) pour l'affichage
    names = {
        a["id"]: (a.get("guichet_label") or a.get("full_name") or "—")
        async for a in db.agents.find({"id": {"$in": sub_ids}}, {"_id": 0, "id": 1, "full_name": 1, "guichet_label": 1})
    }
    for t in items:
        t["assigned_agent_name"] = names.get(t.get("agent_id"))
    return {"items": items, "count": len(items)}


class AssignTransferIn(BaseModel):
    guichet_id: str


@router.post("/agency/transfers/{transfer_id}/assign")
async def assign_transfer_to_guichet(transfer_id: str, payload: AssignTransferIn, user=Depends(get_current_user)):
    """Le responsable délègue la remise d'un transfert à un de ses guichets
    (maquette R05 « Assigner guichet »). Le transfert doit être pris en
    charge par l'agence et en attente de remise."""
    agent = await _get_agent(user)
    if agent.get("agent_type") not in ("super_agent", "agency"):
        raise HTTPException(status_code=403, detail="Réservé au responsable de l'agence")
    t = await db.transfers.find_one({"id": transfer_id}, {"_id": 0})
    if not t:
        raise HTTPException(status_code=404, detail="Transfert introuvable")
    if t.get("status") not in _PAYABLE_STATUSES:
        raise HTTPException(status_code=409, detail=f"Ce transfert n'est pas assignable ({t.get('status')}).")
    sub_ids = await _descendant_ids(agent)
    if t.get("agent_id") not in sub_ids:
        raise HTTPException(status_code=403, detail="Ce transfert n'appartient pas à votre agence.")
    guichet = await db.agents.find_one(
        {"id": payload.guichet_id, "agent_type": {"$in": ["guichet", "commerce", "mobile"]}},
        {"_id": 0},
    )
    if not guichet or guichet["id"] not in sub_ids:
        raise HTTPException(status_code=404, detail="Guichet introuvable dans votre agence")
    if guichet.get("status") in _BLOCKED_AGENT_STATUSES or guichet.get("suspended"):
        raise HTTPException(status_code=400, detail="Ce collaborateur n'est pas actif.")
    await db.transfers.update_one(
        {"id": transfer_id},
        {"$set": {"agent_id": guichet["id"], "agent_assigned_at": iso(now_utc()),
                  "assigned_by_agent_id": agent["id"], "assigned_by_name": agent.get("full_name")}},
    )
    try:
        ben = (t.get("beneficiary") or {}).get("full_name") or "un bénéficiaire"
        await create_notification(
            guichet.get("user_id"), "Transfert assigné",
            f"{agent.get('full_name') or 'Votre responsable'} vous a assigné la remise de {ben} — {t.get('receive_amount')} {t.get('destination_currency')}.",
            "transfer",
        )
    except Exception:
        pass
    from core.manager import manager
    await manager.broadcast(transfer_id, {"event": "agent_reassigned", "agent_id": guichet["id"]})
    return {"ok": True, "transfer_id": transfer_id, "guichet_id": guichet["id"]}


# ────────────────────────────────────────────────────────────────────
# 8) Conversion Wallet → Caisse commune (maquette R16 « Créditer la caisse »)
# ────────────────────────────────────────────────────────────────────
class ConvertToFloatIn(BaseModel):
    amount: float = Field(..., gt=0, allow_inf_nan=False)
    from_currency: str = Field(..., min_length=3, max_length=4)
    pin: Optional[str] = None
    transaction_token: Optional[str] = None


@router.post("/agency/convert-to-caisse")
async def convert_wallet_to_caisse(payload: ConvertToFloatIn, user=Depends(get_current_user)):
    """Alimente la caisse (float) en devise locale depuis le wallet agent.
    Conversion au taux réel (services/fx.py — même source que les transferts).
    PIN/biométrie obligatoire comme toute sortie de fonds."""
    agent = await _get_agent(user, operational=True)
    from core.deps import require_transaction_auth
    await require_transaction_auth(user["id"], payload.pin, payload.transaction_token)
    from_cur = payload.from_currency.upper()
    to_cur = (agent.get("float_currency") or "XOF").upper()
    from services.wallets import wallet_for
    wallet = await wallet_for(user["id"], from_cur)
    if not wallet:
        raise HTTPException(status_code=404, detail=f"Wallet {from_cur} introuvable")
    debited = await db.wallets.find_one_and_update(
        {"id": wallet["id"], "balance": {"$gte": payload.amount}},
        {"$inc": {"balance": -payload.amount}},
        return_document=True,
    )
    if not debited:
        raise HTTPException(status_code=400, detail=f"Solde {from_cur} insuffisant.")
    from services.fx import cross_rate
    rate = await cross_rate(from_cur, to_cur)
    credited = round(payload.amount * rate, 2)
    # Crédit float (crée la caisse devise si absente) — si le crédit échoue
    # on recrédite le wallet pour ne jamais débiter sans trace.
    try:
        from routers.agent_float import _get_or_create_float, record_float_movement
        await _get_or_create_float(agent["id"], to_cur)
        upd = await db.agent_floats.find_one_and_update(
            {"agent_id": agent["id"], "currency": to_cur},
            {"$inc": {"balance": credited}, "$set": {"updated_at": iso(now_utc())}},
            return_document=True,
        )
        await record_float_movement(
            agent_id=agent["id"], movement_type="wallet_convert",
            amount_signed=credited, currency=to_cur,
            reason=f"Conversion wallet {from_cur} → caisse {to_cur}",
            balance_after=(upd or {}).get("balance"),
        )
    except Exception:
        await db.wallets.update_one({"id": wallet["id"]}, {"$inc": {"balance": payload.amount}})
        raise HTTPException(status_code=500, detail="Conversion impossible — réessayez.")
    await db.wallet_tx.insert_one({
        "id": gen_id(), "user_id": user["id"], "type": "convert_to_caisse",
        "amount": -payload.amount, "currency": from_cur,
        "label": f"Conversion → caisse {to_cur} (+{credited} {to_cur})",
        "meta": {"rate": rate, "credited": credited, "to_currency": to_cur},
        "status": "COMPLETED", "created_at": iso(now_utc()),
    })
    return {"ok": True, "debited": payload.amount, "from_currency": from_cur,
            "credited": credited, "to_currency": to_cur, "rate": rate}
