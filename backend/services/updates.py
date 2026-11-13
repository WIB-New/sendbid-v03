"""Manifeste de mise à jour signé — L7 refonte (installation directe).

L'app Android interroge GET /api/updates/manifest?app=sendbid|paybid au
démarrage. La réponse contient :

- version / min_version : anti-retour — si installed < min_version, l'app
  exige la mise à jour avant toute opération financière ;
- url + sha256 : l'artefact signé à télécharger et son empreinte (l'app la
  vérifie avant d'installer — protection contre un manifeste détourné) ;
- signature : HMAC-SHA256 du corps canonique avec QR_HMAC_SECRET — l'app la
  vérifie avec la clé publique embarquée (même mécanisme que les QR métier).

La source de vérité est backend/apk_links.json (rempli par le workflow EAS),
complété par les champs version/min_version/sha256/cert_sha256.
"""
import hashlib
import hmac
import json
from pathlib import Path
from typing import Optional

from core.config import QR_HMAC_SECRET

_APK_LINKS = Path(__file__).resolve().parent.parent / "apk_links.json"

# Version minimale acceptée — l'anti-retour bloque les builds plus anciens
# que ce plancher. À incrémenter lors de correctifs sécurité forçant la maj.
MIN_VERSIONS = {"sendbid": "1.0.0", "paybid": "1.0.0"}


def _apk_links() -> dict:
    try:
        if _APK_LINKS.exists():
            return json.loads(_APK_LINKS.read_text(encoding="utf-8"))
    except Exception:
        pass
    return {}


def _version_tuple(v: str) -> tuple:
    try:
        return tuple(int(p) for p in str(v).split("."))
    except Exception:
        return (0,)


def manifest_for(app: str) -> Optional[dict]:
    """Manifeste signé pour une app — None si l'app est inconnue."""
    if app not in ("sendbid", "paybid"):
        return None
    info = _apk_links().get(app) or {}
    body = {
        "app": app,
        "version": info.get("version") or "1.0.0",
        "min_version": info.get("min_version") or MIN_VERSIONS[app],
        "url": info.get("url") if info.get("status") == "ready" else None,
        "sha256": info.get("sha256"),
        "cert_sha256": info.get("cert_sha256"),
        "status": info.get("status") or "missing",
    }
    canonical = json.dumps(body, sort_keys=True, separators=(",", ":")).encode()
    body["signature"] = hmac.new(QR_HMAC_SECRET, canonical, hashlib.sha256).hexdigest()
    return body


def needs_force_update(app: str, installed_version: str) -> bool:
    """True si la version installée est sous le plancher (anti-downgrade)."""
    m = manifest_for(app)
    if not m:
        return False
    return _version_tuple(installed_version) < _version_tuple(m["min_version"])
