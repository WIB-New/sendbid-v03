"""
Iteration 26 — CSV export endpoints tests.

Coverage:
 - /api/admin-ops/export/transfers.csv (filters, auth: bearer, cookie, forbidden, unauth, validation)
 - /api/admin-ops/export/users.csv (filters)
 - Audit-log persistence for exports
 - Regression: dashboard + audit-log
"""
import os
import time
import pytest
import requests

BASE = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://paybid-preview.preview.emergentagent.com").rstrip("/")
API = f"{BASE}/api"

SUPER = ("superadmin@sendbid.app", "SuperAdmin@123!")
ADMIN = ("admin@sendbid.app", "Admin@123!")
CLIENT = ("client@sendbid.app", "Client@123!")


def _login(email, password):
    return requests.post(f"{API}/auth/login", json={"identifier": email, "password": password}, timeout=15)


def _bh(tok):
    return {"Authorization": f"Bearer {tok}"}


@pytest.fixture(scope="module")
def tokens():
    out = {}
    for key, (e, p) in [("super", SUPER), ("admin", ADMIN), ("client", CLIENT)]:
        r = _login(e, p)
        assert r.status_code == 200, f"login {key} failed: {r.status_code} {r.text[:200]}"
        j = r.json()
        assert "access_token" in j
        out[key] = j["access_token"]
        out[f"{key}_user"] = j.get("user", {})
    return out


# =====================================================
# 1-3) LOGIN sanity
# =====================================================

def test_01_superadmin_login():
    r = _login(*SUPER)
    assert r.status_code == 200
    assert "access_token" in r.json()


def test_02_admin_login():
    r = _login(*ADMIN)
    assert r.status_code == 200
    assert "access_token" in r.json()


def test_03_client_login():
    r = _login(*CLIENT)
    assert r.status_code == 200
    assert "access_token" in r.json()


# =====================================================
# 4-9) Transfers CSV
# =====================================================

def test_04_transfers_csv_basic(tokens):
    r = requests.get(f"{API}/admin-ops/export/transfers.csv", headers=_bh(tokens["admin"]), timeout=30)
    assert r.status_code == 200, r.text[:300]
    ct = r.headers.get("content-type", "").lower()
    assert "text/csv" in ct, f"unexpected content-type: {ct}"
    cd = r.headers.get("content-disposition", "")
    assert 'attachment; filename="transferts_' in cd, f"bad content-disposition: {cd}"
    assert "x-row-count" in {k.lower() for k in r.headers.keys()}, "X-Row-Count missing"
    body = r.text
    # UTF-8 BOM at start
    assert body.startswith("\ufeff"), "missing UTF-8 BOM at start"
    # First line = header row with expected columns
    header_line = body.lstrip("\ufeff").splitlines()[0]
    cols = header_line.split(";")
    for expected in ["ID", "Date création", "Statut", "Agent nom"]:
        assert expected in cols, f"missing column {expected!r} in header: {cols}"


def test_05_transfers_csv_status_filter(tokens):
    r = requests.get(
        f"{API}/admin-ops/export/transfers.csv?status=COMPLETED&limit=10",
        headers=_bh(tokens["admin"]), timeout=30,
    )
    assert r.status_code == 200, r.text[:300]
    row_count = int(r.headers.get("X-Row-Count", "0"))
    assert row_count <= 10, f"row_count {row_count} > 10"
    body = r.text.lstrip("\ufeff")
    lines = body.splitlines()
    # header + rows
    if len(lines) > 1:
        header = lines[0].split(";")
        status_idx = header.index("Statut")
        for line in lines[1:]:
            fields = line.split(";")
            # Each data row must have COMPLETED in status column
            assert fields[status_idx] == "COMPLETED", f"non-COMPLETED status found: {fields[status_idx]!r} in line: {line[:200]}"


def test_06_transfers_csv_destination_country_filter(tokens):
    r = requests.get(
        f"{API}/admin-ops/export/transfers.csv?destination_country=SN&limit=20",
        headers=_bh(tokens["admin"]), timeout=30,
    )
    assert r.status_code == 200, r.text[:300]
    body = r.text.lstrip("\ufeff")
    lines = body.splitlines()
    if len(lines) > 1:
        header = lines[0].split(";")
        pays_idx = header.index("Pays destination")
        for line in lines[1:]:
            fields = line.split(";")
            assert fields[pays_idx] == "SN", f"non-SN destination: {fields[pays_idx]!r}"


def test_07_transfers_csv_date_range(tokens):
    r = requests.get(
        f"{API}/admin-ops/export/transfers.csv?date_from=2026-08-01&date_to=2026-09-30&limit=50",
        headers=_bh(tokens["admin"]), timeout=30,
    )
    assert r.status_code == 200, r.text[:300]


def test_08_transfers_csv_amount_range(tokens):
    r = requests.get(
        f"{API}/admin-ops/export/transfers.csv?min_amount=100&max_amount=500&limit=20",
        headers=_bh(tokens["admin"]), timeout=30,
    )
    assert r.status_code == 200, r.text[:300]


def test_09_transfers_csv_limit_validation(tokens):
    r = requests.get(
        f"{API}/admin-ops/export/transfers.csv?limit=99999",
        headers=_bh(tokens["admin"]), timeout=30,
    )
    assert r.status_code == 422, f"expected 422, got {r.status_code}: {r.text[:300]}"


# =====================================================
# 10-12) Auth checks
# =====================================================

def test_10_transfers_csv_client_403(tokens):
    r = requests.get(
        f"{API}/admin-ops/export/transfers.csv",
        headers=_bh(tokens["client"]), timeout=30,
    )
    assert r.status_code == 403, f"expected 403 got {r.status_code}: {r.text[:200]}"


def test_11_transfers_csv_no_auth_401():
    r = requests.get(f"{API}/admin-ops/export/transfers.csv", timeout=30)
    assert r.status_code == 401, f"expected 401 got {r.status_code}: {r.text[:200]}"


def test_12_transfers_csv_via_cookie(tokens):
    cookies = {"sb_web_session_admin": tokens["admin"]}
    r = requests.get(f"{API}/admin-ops/export/transfers.csv?limit=5",
                     cookies=cookies, timeout=30)
    assert r.status_code == 200, f"cookie fallback failed: {r.status_code} {r.text[:300]}"
    assert "text/csv" in r.headers.get("content-type", "").lower()
    assert r.text.startswith("\ufeff")


# =====================================================
# 13-15) Users CSV
# =====================================================

def test_13_users_csv_role_filter(tokens):
    r = requests.get(
        f"{API}/admin-ops/export/users.csv?role=user&limit=10",
        headers=_bh(tokens["admin"]), timeout=30,
    )
    assert r.status_code == 200, r.text[:300]
    row_count = int(r.headers.get("X-Row-Count", "0"))
    assert row_count <= 10, f"row_count {row_count} > 10"
    body = r.text.lstrip("\ufeff")
    lines = body.splitlines()
    assert lines, "empty body"
    header = lines[0].split(";")
    assert "Solde EUR" in header, f"Solde EUR missing in header: {header}"
    role_idx = header.index("Rôle")
    for line in lines[1:]:
        fields = line.split(";")
        assert fields[role_idx] == "user", f"non-user role: {fields[role_idx]!r}"


def test_14_users_csv_kyc_filter(tokens):
    r = requests.get(
        f"{API}/admin-ops/export/users.csv?kyc_status=verified&limit=20",
        headers=_bh(tokens["admin"]), timeout=30,
    )
    assert r.status_code == 200, r.text[:300]
    body = r.text.lstrip("\ufeff")
    lines = body.splitlines()
    if len(lines) > 1:
        header = lines[0].split(";")
        idx = header.index("KYC statut")
        for line in lines[1:]:
            fields = line.split(";")
            assert fields[idx] == "verified", f"non-verified kyc: {fields[idx]!r}"


def test_15_users_csv_country_filter(tokens):
    r = requests.get(
        f"{API}/admin-ops/export/users.csv?country=FR&limit=20",
        headers=_bh(tokens["admin"]), timeout=30,
    )
    assert r.status_code == 200, r.text[:300]
    body = r.text.lstrip("\ufeff")
    lines = body.splitlines()
    if len(lines) > 1:
        header = lines[0].split(";")
        idx = header.index("Pays")
        for line in lines[1:]:
            fields = line.split(";")
            assert fields[idx] == "FR", f"non-FR country: {fields[idx]!r}"


# =====================================================
# 16) Audit log persistence
# =====================================================

def test_16_audit_log_export_actions(tokens):
    # Trigger a fresh transfers.csv export
    r_t = requests.get(
        f"{API}/admin-ops/export/transfers.csv?limit=1",
        headers=_bh(tokens["admin"]), timeout=30,
    )
    assert r_t.status_code == 200

    # Trigger a fresh users.csv export
    r_u = requests.get(
        f"{API}/admin-ops/export/users.csv?limit=1",
        headers=_bh(tokens["admin"]), timeout=30,
    )
    assert r_u.status_code == 200

    # Wait briefly for insertion
    time.sleep(0.5)

    # Fetch recent audit log
    r_log = requests.get(f"{API}/admin-ops/audit-log?limit=20",
                         headers=_bh(tokens["admin"]), timeout=30)
    assert r_log.status_code == 200
    items = r_log.json().get("items", [])
    actions = [(it.get("action"), it.get("actor_email")) for it in items]

    has_transfers = any(a == "export.transfers_csv" and e == "admin@sendbid.app" for a, e in actions)
    has_users = any(a == "export.users_csv" and e == "admin@sendbid.app" for a, e in actions)
    assert has_transfers, f"no export.transfers_csv entry by admin in audit-log: {actions}"
    assert has_users, f"no export.users_csv entry by admin in audit-log: {actions}"


# =====================================================
# 17-18) Regression
# =====================================================

def test_17_regression_dashboard(tokens):
    r = requests.get(f"{API}/admin-ops/dashboard",
                     headers=_bh(tokens["admin"]), timeout=15)
    assert r.status_code == 200, r.text[:300]
    j = r.json()
    assert "counts" in j and "users" in j["counts"]


def test_18_regression_audit_log_cookie(tokens):
    cookies = {"sb_web_session_admin": tokens["admin"]}
    r = requests.get(f"{API}/admin-ops/audit-log?limit=5", cookies=cookies, timeout=15)
    assert r.status_code == 200, r.text[:300]
    j = r.json()
    assert "items" in j
