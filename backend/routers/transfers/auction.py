"""Auction engine + bid endpoints + WebSocket handlers."""
import asyncio
from services.countries import country_label
import logging
import os
import random
from typing import List, Optional
from datetime import timedelta

from fastapi import Depends, HTTPException, WebSocket, WebSocketDisconnect, Query

from core.config import IS_PROD
from core.db import db, now_utc, iso, clean_doc
from core.deps import get_current_user, get_user_from_token
from core.manager import manager
from core.security import gen_id
from routers.notifications import create_notification
from services.safe import best_effort

from . import router
from .models import BidIn, RelaunchIn

logger = logging.getLogger("sendbid.transfers.auction")

# Mode démo : le moteur génère des réponses simulées au nom des agents du pool.
# AUCTION_SIMULATE_BIDS=0 → production pure : seules les vraies offres manuelles
# des agents comptent (les rounds tournent toujours pour leur laisser le temps).
SIMULATE_BIDS = os.getenv("AUCTION_SIMULATE_BIDS", "0") == "1"  # OFF par défaut — opt-in démo


async def simulate_non_cash_delivery(transfer_id: str):
    """DÉMO UNIQUEMENT — simule la livraison d'un transfert non-cash.
    En production, un transfert bank/momo reste PROCESSING jusqu'au vrai
    règlement (payout ops) ; le compléter fictivement serait une fausse
    preuve de remise et un trou de sécurité financière."""
    from core.config import IS_PROD
    if IS_PROD:
        logger.warning("[auction] simulate_non_cash_delivery appelé en production — ignoré, le transfert reste PROCESSING jusqu'au règlement réel")
        return
    await asyncio.sleep(8)
    await db.transfers.update_one({"id": transfer_id}, {"$set": {"status": "COMPLETED", "completed_at": iso(now_utc())}})



async def _agent_can_cover(agent_id: str, dest_cur: str, recv_amount: float) -> bool:
    """Sélection (demande boss) : on n'envoie les enchères qu'aux agents capables
    de payer. Même règle que place_bid — float absent = compte non provisionné
    (autorisé) ; float déclaré insuffisant = exclu, sauf si une autre caisse
    couvre la remise après conversion FX."""
    fl = await db.agent_floats.find_one(
        {"agent_id": agent_id, "currency": dest_cur}, {"_id": 0, "balance": 1}
    )
    if fl is None:
        return True
    if float(fl.get("balance") or 0) >= recv_amount:
        return True
    try:
        from services import fx
        for other in await db.agent_floats.find(
            {"agent_id": agent_id, "currency": {"$ne": dest_cur}}, {"_id": 0}
        ).to_list(10):
            rate = await fx.cross_rate(dest_cur, other["currency"])
            if float(other.get("balance") or 0) >= recv_amount * rate:
                return True
    except Exception:
        pass
    return False


async def start_auction(transfer_id: str, widen: int = 0):
    transfer = await db.transfers.find_one({"id": transfer_id}, {"_id": 0})
    if not transfer:
        return
    target_country = (transfer.get("destination_country") or "").upper()
    # Base commune : Disponible + KYC tier 3 + pas suspendus + pas de retard
    base_conditions = [
        {"$or": [{"available": True}, {"available": {"$exists": False}}]},
        # status approved obligatoire : un agent rejeté/suspendu GARDE kyc_tier 3
        # dans son document — sans ce filtre il continuait de recevoir les offres
        # et pouvait être retenu dans les pools (le booléen `suspended` n'est pas
        # toujours synchronisé avec le statut).
        {"status": "approved"},
        {"kyc_tier": {"$gte": 3}},
        {"suspended": {"$ne": True}},
        {"has_overdue_transfer": {"$ne": True}},
    ]
    if widen > 0:
        # Recherche prolongée — filet élargi : tous les agents disponibles
        # quel que soit le pays (un agent voisin peut couvrir le corridor).
        agents = await db.agents.find({"$and": base_conditions}, {"_id": 0}).to_list(200)
        logger.info(f"[auction] {transfer_id} widened search (cycle {widen}) → {len(agents)} agents")
    else:
        # === ÉLIGIBILITÉ AGENTS (Item 7 — spec produit) ===
        # DOIVENT : pays compatible + conditions de base
        agent_query: dict = {
            "$and": [
                {"$or": [{"country_code": target_country}, {"country": target_country}]} if target_country else {},
                *base_conditions,
            ],
        }
        if not target_country:
            agent_query["$and"][0] = {}
        agents = await db.agents.find(agent_query, {"_id": 0}).to_list(200)
        logger.info(f"[auction] {transfer_id} eligible_agents={len(agents)} country={target_country}")
        # Fallback démo/produit : si AUCUN agent n'existe dans le pays de destination,
        # on élargit à tous les agents disponibles plutôt que de laisser l'enchère
        # tourner 5 rounds dans le vide → recherche prolongée garantie.
        if not agents:
            agents = await db.agents.find({"$and": base_conditions}, {"_id": 0}).to_list(200)
            logger.info(f"[auction] {transfer_id} no local agents for {target_country} → fallback {len(agents)} agents")
    # Capacité de caisse (demande boss) : n'inviter que les agents capables de
    # payer la remise — avant, un agent à caisse insuffisante recevait l'offre
    # puis se faisait rejeter au moment d'enchérir.
    dest_cur = (transfer.get("destination_currency") or "").upper()
    recv_amount = float(transfer.get("receive_amount") or 0)
    if dest_cur and recv_amount > 0 and agents:
        before = len(agents)
        agents = [a for a in agents if await _agent_can_cover(a["id"], dest_cur, recv_amount)]
        if before != len(agents):
            logger.info(f"[auction] {transfer_id} capacity filter: {before}→{len(agents)} agents (need {recv_amount} {dest_cur})")
    # Timestamp utilisé par le watchdog pour détecter les enchères bloquées
    await db.transfers.update_one({"id": transfer_id}, {"$set": {"bidding_started_at": iso(now_utc())}})
    asyncio.create_task(run_auction(transfer_id, transfer, agents))



def _composite_score(a: dict, target_city: str, target_country: str) -> float:
    """Composite scoring per Item 7 spec (lower = higher priority).
    Weights: proximity 30% + reputation 25% + wallet 10% + cash capacity 10%
    + claims (inverse) 10% + gamification 10% + seniority 5% = 100%.
    """
    # 1. Proximity (30%) — same city >> same country >> elsewhere
    same_city = (a.get("city") or "").lower() == (target_city or "").lower()
    same_country = (a.get("country_code") or target_country) == target_country
    distance_km = float(a.get("_distance_km") or random.uniform(0.5, 50.0))
    proximity = (0 if same_city else (10 if same_country else 30)) + distance_km / 5
    # 2. Reputation (25%) — rating 0-5 → 25-0 (higher rating better)
    rating = float(a.get("rating") or 4.0)
    reputation = (5 - max(0, min(5, rating))) * 5  # 0..25
    # 3. Wallet balance (10%) — higher = better; threshold 1000 EUR = 0, 0 EUR = 10
    wallet_balance = float(a.get("wallet_balance") or a.get("balance") or 500)
    wallet_score = max(0, 10 - wallet_balance / 100)
    # 4. Cash capacity (10%) — declared capability
    cash_capacity = float(a.get("cash_capacity") or 500)
    cash_score = max(0, 10 - cash_capacity / 100)
    # 5. Claims (10%) — fewer is better
    claims = int(a.get("negative_claims") or 0)
    claims_score = min(10, claims * 2)
    # 6. Gamification (10%) — points/badges; higher = better
    gamif_points = int(a.get("gamification_points") or 0)
    gamif_score = max(0, 10 - gamif_points / 100)
    # 7. Seniority (5%) — older accounts get a bonus; days_since_signup
    days_active = int(a.get("days_active") or 30)
    seniority_score = max(0, 5 - days_active / 60)
    # Weighted sum — lower is higher priority
    return (proximity * 0.30 + reputation * 0.25 + wallet_score * 0.10
            + cash_score * 0.10 + claims_score * 0.10 + gamif_score * 0.10
            + seniority_score * 0.05)



def _commission_breakdown(send_amount: float, fee_pct: float) -> dict:
    """Computes the commission breakdown shown to agents.
    Répartition pilotée par config/commissions.json (défaut : agent 80 %,
    plateforme 20 %). La somme des parts ne dépasse jamais le frais total.
    client_fee_pct jamais exposé à l'agent — seul le système connaît le
    pourcentage offert par l'expéditeur (cap interne pour les enchères)."""
    from services import commissions as _comm
    client_fee_amount = round(send_amount * fee_pct / 100, 2)
    shares = {e["role"]: e["amount"] for e in _comm.transfer_fee_breakdown(client_fee_amount)}
    company_share = round(shares.get("company", 0.0), 2)
    agent_net = round(client_fee_amount - company_share, 2)
    return {
        "company_share": company_share,
        "agent_net": agent_net,
    }



async def run_auction(transfer_id: str, transfer: dict, agents: List[dict]):
    """Item 7 — Algo enchères :
    - 5 tours x 10 agents x 60s. Scoring composite (proximity 30% / reputation 25% / wallet 10% /
      cash capacity 10% / claims 10% / gamification 10% / seniority 5%).
    - Agents simulent : 'Accept', 'Decline', 'Bid lower' (frais < client_fee_pct).
    - À la fin du round : si au moins un bid valide → assigne au meilleur (frais le + bas, puis rating).
    - Si 5 rounds sans gagnant → COUNTER-BID phase : 3 sous-tours de 5 meilleurs agents,
      autorisés à proposer des frais SUPÉRIEURS au client.
    - Si toutes les rounds + counter-bids échouent : ABSORBED (plateforme prend en charge) ou EXPIRED.
    """
    try:
        await db.bids.delete_many({"transfer_id": transfer_id})
        await db.counter_bids.delete_many({"transfer_id": transfer_id})
        ben = transfer.get("beneficiary") or {}
        target_city = (ben.get("city") or "").lower()
        target_country = (ben.get("country") or "").upper()
        client_fee_pct = float(transfer.get("fee_percent") or 2.0)
        send_amount = float(transfer.get("send_amount") or 0)

        # Pre-rank all agents by composite score
        from routers.agent.models import effective_agent_type
        ranked = sorted(
            (a for a in agents if effective_agent_type(a) not in {"controller", "partner"}),
            key=lambda a: _composite_score(a, target_city, target_country),
        )
        used_ids: set = set()
        ROUNDS = 5
        PER_ROUND = 10
        ROUND_SECONDS = 60  # v13 — Spec utilisateur : 60s par tour

        # ============================== MAIN 5 ROUNDS ==============================
        for round_idx in range(ROUNDS):
            t = await db.transfers.find_one({"id": transfer_id}, {"_id": 0, "status": 1, "agent_id": 1})
            if not t or t["status"] != "BIDDING" or t.get("agent_id"):
                return
            pool = [a for a in ranked if a["id"] not in used_ids][:PER_ROUND]
            await db.transfers.update_one({"id": transfer_id}, {"$set": {
                "auction_round": round_idx + 1,
                "auction_invited_agent_ids": [a["id"] for a in pool],
                "auction_round_deadline": iso(now_utc() + timedelta(seconds=ROUND_SECONDS)),
            }})
            if not pool:
                # Pool vide (aucun agent éligible connecté) : on broadcast quand
                # même le début du tour et on attend sa durée réelle — sinon les
                # 5 tours passaient en une milliseconde → transfert EXPIRED +
                # remboursement immédiat, sans laisser le temps à un vrai agent
                # de se connecter entre-temps.
                await manager.broadcast(transfer_id, {
                    "event": "round_started",
                    "round": round_idx + 1, "total_rounds": ROUNDS,
                    "duration_sec": ROUND_SECONDS, "transfer_id": transfer_id,
                    "agents_in_round": 0,
                })
                await asyncio.sleep(ROUND_SECONDS)
                continue
            for a in pool:
                used_ids.add(a["id"])

            await manager.broadcast(transfer_id, {
                "event": "round_started",
                "round": round_idx + 1, "total_rounds": ROUNDS,
                "duration_sec": ROUND_SECONDS, "transfer_id": transfer_id,
                "agents_in_round": len(pool),
            })
            # Notifications push aux agents éligibles
            try:
                await manager.broadcast_agents({
                    "event": "auction_invite",
                    "transfer_id": transfer_id,
                    "round": round_idx + 1,
                    "destination_country": transfer.get("destination_country"),
                    "destination_city": transfer.get("destination_city"),
                    "send_amount": send_amount,
                    "commission": _commission_breakdown(send_amount, client_fee_pct),
                    "delivery_mode": transfer.get("delivery_mode"),
                    "expires_in_sec": ROUND_SECONDS,
                    "phase": "main",
                }, agent_ids=[a["id"] for a in pool])
            except Exception:
                pass
            # Push device (app fermée) — les agents éligibles reçoivent aussi
            # une vraie notification, pas seulement le WebSocket en foreground.
            try:
                from services import push as _push
                agent_user_ids = [a.get("user_id") for a in pool if a.get("user_id")]
                if agent_user_ids:
                    dest = transfer.get("destination_city") or transfer.get("destination_country") or ""
                    agent_net = _commission_breakdown(send_amount, client_fee_pct)["agent_net"]
                    body = (
                        f"Transfert {send_amount} {transfer.get('send_currency','')} → {dest}. "
                        f"Commission estimée : {agent_net} {transfer.get('send_currency','')}. Répondez en 60s."
                    )
                    asyncio.gather(*[
                        _push.send_to_user(
                            db, uid,
                            title="Nouvelle offre près de vous",
                            body=body,
                            data={"type": "auction_invite", "transfer_id": transfer_id},
                        ) for uid in agent_user_ids
                    ], return_exceptions=True)
            except Exception:
                pass

            # Simulation : chaque agent répond (accept/decline/bid lower) dans la fenêtre 60s
            # PROD (SIMULATE_BIDS off) : boucle vidée — sinon elle dormait ~57s
            # à ne rien faire et le fast-finish ne pouvait jamais accélérer le
            # round, même si tous les vrais agents avaient répondu en 5s.
            schedule = sorted([random.uniform(2, ROUND_SECONDS - 3) for _ in pool]) if SIMULATE_BIDS else []
            start_ts = asyncio.get_event_loop().time()
            for at, agent in zip(schedule, pool):
                wait = max(0, start_ts + at - asyncio.get_event_loop().time())
                if wait > 0:
                    await asyncio.sleep(wait)
                t = await db.transfers.find_one({"id": transfer_id}, {"_id": 0, "status": 1, "agent_id": 1})
                if not t or t["status"] != "BIDDING" or t.get("agent_id"):
                    return
                if not SIMULATE_BIDS:
                    continue  # seules les offres réelles des agents comptent
                # Décision agent (60% bid lower, 25% accept au taux client, 15% decline)
                rnd = random.random()
                if rnd < 0.15:
                    continue  # decline (no bid)
                if rnd < 0.40:
                    bid_pct = round(client_fee_pct, 2)  # accept au prix exact client
                else:
                    # bid lower — strictement INFÉRIEUR au taux client (règle stricte spec)
                    bid_pct = round(random.uniform(max(0.5, client_fee_pct - 1.5), client_fee_pct - 0.05), 2)

                # === GARDE-FOU CRITIQUE ===
                # Cap dur : aucun bid ne peut excéder client_fee_pct. Si dépassement
                # (cas théorique de bug en amont), on tronque au max client.
                if bid_pct > client_fee_pct:
                    bid_pct = round(client_fee_pct, 2)
                if bid_pct < 0.1:
                    bid_pct = 0.1
                # === FIN GARDE-FOU ===
                bid = {
                    "id": gen_id(), "transfer_id": transfer_id,
                    "round": round_idx + 1, "phase": "main",
                    "agent_id": agent["id"], "agent_name": agent["full_name"],
                    "agent_profile_id": agent.get("profile_id"),
                    "agent_avatar": agent.get("avatar_url"),
                    "agent_rating": agent.get("rating", 4.5),
                    "agent_level": agent.get("agent_level"),
                    "agent_transfers_count": agent.get("transfers_count", 0),
                    "agent_city": agent.get("city"),
                    "same_city": (agent.get("city") or "").lower() == target_city,
                    "agent_distance_km": round(random.uniform(0.5, 12.0) if (agent.get("city") or "").lower() == target_city else random.uniform(8, 50.0), 1),
                    "bid_fee_percent": bid_pct,
                    "eta_minutes": random.randint(10, 60),
                    "commission": _commission_breakdown(send_amount, bid_pct),
                    # Marquage explicite : cette offre est générée par le moteur
                    # (mode démo), PAS soumise par l'agent — ne pas la confondre
                    # avec une enchère réelle (manual=True).
                    "simulated": True,
                    "created_at": iso(now_utc()),
                }
                await db.bids.insert_one(dict(bid))
                await manager.broadcast(transfer_id, {"event": "new_bid", "bid": clean_doc(dict(bid))})

            # Attendre fin du round + sélection (sortie anticipée si round_forced OU si tous les agents ont déjà répondu avec ≥1 offre valide)
            elapsed = asyncio.get_event_loop().time() - start_ts
            remaining = ROUND_SECONDS - elapsed

            # === FAST-FINISH (spec : raccourcir le délai si tous les agents ont répondu) ===
            # À ce stade, la boucle `for at, agent in zip(schedule, pool):` est terminée
            # → CHAQUE agent du pool a déjà pris sa décision (bid OU decline).
            # Si au moins une offre satisfaisante (bid_fee_percent ≤ client_fee_pct) a été
            # reçue, on FINIT IMMÉDIATEMENT sans attendre la fin des 30s.
            early_bids_check = await db.bids.find(
                {"transfer_id": transfer_id, "round": round_idx + 1, "phase": "main"},
                {"_id": 0, "bid_fee_percent": 1},
            ).to_list(50)
            valid_early = [b for b in early_bids_check if float(b.get("bid_fee_percent", 99)) <= client_fee_pct]
            if valid_early and SIMULATE_BIDS:
                logger.info(
                    f"[auction] {transfer_id} round {round_idx+1} FAST-FINISH at {elapsed:.1f}s "
                    f"(all {len(pool)} agents responded · {len(valid_early)} valid offer(s))"
                )
                await manager.broadcast(transfer_id, {
                    "event": "round_ended_early",
                    "round": round_idx + 1,
                    "elapsed_sec": round(elapsed, 1),
                    "valid_bids": len(valid_early),
                    "reason": "all_agents_responded",
                })
                # On saute l'attente restante : sélection immédiate
            else:
                # Pas d'offre valide encore → on attend la fin des 30s (cas où des bids
                # pourraient arriver après — théorique, ou pour laisser le compteur visuel
                # se terminer côté client). Pendant l'attente : check toutes 0.5s du
                # signal "force-next" (relance manuelle par le client).
                waited = 0.0
                while waited < remaining:
                    await asyncio.sleep(min(0.5, remaining - waited))
                    waited += 0.5
                    t_chk = await db.transfers.find_one(
                        {"id": transfer_id},
                        {"_id": 0, "agent_id": 1, "auction_round_force_next": 1, "auction_invited_agent_ids": 1, "declined_agent_ids": 1},
                    )
                    if not t_chk:
                        return
                    if t_chk.get("agent_id"):
                        return
                    if t_chk.get("auction_round_force_next"):
                        logger.info(f"[auction] {transfer_id} round {round_idx+1} interrupted by client force-next request")
                        await db.transfers.update_one(
                            {"id": transfer_id},
                            {"$unset": {"auction_round_force_next": "", "auction_round_force_next_at": ""}},
                        )
                        break
                    # Fin anticipée UNIQUEMENT si TOUS les agents invités ont répondu
                    # (enchère ou déclin). Couper au premier bid venu — l'ancienne
                    # logique — tuait la concurrence descendante : le client payait
                    # le premier prix proposé au lieu de profiter de la baisse.
                    invited = t_chk.get("auction_invited_agent_ids") or []
                    if invited:
                        late_bids = await db.bids.find(
                            {"transfer_id": transfer_id, "round": round_idx + 1, "phase": "main"},
                            {"_id": 0, "agent_id": 1},
                        ).to_list(50)
                        responded = {b["agent_id"] for b in late_bids} | set(t_chk.get("declined_agent_ids") or [])
                        if all(a in responded for a in invited):
                            await manager.broadcast(transfer_id, {
                                "event": "round_ended_early",
                                "round": round_idx + 1,
                                "elapsed_sec": round(elapsed + waited, 1),
                                "valid_bids": len(late_bids),
                                "reason": "all_agents_responded",
                            })
                            break
            t = await db.transfers.find_one({"id": transfer_id}, {"_id": 0, "status": 1, "agent_id": 1})
            if not t or t.get("agent_id"):
                return
            round_bids = await db.bids.find({"transfer_id": transfer_id, "round": round_idx + 1, "phase": "main"}, {"_id": 0}).to_list(50)
            if round_bids:
                # Tri : frais le + bas (strictement < client) puis rating décroissant, puis distance
                valid = [b for b in round_bids if b.get("bid_fee_percent", 99) <= client_fee_pct]
                if valid:
                    valid.sort(key=lambda b: (b["bid_fee_percent"], -float(b.get("agent_rating") or 0), b.get("agent_distance_km", 999)))
                    await assign_agent(transfer_id, valid[0]["id"], auto=True)
                    return

            # Fin de tour sans attribution — sans cet événement le bouton client
            # « Contacter d'autres agents » (force-next) ne pouvait jamais
            # s'afficher : il s'activait sur "round_ended", jamais émis.
            await manager.broadcast(transfer_id, {"event": "round_ended", "round": round_idx + 1})

        # ============================== TOUR PREMIUM — TOP AGENTS ==============================
        # Avant d'expirer : dernier round automatique ciblant les 5 meilleurs
        # agents (meilleur score composite — réputation, historique, proximité).
        # Le système retente une attribution automatique sans intervention du
        # client. Si un agent top accepte → assigné directement.
        premium = ranked[:5]
        if premium:
            t = await db.transfers.find_one({"id": transfer_id}, {"_id": 0, "status": 1, "agent_id": 1})
            if t and t["status"] == "BIDDING" and not t.get("agent_id"):
                logger.info(f"[auction] {transfer_id} premium round → top {len(premium)} agents")
                await db.transfers.update_one({"id": transfer_id}, {"$set": {
                    "auction_round": ROUNDS + 1,
                    "auction_invited_agent_ids": [a["id"] for a in premium],
                    "auction_round_deadline": iso(now_utc() + timedelta(seconds=ROUND_SECONDS)),
                }})
                await manager.broadcast(transfer_id, {
                    "event": "round_started", "round": ROUNDS + 1, "total_rounds": ROUNDS + 1,
                    "duration_sec": ROUND_SECONDS, "transfer_id": transfer_id,
                    "agents_in_round": len(premium), "phase": "premium",
                })
                try:
                    await manager.broadcast_agents({
                        "event": "auction_invite",
                        "transfer_id": transfer_id, "round": ROUNDS + 1, "phase": "premium",
                        "destination_country": transfer.get("destination_country"),
                        "destination_city": transfer.get("destination_city"),
                        "send_amount": send_amount,
                        "client_fee_pct": client_fee_pct,
                        "commission": _commission_breakdown(send_amount, client_fee_pct),
                        "delivery_mode": transfer.get("delivery_mode"),
                        "expires_in_sec": ROUND_SECONDS,
                        "priority": "top_agents",
                    }, agent_ids=[a["id"] for a in premium])
                except Exception:
                    pass
                # Attente 60 s — un agent top peut répondre et être assigné.
                waited = 0.0
                while waited < ROUND_SECONDS:
                    await asyncio.sleep(min(0.5, ROUND_SECONDS - waited))
                    waited += 0.5
                    t_chk = await db.transfers.find_one({"id": transfer_id}, {"_id": 0, "status": 1, "agent_id": 1})
                    if not t_chk or t_chk["status"] != "BIDDING" or t_chk.get("agent_id"):
                        return
                    last_bids = await db.bids.find({"transfer_id": transfer_id, "phase": "premium"}, {"_id": 0}).to_list(50)
                    valid = [b for b in last_bids if b.get("bid_fee_percent", 99) <= client_fee_pct]
                    if valid:
                        valid.sort(key=lambda b: (b["bid_fee_percent"], -float(b.get("agent_rating") or 0)))
                        await assign_agent(transfer_id, valid[0]["id"], auto=True)
                        return

        # ============================== AUCUN GAGNANT — FALLBACK DIRECT ==============================
        # RÈGLE PRODUIT (déc 2026) : Les frais d'un agent NE PEUVENT JAMAIS être supérieurs
        # aux frais souhaités par le client. La phase de "counter-bid uplift" qui permettait
        # à un agent de soumettre des frais > client_fee_pct est désormais DÉSACTIVÉE.
        #
        # Si aucun agent n'a accepté dans les 5 tours standards (frais ≤ client_fee_pct),
        # on bascule directement vers le fallback (ABSORBED ou EXPIRED).
        logger.info(f"[auction] {transfer_id} no winner after {ROUNDS} standard + premium rounds → fallback (counter-bid désactivé)")
        return await _run_fallback(transfer_id, send_amount, client_fee_pct)
    except Exception as e:
        logger.error(f"auction error: {e}", exc_info=True)



# Filet qui s'élargit : pauses croissantes entre les cycles de recherche
# (anti-spam agents + charge serveur). Après la liste épuisée → 30 min fixe.
SEARCH_DELAYS = [120, 300, 900, 1800]
_research_pending: set = set()


async def _run_fallback(transfer_id: str, send_amount: float, client_fee_pct: float):
    """Fin des rounds sans agent. Politique produit : JAMAIS d'échec visible.
    Le transfert RESTE en BIDDING + flag `searching` — l'enchère est relancée
    en boucle jusqu'à ce qu'un agent soit assigné (ou que l'expéditeur annule,
    seule porte de sortie → remboursement). Le client voit simplement
    « nous revenons vers vous dès qu'un agent sera assigné »."""
    transfer = await db.transfers.find_one({"id": transfer_id}, {"_id": 0})
    if not transfer or transfer.get("status") != "BIDDING":
        return
    already = bool(transfer.get("searching"))
    await db.transfers.update_one({"id": transfer_id}, {"$set": {
        "searching": True,
        "auction_exhausted_at": iso(now_utc()),
        # Point de départ de la recherche prolongée — conservé entre les
        # cycles (sert aux paliers nudge 1h / escalade 24h du watchdog).
        **({"search_started_at": iso(now_utc())} if not already else {}),
    }})
    if not already:
        await manager.broadcast(transfer_id, {"event": "auction_searching"})
        try:
            await create_notification(
                transfer["user_id"], "Recherche d'un agent en cours",
                "Nous recherchons un agent pour votre transfert. "
                "Nous reviendrons vers vous dès qu'un agent sera assigné.",
                "transfer", transfer_id,
            )
        except Exception:
            logger.exception(f"[auction] searching notify failed for {transfer_id}")
    asyncio.create_task(_search_again(transfer_id))


async def _search_again(transfer_id: str):
    """Relance l'enchère après une pause — boucle tant que le transfert est
    en BIDDING sans agent. À chaque cycle : pause croissante (backoff) +
    filet élargi (start_auction(widen>0) ignore le pays). `_research_pending`
    évite d'empiler les tâches quand le watchdog appelle _run_fallback."""
    if transfer_id in _research_pending:
        return
    _research_pending.add(transfer_id)
    try:
        t0 = await db.transfers.find_one({"id": transfer_id}, {"_id": 0, "search_cycle": 1})
        cycle = int((t0 or {}).get("search_cycle") or 0)
        await asyncio.sleep(SEARCH_DELAYS[min(cycle, len(SEARCH_DELAYS) - 1)])
        t = await db.transfers.find_one({"id": transfer_id}, {"_id": 0, "status": 1, "agent_id": 1})
        if t and t.get("status") == "BIDDING" and not t.get("agent_id"):
            await db.transfers.update_one({"id": transfer_id}, {"$set": {"search_cycle": cycle + 1}})
            logger.info(f"[auction] {transfer_id} searching → cycle {cycle + 1} (widen={cycle})")
            await start_auction(transfer_id, widen=cycle)
    except Exception:
        logger.exception(f"[auction] re-search failed for {transfer_id}")
    finally:
        _research_pending.discard(transfer_id)



async def assign_agent(transfer_id: str, bid_id: str, auto: bool = False):
    bid = await db.bids.find_one({"id": bid_id, "transfer_id": transfer_id}, {"_id": 0})
    if not bid:
        return None
    agent = await db.agents.find_one({"id": bid["agent_id"]}, {"_id": 0})
    # Enrichir le snapshot avec le compte utilisateur lié (profile_id,
    # phone) — l'agent doc peut être partiel, l'utilisateur a ces infos.
    agent_user = None
    if agent and agent.get("user_id"):
        agent_user = await db.users.find_one(
            {"id": agent["user_id"]},
            {"_id": 0, "profile_id": 1, "phone": 1, "email": 1, "full_name": 1},
        )
    if agent and agent_user:
        agent = {
            **agent,
            "profile_id": agent.get("profile_id") or agent_user.get("profile_id"),
            "phone": agent.get("phone") or agent_user.get("phone"),
            "full_name": agent.get("full_name") or agent_user.get("full_name"),
        }
    # Règle réelle : un agent sans compte utilisateur lié ne peut pas être
    # assigné — sinon son snapshot n'a ni nom ni téléphone (boutons grisés)
    # et il ne peut recevoir aucune notification. En production, seuls des
    # agents réels connectés placent des enchères.
    if agent and not agent_user:
        logger.warning(f"[auction] refuse to assign agent {bid['agent_id']} — no linked user account")
        return None
    # Assignation ATOMIQUE : la condition status=BIDDING + agent_id absent
    # garantit qu'une seule assignation passe, même si deux chemins
    # (auto fin de round + acceptation manuelle) courent en même temps.
    upd = await db.transfers.update_one(
        {"id": transfer_id, "status": "BIDDING",
         "$or": [{"agent_id": {"$exists": False}}, {"agent_id": None}]},
        {"$set": {
            "status": "AGENT_ASSIGNED", "agent_id": bid["agent_id"],
            "agent_snapshot": agent, "selected_bid": bid,
            "agent_assigned_at": iso(now_utc()),
            "searching": False,
            # true si l'offre gagnante était générée par le moteur (démo) —
            # l'agent n'a pas réellement soumis cette enchère.
            "simulated_assignment": bool(bid.get("simulated")),
        }},
    )
    if upd.matched_count == 0:
        return None  # déjà assigné / enchère terminée entre-temps
    await db.chat_rooms.insert_one({
        "id": gen_id(), "transfer_id": transfer_id,
        "participants": ["sender", "agent", "beneficiary"],
        "open": True, "created_at": iso(now_utc()),
    })
    await manager.broadcast(transfer_id, {"event": "agent_assigned", "agent": agent, "bid": bid, "auto": auto})
    transfer = await db.transfers.find_one({"id": transfer_id}, {"_id": 0})
    if transfer:
        await create_notification(transfer["user_id"], "Agent assigné", f"{agent['full_name']} prend en charge votre transfert")
    return agent



@router.post("/{transfer_id}/accept-bid")
async def accept_bid(transfer_id: str, body: BidIn, user: dict = Depends(get_current_user)):
    transfer = await db.transfers.find_one({"id": transfer_id, "user_id": user["id"]}, {"_id": 0})
    if not transfer:
        raise HTTPException(status_code=404, detail="Transfert introuvable")
    if transfer["status"] != "BIDDING":
        raise HTTPException(status_code=400, detail="Enchère terminée")
    agent = await assign_agent(transfer_id, body.bid_id)
    if not agent:
        raise HTTPException(status_code=404, detail="Enchère introuvable")
    return {"ok": True, "agent": agent}



@router.get("/{transfer_id}/bids")
async def list_bids(transfer_id: str, user: dict = Depends(get_current_user)):
    # Seul le propriétaire du transfert ou l'agent assigné peut voir les offres.
    t = await db.transfers.find_one({"id": transfer_id}, {"_id": 0, "user_id": 1, "agent_id": 1})
    if not t:
        raise HTTPException(status_code=404, detail="Transfert introuvable")
    if t.get("user_id") != user["id"] and not user.get("is_admin"):
        # Agent assigné autorisé — on vérifie que c'est bien SON transfert.
        agent = await db.agents.find_one({"user_id": user["id"]}, {"_id": 0, "id": 1})
        if not agent or t.get("agent_id") != agent["id"]:
            raise HTTPException(status_code=403, detail="Accès refusé")
    return await db.bids.find({"transfer_id": transfer_id}, {"_id": 0}).sort("bid_fee_percent", 1).to_list(50)



@router.post("/{transfer_id}/retry-auction")
async def retry_auction(transfer_id: str, user: dict = Depends(get_current_user)):
    """Relance une enchère expirée pour trouver un nouvel agent."""
    transfer = await db.transfers.find_one({"id": transfer_id, "user_id": user["id"]}, {"_id": 0})
    if not transfer:
        raise HTTPException(status_code=404, detail="Transfert introuvable")
    if transfer.get("status") != "EXPIRED":
        raise HTTPException(status_code=400, detail="Enchère non éligible à une relance")
    if transfer.get("agent_id"):
        raise HTTPException(status_code=409, detail="Un agent a déjà été assigné")
    # Les fonds ont été remboursés à l'expiration → il faut les re-bloquer avant
    # de relancer, sinon un agent remettrait du cash pour un transfert non payé.
    total = float(transfer.get("send_amount") or 0) + float(transfer.get("fee_amount") or 0)
    if transfer.get("refunded") and total > 0:
        from services.wallets import primary_wallet as _pw
        _w = await _pw(user["id"])
        debited = await db.wallets.find_one_and_update(
            {"id": (_w or {}).get("id"), "balance": {"$gte": total}},
            {"$inc": {"balance": -total}, "$set": {"updated_at": iso(now_utc())}},
            return_document=True,
        )
        if not debited:
            raise HTTPException(status_code=400, detail="Solde insuffisant — le montant vous avait été remboursé. Rechargez votre wallet pour relancer.")
        await best_effort(
            db.wallet_tx.insert_one({
                "id": gen_id(), "user_id": user["id"], "type": "transfer_escrow",
                "amount": -total, "currency": debited.get("currency", "EUR"),
                "counterparty": (transfer.get("beneficiary") or {}).get("full_name"),
                "transfer_id": transfer_id, "status": "COMPLETED",
                "label": "Fonds bloqués — relance de l'enchère",
                "note": f"Relance transfert vers {country_label(transfer.get('destination_country', ''))}",
                "created_at": iso(now_utc()),
            }),
            f"retry-auction journal transfer={transfer_id} user={user['id']} amount={total}",
        )
    try:
        await db.bids.delete_many({"transfer_id": transfer_id})
        await db.transfers.update_one({"id": transfer_id}, {
            "$set": {"status": "BIDDING", "auction_round": 0, "refunded": False},
            # Relance explicite du client → recherche neuve (cycle/paliers remis à zéro)
            "$unset": {"searching": "", "search_cycle": "", "search_started_at": "",
                       "fee_nudge_sent": "", "escalated": ""},
        })
    except Exception:
        # Fonds re-bloqués mais enchère non relancée → recrédit pour ne pas
        # laisser l'argent gelé sans transfert actif.
        if transfer.get("refunded") and total > 0:
            from services.wallets import primary_wallet as _pw
            _w = await _pw(user["id"], {"_id": 0, "id": 1})
            if _w:
                await db.wallets.update_one({"id": _w["id"]}, {"$inc": {"balance": total}})
        raise
    await start_auction(transfer_id)
    return {"ok": True}



@router.post("/{transfer_id}/next-round")
async def force_next_round(transfer_id: str, user: dict = Depends(get_current_user)):
    """
    Force le passage au tour SUIVANT de l'enchère en cours, élargissant le périmètre
    d'agents contactés (corridors voisins, agents moins prioritaires).

    Déclenché depuis l'écran "Offres en temps réel" lorsqu'aucune offre n'a été reçue
    au terme d'un tour. Idempotent : si l'enchère est déjà terminée ou si un agent
    est assigné, l'appel est ignoré (200 OK avec `skipped`).
    """
    transfer = await db.transfers.find_one({"id": transfer_id, "user_id": user["id"]}, {"_id": 0})
    if not transfer:
        raise HTTPException(status_code=404, detail="Transfert introuvable")
    if transfer.get("agent_id"):
        return {"ok": True, "skipped": True, "reason": "Agent déjà assigné"}
    if transfer.get("status") not in ("BIDDING",):
        return {"ok": True, "skipped": True, "reason": f"Statut {transfer.get('status')} non éligible"}
    current_round = int(transfer.get("auction_round") or 1)
    if current_round >= 5:
        return {"ok": True, "skipped": True, "reason": "Tour maximum atteint"}
    # Notifie l'écran client que le tour est forcé (le worker en cours détecte la nouvelle ronde)
    await db.transfers.update_one(
        {"id": transfer_id},
        {"$set": {"auction_round_force_next": True, "auction_round_force_next_at": iso(now_utc())}},
    )
    # Broadcast immédiat : le client peut réinitialiser le compteur localement
    await manager.broadcast(transfer_id, {
        "event": "round_forced",
        "from_round": current_round,
        "next_round": current_round + 1,
        "reason": "force_user_request",
    })
    logger.info(f"[auction] {transfer_id} client requested force-next-round (was round {current_round})")
    return {"ok": True, "next_round": current_round + 1}



@router.post("/{transfer_id}/complete-mock")
async def complete_mock(transfer_id: str, user: dict = Depends(get_current_user)):
    if IS_PROD:
        raise HTTPException(status_code=404, detail="Not found")
    t = await db.transfers.find_one({"id": transfer_id, "user_id": user["id"]}, {"_id": 0})
    if not t:
        raise HTTPException(status_code=404, detail="Transfert introuvable")
    await db.transfers.update_one({"id": transfer_id}, {"$set": {"status": "COMPLETED", "completed_at": iso(now_utc())}})
    await db.chat_rooms.update_one({"transfer_id": transfer_id}, {"$set": {"open": False}})
    await create_notification(user["id"], "Transfert finalisé", f"Code {t['withdrawal_code']} utilisé")
    await manager.broadcast(transfer_id, {"event": "completed"})
    return {"ok": True}


def register_websocket(app):
    """Register the auction WebSocket on the FastAPI app, with optional token auth."""

    @app.websocket("/api/ws/auction/{transfer_id}")
    async def ws_auction(ws: WebSocket, transfer_id: str, token: Optional[str] = Query(None)):
        # Optional auth: if a token is passed, validate it. Anonymous read-only allowed for backward compat.
        if token:
            user = await get_user_from_token(token)
            if not user:
                await ws.close(code=4401)
                return
            t = await db.transfers.find_one({"id": transfer_id, "user_id": user["id"]}, {"_id": 0, "id": 1})
            if not t:
                await ws.close(code=4403)
                return
        await manager.connect(transfer_id, ws)
        try:
            bids = await db.bids.find({"transfer_id": transfer_id}, {"_id": 0}).sort("bid_fee_percent", 1).to_list(50)
            await ws.send_json({"event": "snapshot", "bids": bids})
            while True:
                await ws.receive_text()
        except WebSocketDisconnect:
            manager.disconnect(transfer_id, ws)
        except Exception:
            manager.disconnect(transfer_id, ws)

    # ============================================================
    # Agent global channel (PAYBID) — receives auction invites
    # ============================================================
    @app.websocket("/api/ws/agent")
    async def ws_agent(ws: WebSocket, token: Optional[str] = Query(None)):
        if not token:
            await ws.close(code=4401)
            return
        user = await get_user_from_token(token)
        # Même famille que _require_agent (core.permissions.AGENT_APP_ROLES) —
        # un check `role == "agent"` strict fermait le socket aux responsables
        # (super_agent, agent_admin, holding) qui ne recevaient aucune enchère.
        from core.permissions import AGENT_APP_ROLES
        if not user or (user.get("role") not in AGENT_APP_ROLES and not user.get("agent_type")):
            await ws.close(code=4403)
            return
        # broadcast_agents() cible les ids de profils agents (db.agents.id) :
        # on enregistre le socket sous l'user_id ET l'agent profile id.
        agent = await db.agents.find_one({"user_id": user["id"]}, {"_id": 0, "id": 1})
        agent_id = (agent or {}).get("id") or user.get("agent_id") or user["id"]
        await manager.connect_agent(agent_id, ws)
        await manager.connect_agent(user["id"], ws)
        try:
            await ws.send_json({"event": "agent_connected", "agent_id": agent_id, "ts": iso(now_utc())})
            while True:
                await ws.receive_text()
        except WebSocketDisconnect:
            manager.disconnect_agent(agent_id, ws)
            manager.disconnect_agent(user["id"], ws)
        except Exception:
            manager.disconnect_agent(agent_id, ws)
            manager.disconnect_agent(user["id"], ws)


@router.post("/{transfer_id}/relaunch")
async def relaunch_auction(transfer_id: str, payload: RelaunchIn, user: dict = Depends(get_current_user)):
    """Relance la recherche d'agents après épuisement des rounds
    (AWAITING_ADJUSTMENT). L'expéditeur ajuste ses frais — un cap plus
    attractif attire davantage d'agents. Les fonds restent réservés,
    aucun débit supplémentaire."""
    t = await db.transfers.find_one({"id": transfer_id, "user_id": user["id"]}, {"_id": 0})
    if not t:
        raise HTTPException(status_code=404, detail="Transfert introuvable")
    if t.get("status") != "AWAITING_ADJUSTMENT":
        raise HTTPException(status_code=409, detail="Relance impossible à cette étape du transfert.")
    if not (0.5 <= payload.fee_percent <= 15):
        raise HTTPException(status_code=400, detail="Frais attendus entre 0,5 % et 15 %.")

    amount = float(t.get("send_amount") or 0)
    fee_amount = round(amount * payload.fee_percent / 100, 2)
    upd = await db.transfers.find_one_and_update(
        {"id": transfer_id, "user_id": user["id"], "status": "AWAITING_ADJUSTMENT"},
        {"$set": {"status": "BIDDING", "fee_percent": payload.fee_percent,
                  "fee_amount": fee_amount, "relaunch_count": int(t.get("relaunch_count") or 0) + 1}},
    )
    if not upd:
        raise HTTPException(status_code=409, detail="Le statut du transfert vient de changer — rechargez.")
    await db.bids.delete_many({"transfer_id": transfer_id})
    await start_auction(transfer_id)
    try:
        await create_notification(
            user["id"], "Offre relancée",
            f"Votre offre a été relancée avec {payload.fee_percent:.1f} % de frais — nouvelle recherche d'agents en cours.",
            "transfer", transfer_id)
    except Exception:
        pass
    return {"ok": True, "status": "BIDDING", "fee_percent": payload.fee_percent, "fee_amount": fee_amount}
