"""
Iteration 24 — Message 676 Point 5.
Tests admin-ops and superadmin-ops endpoints + agency panel HTML.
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
    r = requests.post(f"{API}/auth/login", json={"identifier": email, "password": password}, timeout=15)
    return r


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


def _h(tok):
    return {"Authorization": f"Bearer {tok}"}


# ========== 1-3: LOGIN ==========

def test_1_superadmin_login():
    r = _login(*SUPER)
    assert r.status_code == 200
    j = r.json()
    assert "access_token" in j
    assert j["user"]["role"] == "super_admin"


def test_2_admin_login():
    r = _login(*ADMIN)
    assert r.status_code == 200
    assert r.json()["user"]["role"] == "admin"


def test_3_agency_login():
    r = _login(*AGENCY)
    assert r.status_code == 200, f"agency login: {r.status_code} {r.text}"
    j = r.json()
    assert "access_token" in j
    assert j["user"]["role"] == "agent_admin", f"expected agent_admin got {j['user']['role']}"


# ========== 4-5: DASHBOARD ==========

def test_4_admin_ops_dashboard_super(tokens):
    r = requests.get(f"{API}/admin-ops/dashboard", headers=_h(tokens["super"]), timeout=15)
    assert r.status_code == 200, r.text
    j = r.json()
    assert "counts" in j
    assert "users" in j["counts"]
    assert "transfers_total" in j["counts"]
    assert isinstance(j["counts"]["users"], int)


def test_5_admin_ops_dashboard_client_403(tokens):
    r = requests.get(f"{API}/admin-ops/dashboard", headers=_h(tokens["client"]), timeout=15)
    assert r.status_code == 403, f"expected 403 got {r.status_code}"


# ========== 6: WALLET ADJUST ==========

@pytest.fixture(scope="module")
def target_user_id(tokens):
    r = requests.get(f"{API}/admin/users?search=user5", headers=_h(tokens["super"]), timeout=15)
    assert r.status_code == 200, r.text
    items = r.json().get("items", [])
    assert len(items) > 0, "no user5 found"
    # prefer user5 (exact match)
    for it in items:
        if it.get("email", "").startswith("user5@"):
            return it["id"]
    return items[0]["id"]


def test_6_wallet_adjust(tokens, target_user_id):
    r = requests.post(f"{API}/admin-ops/wallet/adjust",
                      headers=_h(tokens["super"]),
                      json={"user_id": target_user_id, "delta": 10, "currency": "EUR", "reason": "test iter24"},
                      timeout=15)
    assert r.status_code == 200, r.text
    j = r.json()
    assert "old_balance" in j and "new_balance" in j
    assert round(j["new_balance"] - j["old_balance"], 2) == 10.0


# ========== 7: KYC UPDATE ==========

def test_7_kyc_update(tokens, target_user_id):
    r = requests.post(f"{API}/admin-ops/kyc/update",
                      headers=_h(tokens["admin"]),
                      json={"user_id": target_user_id, "tier": 3, "status": "verified", "reason": "vip"},
                      timeout=15)
    assert r.status_code == 200, r.text
    j = r.json()
    assert j.get("tier") == 3
    assert j.get("status") == "verified"


# ========== 8: TRANSFER OVERRIDE ==========

@pytest.fixture(scope="module")
def transfer_id(tokens):
    r = requests.get(f"{API}/admin/transfers?limit=1", headers=_h(tokens["admin"]), timeout=15)
    assert r.status_code == 200
    items = r.json().get("items", [])
    if not items:
        pytest.skip("no transfer available")
    return items[0]["id"]


def test_8_transfer_override_status(tokens, transfer_id):
    r = requests.post(f"{API}/admin-ops/transfer/override-status",
                      headers=_h(tokens["admin"]),
                      json={"transfer_id": transfer_id, "new_status": "FROZEN", "reason": "audit"},
                      timeout=15)
    assert r.status_code == 200, r.text
    j = r.json()
    assert j.get("new_status") == "FROZEN"


# ========== 9: AUDIT LOG ==========

def test_9_audit_log_contains_mutations(tokens):
    r = requests.get(f"{API}/admin-ops/audit-log?limit=10", headers=_h(tokens["admin"]), timeout=15)
    assert r.status_code == 200, r.text
    j = r.json()
    assert "items" in j
    actions = [item.get("action") for item in j["items"]]
    # Recent 3 mutations were wallet.adjust, kyc.update, transfer.override
    expected = {"wallet.adjust", "kyc.update", "transfer.override"}
    found = expected & set(actions)
    assert len(found) >= 2, f"expected at least 2 of {expected} in {actions}"


# ========== 10-11: SUPER SYSTEM STATS ==========

def test_10_system_stats_super(tokens):
    r = requests.get(f"{API}/superadmin-ops/system-stats", headers=_h(tokens["super"]), timeout=15)
    assert r.status_code == 200, r.text
    j = r.json()
    assert "collections" in j
    coll = j["collections"]
    for k in ("users", "agents", "transfers", "admin_audit_log"):
        assert k in coll, f"missing {k} in collections"


def test_11_system_stats_admin_403(tokens):
    r = requests.get(f"{API}/superadmin-ops/system-stats", headers=_h(tokens["admin"]), timeout=15)
    assert r.status_code == 403, f"expected 403 got {r.status_code}"


# ========== 12: WALLET RESET ==========

def test_12_wallet_reset(tokens, target_user_id):
    r = requests.post(f"{API}/superadmin-ops/wallet/reset",
                      headers=_h(tokens["super"]),
                      json={"user_id": target_user_id, "delta": 500.0, "currency": "EUR", "reason": "reset iter24"},
                      timeout=15)
    assert r.status_code == 200, r.text
    j = r.json()
    assert j.get("new_balance") == 500.0


# ========== 13: SELF-DELETE GUARD ==========

def test_13_cannot_delete_self(tokens):
    super_user_id = tokens["super_user"]["id"]
    r = requests.delete(f"{API}/superadmin-ops/user/{super_user_id}?reason=self",
                        headers=_h(tokens["super"]), timeout=15)
    assert r.status_code == 400, f"expected 400 got {r.status_code} {r.text}"


# ========== HTML PANELS ==========

def test_14_html_admin_panel():
    r = requests.get(f"{API}/web/admin", timeout=15)
    assert r.status_code == 200, r.status_code
    assert "text/html" in r.headers.get("content-type", "").lower()


def test_15_html_agency_panel():
    r = requests.get(f"{API}/web/agency", timeout=15)
    assert r.status_code == 200, r.status_code
    assert "text/html" in r.headers.get("content-type", "").lower()


def test_16_html_superadmin_panel():
    r = requests.get(f"{API}/web/superadmin", timeout=15)
    assert r.status_code == 200, r.status_code
    assert "text/html" in r.headers.get("content-type", "").lower()
