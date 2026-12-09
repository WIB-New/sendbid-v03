"""Mobile Money routes — collect (cash-in) + callback provider + statut.

POST /momo/recharge      → initie la collecte momo (checkout URL ou USSD push)
GET  /momo/recharge/{id} → statut d'une collecte (polling app)
POST /momo/callback      → webhook provider (confirme collection OU payout)
GET  /momo/status        → état du canal (configuré, activé)
"""
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

from core.db import db, now_utc, iso
from core.deps import get_current_user, require_transaction_auth, require_verified_user
from core.security import gen_id
from routers.notifications import create_notification
from services import momo as momo_svc, payconfig
from services.safe import best_effort

import logging
logger = logging.getLogger("sendbid.momo")

router = APIRouter(prefix="/momo", tags=["momo"])


class RechargeIn(BaseModel):
    amount: float
    phone: str
    operator: Optional[str] = None
    pin: Optional[str] = None
    transaction_token: Optional[str] = None


@router.get("/status")
async def momo_status_endpoint():
    """État du canal — l'app affiche "en cours d'activation" si non configuré."""
    await payconfig.ensure_fresh()
    return momo_svc.momo_status()


@router.post("/recharge")
async def momo_recharge(payload: RechargeIn, user: dict = Depends(require_verified_user)):
    """Initie une recharge mobile money — le provider débite le numéro."""
    await payconfig.ensure_fresh()
    if not momo_svc.collect_enabled():
        raise HTTPException(
            status_code=503,
            detail="La recharge par portefeuille mobile est en cours d'activation — utilisez Carte ou Espèces pour le moment.",
        )
    await require_transaction_auth(user["id"], payload.pin, payload.transaction_token)
    # Les providers momo (CinetPay/MTN) collectent des ENTIERS — tronquer
    # dès l'intent, sinon le provider collecte 10 et le wallet est crédité 10.99.
    payload.amount = float(int(payload.amount))
    if payload.amount <= 0 or not payload.phone:
        raise HTTPException(status_code=400, detail="Montant ou numéro invalide")

    from services.wallets import primary_wallet
    wallet = await primary_wallet(user["id"])
    ccy = (wallet or {}).get("currency", "XOF")
    tx_id = gen_id()
    intent = {
        "id": tx_id, "user_id": user["id"], "kind": "recharge",
        "amount": payload.amount, "currency": ccy,
        "phone": payload.phone, "operator": payload.operator,
        "status": "INITIATED", "created_at": iso(now_utc()),
    }
    await db.momo_intents.insert_one(intent)

    res = await momo_svc.momo_collect(
        phone=payload.phone, amount=payload.amount, currency=ccy, tx_id=tx_id)
    if not res.get("ok"):
        await db.momo_intents.update_one({"id": tx_id}, {"$set": {"status": "FAILED", "error": res.get("error")}})
        raise HTTPException(
            status_code=502,
            detail="Le paiement mobile money a été refusé par l'opérateur. Réessayez ou contactez le support.",
        )

    await db.momo_intents.update_one(
        {"id": tx_id},
        {"$set": {"status": "PENDING", "provider": res.get("provider"), "provider_ref": res.get("ref")}})
    return {
        "ok": True, "tx_id": tx_id,
        "checkout_url": res.get("checkout_url"),   # ouvrir si présent (Wave, CinetPay)
        "ussd_push": not bool(res.get("checkout_url")),  # MTN requesttopay = push USSD
        "message": "Confirmez le paiement sur votre téléphone." if not res.get("checkout_url")
                   else "Ouvrez le lien de paiement pour confirmer.",
    }


@router.get("/recharge/{tx_id}")
async def momo_recharge_status(tx_id: str, user: dict = Depends(get_current_user)):
    """Polling statut collecte — l'app suit l'évolution du paiement."""
    it = await db.momo_intents.find_one({"id": tx_id, "user_id": user["id"]}, {"_id": 0})
    if not it:
        raise HTTPException(status_code=404, detail="Opération introuvable")
    return {"status": it.get("status"), "amount": it.get("amount"), "currency": it.get("currency")}


@router.get("/callback")
async def momo_callback_ping():
    """CinetPay exige que la notify_url réponde 200 en GET (ping de
    disponibilité, sinon elle désactive les notifications)."""
    return {"ok": True}


@router.get("/return")
async def momo_return_page():
    """return_url navigateur après paiement CinetPay — page de confirmation
    propre au lieu d'un 405 (POST-only avant)."""
    from fastapi.responses import HTMLResponse
    return HTMLResponse("""<!doctype html><html><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Paiement en cours</title></head>
<body style="font-family:system-ui;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f4f6fb">
<div style="text-align:center;padding:32px;max-width:360px">
  <div style="font-size:56px">&#9203;</div>
  <h1 style="font-size:20px;color:#111827;margin:12px 0 8px">Paiement en cours de confirmation</h1>
  <p style="color:#6b7280;font-size:14px;line-height:1.5">
    Retournez dans l'application SendBid — votre solde se mettra à jour automatiquement dès confirmation.
  </p>
</div></body></html>""")


@router.post("/callback")
async def momo_callback(request: Request):
    """Webhook provider — le provider confirme une collection ou un payout.

    Normalisation : chaque provider a son format ; on lit les champs communs
    puis on marque l'intention COMPLETED + crédit wallet (collection) ou
    le payout_request COMPLETED (retrait)."""
    try:
        body = await request.json()
    except Exception:
        body = dict(request.query_params)

    # Garde optionnelle : si MOMO_WEBHOOK_SECRET est configuré (recommandé —
    # sinon un callback forgé {tx_id, status:FAILED} déclenche un remboursement
    # indu sur son propre payout), le provider doit le renvoyer en header.
    await payconfig.ensure_fresh()
    expected = payconfig.momo().get("webhook_secret") or payconfig.momo().get("secret")
    if expected:
        got = (request.headers.get("x-webhook-secret") or request.headers.get("x-token")
               or request.headers.get("authorization", "").removeprefix("Bearer "))
        if got != expected:
            logger.warning(f"[momo] callback rejeté — secret invalide ip={request.client.host if request.client else '?'}")
            raise HTTPException(status_code=401, detail="Unauthorized")

    # Extraction normalisée — chaque provider a son format ; CinetPay envoie
    # cpm_trans_id + cpm_trans_status, MTN referenceId + status, etc.
    tx_id = str(body.get("client_transaction_id") or body.get("transaction_id")
                or body.get("cpm_trans_id")
                or body.get("client_reference") or body.get("referenceId")
                or body.get("externalId") or "")
    status = str(body.get("status") or body.get("code")
                 or body.get("cpm_trans_status") or body.get("cpm_result")
                 or body.get("cpm_error_message") or "").upper()
    provider = momo_svc.provider_name() or str(body.get("provider", ""))

    ok_status = status in ("SUCCESS", "SUCCESSFUL", "COMPLETED", "PAID", "0", "ACCEPTED", "200")
    fail_status = status in ("FAILED", "CANCELLED", "REJECTED", "EXPIRED", "REFUSED")

    if not tx_id:
        return {"ok": False, "error": "transaction id manquant"}

    # Cas 1 : collecte (recharge) — créditer le wallet du client
    intent = await db.momo_intents.find_one({"id": tx_id})
    if intent:
        if intent.get("status") == "COMPLETED":
            return {"ok": True}  # idempotent
        if ok_status:
            # Claim atomique AVANT le crédit : si le crédit ou le journal
            # plante ensuite, le provider re-tente le webhook — le claim
            # garantit qu'on ne crédite JAMAIS deux fois. On refuse aussi
            # de re-créditer un intent déjà marqué FAILED (statut terminal
            # observé chez certains providers : FAILED puis SUCCESS).
            claimed = await db.momo_intents.find_one_and_update(
                {"id": tx_id, "status": {"$nin": ["COMPLETED", "FAILED", "REFUNDED"]}},
                {"$set": {"status": "COMPLETED", "completed_at": iso(now_utc()), "callback": body}},
            )
            if not claimed:
                return {"ok": True}  # déjà crédité par un appel concurrent
            from services.wallets import wallet_for
            _w = await wallet_for(intent["user_id"], intent.get("currency"))
            try:
                await db.wallets.update_one(
                    {"id": (_w or {}).get("id")},
                    {"$inc": {"balance": float(intent["amount"])},
                     "$set": {"updated_at": iso(now_utc())}},
                    upsert=True)
            except Exception:
                logger.critical(
                    f"[momo] CRÉDIT RECHARGE MANQUANT user={intent['user_id']} "
                    f"amount={intent['amount']} {intent['currency']} intent={tx_id} — réconciliation requise")
                raise
            await best_effort(
                db.wallet_tx.insert_one({
                    "id": gen_id(), "user_id": intent["user_id"],
                    "type": "recharge_momo",
                    "amount": float(intent["amount"]), "amount_signed": float(intent["amount"]),
                    "currency": intent["currency"],
                    "label": f"Recharge {intent.get('operator') or 'Mobile Money'} ({intent.get('phone')})",
                    "status": "completed", "created_at": iso(now_utc()),
                    "meta": {"provider": provider, "provider_ref": tx_id},
                }),
                f"momo recharge journal user={intent['user_id']} intent={tx_id}",
            )
            await create_notification(
                intent["user_id"], "Recharge confirmée",
                f"Votre recharge de {float(intent['amount']):.2f} {intent['currency']} "
                f"via {intent.get('operator') or 'Mobile Money'} est confirmée.", "wallet")
        elif fail_status:
            await db.momo_intents.update_one(
                {"id": tx_id}, {"$set": {"status": "FAILED", "callback": body}})
            await create_notification(
                intent["user_id"], "Recharge échouée",
                f"Votre recharge via {intent.get('operator') or 'Mobile Money'} a échoué "
                "— réessayez ou utilisez un autre moyen de paiement.", "wallet")
        return {"ok": True}

    # Cas 2 : payout (retrait wallet OU règlement de transfert) — marquer le payout_request
    payout = await db.payout_requests.find_one({"id": tx_id})
    if payout:
        if payout.get("status") == "COMPLETED":
            return {"ok": True}
        transfer_id = payout.get("transfer_id")
        if ok_status:
            # Claim atomique : un callback SUCCESS après un FAILED (ordre
            # arrivé chez certains providers) ne doit JAMAIS re-compléter
            # un payout déjà remboursé — sinon double sortie de fonds.
            claimed_p = await db.payout_requests.find_one_and_update(
                {"id": tx_id, "status": {"$nin": ["COMPLETED", "FAILED", "REFUNDED"]}},
                {"$set": {"status": "COMPLETED", "completed_at": iso(now_utc()), "callback": body}},
            )
            if not claimed_p:
                return {"ok": True}
            await best_effort(
                db.wallet_tx.update_one(
                    {"id": payout.get("wallet_tx_id")},
                    {"$set": {"status": "COMPLETED"}}),
                f"momo payout tx status payout={tx_id}",
            )
            if transfer_id:
                # Règlement d'un transfert momo : le transfert passe COMPLETED
                # — jamais si annulé entre-temps (le remboursement prime).
                t = await db.transfers.find_one_and_update(
                    {"id": transfer_id, "status": {"$nin": ["COMPLETED", "CANCELLED_USER", "CANCELLED_ADMIN", "EXPIRED", "FAILED"]}},
                    {"$set": {"status": "COMPLETED", "completed_at": iso(now_utc()), "settled_via": tx_id}},
                )
                if t:
                    await create_notification(
                        t["user_id"], "Transfert livré",
                        f"Votre transfert de {float(t.get('receive_amount') or 0):.2f} {t.get('destination_currency','')} "
                        f"vers {(t.get('beneficiary') or {}).get('full_name') or 'le bénéficiaire'} a été crédité sur son mobile money.",
                        "transfer", transfer_id)
                    if t.get("beneficiary_user_id"):
                        await create_notification(
                            t["beneficiary_user_id"], "Fonds reçus",
                            f"Vous avez reçu {float(t.get('receive_amount') or 0):.2f} {t.get('destination_currency','')} sur votre mobile money.",
                            "transfer", transfer_id)
            else:
                await create_notification(
                    payout["user_id"], "Retrait effectué",
                    f"Votre retrait de {float(payout['amount']):.2f} {payout.get('currency','')} "
                    "a été crédité sur votre compte mobile money.", "wallet")
        elif fail_status:
            # Claim atomique d'abord : un retry webhook ne doit pas traiter deux fois.
            claimed = await db.payout_requests.find_one_and_update(
                {"id": tx_id, "status": {"$nin": ["FAILED", "REFUNDED"]}},
                {"$set": {"status": "FAILED", "callback": body}},
            )
            if not claimed:
                return {"ok": True}  # déjà traité
            if transfer_id:
                # Échec payout d'un transfert : PAS de remboursement auto ici —
                # l'escrow (send_amount+frais en devise source) ≠ payout
                # (receive_amount en devise destination). Le ticket repasse
                # en PENDING + règlement manuel ops (retry ou refund) — un
                # statut FAILED le rendrait invisible/inactionnable dans la file.
                await db.payout_requests.update_one({"id": tx_id}, {"$set": {
                    "status": "PENDING", "settlement": "manual_ops",
                    "auto_error": "provider_callback_failed"}})
                await db.transfers.update_one({"id": transfer_id}, {"$set": {"settlement": "manual_ops"}})
                await create_notification(
                    payout["user_id"], "Transfert en vérification",
                    "Le dépôt mobile money vers le bénéficiaire a rencontré un problème — "
                    "nos équipes traitent votre transfert en priorité.", "transfer", transfer_id)
                logger.warning(f"[momo] transfer payout failed payout={tx_id} transfer={transfer_id} → manual_ops")
                return {"ok": True}
            # Retrait wallet → remboursement automatique : on recrédite le
            # MÊME wallet que celui débité (payout.wallet_id), sinon la devise.
            from services.wallets import wallet_for
            _w = None
            if payout.get("wallet_id"):
                _w = await db.wallets.find_one({"id": payout["wallet_id"]})
            if not _w:
                _w = await wallet_for(payout["user_id"], payout.get("currency"))
            try:
                await db.wallets.update_one(
                    {"id": (_w or {}).get("id")},
                    {"$inc": {"balance": float(payout["amount"]) + float(payout.get("fee") or 0)}})
            except Exception:
                logger.critical(
                    f"[momo] REMBOURSEMENT PAYOUT MANQUANT user={payout['user_id']} "
                    f"payout={tx_id} — réconciliation requise")
                raise
            await create_notification(
                payout["user_id"], "Retrait échoué",
                "Votre retrait mobile money a échoué — le montant a été recrédité "
                "sur votre portefeuille.", "wallet")
        return {"ok": True}

    return {"ok": False, "error": f"Transaction inconnue : {tx_id}"}
