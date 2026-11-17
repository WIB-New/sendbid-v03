import os
import re
from html import escape
from urllib.parse import urlsplit
from uuid import UUID

from fastapi import APIRouter, HTTPException
from fastapi.responses import HTMLResponse, JSONResponse

router = APIRouter(tags=["mobile-links"])
HEADERS = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}


def _https_url(name: str) -> str:
    value = os.getenv(name, "").strip().rstrip("/")
    if not value:
        return ""
    try:
        parts = urlsplit(value)
        valid = (parts.scheme == "https" and parts.hostname and not parts.username
                 and not parts.password and not parts.fragment and parts.port in (None, 443))
    except ValueError:
        valid = False
    if not valid:
        raise HTTPException(status_code=503, detail=f"Configuration invalide : {name}")
    return value


def public_app_origin() -> str:
    value = _https_url("SENDBID_APP_URL")
    if not value:
        raise HTTPException(status_code=503, detail="Les liens de paiement sont indisponibles : SENDBID_APP_URL non configurée.")
    parts = urlsplit(value)
    if parts.path or parts.query or parts.port:
        raise HTTPException(status_code=503, detail="SENDBID_APP_URL doit être une origine HTTPS sans chemin ni port.")
    return value


@router.get("/.well-known/assetlinks.json", include_in_schema=False)
async def android_asset_links():
    fingerprints = [v.strip().upper() for v in os.getenv("SENDBID_ANDROID_SHA256_FINGERPRINTS", "").split(",") if v.strip()]
    if not fingerprints or any(not re.fullmatch(r"(?:[0-9A-F]{2}:){31}[0-9A-F]{2}", value) for value in fingerprints):
        raise HTTPException(status_code=503, detail="Association Android non configurée")
    return JSONResponse([{
        "relation": ["delegate_permission/common.handle_all_urls"],
        "target": {
            "namespace": "android_app",
            "package_name": "com.sendbid.app",
            "sha256_cert_fingerprints": fingerprints,
        },
    }], headers=HEADERS)


@router.get("/.well-known/apple-app-site-association", include_in_schema=False)
@router.get("/apple-app-site-association", include_in_schema=False)
async def apple_app_links():
    team = os.getenv("SENDBID_APPLE_TEAM_ID", "").strip()
    if not re.fullmatch(r"[A-Z0-9]{10}", team):
        raise HTTPException(status_code=503, detail="Association iOS non configurée")
    return JSONResponse({"applinks": {"apps": [], "details": [{
        "appID": f"{team}.com.sendbid.app", "paths": ["/payreq/*"],
    }]}}, headers=HEADERS)


@router.get("/payreq/{request_id}", response_class=HTMLResponse, include_in_schema=False)
async def payment_request_landing(request_id: UUID):
    deep_link = f"sendbid:///payreq/{request_id}"
    links = []
    for name, label in [
        ("SENDBID_ANDROID_DOWNLOAD_URL", "Installer pour Android"),
        ("SENDBID_IOS_DOWNLOAD_URL", "Installer pour iPhone"),
    ]:
        url = _https_url(name)
        if url:
            links.append(f'<a class="secondary" href="{escape(url, quote=True)}" rel="noopener noreferrer">{label}</a>')
    web = _https_url("SENDBID_WEB_URL")
    if web:
        parts = urlsplit(web)
        public_host = urlsplit(os.getenv("SENDBID_APP_URL", "")).netloc.lower()
        if parts.netloc.lower() != public_host:
            links.append(f'<a class="secondary" href="{escape(web + "/payreq/" + str(request_id), quote=True)}">Continuer sur le web</a>')
    install = "".join(links) or '<p>Si SendBid n’est pas installée, contactez le support pour obtenir la version officielle.</p>'
    html = f'''<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><meta name="robots" content="noindex,nofollow">
<title>Demande de paiement — SendBid</title>
<style>body{{margin:0;background:#f5f7fb;color:#17243b;font:16px system-ui,sans-serif;display:grid;min-height:100vh;place-items:center}}main{{box-sizing:border-box;max-width:440px;width:calc(100% - 32px);padding:32px;background:white;border:1px solid #e2e8f0;border-radius:20px}}h1{{font-size:24px}}p{{line-height:1.6;color:#526078}}a{{display:block;text-align:center;padding:14px;margin-top:12px;border-radius:12px;background:#022a6b;color:white;text-decoration:none;font-weight:600}}a.secondary{{background:#edf2fa;color:#022a6b}}</style></head>
<body><main><h1>Demande de paiement</h1>
<p>Ouvrez SendBid pour consulter cette demande et vérifier son montant et son destinataire avant de confirmer.</p>
<a href="{deep_link}">Ouvrir dans SendBid</a>{install}
<p>Depuis WhatsApp, si l’application ne s’ouvre pas, utilisez « Ouvrir dans le navigateur », puis réessayez.</p>
<p>Aucun paiement n’est effectué en ouvrant ce lien. La connexion et la confirmation sécurisée restent nécessaires. Une demande expirée doit être renouvelée.</p>
</main></body></html>'''
    return HTMLResponse(html, headers={**HEADERS,
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        "Referrer-Policy": "no-referrer",
    })
