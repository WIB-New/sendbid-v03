"""
Iteration 29 backend regression:
- Marketing pages: sendbid must not embed Paybid "P" logo; paybid must not embed Sendbid "S" logo; portal home has both.
- Paybid mechanics text updated (plafond client, meilleur score, type de mission).
- New demo users authenticate correctly (web panels + mobile API).
- Existing users regression.
- Download page has real store URLs.
"""
import os
import re
import pytest
import requests

BASE = "http://localhost:8001"
API_WEB = f"{BASE}/api/web"


# ---------- 1. HTTP status codes ----------
@pytest.mark.parametrize("path", [
    "/",
    "/sendbid",
    "/paybid",
    "/admin",
    "/superadmin",
    "/agency",
    "/partner",
    "/agent",
    "/download",
    "/features",
    "/pricing",
    "/faq",
    "/about",
])
def test_marketing_and_panel_pages_return_200(path):
    r = requests.get(f"{API_WEB}{path}", timeout=10, allow_redirects=False)
    assert r.status_code == 200, f"{path} returned {r.status_code}"
    assert r.headers.get("content-type", "").startswith("text/html")


# ---------- 2. Logo removal ----------
def test_sendbid_page_has_no_paybid_logo():
    html = requests.get(f"{API_WEB}/sendbid", timeout=10).text
    # Paybid mark class is "logo-mark pb"
    assert "logo-mark pb" not in html, "Sendbid page must not embed Paybid 'P' logo"


def test_paybid_page_has_no_sendbid_logo():
    html = requests.get(f"{API_WEB}/paybid", timeout=10).text
    assert "logo-mark sb" not in html, "Paybid page must not embed Sendbid 'S' logo"


def test_portal_home_has_both_logos():
    html = requests.get(f"{API_WEB}/", timeout=10).text
    assert "logo-mark sb" in html, "Portal home must show Sendbid logo"
    assert "logo-mark pb" in html, "Portal home must show Paybid logo"
    # Confirm 2+ occurrences of the shared base class
    assert len(re.findall(r"logo-mark", html)) >= 2


# ---------- 3. Paybid mechanics text ----------
def test_paybid_new_mechanics_text():
    html = requests.get(f"{API_WEB}/paybid", timeout=10).text
    low = html.lower()
    # plafond client wording
    assert "plafond" in low and "client" in low, "Paybid must mention 'plafond client'"
    # meilleur score wording
    assert "meilleur score" in low, "Paybid must mention 'meilleur score'"
    # type de mission wording
    assert "type de mission" in low or "type of mission" in low, "Paybid must mention mission type / delivery mode"
    # No old text
    assert "Voir l'enchère" not in html, "Old 'Voir l'enchère' text must be removed"
    assert "Nouvelle enchère 450" not in html, "Old 'Nouvelle enchère 450 €' text must be removed"


# ---------- 4. New user authentication (Web panel POST login) ----------
@pytest.mark.parametrize("role,email,password", [
    ("superadmin", "boss@sendbid.app", "Boss@2026"),
    ("admin", "manager@sendbid.app", "Manager@2026"),
    ("partner", "hub@sendbid.app", "Hub@2026"),
    ("agency", "hq@paybid.app", "Hq@2026"),
])
def test_web_panel_login_new_users(role, email, password):
    s = requests.Session()
    # GET panel to capture CSRF token
    r = s.get(f"{API_WEB}/{role}", timeout=10)
    assert r.status_code == 200, f"GET /api/web/{role} returned {r.status_code}"
    csrf = s.cookies.get("sb_csrf")
    assert csrf, f"No sb_csrf cookie set on /api/web/{role}"

    # POST login (form-encoded), do not follow redirect
    r2 = s.post(
        f"{API_WEB}/{role}/login",
        data={"csrf_token": csrf, "email": email, "password": password},
        allow_redirects=False,
        timeout=10,
    )
    assert r2.status_code == 303, f"{role} login for {email} returned {r2.status_code} (body: {r2.text[:200]})"


# ---------- Mobile API login (JSON) ----------
@pytest.mark.parametrize("identifier,password", [
    ("runner@paybid.app", "Runner@2026"),
    ("demo@sendbid.app", "Demo@2026"),
])
def test_mobile_api_login_new_users(identifier, password):
    r = requests.post(
        f"{BASE}/api/auth/login",
        json={"identifier": identifier, "password": password},
        timeout=10,
    )
    assert r.status_code == 200, f"Mobile login for {identifier} returned {r.status_code}: {r.text[:200]}"
    body = r.json()
    # JWT is typically in one of: token / access_token / jwt
    token = body.get("token") or body.get("access_token") or body.get("jwt")
    assert token, f"No JWT token found in login response for {identifier}. Keys: {list(body.keys())}"
    # JWT format sanity check (three dot-separated base64 segments)
    assert token.count(".") == 2, f"Token for {identifier} does not look like a JWT: {token[:40]}"


# ---------- 5. Existing users regression ----------
def test_admin_web_login_regression():
    s = requests.Session()
    r = s.get(f"{API_WEB}/admin", timeout=10)
    assert r.status_code == 200
    csrf = s.cookies.get("sb_csrf")
    assert csrf
    r2 = s.post(
        f"{API_WEB}/admin/login",
        data={"csrf_token": csrf, "email": "admin@sendbid.app", "password": "Admin@123!"},
        allow_redirects=False,
        timeout=10,
    )
    assert r2.status_code == 303, f"admin regression login returned {r2.status_code}"


def test_mobile_client_login_regression():
    r = requests.post(
        f"{BASE}/api/auth/login",
        json={"identifier": "client@sendbid.app", "password": "Client@123!"},
        timeout=10,
    )
    assert r.status_code == 200
    body = r.json()
    token = body.get("token") or body.get("access_token") or body.get("jwt")
    assert token


# ---------- 6. Download page real store URLs ----------
def test_download_page_has_real_store_links():
    html = requests.get(f"{API_WEB}/download", timeout=10).text
    assert "apps.apple.com" in html, "Download page missing Apple App Store link"
    assert "play.google.com" in html, "Download page missing Google Play link"
