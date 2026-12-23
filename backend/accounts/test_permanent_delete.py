"""Permanent deletion: the email is freed for a brand-new account; the old history stays with the old id."""

import shutil
import tempfile
from pathlib import Path

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework.test import APIClient

from billing.models import Payment, Plan, Subscription
from institutions.models import Membership

from .models import AuditLog, LoginAttempt, User, UserSession
from .testing import PW, RBACBase

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


class PermanentDeleteTests(RBACBase):
    def setUp(self):
        super().setUp()
        media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media, ignore_errors=True)
        override = override_settings(MEDIA_ROOT=Path(media))
        override.enable()
        self.addCleanup(override.disable)
        self.victim = self.make("gone@sores.test", "student", phone="+252 61", organization="Uni", bio="hello")

    def login(self, email, password=PW):
        return APIClient().post("/api/v1/auth/login", {"email": email, "password": password}, format="json")

    def register(self, email):
        return APIClient().post("/api/v1/auth/register", {"email": email, "password": "Brand-New-2026"}, format="json")

    def purge(self, user, reason="Requested by the user"):
        return self.post(f"admin/users/{user.pk}/delete-permanently", {"reason": reason})

    def test_soft_states_keep_the_email_taken(self):
        self.as_(self.root)
        for action, body in (("deactivate", {}), ("suspend", {"reason": "Spam posts"})):
            self.assertEqual(self.post(f"admin/users/{self.victim.pk}/{action}", body).status_code, 200)
            self.assertEqual(self.register("gone@sores.test").status_code, 400, action)
        self.assertEqual(self.delete(f"admin/users/{self.victim.pk}", {"reason": "Closing"}).status_code, 200)
        self.assertEqual(self.register("gone@sores.test").status_code, 400)
        self.assertEqual(self.register("Gone@Sores.test").status_code, 400)

    def test_permanent_delete_needs_the_soft_delete_first_and_a_reason(self):
        self.as_(self.root)
        self.assertEqual(self.purge(self.victim).status_code, 400)
        self.delete(f"admin/users/{self.victim.pk}", {"reason": "Closing"})
        self.assertEqual(self.post(f"admin/users/{self.victim.pk}/delete-permanently", {}).status_code, 400)
        self.assertEqual(self.purge(self.root).status_code, 400)  # never your own account
        # Only Super Admins.
        self.as_(self.uni["a"]["admin"])
        self.assertEqual(self.purge(self.victim).status_code, 403)

    def test_email_is_freed_for_a_separate_new_account(self):
        free = Plan.objects.create(name="Free", slug="free", price=0)
        pro = Plan.objects.create(name="Pro", slug="pro-x", price=10)
        Subscription.objects.filter(user=self.victim).delete()
        sub = Subscription.objects.create(plan=pro, user=self.victim, status="active",
                                          started_at="2026-01-01T00:00Z", current_period_start="2026-01-01T00:00Z")
        Payment.objects.create(subscription=sub, amount=10, status="paid")
        inst = self.uni["a"]["inst"]
        Membership.objects.create(user=self.victim, institution=inst, role="student")
        self.victim.avatar = SimpleUploadedFile("me.png", PNG)
        self.victim.save()
        photo = Path(self.victim.avatar.path)
        old_id = self.victim.pk
        old_access = self.tokens(self.victim)["access"]
        LoginAttempt.objects.create(email="gone@sores.test", user=self.victim, result="bad_credentials")

        self.as_(self.root)
        self.delete(f"admin/users/{old_id}", {"reason": "Closing"})
        with self.captureOnCommitCallbacks(execute=True):
            res = self.purge(self.victim)
        self.assertEqual(res.status_code, 204, res.data)
        # Gone completely: the row and everything that was only theirs.
        self.assertFalse(User.objects.filter(pk=old_id).exists())
        self.assertFalse(UserSession.objects.filter(user_id=old_id).exists())
        self.assertFalse(Membership.objects.filter(user_id=old_id).exists())
        self.assertFalse(Subscription.objects.filter(pk=sub.pk).exists())
        self.assertFalse(Payment.objects.filter(subscription_id=sub.pk).exists())
        self.assertFalse(LoginAttempt.objects.filter(email__iexact="gone@sores.test").exists())
        self.assertFalse(AuditLog.objects.filter(target_type="user", target_id=str(old_id)).exists())
        self.assertFalse(photo.exists())
        # The old token and password no longer work.
        c = APIClient()
        c.credentials(HTTP_AUTHORIZATION=f"Bearer {old_access}")
        self.assertEqual(c.get("/api/v1/me").status_code, 401)
        self.assertEqual(self.login("gone@sores.test").status_code, 401)
        # One trace only: which admin, when and why, with nothing about the person.
        log = AuditLog.objects.get(action="user.permanently_deleted")
        self.assertEqual((log.actor, log.target_id), (self.root, ""))
        self.assertEqual(set(log.meta), {"reason", "deleted_at"})
        self.assertNotIn("gone@sores.test", str(log.meta))

        # The same email registers as a brand-new, separate user.
        res = self.register("gone@sores.test")
        self.assertEqual(res.status_code, 201, res.data)
        new = User.objects.get(email="gone@sores.test")
        self.assertNotEqual(new.pk, old_id)
        # Nothing carried over: a new name from the email and a fresh Free plan.
        self.assertEqual((new.role, new.full_name, new.phone), ("researcher", "gone", ""))
        self.assertEqual(res.data["user"]["subscription"]["plan"]["slug"], "free")
        self.assertFalse(Membership.objects.filter(user=new).exists())
        self.assertFalse(Payment.objects.filter(subscription__user=new).exists())
        self.assertEqual(self.login("gone@sores.test", "Brand-New-2026").status_code, 200)
        self.assertIsNotNone(free)

    def test_permanently_deleted_accounts_are_gone_from_the_admin(self):
        self.as_(self.root)
        self.delete(f"admin/users/{self.victim.pk}", {"reason": "Closing"})
        self.assertEqual(self.purge(self.victim).status_code, 204)
        for path in ("activate", "delete-permanently"):
            self.assertEqual(self.post(f"admin/users/{self.victim.pk}/{path}", {"reason": "again"}).status_code, 404, path)
        listed = self.get("admin/users?status=deleted").data
        rows = listed["results"] if isinstance(listed, dict) else listed
        self.assertNotIn(str(self.victim.pk), [r["id"] for r in rows])
        self.assertEqual(AuditLog.objects.filter(action="user.permanently_deleted").count(), 1)
