"""Iteration 30 — Bug fixes verification.

BUG 1: /agent (and /mobile-agent alias) returned HTTP 500 after successful login
       because `_agent_record` was not imported in agent_admin.py.
BUG 2: Cross-brand logo/icon leaking between sendbid & paybid silos on shared
       marketing pages. Fixed by adding scoped /web/sendbid/{page} and
       /web/paybid/{page} routes + variant-aware base.html nav/footer.
"""
import os
import requests
import pytest

BASE = "http://localhost:8001"
API_WEB = f"{BASE}/api/web"

AGENT_EMAIL = "agent@paybid.app"
AGENT_PASSWORD = "Agent@123!"


# ---------- Helper: CSRF-aware agent login ----------
def _login_agent(session: requests.Session) -> None:
    """GET /api/web/agent to obtain sb_csrf cookie, then POST login form."""
    r = session.get(f"{API_WEB}/agent", timeout=10)
    assert r.status_code == 200, f"GET /api/web/agent returned {r.status_code}"
    csrf = session.cookies.get("sb_csrf")
    assert csrf, "No sb_csrf cookie set on /api/web/agent"
    r2 = session.post(
        f"{API_WEB}/agent/login",
        data={"csrf_token": csrf, "email": AGENT_EMAIL, "password": AGENT_PASSWORD},
        allow_redirects=False,
        timeout=10,
    )
    assert r2.status_code == 303, (
        f"agent login returned {r2.status_code} (body: {r2.text[:300]})"
    )
    # Auth cookie should be present after login (COOKIE_PREFIX + role)
    auth_cookie = (
        session.cookies.get("sb_web_session_agent")
        or session.cookies.get("sb_panel_agent")
    )
    assert auth_cookie, f"agent auth cookie missing after login. Cookies: {list(session.cookies.keys())}"


# =====================================================================
# BUG 1 — /agent dashboard renders 200 after login (not 500)
# =====================================================================
class TestBug1AgentDashboard:
    """Regression: `_agent_record` import fix in agent_admin.py."""

    def test_agent_dashboard_renders_after_login(self):
        s = requests.Session()
        _login_agent(s)
        r = s.get(f"{API_WEB}/agent", timeout=10, allow_redirects=False)
        assert r.status_code == 200, (
            f"/api/web/agent post-login returned {r.status_code} "
            f"(body head: {r.text[:300]})"
        )
        assert len(r.content) > 5000, (
            f"Dashboard body suspiciously small: {len(r.content)} bytes"
        )
        # Sanity: template rendered agent panel HTML
        assert "agent" in r.text.lower()

    def test_mobile_agent_alias_dashboard(self):
        """`/mobile-agent` (bare URL) should be rewritten → /api/web/agent.

        The alias only fires when the PanelHostRewriteMiddleware handles
        the incoming bare path. The middleware activates when the first
        path segment is in PANEL_ROOTS. From the current host that means
        we must hit `/mobile-agent` (not `/api/mobile-agent`)."""
        s = requests.Session()
        _login_agent(s)
        # Bare URL — must be rewritten by PanelHostRewriteMiddleware
        r = s.get(f"{BASE}/mobile-agent", timeout=10, allow_redirects=False)
        assert r.status_code == 200, (
            f"/mobile-agent returned {r.status_code} "
            f"(body head: {r.text[:300]})"
        )
        assert len(r.content) > 5000, (
            f"/mobile-agent body suspiciously small: {len(r.content)} bytes"
        )


# =====================================================================
# BUG 2a — Logo isolation on scoped marketing routes
# =====================================================================
class TestBug2LogoIsolation:
    """Scoped /web/sendbid/{page} shows only sb logo; /web/paybid/{page} only pb."""

    def test_sendbid_features_shows_only_sb_logo(self):
        r = requests.get(f"{API_WEB}/sendbid/features", timeout=10)
        assert r.status_code == 200
        assert "logo-mark sb" in r.text, "Missing sendbid logo (logo-mark sb)"
        assert "logo-mark pb" not in r.text, (
            "Cross-brand leak: paybid logo (logo-mark pb) present on /sendbid/features"
        )

    def test_paybid_pricing_shows_only_pb_logo(self):
        r = requests.get(f"{API_WEB}/paybid/pricing", timeout=10)
        assert r.status_code == 200
        assert "logo-mark pb" in r.text, "Missing paybid logo (logo-mark pb)"
        assert "logo-mark sb" not in r.text, (
            "Cross-brand leak: sendbid logo (logo-mark sb) present on /paybid/pricing"
        )

    def test_portal_home_shows_both_logos(self):
        r = requests.get(f"{API_WEB}/", timeout=10)
        assert r.status_code == 200
        assert "logo-mark sb" in r.text, "Portal missing sendbid logo"
        assert "logo-mark pb" in r.text, "Portal missing paybid logo"


# =====================================================================
# BUG 2b — Download page icon isolation
# =====================================================================
class TestBug2DownloadIcons:
    """/web/sendbid/download shows only sendbid app card; /web/paybid/download only paybid."""

    def test_sendbid_download_only_sendbid_icon(self):
        r = requests.get(f"{API_WEB}/sendbid/download", timeout=10)
        assert r.status_code == 200
        assert "dl-icon-wrap dl-icon-sendbid" in r.text, "Missing sendbid app card"
        assert "dl-icon-wrap dl-icon-paybid" not in r.text, (
            "Cross-brand leak: paybid app card on /sendbid/download"
        )

    def test_paybid_download_only_paybid_icon(self):
        r = requests.get(f"{API_WEB}/paybid/download", timeout=10)
        assert r.status_code == 200
        assert "dl-icon-wrap dl-icon-paybid" in r.text, "Missing paybid app card"
        assert "dl-icon-wrap dl-icon-sendbid" not in r.text, (
            "Cross-brand leak: sendbid app card on /paybid/download"
        )


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
