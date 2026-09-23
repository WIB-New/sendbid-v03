"""CSRF protection for the SENDBID web panels — pure ASGI middleware.

Uses the *double-submit-cookie* pattern:
  - GET responses under `/api/web/*` receive a fresh `sb_csrf` cookie (if
    absent). The current token is also exposed on `request.state.csrf_token`
    so Jinja templates can embed it as a hidden form field.
  - POST/PUT/PATCH/DELETE requests under `/api/web/*` must submit the same
    token, either as a form field `csrf_token` or an `X-CSRF-Token` header.
    Otherwise → HTTP 403.

This implementation is a *pure* ASGI middleware (not BaseHTTPMiddleware) so it
correctly buffers the request body and re-emits it to the downstream app,
without triggering starlette's known BaseHTTPMiddleware body-reading bug
(encode/starlette#1438).
"""
import hmac
import logging
import secrets
from urllib.parse import parse_qs

from starlette.datastructures import Headers, MutableHeaders

logger = logging.getLogger("sendbid.csrf")

CSRF_COOKIE = "sb_csrf"
CSRF_FIELD = "csrf_token"
CSRF_HEADER = "X-CSRF-Token"
PROTECTED_PREFIX = "/api/web/"
UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


class CSRFMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        path = scope.get("path", "")
        if not path.startswith(PROTECTED_PREFIX):
            await self.app(scope, receive, send)
            return

        method = scope.get("method", "GET").upper()
        headers = Headers(scope=scope)
        cookie_val = _extract_cookie(headers, CSRF_COOKIE)

        # ── 1. Validation on unsafe methods ─────────────────────────────────
        buffered_body = None
        if method in UNSAFE_METHODS:
            csrf_header = headers.get(CSRF_HEADER.lower())
            content_type = headers.get("content-type", "")

            # Buffer the body if we need to peek for form fields
            if not csrf_header:
                buffered_body = await _drain_body(receive)
                submitted = _extract_form_field(buffered_body, content_type, CSRF_FIELD)
            else:
                submitted = csrf_header

            valid = bool(
                cookie_val
                and submitted
                and hmac.compare_digest(cookie_val, str(submitted))
            )
            if not valid:
                logger.warning("[csrf] rejected %s %s (cookie=%s, submitted=%s)",
                               method, path, bool(cookie_val), bool(submitted))
                await _send_html(send, 403,
                    "<h1>403 — CSRF token invalide ou manquant</h1>"
                    "<p>Merci de recharger la page et de réessayer.</p>")
                return

        # ── 2. Rewire receive so downstream re-reads the buffered body ──────
        new_receive = _make_receive(receive, buffered_body) if buffered_body is not None else receive

        # ── 3. Wrap send so we can inject a Set-Cookie on responses ─────────
        new_token = None
        if not cookie_val:
            new_token = secrets.token_urlsafe(32)
            scope.setdefault("state", {})["csrf_token"] = new_token
        else:
            scope.setdefault("state", {})["csrf_token"] = cookie_val

        async def wrapped_send(message):
            if message["type"] == "http.response.start" and new_token:
                headers = MutableHeaders(scope=message)
                cookie = (
                    f"{CSRF_COOKIE}={new_token}; Path=/; Max-Age={12*3600}; "
                    f"SameSite=Lax"
                )
                headers.append("set-cookie", cookie)
            await send(message)

        await self.app(scope, new_receive, wrapped_send)


# ─── helpers ─────────────────────────────────────────────────────────────────
def _extract_cookie(headers: Headers, name: str) -> str | None:
    cookie_header = headers.get("cookie")
    if not cookie_header:
        return None
    for chunk in cookie_header.split(";"):
        k, _, v = chunk.strip().partition("=")
        if k == name:
            return v
    return None


async def _drain_body(receive) -> bytes:
    body = b""
    more_body = True
    while more_body:
        message = await receive()
        if message["type"] != "http.request":
            break
        body += message.get("body", b"") or b""
        more_body = message.get("more_body", False)
    return body


def _make_receive(_original, body: bytes):
    sent = {"val": False}

    async def receive():
        if not sent["val"]:
            sent["val"] = True
            return {"type": "http.request", "body": body, "more_body": False}
        # After the body has been consumed once, mimic a client disconnect so
        # the downstream doesn't hang waiting for more data.
        return {"type": "http.disconnect"}

    return receive


def _extract_form_field(body: bytes, content_type: str, field: str) -> str | None:
    if not body:
        return None
    ctype = (content_type or "").lower()
    if "application/x-www-form-urlencoded" in ctype:
        try:
            parsed = parse_qs(body.decode("utf-8", errors="ignore"))
            v = parsed.get(field)
            if v:
                return v[0]
        except Exception:
            return None
    elif "multipart/form-data" in ctype:
        try:
            marker = f'name="{field}"'.encode()
            if marker not in body:
                return None
            after = body.split(marker, 1)[1]
            _, _, rest = after.partition(b"\r\n\r\n")
            value = rest.split(b"\r\n", 1)[0]
            return value.decode("utf-8", errors="ignore").strip()
        except Exception:
            return None
    return None


async def _send_html(send, status: int, html: str):
    body = html.encode("utf-8")
    await send({
        "type": "http.response.start",
        "status": status,
        "headers": [
            (b"content-type", b"text/html; charset=utf-8"),
            (b"content-length", str(len(body)).encode()),
        ],
    })
    await send({"type": "http.response.body", "body": body, "more_body": False})
