"""Path rewriting middleware to expose the marketing site & web panels at
clean bare URLs on the production API host.

In development / Emergent preview, routes stay under `/api/web/*` because the
Kubernetes ingress only forwards `/api/*` to the backend. On production
(`api.sendbid.app`) the FastAPI service is reached directly, so we want the
following clean URLs to work:

  /                → marketing portal home  (backend route: /api/web/)
  /sendbid         → Sendbid product page   (backend route: /api/web/sendbid)
  /paybid          → Paybid product page    (backend route: /api/web/paybid)
  /superadmin      → panel Super-Admin      (backend route: /api/web/superadmin)
  /admin           → panel Admin            (backend route: /api/web/admin)
  /agency          → panel Agence           (backend route: /api/web/agency)
  /mobile-agent    → panel Agent mobile     (backend route: /api/web/agent)
  /partner         → panel Partenaire       (backend route: /api/web/partner)
  /features /pricing /about /faq /download  → pages marketing

This middleware transparently maps the incoming bare path to the existing
`/api/web/*` route. It runs BEFORE the CSRF middleware (which already targets
`/api/web/*`).

Activation criteria (any of):
  - Host header is `api.sendbid.app` or `www.sendbid.app` (prod)
  - Env var `PANEL_BARE_URLS=1` (dev toggle for testing)
  - The path is a `KNOWN_BARE_PATH` and the request is not for `/api/*`
    (fallback: makes bare URLs work everywhere, safe)
"""
import os
from starlette.types import ASGIApp, Receive, Scope, Send

# Second-level bare paths that map to marketing/panel prefixes
PANEL_ROOTS = {
    "admin", "superadmin", "agency", "partner",
    "mobile-agent",   # alias for /web/agent
    "sendbid", "paybid",
    "features", "pricing", "about", "faq", "download",
    "superagent", "agent",
}

# Mapping when the bare segment needs to be renamed before prefixing
PANEL_ALIASES = {
    "mobile-agent": "agent",
}

BARE_HOSTS = {"api.sendbid.app", "www.sendbid.app", "sendbid.app", "sendfloo.sendbid.app"}


def _should_rewrite(scope: Scope) -> bool:
    if scope["type"] != "http":
        return False
    path = scope.get("path", "")
    # Never touch API routes or static assets
    if path.startswith("/api/") or path.startswith("/static/"):
        return False
    host_header = ""
    for k, v in scope.get("headers", []):
        if k == b"host":
            host_header = v.decode("latin-1", errors="ignore").split(":")[0].lower()
            break
    if host_header in BARE_HOSTS:
        return True
    if os.environ.get("PANEL_BARE_URLS") == "1":
        return True
    # Fallback: if the path root is a known bare path, rewrite it (safe because
    # our /api/web/* routes always respond correctly)
    first = path.strip("/").split("/", 1)[0]
    if first in PANEL_ROOTS or path == "/":
        return True
    return False


class PanelHostRewriteMiddleware:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if not _should_rewrite(scope):
            await self.app(scope, receive, send)
            return

        path = scope.get("path", "/")
        new_path = _rewrite_path(path)
        if new_path == path:
            await self.app(scope, receive, send)
            return

        # Rewrite path + raw_path in scope
        scope["path"] = new_path
        scope["raw_path"] = new_path.encode("latin-1")
        await self.app(scope, receive, send)


def _rewrite_path(path: str) -> str:
    """Map a bare URL to its `/api/web/*` equivalent."""
    if not path or path == "/":
        return "/api/web/"

    stripped = path.strip("/")
    parts = stripped.split("/", 1)
    root = parts[0]
    tail = parts[1] if len(parts) > 1 else ""

    if root not in PANEL_ROOTS:
        return path  # leave untouched

    # Aliases (e.g. mobile-agent → agent)
    target = PANEL_ALIASES.get(root, root)

    # Cas particulier : /sendbid/foo et /paybid/foo (sous-pages scopées)
    # → /api/web/sendbid/foo, /api/web/paybid/foo
    # target reste 'sendbid' ou 'paybid' + le tail
    if tail:
        return f"/api/web/{target}/{tail}"
    return f"/api/web/{target}"
