import unittest

from fastapi import HTTPException

from routers.agent.models import effective_agent_type, require_agent_operator


class PaybidRoleSafetyTests(unittest.TestCase):
    def test_legacy_attached_partner_is_mobile(self):
        self.assertEqual(effective_agent_type({"agent_type": "partner", "parent_agent_id": "agency"}), "mobile")
        self.assertEqual(effective_agent_type({"agent_type": "partner"}), "partner")

    def test_valid_operational_roles(self):
        for kind in ("own", "super_agent", "agency", "guichet", "commerce", "mobile"):
            with self.subTest(kind=kind):
                require_agent_operator({"agent_type": kind, "status": "approved", "kyc_tier": 3})

    def test_monitoring_roles_are_read_only(self):
        for kind in ("partner", "controller", "unknown"):
            with self.subTest(kind=kind), self.assertRaises(HTTPException) as error:
                require_agent_operator({"agent_type": kind, "status": "approved", "kyc_tier": 3})
            self.assertEqual(error.exception.status_code, 403)

    def test_blocked_accounts_cannot_operate(self):
        for fields in ({"status": "suspended"}, {"status": "rejected"}, {"status": "pending_verification"}, {"suspended": True}, {"kyc_tier": 2}):
            with self.subTest(fields=fields), self.assertRaises(HTTPException):
                require_agent_operator({"agent_type": "mobile", "status": "approved", "kyc_tier": 3, **fields})

    def test_missing_kyc_is_not_approved(self):
        with self.assertRaises(HTTPException):
            require_agent_operator({"agent_type": "own", "status": "approved"})

    def test_legacy_mobile_keeps_operational_access(self):
        require_agent_operator({"agent_type": "partner", "parent_agent_id": "agency", "status": "approved", "kyc_tier": 3})


if __name__ == "__main__":
    unittest.main()
