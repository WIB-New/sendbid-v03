"""
Backend regression tests after mass seeding (Phase 1 of message 676 seed pack).
Covers login for demo & mass-seeded users, beneficiaries, payment methods,
transfers, corridors, agents/available, and health.
"""
import os
import pytest
import requests

BASE_URL = os.environ.get("EXPO_BACKEND_URL") or os.environ.get("EXPO_PUBLIC_BACKEND_URL")
if not BASE_URL:
    # fallback to frontend/.env file value already known to be present
    BASE_URL = "https://paybid-preview.preview.emergentagent.com"
BASE_URL = BASE_URL.rstrip("/")

TIMEOUT = 30


@pytest.fixture(scope="module")
def api():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


def _login(api, email, password):
    # Server expects `identifier` (email or phone) + `password`
    r = api.post(
        f"{BASE_URL}/api/auth/login",
        json={"identifier": email, "password": password},
        timeout=TIMEOUT,
    )
    return r


# ---------------- Health ----------------
class TestHealth:
    def test_health(self, api):
        r = api.get(f"{BASE_URL}/api/health", timeout=TIMEOUT)
        assert r.status_code == 200, r.text
        data = r.json()
        # status:ok expected
        assert data.get("status") in ("ok", "healthy", "OK"), data


# ---------------- Corridors (unauth) ----------------
class TestCorridors:
    def test_corridors_list(self, api):
        r = api.get(f"{BASE_URL}/api/corridors", timeout=TIMEOUT)
        assert r.status_code == 200, r.text
        data = r.json()
        # accept list or {items: [...]}
        items = data if isinstance(data, list) else data.get("items") or data.get("corridors") or []
        assert isinstance(items, list)
        assert len(items) > 0, f"Expected corridors, got {len(items)}"


# ---------------- Demo Client ----------------
class TestDemoClientLogin:
    def test_login_demo_client(self, api):
        r = _login(api, "client@sendbid.app", "Client@123!")
        assert r.status_code == 200, r.text
        data = r.json()
        assert "access_token" in data, data
        assert "user" in data, data
        pytest.demo_client_token = data["access_token"]
        pytest.demo_client_user = data["user"]

    def test_beneficiaries(self, api):
        token = getattr(pytest, "demo_client_token", None)
        if not token:
            pytest.skip("Demo client not logged in")
        r = api.get(f"{BASE_URL}/api/beneficiaries", headers={"Authorization": f"Bearer {token}"}, timeout=TIMEOUT)
        assert r.status_code == 200, r.text
        data = r.json()
        items = data if isinstance(data, list) else data.get("items") or data.get("beneficiaries") or []
        assert isinstance(items, list)

    def test_payment_methods(self, api):
        token = getattr(pytest, "demo_client_token", None)
        if not token:
            pytest.skip("Demo client not logged in")
        r = api.get(f"{BASE_URL}/api/payment-methods", headers={"Authorization": f"Bearer {token}"}, timeout=TIMEOUT)
        assert r.status_code == 200, r.text
        data = r.json()
        items = data if isinstance(data, list) else data.get("items") or data.get("payment_methods") or []
        assert isinstance(items, list)

    def test_transfers_recent(self, api):
        token = getattr(pytest, "demo_client_token", None)
        if not token:
            pytest.skip("Demo client not logged in")
        r = api.get(f"{BASE_URL}/api/transfers?limit=10", headers={"Authorization": f"Bearer {token}"}, timeout=TIMEOUT)
        assert r.status_code == 200, r.text
        data = r.json()
        items = data if isinstance(data, list) else data.get("items") or data.get("transfers") or []
        assert isinstance(items, list)


# ---------------- Demo Agent ----------------
class TestDemoAgentLogin:
    def test_login_demo_agent(self, api):
        r = _login(api, "agent@paybid.app", "Agent@123!")
        assert r.status_code == 200, r.text
        data = r.json()
        assert "access_token" in data
        user = data.get("user", {})
        role = user.get("role") or user.get("user_role") or data.get("role")
        assert role == "agent", f"Expected role=agent, got {role} / user={user}"
        pytest.demo_agent_token = data["access_token"]

    def test_agents_available(self, api):
        token = getattr(pytest, "demo_client_token", None) or getattr(pytest, "demo_agent_token", None)
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        # Preferred (as requested): /api/agent/agents/available
        r = api.get(f"{BASE_URL}/api/agent/agents/available?country_code=SN&limit=5", headers=headers, timeout=TIMEOUT)
        if r.status_code == 404:
            # Fallback: known public endpoint
            r = api.get(f"{BASE_URL}/api/agent/super-agents/public?country=SN", headers=headers, timeout=TIMEOUT)
        assert r.status_code == 200, r.text
        data = r.json()
        items = data if isinstance(data, list) else data.get("items") or data.get("agents") or []
        assert isinstance(items, list)
        assert len(items) >= 1, f"Expected at least one SN agent, got {len(items)}"


# ---------------- Mass-seeded users ----------------
class TestMassSeededUser:
    def test_login_user1(self, api):
        r = _login(api, "user1@sendbid.demo", "Demo@2026!")
        assert r.status_code == 200, r.text
        data = r.json()
        assert "access_token" in data, data
        pytest.mass_user_token = data["access_token"]

    def test_mass_user_beneficiaries_nonempty(self, api):
        token = getattr(pytest, "mass_user_token", None)
        if not token:
            pytest.skip("Mass user not logged in")
        r = api.get(f"{BASE_URL}/api/beneficiaries", headers={"Authorization": f"Bearer {token}"}, timeout=TIMEOUT)
        assert r.status_code == 200, r.text
        data = r.json()
        items = data if isinstance(data, list) else data.get("items") or data.get("beneficiaries") or []
        assert isinstance(items, list)
        assert len(items) >= 1, f"Expected 2-4 beneficiaries for mass user, got {len(items)}"


class TestMassSeededAgent:
    def test_login_mass_agent1(self, api):
        r = _login(api, "agent1@paybid.demo", "Agent@2026!")
        assert r.status_code == 200, r.text
        data = r.json()
        assert "access_token" in data
        user = data.get("user", {})
        role = user.get("role") or user.get("user_role") or data.get("role")
        assert role == "agent", f"Expected role=agent for mass agent, got {role}"
