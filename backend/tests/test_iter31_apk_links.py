"""Iteration 31 — APK direct-install links + full URL matrix smoke test."""
import os
import pytest
import requests

BASE_URL = os.environ.get("BACKEND_TEST_URL", "http://localhost:8001").rstrip("/")

SENDBID_APK = "mANQ2eIhG6SMRWeEAaQG0FUmrWP5bYSV3CFN4nMlid4.apk"
PAYBID_APK = "GTzlVYjU9FZDljloxK-PJFt0jzxfWaXJ3t-JjbiS2CY.apk"


@pytest.fixture(scope="module")
def api_client():
    s = requests.Session()
    s.headers.update({"Accept": "text/html,application/json"})
    yield s
    s.close()


# ── T1 — Portal /api/web/download includes BOTH APK URLs ─────────────────────
class TestPortalDownload:
    def test_portal_download_contains_both_apks(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/web/download", timeout=10)
        assert r.status_code == 200, f"Expected 200, got {r.status_code}"
        body = r.text
        assert SENDBID_APK in body, "Sendbid APK URL missing from /api/web/download"
        assert PAYBID_APK in body, "Paybid APK URL missing from /api/web/download"


# ── T2 — /api/web/sendbid/download → ONLY sendbid apk ────────────────────────
class TestSendbidSiloDownload:
    def test_sendbid_download_only_sendbid_apk(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/web/sendbid/download", timeout=10)
        assert r.status_code == 200, f"Expected 200, got {r.status_code}"
        body = r.text
        assert SENDBID_APK in body, "Sendbid APK URL missing from /api/web/sendbid/download"
        assert PAYBID_APK not in body, "Paybid APK leaked into /api/web/sendbid/download"


# ── T3 — /api/web/paybid/download → ONLY paybid apk ─────────────────────────
class TestPaybidSiloDownload:
    def test_paybid_download_only_paybid_apk(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/web/paybid/download", timeout=10)
        assert r.status_code == 200, f"Expected 200, got {r.status_code}"
        body = r.text
        assert PAYBID_APK in body, "Paybid APK URL missing from /api/web/paybid/download"
        assert SENDBID_APK not in body, "Sendbid APK leaked into /api/web/paybid/download"


# ── T4 — Full URL smoke test (all HTTP 200) ─────────────────────────────────
ALL_URLS = [
    # portal
    "/api/web/", "/api/web/sendbid", "/api/web/paybid",
    "/api/web/features", "/api/web/pricing", "/api/web/faq", "/api/web/about",
    "/api/web/download",
    # sendbid silo
    "/api/web/sendbid/features", "/api/web/sendbid/pricing", "/api/web/sendbid/faq",
    "/api/web/sendbid/about", "/api/web/sendbid/download",
    # paybid silo
    "/api/web/paybid/features", "/api/web/paybid/pricing", "/api/web/paybid/faq",
    "/api/web/paybid/about", "/api/web/paybid/download",
    # panels
    "/api/web/superadmin", "/api/web/admin", "/api/web/agency",
    "/api/web/partner", "/api/web/agent",
    # health
    "/api/health",
]


@pytest.mark.parametrize("path", ALL_URLS)
def test_url_returns_200(api_client, path):
    r = api_client.get(f"{BASE_URL}{path}", timeout=10, allow_redirects=True)
    assert r.status_code == 200, f"{path} returned {r.status_code}"
    assert r.text, f"{path} returned empty body"
    # HTML pages should be substantial; JSON endpoints may be small
    if path.startswith("/api/web"):
        assert len(r.text) > 200, f"{path} returned very small HTML body ({len(r.text)}b)"
