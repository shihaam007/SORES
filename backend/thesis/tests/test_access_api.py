"""Access endpoints (contracts/api.md "Access and purchase") for every kind of caller."""

from accounts.models import AuditLog
from thesis import access
from thesis.models import ThesisAccess

from .base import ThesisBase


class AccessApiTests(ThesisBase):
    def test_access_state(self):
        self.assertEqual(self.get("thesis/access").status_code, 401)
        self.as_(self.student)
        res = self.get("thesis/access").data
        self.assertEqual((res["has_access"], res["read_only"], res["price"]), (False, False, "30.00"))
        self.give_access(self.student)
        self.assertTrue(self.get("thesis/access").data["has_access"])

    def test_admin_endpoints_are_super_admin_only(self):
        self.as_(self.student)
        self.assertEqual(self.get("admin/thesis/access").status_code, 403)
        self.assertEqual(self.post("admin/thesis/access", {"user_id": str(self.student.pk)}).status_code, 403)
        self.assertEqual(self.post(f"admin/thesis/access/{self.student.pk}/revoke").status_code, 403)
        self.client.credentials()
        self.assertEqual(self.get("admin/thesis/access").status_code, 401)

    def test_admin_grant_list_and_revoke(self):
        self.as_(self.root)
        res = self.post("admin/thesis/access", {"user_id": str(self.student.pk), "reason": "Scholarship"})
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual((res.data["source"], res.data["active"], res.data["user"]["email"]),
                         ("grant", True, self.student.email))
        listed = self.get("admin/thesis/access").data
        self.assertEqual(listed["count"], 1)
        self.assertEqual(listed["results"][0]["granted_by"]["email"], self.root.email)
        self.assertEqual(self.get("admin/thesis/access", q="student").data["count"], 1)
        self.assertEqual(self.get("admin/thesis/access", q="nobody").data["count"], 0)
        res = self.post(f"admin/thesis/access/{self.student.pk}/revoke", {"reason": "Refund"})
        self.assertEqual(res.status_code, 200, res.data)
        self.assertFalse(res.data["active"])
        self.assertEqual(self.get("admin/thesis/access", active="true").data["count"], 0)
        self.assertEqual(self.get("admin/thesis/access", active="false").data["count"], 1)
        self.assertTrue(AuditLog.objects.filter(action="thesis.access.revoke").exists())

    def test_admin_user_lookup(self):
        self.as_(self.root)
        res = self.get(f"admin/thesis/access/{self.student.pk}")
        self.assertEqual(res.status_code, 200)
        self.assertEqual((res.data["has_access"], res.data["access"]), (False, None))
        access.grant(self.student, actor=self.root)
        self.assertTrue(self.get(f"admin/thesis/access/{self.student.pk}").data["has_access"])

    def test_grant_needs_a_known_user(self):
        self.as_(self.root)
        res = self.post("admin/thesis/access", {"user_id": "00000000-0000-0000-0000-000000000000"})
        self.assertEqual(res.status_code, 400)
        self.assertFalse(ThesisAccess.objects.exists())

    def test_revoke_someone_without_access(self):
        self.as_(self.root)
        self.assertEqual(self.post(f"admin/thesis/access/{self.student.pk}/revoke").status_code, 404)
