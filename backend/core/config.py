"""Centralised configuration loaded from .env."""
import ipaddress
import os
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit
from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(ROOT_DIR / ".env")

ENVIRONMENT = os.getenv("ENVIRONMENT", "development").lower()
IS_PROD = ENVIRONMENT == "production"

# Comptes de test en production (QA multi-appareils) : quand activé, les
# OTP des contacts de TEST UNIQUEMENT (+1555…/+33000…, @example.com…) sont
# renvoyés dans la réponse d'inscription/renvoi — jamais pour un vrai contact.
# À activer le temps de la QA puis désactiver.
TEST_ACCOUNTS_ENABLED = os.getenv("TEST_ACCOUNTS_ENABLED", "").lower() in {"1", "true", "yes"}

MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]

JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALG = "HS256"
ACCESS_TOKEN_DAYS = 7
RESET_TOKEN_MINUTES = 10
QR_HMAC_SECRET = os.environ["QR_HMAC_SECRET"].encode()

ADMIN_EMAIL = os.environ["ADMIN_EMAIL"]
ADMIN_PASSWORD = os.environ["ADMIN_PASSWORD"]
DEMO_CLIENT_EMAIL = os.environ["DEMO_CLIENT_EMAIL"]
DEMO_CLIENT_PASSWORD = os.environ["DEMO_CLIENT_PASSWORD"]
DEMO_CLIENT_PIN = os.environ["DEMO_CLIENT_PIN"]

_origins_raw = os.getenv("ALLOWED_ORIGINS", "*")
ALLOWED_ORIGINS = [o.strip() for o in _origins_raw.split(",")] if _origins_raw else ["*"]


def _is_local_host(host: str) -> bool:
    if host in {"localhost", "127.0.0.1", "::1"}:
        return True
    try:
        return ipaddress.ip_address(host).is_private
    except ValueError:
        return False


def public_base_url(request_base_url: str) -> str:
    """Base URL publique du backend pour les liens externes (reset email,
    redirects Stripe/PayPal, callbacks KYC).

    Priorité : PUBLIC_BACKEND_URL explicite. Sinon request.base_url en
    forçant https sur les hôtes publics — derrière le proxy Dokploy la
    terminaison TLS fait arriver request.base_url en http://, ce qui
    produit des liens http:// invalides/cassés en production.
    """
    configured = os.getenv("PUBLIC_BACKEND_URL", "").rstrip("/")
    if configured:
        return configured
    base = request_base_url.rstrip("/")
    parts = urlsplit(base)
    if parts.scheme == "http" and parts.hostname and not _is_local_host(parts.hostname):
        return urlunsplit(("https", parts.netloc, parts.path, "", ""))
    return base
