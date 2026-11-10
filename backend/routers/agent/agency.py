"""Endpoints opérations agence — 12/06/2026 (items 1, 5 du lot).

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

from core.db import db, now_utc, iso, clean_doc
from core.deps import get_current_user
from core.security import gen_id
from routers.notifications import create_notification
from services.labels import enrich_movement

from . import router


async def _get_agent(user: Dict[str, Any]) -> Dict[str, Any]:
    agent = await db.agents.find_one({"user_id": user.get("id")})
    if not agent:
        raise HTTPException(status_code=403, detail="Compte agent introuvable")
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
    agent = await _get_agent(user)
    amount = float(payload.get("amount") or 0)
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Montant invalide")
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
        "currency": agent.get("currency", "XOF"),
        "method": method,
        "kind": kind,
        "target": (payload.get("target") or "zone_partner"),
        "auto": bool(payload.get("auto")),
        "note": (payload.get("note") or "").strip() or None,
        "status": "pending",
        "created_at": iso(now_utc()),
    }
    await db.cash_recharge_requests.insert_one(doc)
    return {"ok": True, "id": doc["id"], "status": "pending"}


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
    agent = await _get_agent(user)
    amount = float(payload.get("amount") or 0)
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Montant invalide")
    doc = {
        "id": gen_id(),
        "agent_id": agent["id"],
        "user_id": user["id"],
        "amount": amount,
        "currency": agent.get("currency", "XOF"),
        "reason": (payload.get("reason") or "").strip() or None,
        "status": "pending",
        "created_at": iso(now_utc()),
    }
    await db.loan_requests.insert_one(doc)
    return {"ok": True, "id": doc["id"], "status": "pending"}


# ────────────────────────────────────────────────────────────────────
# 3) Encaissement client (Agency CASH-IN)
# ────────────────────────────────────────────────────────────────────
@router.post("/agency/cashin")
async def agency_cashin(payload: Dict[str, Any], user=Depends(get_current_user)):
    agent = await _get_agent(user)
    profile_id = (payload.get("profile_id") or "").strip().upper()
    amount = float(payload.get("amount") or 0)
    if not profile_id:
        raise HTTPException(status_code=400, detail="ID client requis")
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Montant invalide")

    client = await db.users.find_one({"profile_id": profile_id})
    if not client:
        raise HTTPException(status_code=404, detail="Client introuvable")

    wallet = await db.wallets.find_one({"user_id": client["id"]})
    if not wallet:
        raise HTTPException(status_code=404, detail="Portefeuille client introuvable")

    # PIN de l'agent requis — créditer un wallet = opération financière
    from core.deps import require_transaction_auth
    await require_transaction_auth(user["id"], payload.get("pin"), payload.get("transaction_token"))

    # Crédit du wallet client + log de transaction
    # Agent d'agence : l'e-money vient du wallet CENTRAL partagé (atomic).
    # Indépendant : il fournit depuis son propre wallet.
    is_agency = bool(agent.get("parent_agent_id"))
    if is_agency:
        from routers.agency_wallet import agency_root_id, central_debit
        ccy = agent.get("float_currency") or agent.get("currency") or wallet.get("currency", "XOF")
        ok_c, bal_c = await central_debit(agency_root_id(agent), ccy, amount,
            f"Encaissement client {profile_id}", actor_agent_id=agent["id"])
        if not ok_c:
            raise HTTPException(status_code=400,
                detail=f"Wallet central agence insuffisant ({bal_c:.0f} {ccy}) — réapprovisionnement requis.")
    await db.wallets.update_one(
        {"id": wallet["id"]}, {"$inc": {"balance": amount}, "$set": {"updated_at": iso(now_utc())}}
    )
    await db.wallet_tx.insert_one({
        "id": gen_id(), "user_id": client["id"], "wallet_id": wallet["id"],
        "type": "agency_cashin", "amount": amount, "currency": wallet.get("currency", "EUR"),
        "counterparty": agent.get("full_name") or agent.get("legal_name") or "Agent PAYBID",
        "agent_id": agent["id"], "note": f"Encaissement par {agent.get('full_name') or 'agent'}",
        "created_at": iso(now_utc()),
    })

    # L'agent a REÇU les espèces → sa caisse augmente (ledger canonique agent_floats)
    from routers.agent_float import record_float_movement, _get_or_create_float
    currency = agent.get("float_currency") or agent.get("currency") or "XOF"
    await _get_or_create_float(agent["id"], currency)
    fupd = await db.agent_floats.find_one_and_update(
        {"agent_id": agent["id"], "currency": currency},
        {"$inc": {"balance": amount}, "$set": {"updated_at": iso(now_utc())}},
        return_document=True,
    )
    await record_float_movement(
        agent_id=agent["id"], movement_type="agency_cashin",
        amount_signed=amount, currency=currency,
        reason=f"Encaissement client {profile_id}",
        balance_after=(fupd or {}).get("balance"),
    )
    return {"ok": True, "client_profile_id": profile_id, "amount": amount}


# ────────────────────────────────────────────────────────────────────
# 4) Décaissement client (Agency CASH-OUT par code de retrait)
# ────────────────────────────────────────────────────────────────────
@router.post("/agency/cashout")
async def agency_cashout(payload: Dict[str, Any], user=Depends(get_current_user)):
    agent = await _get_agent(user)
    code = (payload.get("withdrawal_code") or "").strip().upper()
    if not code or len(code) < 6:
        raise HTTPException(status_code=400, detail="Code de retrait invalide")
    tx = await db.transfers.find_one({"withdrawal_code": code})
    if not tx:
        raise HTTPException(status_code=404, detail="Code introuvable ou expiré")
    if tx.get("status") not in ("AGENT_ASSIGNED", "VIP_DELIVERY", "PROCESSING", "READY_FOR_PICKUP", "ABSORBED"):
        raise HTTPException(status_code=400, detail=f"Statut transfert incompatible: {tx.get('status')}")
    # Seul l'agent ASSIGNE peut encaisser — sinon n'importe quel agent avec le
    # code pourrait voler la commission du vrai agent assigné.
    if tx.get("agent_id") and tx["agent_id"] != agent["id"]:
        raise HTTPException(status_code=403, detail="Transfert assigné à un autre agent")

    # PIN de l'agent requis — payer un transfert = opération financière
    from core.deps import require_transaction_auth
    await require_transaction_auth(user["id"], payload.get("pin"), payload.get("transaction_token"))

    amount = float(tx.get("receive_amount") or 0)
    currency = tx.get("destination_currency") or agent.get("float_currency") or "XOF"

    # Débit ATOMIQUE de la caisse de l'agent/guichet — espèces remises au client
    from routers.agent_float import record_float_movement, _get_or_create_float
    fupd = await db.agent_floats.find_one_and_update(
        {"agent_id": agent["id"], "currency": currency, "balance": {"$gte": amount}},
        {"$inc": {"balance": -amount}, "$set": {"updated_at": iso(now_utc())}},
        return_document=True,
    )
    if not fupd:
        cur = await _get_or_create_float(agent["id"], currency)
        raise HTTPException(
            status_code=400,
            detail=f"Caisse insuffisante : {cur['balance']:.0f} {currency} disponibles, {amount:.0f} requis.",
        )

    # Marquer le transfert comme complété
    await db.transfers.update_one(
        {"id": tx["id"]},
        {"$set": {"status": "COMPLETED", "completed_at": iso(now_utc()), "completed_by_agent_id": agent["id"]}}
    )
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
    """Agence à superviser : soi-même si responsable, parent si contrôleur."""
    if agent.get("agent_type") == "super_agent":
        return agent["id"]
    return agent.get("parent_agent_id") or agent["id"]


@router.get("/agency/operations")
async def agency_operations(limit: int = 50, user=Depends(get_current_user)):
    agent = await _get_agent(user)
    if agent.get("agent_type") not in ("super_agent", "controller"):
        raise HTTPException(status_code=403, detail="Réservé au responsable ou contrôleur de l'agence")
    sub_ids = [a["id"] async for a in db.agents.find({"parent_agent_id": _monitor_root(agent)})]
    sub_ids.append(_monitor_root(agent))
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
    for it in items:
        it["agent_name"] = agent_names.get(it.get("agent_id"), "—")
        enrich_movement(it)
    return {"items": items}


# ────────────────────────────────────────────────────────────────────
# 6) Liste & détail des caisses (super-agent — item 5)
# ────────────────────────────────────────────────────────────────────
@router.get("/agency/cashboxes")
async def list_cashboxes(user=Depends(get_current_user)):
    """Renvoie la liste des caisses (sub-agents) sous la responsabilité du super-agent."""
    agent = await _get_agent(user)
    if agent.get("agent_type") not in ("super_agent", "controller"):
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
    if agent.get("agent_type") not in ("super_agent", "controller"):
        raise HTTPException(status_code=403, detail="Réservé au responsable ou contrôleur de l'agence")
    sa = await db.agents.find_one({"id": cashbox_id, "parent_agent_id": _monitor_root(agent)}, {"_id": 0, "password_hash": 0})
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
        "movements": [enrich_movement(clean_doc(m)) for m in movements],
    }


# ────────────────────────────────────────────────────────────────────
# Wallet Central Agence — monitoring + réapprovisionnement (responsable)
# ────────────────────────────────────────────────────────────────────
@router.get("/agency/central")
async def agency_central(user=Depends(get_current_user)):
    """Solde + mouvements du wallet central partagé (responsable + contrôleur)."""
    agent = await _get_agent(user)
    if agent.get("agent_type") not in {"super_agent", "controller"}:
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
    amount = float(payload.get("amount") or 0)
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Montant invalide")
    currency = (payload.get("currency") or agent.get("float_currency") or agent.get("currency") or "XOF").upper()
    from routers.agency_wallet import agency_root_id, central_credit
    bal = await central_credit(agency_root_id(agent), currency, amount,
        payload.get("reason") or "Réapprovisionnement déclaré", actor_agent_id=agent["id"])
    return {"ok": True, "balance": bal, "currency": currency}
