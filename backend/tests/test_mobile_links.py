import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from core.panel_rewrite_middleware import PanelHostRewriteMiddleware
from routers.mobile_links import router, public_app_origin


@pytest.fixture
def client(monkeypatch):
    for name in ["SENDBID_ANDROID_SHA256_FINGERPRINTS", "SENDBID_APPLE_TEAM_ID",
                 "SENDBID_ANDROID_DOWNLOAD_URL", "SENDBID_IOS_DOWNLOAD_URL",
                 "SENDBID_WEB_URL", "SENDBID_APP_URL"]:
        monkeypatch.delenv(name, raising=False)
    app = FastAPI()
    app.include_router(router)
    app.add_middleware(PanelHostRewriteMiddleware)
    return TestClient(app)


def test_payment_landing_without_frontend(client):
    rid = "15bebb8d-88aa-450b-baeb-02cf75c781a4"
    response = client.get(f"/payreq/{rid}")
    assert response.status_code == 200
    assert f'sendbid:///payreq/{rid}' in response.text
    assert "Aucun paiement" in response.text
    assert "no-store" in response.headers["cache-control"]
    assert "frame-ancestors 'none'" in response.headers["content-security-policy"]
    assert "sendbid.app" not in response.text


@pytest.mark.parametrize("url", ["", "http://example.org", "https://example.org/path", "https://example.org?x=1", "https://user:pass@example.org", "https://example.org:invalid"])
def test_public_origin_rejects_invalid_configuration(client, monkeypatch, url):
    from fastapi import HTTPException
    monkeypatch.setenv("SENDBID_APP_URL", url)
    with pytest.raises(HTTPException) as error:
        public_app_origin()
    assert error.value.status_code == 503


def test_public_origin_uses_configuration(client, monkeypatch):
    monkeypatch.setenv("SENDBID_APP_URL", "https://example.org/")
    assert public_app_origin() == "https://example.org"


def test_invalid_request_id(client):
    assert client.get("/payreq/invalid").status_code == 422


def test_associations_require_real_identity(client):
    assert client.get("/.well-known/assetlinks.json").status_code == 503
    assert client.get("/.well-known/apple-app-site-association").status_code == 503


def test_android_association(client, monkeypatch):
    fingerprint = ":".join(["AB"] * 32)
    monkeypatch.setenv("SENDBID_ANDROID_SHA256_FINGERPRINTS", fingerprint)
    response = client.get("/.well-known/assetlinks.json")
    assert response.status_code == 200
    target = response.json()[0]["target"]
    assert target["package_name"] == "com.sendbid.app"
    assert target["sha256_cert_fingerprints"] == [fingerprint]
    monkeypatch.setenv("SENDBID_ANDROID_SHA256_FINGERPRINTS", "invalid")
    assert client.get("/.well-known/assetlinks.json").status_code == 503


def test_ios_association(client, monkeypatch):
    monkeypatch.setenv("SENDBID_APPLE_TEAM_ID", "ABC1234567")
    for path in ["/.well-known/apple-app-site-association", "/apple-app-site-association"]:
        response = client.get(path)
        assert response.status_code == 200
        assert response.json()["applinks"]["details"] == [{
            "appID": "ABC1234567.com.sendbid.app", "paths": ["/payreq/*"],
        }]


def test_panel_host_does_not_capture_mobile_links(client, monkeypatch):
    monkeypatch.setenv("PANEL_BARE_URLS", "1")
    assert client.get("/payreq/15bebb8d-88aa-450b-baeb-02cf75c781a4").status_code == 200
    assert client.get("/.well-known/assetlinks.json").status_code == 503


def test_unsafe_download_url_is_rejected(client, monkeypatch):
    monkeypatch.setenv("SENDBID_ANDROID_DOWNLOAD_URL", "javascript:alert(1)")
    assert client.get("/payreq/15bebb8d-88aa-450b-baeb-02cf75c781a4").status_code == 503


def test_optional_download_and_web_links(client, monkeypatch):
    monkeypatch.setenv("SENDBID_ANDROID_DOWNLOAD_URL", "https://example.org/sendbid.apk")
    monkeypatch.setenv("SENDBID_WEB_URL", "https://example.org")
    monkeypatch.setenv("SENDBID_APP_URL", "https://example.org")
    response = client.get("/payreq/15bebb8d-88aa-450b-baeb-02cf75c781a4")
    assert 'href="https://example.org/sendbid.apk"' in response.text
    assert "Continuer sur le web" not in response.text
