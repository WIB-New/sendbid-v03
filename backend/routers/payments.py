"""Stripe payments router — checkout sessions, status polling, webhook."""
from __future__ import annotations

import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

from core.config import public_base_url
from core.deps import get_current_user, require_verified_user
from services import payments as payments_service, settings as settings_service
from routers.notifications import create_notification

logger = logging.getLogger("sendbid.payments")

router = APIRouter(prefix="/payments", tags=["payments"])


class CheckoutSessionIn(BaseModel):
    package_id: Optional[str] = None
    amount: Optional[float] = None
    origin_url: str


@router.get("/packages")
async def list_packages(_: dict = Depends(get_current_user)):
    """Public list of recharge packages (server-defined)."""
    return {
        "packages": [
            {"id": pid, **info} for pid, info in payments_service.RECHARGE_PACKAGES.items()
        ],
        "custom": {
            "min": (await settings_service.refresh()).get("card_recharge_min_eur", payments_service.CUSTOM_AMOUNT_MIN),
            "max": (await settings_service.refresh()).get("card_recharge_max_eur", payments_service.CUSTOM_AMOUNT_MAX),
        },
        "currency": "EUR",
        "enabled": payments_service.card_configured(),
        "provider": payments_service.active_card_provider() or None,
    }


@router.post("/checkout/session")
async def create_checkout_session(
    payload: CheckoutSessionIn,
    request: Request,
    user: dict = Depends(require_verified_user),
):
    from services import payconfig as _payconfig
    await _payconfig.ensure_fresh()
    if not payments_service.card_configured():
        raise HTTPException(status_code=503, detail="Le paiement par carte n'est pas configuré")
    # Cap KYC côté SERVEUR — le frontend limite visuellement mais un appel
    # API direct contournait les plafonds par tier.
    from core.deps import require_kyc_for_amount
    if payload.amount:
        require_kyc_for_amount(user, float(payload.amount))
    try:
        session = await payments_service.create_recharge_session(
            user,
            package_id=payload.package_id,
            custom_amount=payload.amount,
            origin_url=payload.origin_url,
            host_url=public_base_url(str(request.base_url)),
        )
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:  # noqa: BLE001
        logger.exception("[stripe] checkout session creation failed: %s", exc)
        # Clé Stripe expirée/invalide = indisponibilité temporaire du moyen de
        # paiement, pas une faute du client : 503 + message orienté action.
        import stripe as _stripe
        if isinstance(exc, _stripe.error.AuthenticationError):
            logger.critical("[stripe] CLÉ API EXPIRÉE OU INVALIDE — renouveler STRIPE_API_KEY sur le serveur")
            raise HTTPException(status_code=503, detail="Le paiement par carte est temporairement indisponible. Réessayez plus tard ou utilisez un autre moyen de paiement.")
        raise HTTPException(status_code=500, detail="Création de la session Stripe impossible")
    return {"url": session.url, "session_id": session.session_id}


@router.get("/checkout/status/{session_id}")
async def checkout_status(
    session_id: str,
    request: Request,
    user: dict = Depends(get_current_user),
):
    try:
        result = await payments_service.credit_wallet_if_paid(
            session_id=session_id,
            host_url=public_base_url(str(request.base_url)),
            user_id=user["id"],
        )
    except LookupError:
        raise HTTPException(status_code=404, detail="Session inconnue")
    except Exception as exc:  # noqa: BLE001
        logger.exception("[stripe] status check failed: %s", exc)
        raise HTTPException(status_code=500, detail="Vérification du paiement impossible")

    if result.get("credited_now"):
        await create_notification(
            user["id"],
            "Recharge confirmée",
            f"+{result['amount']:.2f} {result.get('currency', 'EUR')} crédités sur votre wallet Floo Money",
        )
    return result


@router.get("/return")
async def payments_return(session_id: Optional[str] = None):
    """Stripe redirige ici après paiement — même pattern que /paypal/return :
    page HTML de confirmation, le frontend détecte l'URL et poll le statut."""
    html = f"""<!doctype html><html><head><meta charset='utf-8'><title>Paiement confirmé</title>
    <style>body{{font-family:sans-serif;text-align:center;padding:40px;background:#022a6b;color:white}}
    h1{{margin:20px 0}}.ok{{font-size:64px}}</style></head>
    <body><div class='ok'>✓</div><h1>Paiement confirmé</h1>
    <p>Vous pouvez fermer cette fenêtre — votre portefeuille est en cours de crédit.</p>
    <p style='opacity:.5;font-size:11px'>Session: {session_id or ''}</p></body></html>"""
    from fastapi.responses import HTMLResponse
    return HTMLResponse(html)


@router.get("/cancel")
async def payments_cancel():
    from fastapi.responses import HTMLResponse
    html = """<!doctype html><html><head><meta charset='utf-8'><title>Paiement annulé</title>
    <style>body{font-family:sans-serif;text-align:center;padding:40px;background:#7f1d1d;color:white}</style></head>
    <body><h1>Paiement annulé</h1><p>Vous pouvez fermer cette fenêtre.</p></body></html>"""
    return HTMLResponse(html)
