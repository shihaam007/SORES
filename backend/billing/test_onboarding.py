"""Onboarding: account type at sign-up, choosing a plan, and paid plans waiting for payment."""

from rest_framework.test import APIClient

from accounts.models import User
from accounts.testing import RBACBase
from notifications.models import Notification

from .models import Payment, Plan, Subscription
from .services import AWAITING_PAYMENT


class SignupTypeTests(RBACBase):
    def register(self, **extra):
        data = {"email": "new@sores.test", "full_name": "New Person", "password": "Strong-Pass-2026", **extra}
        return APIClient().post("/api/v1/auth/register", data, format="json")

    def test_lecturer_signup_is_a_request_not_the_role(self):
        res = self.register(account_type="lecturer")
        self.assertEqual(res.status_code, 201, res.data)
        user = User.objects.get(email="new@sores.test")
        self.assertEqual((user.role, user.signup_type), ("researcher", "lecturer"))
        self.assertNotIn("research.supervise", res.data["user"]["permissions"])
        self.assertIsNone(res.data["user"]["subscription"])
        # Super Admin sees the open request and can filter on it.
        self.as_(self.root)
        emails = [u["email"] for u in self.get("admin/users", lecturer_requested="true").data["results"]]
        self.assertEqual(emails, ["new@sores.test"])

    def test_student_and_researcher_keep_their_role(self):
        self.assertEqual(self.register(account_type="researcher").data["user"]["role"], "researcher")
        self.assertEqual(User.objects.get(email="new@sores.test").signup_type, "researcher")

    def test_privileged_roles_cannot_be_chosen(self):
        for bad in ("super_admin", "inst_admin", "admin"):
            self.assertEqual(self.register(account_type=bad).status_code, 400, bad)
        self.assertEqual(self.register(account_type="student", role="super_admin").data["user"]["role"], "student")


class ChoosePlanTests(RBACBase):
    def setUp(self):
        super().setUp()
        self.free = Plan.objects.create(name="Free", slug="free", price=0)
        self.pro = Plan.objects.create(name="Student Pro", slug="student-pro", price=4)
        Plan.objects.create(name="Hidden", slug="hidden", price=9, is_active=False)
        Plan.objects.create(name="Uni", slug="uni", price=None, audience="institution")
        self.student = self.make("fresh@sores.test", "student")

    def choose(self, **body):
        return self.post("billing/me", body)

    def test_plans_come_from_admin_configuration(self):
        self.as_(self.student)
        data = self.get("billing/plans").data
        self.assertEqual([p["slug"] for p in data["plans"]], ["free", "student-pro"])
        self.assertEqual(data["plans"][1]["price"], "4.00")
        self.assertIn("waafi_evc", [m["value"] for m in data["payment_methods"]])
        self.assertNotIn("manual", [m["value"] for m in data["payment_methods"]])

    def test_free_plan_is_active_at_once(self):
        self.as_(self.student)
        res = self.choose(plan="free")
        self.assertEqual(res.status_code, 201, res.data)
        sub = res.data["subscription"]
        self.assertEqual((sub["plan"]["slug"], sub["status"], sub["awaiting_payment"]), ("free", "active", False))
        self.assertEqual(self.get("me").data["subscription"]["plan"]["slug"], "free")
        # One plan only: changing later goes through the SORES team.
        self.assertEqual(self.choose(plan="student-pro", provider="zaad").status_code, 400)

    def test_paid_plan_waits_for_payment_then_admin_confirms(self):
        self.as_(self.student)
        self.assertEqual(self.choose(plan="student-pro").status_code, 400)  # no payment method
        res = self.choose(plan="student-pro", provider="waafi_evc", reference="TX-123")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertTrue(res.data["subscription"]["awaiting_payment"])
        self.assertEqual(res.data["subscription"]["pending_payment"]["reference"], "TX-123")
        sub = Subscription.objects.get(user=self.student)
        self.assertEqual((sub.status, sub.status_reason), ("suspended", AWAITING_PAYMENT))
        payment = sub.payments.get()
        self.assertEqual((payment.status, str(payment.amount)), ("pending", "4.00"))

        self.as_(self.root)
        res = self.patch(f"admin/payments/{payment.id}/status", {"status": "paid"})
        self.assertEqual(res.status_code, 200, res.data)
        sub.refresh_from_db()
        self.assertEqual(sub.status, "active")
        self.assertIsNotNone(sub.current_period_end)
        self.assertTrue(Notification.objects.filter(recipient=self.student, kind="account").exists())

    def test_failed_payment_does_not_activate(self):
        self.as_(self.student)
        self.choose(plan="student-pro", provider="zaad")
        payment = Payment.objects.get(subscription__user=self.student)
        self.as_(self.root)
        self.patch(f"admin/payments/{payment.id}/status", {"status": "failed"})
        self.assertEqual(Subscription.objects.get(user=self.student).status, "suspended")

    def test_switch_to_free_while_waiting(self):
        self.as_(self.student)
        self.choose(plan="student-pro", provider="sahal")
        self.assertEqual(self.choose(plan="student-pro", provider="sahal").status_code, 400)
        res = self.choose(plan="free")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["subscription"]["plan"]["slug"], "free")
        old = Subscription.objects.get(user=self.student, plan=self.pro)
        self.assertEqual(old.status, "cancelled")
        self.assertEqual(old.payments.get().status, "failed")

    def test_only_individual_active_plans_and_roles(self):
        self.as_(self.student)
        for slug in ("hidden", "uni", "nope"):
            self.assertEqual(self.choose(plan=slug).status_code, 400, slug)
        for user in (self.uni["a"]["lecturer"], self.uni["a"]["admin"], self.root):
            self.as_(user)
            self.assertEqual(self.choose(plan="free").status_code, 400)
        self.client.credentials()
        self.assertEqual(self.get("billing/plans").status_code, 401)
