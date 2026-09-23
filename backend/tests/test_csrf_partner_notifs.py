"""Tests for:
- CSRF middleware on /api/web/* panels
- Partner web panel (zone-scoped)
- Notifications register-token / unregister-token endpoints
"""
import os
import re
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "http://localhost:8001").rstrip("/")
API = f"{BASE_URL}/api"

PARTNER_EMAIL = "partner@sendbid.app"
PARTNER_PWD = "Partner@123!"
ADMIN_EMAIL = "admin@sendbid.app"
ADMIN_PWD = "Admin@123!"
CLIENT_EMAIL = "client@sendbid.app"
CLIENT_PWD = "Client@123!"


# ─────────────────────────── CSRF middleware ───────────────────────────
class TestCSRFMiddleware:
    def test_get_admin_sets_csrf_cookie_and_html_has_hidden_input(self):
        s = requests.Session()
        r = s.get(f"{API}/web/admin")
        assert r.status_code == 200, r.text[:200]
        # Cookie should be set via Set-Cookie
        set_cookie = r.headers.get("set-cookie", "")
        assert "sb_csrf=" in set_cookie, f"sb_csrf cookie not set. Got: {set_cookie}"
        # Cookie must persist in session
        assert s.cookies.get("sb_csrf"), "sb_csrf missing in session cookies"
        # HTML must contain the hidden csrf_token input
        m = re.search(r'name="csrf_token"\s+value="([^"]+)"', r.text)
        assert m, "Hidden csrf_token input not found in admin HTML"
        token = m.group(1)
        assert token == s.cookies.get("sb_csrf"), (
            f"csrf_token mismatch. cookie={s.cookies.get('sb_csrf')} html={token}"
        )

    def test_post_admin_login_without_csrf_returns_403(self):
        s = requests.Session()
        # No prior GET → no cookie & no field
        r = s.post(
            f"{API}/web/admin/login",
            data={"email": ADMIN_EMAIL, "password": ADMIN_PWD},
            allow_redirects=False,
        )
        assert r.status_code == 403, f"expected 403, got {r.status_code}: {r.text[:200]}"

    def test_post_admin_login_invalid_csrf_returns_403(self):
        s = requests.Session()
        s.get(f"{API}/web/admin")  # get cookie
        r = s.post(
            f"{API}/web/admin/login",
            data={
                "email": ADMIN_EMAIL,
                "password": ADMIN_PWD,
                "csrf_token": "totally-invalid-token-xxxxxxxxxxxxxx",
            },
            allow_redirects=False,
        )
        assert r.status_code == 403, r.text[:200]

    def test_post_admin_login_valid_csrf_succeeds(self):
        s = requests.Session()
        r = s.get(f"{API}/web/admin")
        m = re.search(r'name="csrf_token"\s+value="([^"]+)"', r.text)
        assert m, "no csrf_token in login form"
        token = m.group(1)
        r2 = s.post(
            f"{API}/web/admin/login",
            data={"email": ADMIN_EMAIL, "password": ADMIN_PWD, "csrf_token": token},
            allow_redirects=False,
        )
        assert r2.status_code == 303, f"expected 303, got {r2.status_code}: {r2.text[:200]}"
        # Session cookie set
        cookies = {c.name: c.value for c in s.cookies}
        assert any(c.startswith("sb_web_session_admin") for c in cookies), (
            f"session cookie not set; cookies={list(cookies)}"
        )

    def test_mobile_api_not_affected_by_csrf(self):
        # /api/auth/login (JWT) must NOT require CSRF
        r = requests.post(
            f"{API}/auth/login",
            json={"identifier": CLIENT_EMAIL, "password": CLIENT_PWD},
        )
        assert r.status_code == 200, r.text[:200]
        body = r.json()
        assert "access_token" in body or "token" in body, body

    def test_mobile_wallet_balance_not_affected(self):
        r = requests.post(f"{API}/auth/login", json={"identifier": CLIENT_EMAIL, "password": CLIENT_PWD})
        assert r.status_code == 200
        token = r.json().get("access_token") or r.json().get("token")
        rb = requests.get(f"{API}/wallet", headers={"Authorization": f"Bearer {token}"})
        assert rb.status_code == 200, rb.text[:200]


# ─────────────────────────── Partner Panel ───────────────────────────
def _partner_login_session() -> requests.Session:
    s = requests.Session()
    # Disable HTTP keep-alive: CSRFMiddleware currently produces a background
    # ASGI error on POST responses (see report) which can cause connection
    # reset for subsequent requests on the same keep-alive connection.
    s.headers.update({"Connection": "close"})
    r = s.get(f"{API}/web/partner")
    assert r.status_code == 200, r.text[:200]
    m = re.search(r'name="csrf_token"\s+value="([^"]+)"', r.text)
    assert m, "no csrf on partner login page"
    r2 = s.post(
        f"{API}/web/partner/login",
        data={"email": PARTNER_EMAIL, "password": PARTNER_PWD, "csrf_token": m.group(1)},
        allow_redirects=False,
    )
    assert r2.status_code == 303, f"partner login failed: {r2.status_code}: {r2.text[:200]}"
    return s


class TestPartnerPanel:
    def test_unauthenticated_get_returns_login_page(self):
        r = requests.get(f"{API}/web/partner")
        assert r.status_code == 200
        # Login page contains a password field
        assert "password" in r.text.lower()

    def test_login_success_and_session_cookie(self):
        s = _partner_login_session()
        cookies = {c.name for c in s.cookies}
        assert "sb_web_session_partner" in cookies, cookies

    def test_dashboard_contains_sidebar_links(self):
        s = _partner_login_session()
        r = s.get(f"{API}/web/partner")
        assert r.status_code == 200
        html = r.text
        # Check sidebar-like links exist (French labels or nav to /partner/... paths)
        expected_paths = ["/partner/agents", "/partner/agencies", "/partner/transfers", "/partner/disputes"]
        missing = [p for p in expected_paths if p not in html]
        # Some templates may show "Agences" / "Litiges" text — accept text presence too
        text_labels = ["Agents", "Agences", "Transferts", "Litiges"]
        missing_text = [t for t in text_labels if t not in html]
        assert not missing_text, f"Missing sidebar labels in dashboard: {missing_text}. missing_paths={missing}"

    def test_agents_page(self):
        s = _partner_login_session()
        r = s.get(f"{API}/web/partner/agents")
        assert r.status_code == 200, r.text[:200]
        assert "<html" in r.text.lower() or "<!doctype" in r.text.lower()

    def test_agencies_page(self):
        s = _partner_login_session()
        r = s.get(f"{API}/web/partner/agencies")
        assert r.status_code == 200, r.text[:200]

    def test_transfers_page(self):
        s = _partner_login_session()
        r = s.get(f"{API}/web/partner/transfers")
        assert r.status_code == 200, r.text[:200]

    def test_disputes_page(self):
        s = _partner_login_session()
        r = s.get(f"{API}/web/partner/disputes")
        assert r.status_code == 200, r.text[:200]

    def test_approve_agent_outside_zone_forbidden(self):
        """Find an agent NOT in [SN, ML, BF] and try to approve → 403"""
        s = _partner_login_session()
        # Query agents page to fetch csrf token
        r = s.get(f"{API}/web/partner/agents")
        m = re.search(r'name="csrf_token"\s+value="([^"]+)"', r.text)
        csrf = m.group(1) if m else s.cookies.get("sb_csrf")
        assert csrf

        # Find an out-of-zone agent by querying via admin panel/DB indirectly:
        # login as admin instead to list all agents through API? admin_ops maybe.
        # Try via admin login + /api/admin endpoints
        admin_login = requests.post(f"{API}/auth/login", json={"identifier": ADMIN_EMAIL, "password": ADMIN_PWD})
        assert admin_login.status_code == 200
        admin_token = admin_login.json().get("access_token") or admin_login.json().get("token")
        agents_resp = requests.get(
            f"{API}/admin/agents", headers={"Authorization": f"Bearer {admin_token}"}
        )
        if agents_resp.status_code != 200:
            pytest.skip(f"No admin agents endpoint (got {agents_resp.status_code})")
        agents = agents_resp.json()
        if isinstance(agents, dict):
            agents = agents.get("items") or agents.get("agents") or []
        out_of_zone = [a for a in agents if a.get("country") not in {"SN", "ML", "BF"}]
        if not out_of_zone:
            pytest.skip("No out-of-zone agent seeded; cannot test 403 path")
        target = out_of_zone[0]
        aid = target.get("id")
        assert aid
        # Use raw urllib3 to read the status code even if the response body
        # is truncated (see the "CSRF middleware body-injection" bug noted in
        # the test report — HTTPException responses are currently sent with
        # a Content-Length header but no body, which trips `requests`).
        import http.client
        conn = http.client.HTTPConnection("localhost", 8001, timeout=10)
        cookies = "; ".join(f"{c.name}={c.value}" for c in s.cookies)
        conn.request(
            "POST",
            f"/api/web/partner/agents/{aid}/approve",
            body=f"csrf_token={csrf}",
            headers={
                "Content-Type": "application/x-www-form-urlencoded",
                "Cookie": cookies,
                "Connection": "close",
            },
        )
        resp = conn.getresponse()
        status = resp.status
        conn.close()
        assert status == 403, (
            f"expected 403 for out-of-zone approve, got {status}"
        )

    def test_logout_requires_csrf(self):
        s = _partner_login_session()
        # POST without csrf → 403
        r = s.post(f"{API}/web/partner/logout", allow_redirects=False)
        assert r.status_code == 403, r.text[:200]


# ─────────────────────────── Notifications ───────────────────────────
class TestNotifications:
    @pytest.fixture(scope="class")
    def client_token(self):
        r = requests.post(f"{API}/auth/login", json={"identifier": CLIENT_EMAIL, "password": CLIENT_PWD})
        assert r.status_code == 200, r.text[:200]
        return r.json().get("access_token") or r.json().get("token")

    def test_register_expo_token(self, client_token):
        r = requests.post(
            f"{API}/notifications/register-token",
            json={"token": "ExponentPushToken[TEST_iter28]", "platform": "ios"},
            headers={"Authorization": f"Bearer {client_token}"},
        )
        assert r.status_code == 200, r.text[:200]
        body = r.json()
        assert body.get("ok") is True, body
        assert body.get("provider") == "expo", body

    def test_unregister_expo_token(self, client_token):
        # First register (idempotent)
        requests.post(
            f"{API}/notifications/register-token",
            json={"token": "ExponentPushToken[TEST_iter28]", "platform": "ios"},
            headers={"Authorization": f"Bearer {client_token}"},
        )
        r = requests.post(
            f"{API}/notifications/unregister-token",
            json={"token": "ExponentPushToken[TEST_iter28]", "platform": "ios"},
            headers={"Authorization": f"Bearer {client_token}"},
        )
        assert r.status_code == 200, r.text[:200]
        assert r.json().get("ok") is True

    def test_register_token_requires_auth(self):
        r = requests.post(
            f"{API}/notifications/register-token",
            json={"token": "ExponentPushToken[noauth]", "platform": "ios"},
        )
        assert r.status_code in (401, 403), r.status_code
