"""Agent operations module."""
import asyncio
from services.countries import country_label
import logging
from datetime import datetime, timedelta
from typing import Optional

from fastapi import Body, Depends, HTTPException
from pydantic import BaseModel

from core.db import db, now_utc, iso, clean_doc
from core.deps import get_current_user
from core.manager import manager
from core.security import gen_id
from routers.notifications import create_notification

from . import router
from .core import _require_agent, public_transfer_for_agent
from .models import AgentSignupIn, BidIn, CompleteIn, require_agent_operator


def _require_eligible_agent(agent: dict) -> None:
    """Mêmes règles que start_auction, appliquées AU MOMENT de l'action —
    sinon un agent suspendu / non vérifié contourne le filtre d'éligibilité
    en appelant l'endpoint directement."""
    require_agent_operator(agent)
    if agent.get("status") in ("pending_verification", "rejected", "suspended"):
        raise HTTPException(
            status_code=403,
            detail="Compte agent en attente de validation par nos équipes — les enchères sont désactivées jusqu'à l'approbation.",
        )
    if agent.get("suspended"):
        raise HTTPException(status_code=403, detail="Compte agent suspendu — contactez le support.")
    if int(agent.get("kyc_tier") or 0) < 3:
        raise HTTPException(
            status_code=403,
            detail="Vérification agent (KYC niveau 3) requise pour enchérir. Contactez votre agence.",
        )
    if agent.get("has_overdue_transfer"):
        raise HTTPException(status_code=403, detail="Vous avez une remise en retard — régularisez avant d'enchérir.")


def _norm_city(name: str) -> str:
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFD", (name or "").strip().lower()) if unicodedata.category(c) != "Mn")


def _city_coords(city: str) -> tuple[float, float] | None:
    """Coordonnées d'une ville — table CITY_COORDS + match insensible accents/casse."""
    from routers.maps import CITY_COORDS
    norm = _norm_city(city)
    if not norm:
        return None
    for name, coords in CITY_COORDS.items():
        if _norm_city(name) == norm:
            return coords
    return None


def _haversine_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    from math import asin, cos, radians, sin, sqrt
    lat1, lng1, lat2, lng2 = radians(a[0]), radians(a[1]), radians(b[0]), radians(b[1])
    dlat, dlng = lat2 - lat1, lng2 - lng1
    h = sin(dlat / 2) ** 2 + cos(lat1) * cos(lat2) * sin(dlng / 2) ** 2
    return 2 * 6371.0 * asin(sqrt(h))


COVERAGE_RADIUS_KM = 10.0  # règle boss : commune → ville → villes voisines < 10 km


def _agent_position(agent: dict) -> tuple[float, float] | None:
    lat, lng = agent.get("lat"), agent.get("lng")
    try:
        if lat is not None and lng is not None:
            return (float(lat), float(lng))
    except (TypeError, ValueError):
        pass
    return _city_coords(agent.get("city") or "")


@router.get("/auctions")
async def list_auctions(user: dict = Depends(get_current_user), only_same_city: bool = False):
    agent = await _require_agent(user)
    q: dict = {"status": "BIDDING"}
    auctions = await db.transfers.find(q, {"_id": 0}).sort("created_at", -1).to_list(50)
    city = _norm_city(agent.get("city") or "")
    agent_pos = _agent_position(agent)
    agent_country = (agent.get("country_code") or agent.get("country") or "").upper()
    # Sélection pays (demande boss) : l'agent ne voit que les offres qu'il peut
    # réellement remporter. Offre vers un AUTRE pays = visible seulement si
    # aucun agent local n'existe (même fallback que place_bid / start_auction) —
    # sinon l'agent voyait des offres puis se faisait rejeter au moment d'enchérir.
    foreign_targets = {
        (a.get("destination_country") or "").upper()
        for a in auctions
        if (a.get("destination_country") or "").upper() and (a.get("destination_country") or "").upper() != agent_country
    }
    countries_with_local_agents: set = set()
    for tc in foreign_targets:
        local_exists = await db.agents.find_one(
            {"country_code": tc, "suspended": {"$ne": True}, "status": "approved", "kyc_tier": {"$gte": 3}}, {"_id": 0, "id": 1}
        ) or await db.agents.find_one(
            {"country": tc, "suspended": {"$ne": True}, "status": "approved", "kyc_tier": {"$gte": 3}}, {"_id": 0, "id": 1}
        )
        if local_exists:
            countries_with_local_agents.add(tc)
    # Zone de couverture (règle boss) : l'agent reçoit les remises cash aux
    # destinataires À PROXIMITÉ — même ville, ou ville voisine à moins de
    # COVERAGE_RADIUS_KM. Une offre hors zone n'est visible que si AUCUN agent
    # local n'existe dans la ville de destination (fallback couverture, même
    # philosophie que la règle pays ci-dessus) — sinon elle mourrait en BIDDING.
    local_agent_cities = {
        _norm_city(c)
        for c in await db.agents.distinct(
            "city", {"suspended": {"$ne": True}, "status": "approved", "kyc_tier": {"$gte": 3}}
        )
        if c
    }
    out = []
    for a in auctions:
        # Offres déclinées par cet agent : masquées de sa liste
        if agent["id"] in (a.get("declined_agent_ids") or []):
            continue
        target_country = (a.get("destination_country") or "").upper()
        if target_country and agent_country and target_country != agent_country and target_country in countries_with_local_agents:
            continue
        a_city = _norm_city(a.get("destination_city") or a.get("beneficiary", {}).get("city") or "")
        a["same_city"] = a_city == city
        # Distance agent → ville de destination (coords agent réelles ou ville)
        dist = None
        dest_pos = _city_coords(a_city)
        if agent_pos and dest_pos:
            dist = round(_haversine_km(agent_pos, dest_pos), 1)
        a["distance_km"] = dist
        in_coverage = a["same_city"] or (dist is not None and dist <= COVERAGE_RADIUS_KM)
        if not in_coverage:
            # Hors zone : visible seulement si la ville de destination n'a
            # aucun agent local (couverture élargie) — cas pays étranger déjà
            # filtré plus haut, reste le cas même-pays / ville non couverte.
            if a_city and a_city in local_agent_cities:
                continue
            a["coverage_fallback"] = True
        # Meilleure offre en cours (affichée à l'agent pour qu'il sache quoi battre)
        best = await db.bids.find_one(
            {"transfer_id": a["id"], "phase": "main"},
            sort=[("bid_fee_percent", 1)],
        )
        a["best_bid_fee"] = best.get("bid_fee_percent") if best else None
        a["invited_for_current_round"] = agent["id"] in (a.get("auction_invited_agent_ids") or [])
        if a.get("auction_round_deadline"):
            try:
                deadline = datetime.fromisoformat(a["auction_round_deadline"].replace("Z", "+00:00"))
                a["round_expires_in_sec"] = max(0, (deadline - now_utc()).total_seconds())
            except (TypeError, ValueError):
                a["round_expires_in_sec"] = 0
        out.append(public_transfer_for_agent(a))
    return out




@router.post("/auctions/{transfer_id}/bid")
async def place_bid(transfer_id: str, payload: BidIn, user: dict = Depends(get_current_user)):
    agent = await _require_agent(user)
    _require_eligible_agent(agent)
    # Enchère SANS code PIN (demande boss : « ça va bloquer les gens ») —
    # une enchère n'est pas un mouvement de fonds : le débit intervient plus
    # tard, à la remise, qui garde sa vérification PIN.
    transfer = await db.transfers.find_one({"id": transfer_id}, {"_id": 0})
    if not transfer:
        raise HTTPException(status_code=404, detail="Transfert introuvable")
    if transfer.get("status") != "BIDDING":
        raise HTTPException(status_code=409, detail="Ce transfert n'est plus disponible.")
    if transfer.get("agent_id"):
        raise HTTPException(status_code=409, detail="Un agent a déjà été assigné")
    # STRICT — Refuser tout agent dont le pays diffère du pays destination,
    # SAUF si aucun agent n'existe dans le pays destination (fallback élargi,
    # cohérent avec start_auction : les agents d'autres pays couvrent alors l'offre).
    target_country = (transfer.get("destination_country") or "").upper()
    agent_country = (agent.get("country_code") or agent.get("country") or "").upper()
    if target_country and agent_country and agent_country != target_country:
        local_exists = await db.agents.find_one(
            {"country_code": target_country, "suspended": {"$ne": True}, "status": "approved", "kyc_tier": {"$gte": 3}}, {"_id": 0, "id": 1}
        ) or await db.agents.find_one(
            {"country": target_country, "suspended": {"$ne": True}, "status": "approved", "kyc_tier": {"$gte": 3}}, {"_id": 0, "id": 1}
        )
        if local_exists:
            raise HTTPException(
                status_code=403,
                detail=f"Vous ne pouvez enchérir que sur des transferts vers votre pays ({country_label(agent_country)}).",
            )
    fee_min = max(0.5, transfer.get("fee_percent", 2.0) - 1.5)
    fee_max = transfer.get("fee_percent", 2.0)
    # Capacité de caisse : si l'agent a déclaré un float dans la devise de remise
    # et qu'il est insuffisant, il ne peut pas promettre une remise qu'il ne
    # pourra pas honorer. (Float absent = compte démo non provisionné → autorisé.)
    dest_cur = (transfer.get("destination_currency") or "").upper()
    recv_amount = float(transfer.get("receive_amount") or 0)
    if dest_cur and recv_amount > 0:
        fl = await db.agent_floats.find_one(
            {"agent_id": agent["id"], "currency": dest_cur}, {"_id": 0, "balance": 1}
        )
        if fl is not None and float(fl.get("balance") or 0) < recv_amount:
            # Fallback FX : une autre caisse (devise locale) couvre peut-être
            # la remise après conversion — débit effectué en devise de la caisse.
            covered = False
            try:
                from services import fx
                for other in await db.agent_floats.find(
                    {"agent_id": agent["id"], "currency": {"$ne": dest_cur}}, {"_id": 0}
                ).to_list(10):
                    rate = await fx.cross_rate(dest_cur, other["currency"])
                    if float(other.get("balance") or 0) >= recv_amount * rate:
                        covered = True
                        break
            except Exception:
                pass
            if not covered:
                raise HTTPException(
                    status_code=400,
                    detail=f"Caisse {dest_cur} insuffisante : votre float ({float(fl.get('balance') or 0):.0f} {dest_cur}) ne couvre pas la remise de {recv_amount:.0f} {dest_cur}. Rechargez votre caisse avant d'enchérir.",
                )
    # Spec v6.4 : Les agents ne peuvent QUE baisser. Aucune offre >= au taux de l'expéditeur.
    if payload.bid_fee_percent >= fee_max:
        raise HTTPException(
            status_code=400,
            detail="Offre refusée : votre proposition dépasse le plafond fixé pour ce transfert. Proposez moins.",
        )
    if payload.bid_fee_percent < fee_min:
        raise HTTPException(status_code=400, detail="Offre refusée : votre proposition est inférieure au minimum autorisé pour ce transfert.")
    # DESCENDING-ONLY auction: each new bid must be strictly lower than the
    # current lowest bid on this transfer, AND lower than the agent's own
    # previous bid (if any). This prevents agents from raising the price.
    current_best = await db.bids.find_one(
        {"transfer_id": transfer_id},
        sort=[("bid_fee_percent", 1)],
    )
    if current_best and payload.bid_fee_percent >= float(current_best.get("bid_fee_percent", 99)):
        raise HTTPException(
            status_code=400,
            detail=f"Enchère descendante : votre offre doit être strictement inférieure à {float(current_best['bid_fee_percent']):.2f}%",
        )
    last_own = await db.bids.find_one(
        {"transfer_id": transfer_id, "agent_id": agent["id"]},
        sort=[("created_at", -1)],
    )
    if last_own and payload.bid_fee_percent >= float(last_own.get("bid_fee_percent", 99)):
        raise HTTPException(
            status_code=400,
            detail=f"Vous devez baisser votre offre par rapport à votre dernière enchère ({float(last_own['bid_fee_percent']):.2f}%)",
        )
    target_city = (transfer.get("destination_city") or transfer.get("beneficiary", {}).get("city") or "").lower()
    same_city = _norm_city(agent.get("city") or "") == _norm_city(target_city)
    # Distance réelle quand les coordonnées le permettent (ville connue ou
    # position GPS de l'agent) — sinon on garde l'heuristique ville/autre.
    _apos, _dpos = _agent_position(agent), _city_coords(target_city)
    real_km = round(_haversine_km(_apos, _dpos), 1) if _apos and _dpos else None
    bid = {
        "id": gen_id(), "transfer_id": transfer_id,
        "round": transfer.get("auction_round", 1),
        # phase "main" obligatoire : sans elle, l'offre d'un agent réel est
        # exclue de la sélection de fin de round (qui filtre phase == "main")
        "phase": "main",
        "agent_id": agent["id"], "agent_name": agent["full_name"],
        "agent_avatar": agent.get("avatar_url"),
        "agent_rating": agent.get("rating", 4.5),
        "agent_city": agent.get("city"),
        "same_city": same_city,
        "agent_distance_km": real_km if real_km is not None else (1.0 if same_city else 25.0),
        "bid_fee_percent": round(payload.bid_fee_percent, 2),
        "eta_minutes": payload.eta_minutes,
        "manual": True,
        "created_at": iso(now_utc()),
    }
    await db.bids.insert_one(dict(bid))
    # Broadcast : la nouvelle meilleure offre doit remonter chez les autres agents
    await manager.broadcast(transfer_id, {"event": "new_bid", "bid": clean_doc(dict(bid))})
    # Notif expéditeur : 1ère offre OU nouveau record (frais à la baisse)
    # — pas de spam : on ne notifie que les événements significatifs.
    try:
        is_first = current_best is None
        is_new_best = not is_first
        if is_first:
            title, body = "Offre reçue !", (
                f"{agent['full_name']} propose {payload.bid_fee_percent:.2f}% — "
                f"d'autres offres peuvent suivre, la meilleure gagne."
            )
        if is_first:
            await create_notification(transfer["user_id"], title, body, "auction")
    except Exception:
        pass  # notif best-effort — ne casse jamais l'enchère
    # Calculate commission breakdown for the agent UI confirmation
    company_commission_pct = 20.0  # company keeps 20% of agent's bid fee
    client_fee_amount = round(transfer.get("send_amount", 0) * payload.bid_fee_percent / 100, 2)
    company_share = round(client_fee_amount * company_commission_pct / 100, 2)
    agent_net = round(client_fee_amount - company_share, 2)
    cur = transfer.get("send_currency") or "EUR"
    return {
        "ok": True,
        "bid": clean_doc(dict(bid)),
        "commission": {
            "client_fee_pct": payload.bid_fee_percent,
            "client_fee_amount": client_fee_amount,
            "company_commission_pct": company_commission_pct,
            "company_share": company_share,
            "agent_net": agent_net,
            "currency": cur,
            "message": (
                f"Offre acceptée — Commission de l'entreprise : {company_share:.2f} {cur} (20%). "
                f"Votre gain net : {agent_net:.2f} {cur} si vous êtes sélectionné."
            ),
        },
    }


@router.post("/auctions/{transfer_id}/accept")
async def accept_auction(transfer_id: str, user: dict = Depends(get_current_user), payload: dict = Body(default={})):
    """L'agent ACCEPTE l'offre telle quelle (taux max du client) → assignation
    immédiate sans attendre la fin du round. Atomique : une seule acceptation passe."""
    agent = await _require_agent(user)
    _require_eligible_agent(agent)
    # Acceptation SANS code PIN — même règle que place_bid : pas de mouvement
    # de fonds à cette étape, la remise garde sa vérification.
    transfer = await db.transfers.find_one({"id": transfer_id}, {"_id": 0})
    if not transfer:
        raise HTTPException(status_code=404, detail="Transfert introuvable")
    if transfer.get("status") != "BIDDING" or transfer.get("agent_id"):
        raise HTTPException(status_code=409, detail="Offre déjà attribuée ou terminée")
    # Même contrôle pays que place_bid — l'acceptation contournait la règle.
    target_country = (transfer.get("destination_country") or "").upper()
    agent_country = (agent.get("country_code") or agent.get("country") or "").upper()
    if target_country and agent_country and agent_country != target_country:
        local_exists = await db.agents.find_one(
            {"country_code": target_country, "suspended": {"$ne": True}, "status": "approved", "kyc_tier": {"$gte": 3}}, {"_id": 0, "id": 1}
        ) or await db.agents.find_one(
            {"country": target_country, "suspended": {"$ne": True}, "status": "approved", "kyc_tier": {"$gte": 3}}, {"_id": 0, "id": 1}
        )
        if local_exists:
            raise HTTPException(
                status_code=403,
                detail=f"Vous ne pouvez prendre en charge que des transferts vers votre pays ({country_label(agent_country)}).",
            )
    # Caisse suffisante requise aussi pour l'acceptation directe
    dest_cur = (transfer.get("destination_currency") or "").upper()
    recv_amount = float(transfer.get("receive_amount") or 0)
    if dest_cur and recv_amount > 0:
        fl = await db.agent_floats.find_one({"agent_id": agent["id"], "currency": dest_cur}, {"_id": 0, "balance": 1})
        if fl is not None and float(fl.get("balance") or 0) < recv_amount:
            covered = False
            try:
                from services import fx
                for other in await db.agent_floats.find(
                    {"agent_id": agent["id"], "currency": {"$ne": dest_cur}}, {"_id": 0}
                ).to_list(10):
                    rate = await fx.cross_rate(dest_cur, other["currency"])
                    if float(other.get("balance") or 0) >= recv_amount * rate:
                        covered = True
                        break
            except Exception:
                pass
            if not covered:
                raise HTTPException(status_code=400, detail=f"Caisse {dest_cur} insuffisante pour cette remise.")
    # Enregistrer l'acceptation comme une enchère au taux client puis assigner
    bid = {
        "id": gen_id(), "transfer_id": transfer_id,
        "round": transfer.get("auction_round", 1), "phase": "main",
        "agent_id": agent["id"], "agent_name": agent["full_name"],
        "agent_rating": agent.get("rating", 4.5), "agent_city": agent.get("city"),
        "same_city": (agent.get("city") or "").lower() == (transfer.get("destination_city") or (transfer.get("beneficiary") or {}).get("city") or "").lower(),
        "bid_fee_percent": float(transfer.get("fee_percent") or 0),
        "eta_minutes": None, "manual": True, "accepted_offer": True,
        "created_at": iso(now_utc()),
    }
    await db.bids.insert_one(dict(bid))
    from routers.transfers.auction import assign_agent
    result = await assign_agent(transfer_id, bid["id"])
    if not result:
        raise HTTPException(status_code=409, detail="Trop tard — un autre agent vient d'être assigné")
    return {"ok": True, "assigned": True, "fee_percent": bid["bid_fee_percent"]}


@router.post("/auctions/{transfer_id}/decline")
async def decline_auction(transfer_id: str, user: dict = Depends(get_current_user)):
    """L'agent décline l'offre : elle disparaît de sa liste et il n'est plus invité."""
    agent = await _require_agent(user)
    await db.transfers.update_one(
        {"id": transfer_id},
        {"$addToSet": {"declined_agent_ids": agent["id"]}},
    )
    return {"ok": True}

