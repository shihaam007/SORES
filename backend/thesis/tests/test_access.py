"""Access rules (spec FR-003-FR-005): who may use the agent, read-only after revoke, owner isolation."""

from django.http import Http404
from django.test import RequestFactory
from rest_framework.request import Request

from accounts.models import AuditLog
from thesis import access
from thesis.models import ThesisAccess

from .base import ThesisBase


class AccessRuleTests(ThesisBase):
    def check(self, user, method="GET"):
        req = Request(getattr(RequestFactory(), method.lower())("/"))
        req.user = user
        return access.HasThesisAccess().has_permission(req, None)

    def test_nobody_has_access_by_default(self):
        self.assertFalse(access.has_access(self.student))
        self.assertFalse(access.is_read_only(self.student))
        with self.assertRaises(access.ThesisAccessRequired) as cm:
            self.check(self.student)
        self.assertEqual(cm.exception.detail["code"], "thesis_access_required")
        self.assertEqual(cm.exception.detail["price"], "30.00")

    def test_super_admin_always_has_access(self):
        self.assertTrue(access.has_access(self.root))
        self.assertEqual(access.state(self.root)["source"], "staff")

    def test_grant_opens_and_is_audited(self):
        access.grant(self.student, actor=self.root, reason="Scholarship")
        self.assertTrue(access.has_access(self.student))
        self.assertTrue(self.check(self.student, "POST"))
        row = ThesisAccess.objects.get(user=self.student)
        self.assertEqual((row.source, row.granted_by, row.reason), ("grant", self.root, "Scholarship"))
        self.assertTrue(AuditLog.objects.filter(action="thesis.access.grant", target_id=str(self.student.pk)).exists())

    def test_grant_twice_changes_nothing(self):
        first = access.grant(self.student, actor=self.root, reason="a")
        again = access.grant(self.student, actor=self.root, reason="b")
        self.assertEqual(first.pk, again.pk)
        self.assertEqual(ThesisAccess.objects.get().reason, "a")
        self.assertEqual(AuditLog.objects.filter(action="thesis.access.grant").count(), 1)

    def test_revoke_leaves_read_only(self):
        access.grant(self.student, actor=self.root)
        access.revoke(self.student, actor=self.root, reason="Refunded")
        self.assertFalse(access.has_access(self.student))
        self.assertTrue(access.is_read_only(self.student))
        self.assertTrue(self.check(self.student, "GET"))
        with self.assertRaises(access.ThesisReadOnly):
            self.check(self.student, "POST")
        self.assertTrue(AuditLog.objects.filter(action="thesis.access.revoke").exists())
        state = access.state(self.student)
        self.assertEqual((state["has_access"], state["read_only"]), (False, True))

    def test_regrant_after_revoke(self):
        access.grant(self.student, actor=self.root)
        access.revoke(self.student, actor=self.root)
        access.grant(self.student, actor=self.root)
        row = ThesisAccess.objects.get()
        self.assertTrue(row.active)
        self.assertIsNone(row.revoked_at)

    def test_revoke_without_access_is_harmless(self):
        self.assertIsNone(access.revoke(self.student, actor=self.root))

    def test_theses_are_owner_only(self):
        mine = self.new_thesis()
        self.assertEqual(access.get_thesis(self.student, mine.pk), mine)
        with self.assertRaises(Http404):
            access.get_thesis(self.other, mine.pk)
        self.assertEqual(list(access.owned(self.other)), [])
