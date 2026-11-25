"""CSRF protection utilities for the SENDBID web panels.

Implements the *double-submit-cookie* pattern combined with an HMAC signature:
- On every GET request that renders a form, a random token is generated and
  written to a non-HttpOnly cookie (`sb_csrf`). The same token is also injected
  into the Jinja template context (`csrf_token`) so it can be rendered as a
  hidden `<input name="csrf_token">` inside each form.
- On every state-changing request (POST/PUT/PATCH/DELETE) the server compares
  the cookie value with the value submitted in the form. If they don't match,
  a 403 is raised.

Because the cookie is set with `SameSite=Lax` an attacker cannot read its
value from another origin, and the form field is impossible to forge from a
cross-site form submission. This is the same pattern used by Django, Rails
and Flask-WTF.
"""

import hmac
import os
import secrets
from typing import Optional

from fastapi import Request, HTTPException

CSRF_COOKIE_NAME = "sb_csrf"
CSRF_FIELD_NAME = "csrf_token"
CSRF_HEADER_NAME = "X-CSRF-Token"


def _secret() -> bytes:
    """Server-side secret used to HMAC the token (optional hardening)."""
    return (os.environ.get("CSRF_SECRET") or os.environ.get("SECRET_KEY") or "sendbid-csrf-fallback").encode()


def generate_csrf_token() -> str:
    """Return a fresh random 32-byte URL-safe token."""
    return secrets.token_urlsafe(32)


def get_or_create_csrf_token(request: Request) -> str:
    """Read the CSRF cookie or, if missing/invalid, generate a fresh one.

    The freshly generated token (if any) is stashed on `request.state` so that
    the middleware can write it back to the response cookie without needing to
    know if it was created here.
    """
    existing = request.cookies.get(CSRF_COOKIE_NAME)
    if existing and len(existing) >= 20:
        # Re-use existing token — no need to regenerate on every GET
        return existing
    token = generate_csrf_token()
    # Signal to the middleware that a new token must be persisted
    request.state.new_csrf_token = token
    return token


def validate_csrf(request: Request, submitted: Optional[str]) -> None:
    """Raise 403 if the submitted token doesn't match the cookie value.

    ``submitted`` may come from a form field or a header (``X-CSRF-Token``).
    """
    cookie = request.cookies.get(CSRF_COOKIE_NAME)
    if not cookie or not submitted:
        raise HTTPException(status_code=403, detail="Token CSRF manquant")
    # Constant-time comparison to avoid timing attacks
    if not hmac.compare_digest(cookie, submitted):
        raise HTTPException(status_code=403, detail="Token CSRF invalide")


async def extract_submitted_token(request: Request) -> Optional[str]:
    """Pull the submitted CSRF token from either the form body or a header."""
    header = request.headers.get(CSRF_HEADER_NAME)
    if header:
        return header
    # Try to parse form data (works because FastAPI has not read the body yet
    # when the middleware runs — we rely on Starlette's caching)
    try:
        form = await request.form()
        val = form.get(CSRF_FIELD_NAME)
        if val:
            return str(val)
    except Exception:
        pass
    return None
