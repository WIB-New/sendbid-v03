"""Wallet operations module."""
from datetime import timedelta
from typing import Optional

from fastapi import Depends, HTTPException

from core.db import db, now_utc, iso
from core.deps import get_current_user, require_kyc_for_amount, require_transaction_auth, require_verified_user
from core.security import gen_id, sign_qr_payload
from routers.notifications import create_notification
from services import fx
from services import commissions
from services.wallets import primary_wallet, wallet_for
import math

from . import router
from .models import P2PTransferIn, BankWithdrawIn


@router.get("/withdraw-quote")
async def withdraw_quote(method: str, amount: float, currency: Optional[str] = None,
                         user: dict = Depends(get_current_user)):
    """Devis de frais de retrait — le MÊME calcul que /withdraw applique au
    débit. L'app l'affiche tel quel : plus jamais de formule frontend qui
    dérive des règles réelles (cash = 0, bank = forfait 1 EUR converti…)."""
    if not math.isfinite(amount) or amount <= 0:
        raise HTTPException(status_code=400, detail="Montant invalide")
    if method not in ("cash", "bank", "sepa", "momo", "paypal"):
        raise HTTPException(status_code=400, detail="Méthode non supportée")
    wallet = await wallet_for(user["id"], currency)
    if not wallet or not wallet.get("currency"):
        raise HTTPException(status_code=400, detail="Portefeuille ou devise introuvable")
    ccy = wallet["currency"].upper()
    if method == "cash":
        fee = 0.0  # retrait espèces : le wallet est débité du montant exact
        min_amount = None
    elif method == "momo":
        fee = commissions.compute_fee("withdraw_momo", amount, ccy)["fee_amount"]
        min_amount = 50.0 if ccy in ("XAF", "XOF") else 5.0
    elif method == "paypal":
        q = commissions.compute_fee("withdraw_paypal", amount, ccy)
        fee = round(q["fee_amount"] + (q["provider_fee_estimate_eur"] - q["provider_fee_fixed_eur"]), 2)
        fee += round(await fx.convert(q["provider_fee_fixed_eur"], "EUR", ccy), 2)
        min_amount = None
    else:
        fee = await fx.convert(commissions.compute_fee("withdraw_bank", amount, ccy)["fee_amount"], "EUR", ccy)
        min_amount = None
    fee = round(fee, 2)
    return {"method": method, "fee": fee, "total": round(amount + fee, 2),
            "currency": ccy, "min_amount": min_amount}


@router.post("/withdraw")
async def wallet_withdraw(payload: BankWithdrawIn, user: dict = Depends(require_verified_user)):
    # Plafond KYC par tier — norme AML
    wallet = await wallet_for(user["id"], payload.currency)
    if not wallet or not wallet.get("currency"):
        raise HTTPException(status_code=400, detail="Portefeuille ou devise introuvable")
    require_kyc_for_amount(user, await fx.convert(payload.amount, wallet["currency"], "EUR"))
    """v6 — Bank withdraw to IBAN. Used by /wallet/bank-transfer.
    Debits the wallet atomically and creates a pending payout_request doc
    that will be processed by the operations team (SEPA settlement D+1/D+3).
    PIN obligatoire (sécurité : retrait bancaire = opération sensible).
    """
    await require_transaction_auth(user["id"], payload.pin, payload.transaction_token)
    if payload.amount <= 0:
        raise HTTPException(status_code=400, detail="Montant invalide")
    if payload.method not in ("bank", "sepa", "momo", "paypal"):
        raise HTTPException(status_code=400, detail="Méthode non supportée (bank/momo/paypal)")
    details = payload.details or {}
    ccy = wallet["currency"].upper()
    if payload.method == "paypal":
        # Règle pays (même source que /payments/availability) : PayPal n'est
        # proposé qu'aux pays listés admin — l'UI le masque, l'API refuse.
        from services import settings as _settings
        await _settings.refresh()
        if _settings.get_str("paypal_enabled") != "1":
            raise HTTPException(status_code=400, detail="PayPal n'est pas disponible")
        countries = {c.strip().upper() for c in _settings.get_str("paypal_countries").split(",") if c.strip()}
        user_cc = (user.get("country") or user.get("country_code") or "").upper()
        if user_cc not in countries and ccy not in {"EUR", "USD", "GBP", "CAD", "AUD", "CHF"}:
            raise HTTPException(status_code=400, detail="PayPal n'est pas disponible dans votre pays")
    if payload.method == "momo":
        # Retrait vers portefeuille mobile — payout RÉEL via l'agrégateur
        # configuré (services/momo.py). Sans provider → 503 honnête.
        from services import momo as _momo, payconfig as _payconfig
        await _payconfig.ensure_fresh()
        if not _momo.payouts_enabled():
            raise HTTPException(
                status_code=503,
                detail="Le retrait vers un portefeuille mobile est en cours d'activation — utilisez Espèces (chez un agent) ou Banque pour le moment.",
            )
        # Minimum : 50 XAF/XOF (≈5 dans les autres devises) ; frais pilotés par config/commissions.json.
        if not details.get("phone") or not details.get("operator"):
            raise HTTPException(status_code=400, detail="Opérateur et numéro mobile requis")
        min_amount = 50.0 if ccy in ("XAF", "XOF") else 5.0
        if payload.amount < min_amount:
            raise HTTPException(status_code=400, detail=f"Montant minimum de retrait : {min_amount:g} {ccy}")
        fee = commissions.compute_fee("withdraw_momo", payload.amount, ccy)["fee_amount"]
    elif payload.method == "paypal":
        # Retrait PayPal — email requis ; frais plateforme + fournisseur
        # configurés dans config/commissions.json (cohérent avec l'affichage app).
        if not details.get("email") or "@" not in str(details["email"]):
            raise HTTPException(status_code=400, detail="Email PayPal requis")
        q = commissions.compute_fee("withdraw_paypal", payload.amount, ccy)
        fee = round(q["fee_amount"] + (q["provider_fee_estimate_eur"] - q["provider_fee_fixed_eur"]), 2)
        fee += round(await fx.convert(q["provider_fee_fixed_eur"], "EUR", ccy), 2)
    else:
        if not details.get("iban") or not details.get("holder"):
            raise HTTPException(status_code=400, detail="IBAN et titulaire requis")
        fee = commissions.compute_fee("withdraw_bank", payload.amount, ccy)["fee_amount"]
        fee = await fx.convert(fee, "EUR", ccy)
    total = round(payload.amount + fee, 2)
    # Atomic debit — fail if balance insufficient
    upd = await db.wallets.find_one_and_update(
        {"id": wallet["id"], "balance": {"$gte": total}},
        {"$inc": {"balance": -total}},
    )
    if not upd:
        raise HTTPException(status_code=400, detail="Solde insuffisant (frais inclus)")
    wallet_ccy = upd.get("currency", "EUR")
    tx_id = gen_id()
    is_momo = payload.method == "momo"
    is_paypal = payload.method == "paypal"
    tx = {
        "id": tx_id,
        "user_id": user["id"],
        "type": "withdraw_momo" if is_momo else ("withdraw_paypal" if is_paypal else "withdraw_bank"),
        "amount": -total,
        "amount_signed": -total,
        "currency": wallet_ccy,
        "label": (f"Retrait {details.get('operator')} vers {str(details.get('phone'))[-6:]}"
                  if is_momo else
                  (f"Retrait PayPal vers {details.get('email')}" if is_paypal else
                   f"Virement bancaire vers {str(details.get('iban'))[-4:]}")),
        "meta": {**details, "fee": fee},
        "status": "PROCESSING",
        "created_at": iso(now_utc()),
    }
    try:
        await db.wallet_tx.insert_one(tx)
    except Exception:
        # Débit commité mais aucune trace → recrédit + erreur honnête
        # (mieux vaut annuler que de débiter sans enregistrement).
        await db.wallets.update_one({"id": wallet["id"]}, {"$inc": {"balance": total}})
        raise HTTPException(status_code=503, detail="Le retrait n'a pas pu être enregistré — aucun montant débité. Réessayez.")
    payout = {
        "id": gen_id(),
        "user_id": user["id"],
        "wallet_tx_id": tx_id,
        "wallet_id": wallet["id"],
        "method": payload.method,
        "amount": payload.amount,
        "fee": fee,
        "currency": wallet_ccy,
        "status": "PENDING",
        "provider_ref": None,
        "eta_days": 0 if is_momo else 3,
        "created_at": iso(now_utc()),
        **({"operator": details.get("operator"), "phone": details.get("phone")} if is_momo else
           ({"email": details.get("email")} if is_paypal else
            {"iban": details.get("iban"), "holder": details.get("holder"), "bank": details.get("bank"), "bic": details.get("bic")})),
    }
    try:
        await db.payout_requests.insert_one(payout)
    except Exception:
        # Sans enregistrement payout, le retrait est introuvable → annulation
        # complète (recrédit + suppression du journal) plutôt qu'un débit orphelin.
        await db.wallets.update_one({"id": wallet["id"]}, {"$inc": {"balance": total}})
        await db.wallet_tx.delete_one({"id": tx_id})
        raise HTTPException(status_code=503, detail="Le retrait n'a pas pu être enregistré — aucun montant débité. Réessayez.")

    # Payout momo réel — appel immédiat à l'agrégateur. Refus → rollback du
    # débit wallet (le client n'est jamais débité pour un payout impossible).
    if is_momo:
        from services import momo as _momo
        res = await _momo.momo_payout(
            phone=str(details.get("phone")), amount=payload.amount,
            currency=wallet_ccy, tx_id=payout["id"])
        if not res.get("ok") and res.get("unknown"):
            # Résultat inconnu (timeout/réseau) : le payout a pu partir chez
            # le provider — rembourser ici = double sortie. Le ticket reste
            # PROCESSING pour vérification ops (complete/fail manuel).
            await db.payout_requests.update_one(
                {"id": payout["id"]},
                {"$set": {"status": "PROCESSING", "provider": res.get("provider"),
                          "settlement": "manual_ops", "auto_error": "provider_unknown"}})
            logger.warning(f"[withdraw] payout provider UNKNOWN result payout={payout['id']} → manual_ops")
        elif not res.get("ok"):
            await db.wallets.update_one({"id": wallet["id"]}, {"$inc": {"balance": total}})
            await db.wallet_tx.delete_one({"id": tx_id})
            await db.payout_requests.delete_one({"id": payout["id"]})
            raise HTTPException(
                status_code=502,
                detail="Le retrait mobile money a été refusé par l'opérateur. Réessayez ou contactez le support.",
            )
        # Payout accepté → statut PROCESSING, la confirmation finale arrive par
        # le webhook /api/momo/callback (marque COMPLETED + notif).
        await db.payout_requests.update_one(
            {"id": payout["id"]},
            {"$set": {"status": "PROCESSING", "provider": res.get("provider"), "provider_ref": res.get("ref")}})
    if is_paypal:
        # Rail PayPal Payouts réel — seulement si PAYPAL_PAYOUTS_ENABLED=1.
        # Refus → rollback complet (le client n'est jamais débité pour un
        # payout impossible). Sans le flag : ticket ops manuel (PENDING).
        from services import paypal_payout as _pp
        if _pp.payouts_enabled():
            res = await _pp.paypal_payout(
                email=str(details.get("email")), amount=payload.amount,
                currency=wallet_ccy, tx_id=payout["id"])
            if not res.get("ok") and res.get("unknown"):
                # Résultat inconnu : le payout a pu partir — le ticket reste
                # PROCESSING/manual_ops au lieu d'un remboursement à risque.
                await db.payout_requests.update_one(
                    {"id": payout["id"]},
                    {"$set": {"status": "PROCESSING", "provider": res.get("provider"),
                              "settlement": "manual_ops", "auto_error": "provider_unknown"}})
            elif not res.get("ok"):
                await db.wallets.update_one({"id": wallet["id"]}, {"$inc": {"balance": total}})
                await db.wallet_tx.delete_one({"id": tx_id})
                await db.payout_requests.delete_one({"id": payout["id"]})
                raise HTTPException(
                    status_code=502,
                    detail="Le retrait PayPal a été refusé par le fournisseur. Réessayez ou contactez le support.",
                )
            # Payouts PayPal = réponse synchrone du batch — marqué PROCESSING,
            # l'ops le clôture après vérification du versement côté PayPal.
            await db.payout_requests.update_one(
                {"id": payout["id"]},
                {"$set": {"status": "PROCESSING", "provider": res.get("provider"), "provider_ref": res.get("ref")}})

    await create_notification(
        user["id"],
        "Retrait mobile initié" if is_momo else ("Retrait PayPal initié" if is_paypal else "Virement bancaire initié"),
        (f"Votre retrait de {payload.amount:.2f} {wallet_ccy} vers {details.get('operator')} ({details.get('phone')}) est en cours de traitement."
         if is_momo else
         (f"Votre retrait de {payload.amount:.2f} {wallet_ccy} vers votre compte PayPal ({details.get('email')}) est en cours de traitement."
          if is_paypal else
          f"Votre virement de {payload.amount:.2f} {wallet_ccy} sera crédité sous 1 à 3 jours ouvrés.")),
        "wallet",
    )
    return {"ok": True, "tx_id": tx_id, "payout_id": payout["id"], "eta_days": payout["eta_days"], "fee": fee}




@router.post("/withdraw-qr")
async def wallet_withdraw_qr(body: dict, user: dict = Depends(require_verified_user)):
    try:
        amount = float(body.get("amount", 0))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Montant invalide")
    if not math.isfinite(amount) or amount <= 0:
        raise HTTPException(status_code=400, detail="Montant invalide")
    await require_transaction_auth(user["id"], body.get("pin"), body.get("transaction_token"))
    wallet = await wallet_for(user["id"], body.get("currency"))
    if not wallet or not wallet.get("currency"):
        raise HTTPException(status_code=400, detail="Portefeuille ou devise introuvable")
    require_kyc_for_amount(user, await fx.convert(amount, wallet["currency"], "EUR"))
    if wallet["balance"] < amount:
        raise HTTPException(status_code=400, detail="Solde insuffisant")
    withdraw_id = gen_id()
    payload = {
        "type": "withdraw", "user_id": user["id"], "profile_id": user["profile_id"],
        "amount": amount, "currency": wallet["currency"], "withdraw_id": withdraw_id,
        "exp": iso(now_utc() + timedelta(minutes=15)),
    }
    # Enregistrement PENDING — le client polle /wallet/cash-withdrawal/{id}
    # pour basculer automatiquement vers l'écran succès quand l'agent remet
    # les espèces. Le débit wallet reste effectué à la complétion (pas ici).
    await db.cash_withdrawals.insert_one({
        "id": withdraw_id, "user_id": user["id"], "profile_id": user["profile_id"],
        "full_name": user.get("full_name"),
        "amount": amount, "currency": wallet["currency"], "status": "PENDING",
        "created_at": iso(now_utc()), "expires_at": payload["exp"],
    })
    return {"qr_token": sign_qr_payload(payload), "expires_at": payload["exp"], "amount": amount, "withdraw_id": withdraw_id}


@router.get("/cash-withdrawal/{withdraw_id}")
async def cash_withdrawal_status(withdraw_id: str, user: dict = Depends(get_current_user)):
    """Statut d'un retrait espèces — polling client pendant l'affichage du QR."""
    w = await db.cash_withdrawals.find_one(
        {"id": withdraw_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not w:
        raise HTTPException(status_code=404, detail="Retrait introuvable")
    # Statut calculé : si la fenêtre de 15 min est dépassée et que le retrait
    # n'a jamais été complété → EXPIRED (le client bascule vers l'écran échec
    # et propose de régénérer un QR — sinon sa page restait figée à jamais).
    status = w.get("status")
    if status == "PENDING":
        try:
            exp = w.get("expires_at")
            if exp and iso(now_utc()) > str(exp):
                status = "EXPIRED"
        except Exception:
            pass
    return {"status": status, "amount": w.get("amount"), "currency": w.get("currency"), "expires_at": w.get("expires_at")}


