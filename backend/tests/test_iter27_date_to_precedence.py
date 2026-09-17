"""
Iteration 27 — Regression retest for operator-precedence fix at admin_ops.py:255.

Verifies:
 - 10-char date_to (YYYY-MM-DD) hits the "append T23:59:59Z" branch
 - Non-10-char date_to (full ISO) hits the else branch (raw)
 - date_from + date_to range
 - Invalid date (2026-13-99) does not raise a Python-level TypeError (200 or 400 both OK)
"""
import os
import pytest
import requests

BASE = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://paybid-preview.preview.emergentagent.com").rstrip("/")
API = f"{BASE}/api"

SUPER = ("superadmin@sendbid.app", "SuperAdmin@123!")


def _login(email, password):
    return requests.post(f"{API}/auth/login", json={"identifier": email, "password": password}, timeout=15)


def _bh(tok):
    return {"Authorization": f"Bearer {tok}"}


@pytest.fixture(scope="module")
def super_token():
    r = _login(*SUPER)
    assert r.status_code == 200, f"superadmin login failed: {r.status_code} {r.text[:300]}"
    return r.json()["access_token"]


def _assert_csv_ok(r):
    assert r.status_code == 200, f"expected 200, got {r.status_code}: {r.text[:400]}"
    ct = r.headers.get("content-type", "").lower()
    assert "text/csv" in ct, f"bad content-type: {ct}"
    body = r.text
    assert body.startswith("\ufeff"), "missing UTF-8 BOM"
    header_line = body.lstrip("\ufeff").splitlines()[0]
    cols = header_line.split(";")
    assert "ID" in cols and "Date création" in cols, f"unexpected header: {cols}"


def test_01_superadmin_login():
    r = _login(*SUPER)
    assert r.status_code == 200
    assert "access_token" in r.json()


def test_02_date_to_short_10char(super_token):
    """date_to=YYYY-MM-DD (10 chars) → concatenation branch"""
    r = requests.get(
        f"{API}/admin-ops/export/transfers.csv?date_to=2026-09-15&limit=3",
        headers=_bh(super_token), timeout=30,
    )
    _assert_csv_ok(r)


def test_03_date_to_full_iso(super_token):
    """date_to full ISO (len != 10) → else branch (raw)"""
    r = requests.get(
        f"{API}/admin-ops/export/transfers.csv?date_to=2026-09-15T00:00:00&limit=3",
        headers=_bh(super_token), timeout=30,
    )
    _assert_csv_ok(r)


def test_04_date_from_and_to_range(super_token):
    r = requests.get(
        f"{API}/admin-ops/export/transfers.csv?date_from=2026-08-01&date_to=2026-09-30&limit=50",
        headers=_bh(super_token), timeout=30,
    )
    _assert_csv_ok(r)


def test_05_invalid_date_does_not_crash(super_token):
    """Invalid date (2026-13-99) — must NOT produce Python TypeError.
    200 (Mongo returns empty) or 400 (validation) both acceptable; 500 is NOT.
    """
    r = requests.get(
        f"{API}/admin-ops/export/transfers.csv?date_to=2026-13-99&limit=3",
        headers=_bh(super_token), timeout=30,
    )
    assert r.status_code in (200, 400), f"unexpected {r.status_code}: {r.text[:400]}"
    # Make sure the error text (if any) doesn't reveal a Python TypeError
    if r.status_code >= 400:
        low = r.text.lower()
        assert "typeerror" not in low, f"TypeError leaked in response: {r.text[:400]}"
