"""
Iteration 25 — Message 676 continuation.
Backend tests for:
  A) Regression on existing endpoints (Bearer)
  B) NEW cookie-based auth on /api/admin-ops/*
  C) HTML template rendering (post-enrichment)
  D) E2E action via cookie (wallet.adjust) + audit-log verification
"""
import os
import pytest
import requests

BASE = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://paybid-preview.preview.emergentagent.com").rstrip("/")
API = f"{BASE}/api"

SUPER = ("superadmin@sendbid.app", "SuperAdmin@123!")
ADMIN = ("admin@sendbid.app", "Admin@123!")
AGENCY = ("agency@paybid.app", "Agency@123!")
CLIENT = ("client@sendbid.app", "Client@123!")


def _login(email, password):
    return requests.post(f"{API}/auth/login", json={"identifier": email, "password": password}, timeout=15)


@pytest.fixture(scope="module")
def tokens():
    out = {}
    for key, (e, p) in [("super", SUPER), ("admin", ADMIN), ("agency", AGENCY), ("client", CLIENT)]:
        r = _login(e, p)
        assert r.status_code == 200, f"login {key} failed: {r.status_code} {r.text}"
        j = r.json()
        assert "access_token" in j, f"no access_token in {key} response"
        out[key] = j["access_token"]
        out[f"{key}_user"] = j.get("user", {})
    return out


def _bh(tok):
    return {"Authorization": f"Bearer {tok}"}


# ============================================================
# A) REGRESSION — Bearer login + admin-ops dashboard
# ============================================================

def test_A1_superadmin_login():
    r = _login(*SUPER)
    assert r.status_code == 200
    j = r.json()
    assert "access_token" in j and j["user"]["role"] == "super_admin"


def test_A2_admin_login():
    r = _login(*ADMIN)
    assert r.status_code == 200
    assert r.json()["user"]["role"] == "admin"


def test_A3_agency_login():
    r = _login(*AGENCY)
    assert r.status_code == 200
    j = r.json()
    assert "access_token" in j
    assert j["user"]["role"] == "agent_admin"


def test_A4_client_login():
    r = _login(*CLIENT)
    assert r.status_code == 200
    j = r.json()
    # Note: client user object omits `role` field when it's the default "user".
    # This is pre-existing API behavior (see previous iterations).
    role = j["user"].get("role", "user")
    assert role == "user"


def test_A5_dashboard_bearer_super(tokens):
    r = requests.get(f"{API}/admin-ops/dashboard", headers=_bh(tokens["super"]), timeout=15)
    assert r.status_code == 200, r.text
    j = r.json()
    assert "counts" in j and "users" in j["counts"]


def test_A6_dashboard_bearer_admin(tokens):
    r = requests.get(f"{API}/admin-ops/dashboard", headers=_bh(tokens["admin"]), timeout=15)
    assert r.status_code == 200, r.text


def test_A7_dashboard_bearer_client_403(tokens):
    r = requests.get(f"{API}/admin-ops/dashboard", headers=_bh(tokens["client"]), timeout=15)
    assert r.status_code == 403, r.status_code


# ============================================================
# B) NEW cookie-based auth
# ============================================================

def test_B8_cookie_superadmin_dashboard(tokens):
    """Cookie only (no Authorization header) should authenticate."""
    cookies = {"sb_web_session_superadmin": tokens["super"]}
    r = requests.get(f"{API}/admin-ops/dashboard", cookies=cookies, timeout=15)
    assert r.status_code == 200, f"expected 200 with superadmin cookie, got {r.status_code} {r.text[:200]}"
    j = r.json()
    assert "counts" in j


def test_B9_cookie_admin_dashboard(tokens):
    cookies = {"sb_web_session_admin": tokens["admin"]}
    r = requests.get(f"{API}/admin-ops/dashboard", cookies=cookies, timeout=15)
    assert r.status_code == 200, f"expected 200 with admin cookie, got {r.status_code} {r.text[:200]}"


def test_B10_cookie_agency_gets_403_not_401(tokens):
    """Agency cookie → auth succeeds, but role check yields 403 (not 401)."""
    cookies = {"sb_web_session_agency": tokens["agency"]}
    r = requests.get(f"{API}/admin-ops/dashboard", cookies=cookies, timeout=15)
    assert r.status_code == 403, f"expected 403 got {r.status_code} {r.text[:200]}"


def test_B11_no_auth_no_cookie_returns_401():
    r = requests.get(f"{API}/admin-ops/dashboard", timeout=15)
    assert r.status_code == 401, f"expected 401 got {r.status_code}"


def test_B12_bearer_priority_over_cookie(tokens):
    """Bearer token wins over cookie: admin bearer + bad superadmin cookie → 200 as admin."""
    headers = _bh(tokens["admin"])
    cookies = {"sb_web_session_superadmin": "not-a-valid-token-xyz"}
    r = requests.get(f"{API}/admin-ops/dashboard", headers=headers, cookies=cookies, timeout=15)
    assert r.status_code == 200, f"expected 200 (bearer wins) got {r.status_code} {r.text[:200]}"


# ============================================================
# C) HTML template rendering
# ============================================================

def test_C13_html_admin_login_page():
    r = requests.get(f"{API}/web/admin", timeout=15)
    assert r.status_code == 200
    assert "text/html" in r.headers.get("content-type", "").lower()


def test_C14_html_superadmin_login_page():
    r = requests.get(f"{API}/web/superadmin", timeout=15)
    assert r.status_code == 200
    assert "text/html" in r.headers.get("content-type", "").lower()


def test_C15_html_agency_login_page():
    r = requests.get(f"{API}/web/agency", timeout=15)
    assert r.status_code == 200
    assert "text/html" in r.headers.get("content-type", "").lower()


@pytest.fixture(scope="module")
def admin_web_session():
    """POST /api/web/admin/login → 303 + Set-Cookie sb_web_session_admin."""
    s = requests.Session()
    r = s.post(f"{API}/web/admin/login",
               data={"email": ADMIN[0], "password": ADMIN[1]},
               allow_redirects=False, timeout=15)
    # Must be a redirect
    assert r.status_code in (302, 303, 307), f"expected redirect got {r.status_code} {r.text[:200]}"
    set_cookie = r.headers.get("set-cookie", "")
    assert "sb_web_session_admin" in set_cookie, f"no sb_web_session_admin in Set-Cookie: {set_cookie}"
    # Session cookie jar now has it
    assert s.cookies.get("sb_web_session_admin"), "cookie not stored in session"
    return s


def test_C16_web_admin_login_sets_cookie(admin_web_session):
    assert admin_web_session.cookies.get("sb_web_session_admin")


def test_C17_web_admin_users_page(admin_web_session):
    r = admin_web_session.get(f"{API}/web/admin/users", timeout=15)
    assert r.status_code == 200, f"got {r.status_code} {r.text[:200]}"
    assert "text/html" in r.headers.get("content-type", "").lower()
    body = r.text
    # Should contain admin markers from enriched template
    markers = ["Solde", "Ajuster", "KYC", "adminAction", "Actions", "Suspendre"]
    matched = [m for m in markers if m in body]
    assert len(matched) >= 1, f"no expected markers found in admin/users HTML (checked {markers})"


def test_C18_web_admin_audit_page(admin_web_session):
    r = admin_web_session.get(f"{API}/web/admin/audit", timeout=15)
    assert r.status_code == 200, f"got {r.status_code} {r.text[:200]}"
    assert "text/html" in r.headers.get("content-type", "").lower()


# ============================================================
# D) E2E action via cookie
# ============================================================

@pytest.fixture(scope="module")
def target_user_id(tokens):
    r = requests.get(f"{API}/admin/users?limit=3", headers=_bh(tokens["admin"]), timeout=15)
    assert r.status_code == 200, r.text
    items = r.json().get("items", [])
    assert items, "no users found"
    # Pick a non-admin user to be safe
    for it in items:
        if it.get("role") == "user":
            return it["id"]
    return items[0]["id"]


def test_D19_wallet_adjust_via_cookie_and_audit_log(tokens, target_user_id):
    cookies = {"sb_web_session_admin": tokens["admin"]}
    payload = {
        "user_id": target_user_id,
        "delta": 1.00,
        "currency": "EUR",
        "reason": "template-button-test",
    }
    # 1) wallet.adjust via cookie only
    r = requests.post(f"{API}/admin-ops/wallet/adjust", cookies=cookies, json=payload, timeout=15)
    assert r.status_code == 200, f"wallet/adjust via cookie failed: {r.status_code} {r.text[:300]}"
    j = r.json()
    assert "new_balance" in j and "old_balance" in j
    assert round(j["new_balance"] - j["old_balance"], 2) == 1.0

    # 2) audit-log via cookie
    r2 = requests.get(f"{API}/admin-ops/audit-log?limit=5", cookies=cookies, timeout=15)
    assert r2.status_code == 200, f"audit-log via cookie failed: {r2.status_code} {r2.text[:300]}"
    j2 = r2.json()
    items = j2.get("items", [])
    assert items, "no audit-log items returned"
    # Find latest wallet.adjust by admin@sendbid.app with our reason
    latest = None
    for it in items:
        if it.get("action") == "wallet.adjust" and it.get("actor_email") == "admin@sendbid.app":
            latest = it
            break
    assert latest is not None, f"no wallet.adjust by admin@sendbid.app in audit-log: {[(i.get('action'), i.get('actor_email')) for i in items]}"
