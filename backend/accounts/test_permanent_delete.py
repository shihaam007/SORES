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
        self.assertEqual(res.status_code, 200, res.data)
        self.assertIsNotNone(res.data["anonymized_at"])

        old = User.objects.get(pk=old_id)
        self.assertEqual(old.email, f"deleted-{old_id.hex}@deleted.invalid")
        self.assertEqual((old.full_name, old.phone, old.organization, old.bio), ("Deleted user", "", "", ""))
        self.assertFalse(old.has_usable_password())
        self.assertFalse(old.is_active)
        self.assertEqual(old.role, "student")  # role kept for history
        self.assertFalse(UserSession.objects.filter(user=old).exists())
        self.assertFalse(old.avatar)
        self.assertFalse(photo.exists())
        self.assertEqual(Membership.objects.get(user=old).status, "removed")
        sub.refresh_from_db()
        self.assertEqual(sub.status, "cancelled")
        self.assertEqual(Payment.objects.filter(subscription__user=old).count(), 1)  # payment history kept
        # The old token and password no longer work.
        c = APIClient()
        c.credentials(HTTP_AUTHORIZATION=f"Bearer {old_access}")
        self.assertEqual(c.get("/api/v1/me").status_code, 401)
        self.assertEqual(self.login("gone@sores.test").status_code, 401)

        # Audit log: who, when, which account.
        log = AuditLog.objects.get(action="user.permanently_deleted")
        self.assertEqual((log.actor, log.target_id), (self.root, str(old_id)))
        self.assertEqual(log.meta["email"], "gone@sores.test")
        self.assertIn("deleted_at", log.meta)
        self.assertEqual(log.meta["reason"], "Requested by the user")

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
        # Old failed logins cannot lock the new account, and the new one signs in.
        self.assertFalse(LoginAttempt.objects.filter(email="gone@sores.test", user=old).exists())
        self.assertEqual(self.login("gone@sores.test", "Brand-New-2026").status_code, 200)
        self.assertIsNotNone(free)

    def test_permanently_deleted_accounts_cannot_be_restored_or_changed(self):
        self.as_(self.root)
        self.delete(f"admin/users/{self.victim.pk}", {"reason": "Closing"})
        self.purge(self.victim)
        for path, body in (("activate", {}), ("role", None), ("delete-permanently", {"reason": "again"})):
            if body is None:
                res = self.patch(f"admin/users/{self.victim.pk}/role", {"role": "lecturer"})
            else:
                res = self.post(f"admin/users/{self.victim.pk}/{path}", body)
            self.assertEqual(res.status_code, 400, path)
        self.victim.refresh_from_db()
        self.assertEqual(self.victim.status, "deleted")
        self.assertEqual(AuditLog.objects.filter(action="user.permanently_deleted").count(), 1)
