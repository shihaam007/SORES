"""Academic pricing needs a verified academic status; standard pricing does not. Admins decide, never the user."""

from django.test import override_settings

from accounts.testing import RBACBase
from research.models import ResearchProject

from . import entitlements
from .models import AcademicVerification, Payment, Subscription
from .test_checkout import NO_WAAFI

UNI = {"institutional_email": "amina@simad.edu.so", "institution_name": "SIMAD University"}


@override_settings(WAAFIPAY=NO_WAAFI)
class NoVerificationByDefaultTests(RBACBase):
    """ACADEMIC_VERIFICATION_REQUIRED off (the default): choosing a plan goes straight to checkout."""

    def test_academic_paid_plan_goes_straight_to_checkout_and_opens_when_paid(self):
        user = self.make("plain@sores.test", "researcher")
        self.as_(user)
        res = self.post("billing/checkout/start", {"plan": "pro", "billing_period": "month", "pricing": "academic"})
        self.assertEqual((res.status_code, res.data["next"]), (201, "/checkout"), res.data)
        self.assertFalse(self.get("billing/checkout").data["verification"]["required"])
        self.assertEqual(self.post("billing/checkout/pay", {"method": "bank"}).status_code, 200)
        self.as_(self.root)
        self.assertEqual(self.post(f"admin/payments/{Payment.objects.get().id}/approve").status_code, 200)
        self.assertEqual(Subscription.objects.exclude(status="cancelled").get(user=user).status, "active")
        self.assertFalse(AcademicVerification.objects.exists())


@override_settings(WAAFIPAY=NO_WAAFI, ACADEMIC_VERIFICATION_REQUIRED=True)
class AcademicVerificationTests(RBACBase):
    def setUp(self):
        super().setUp()
        self.user = self.make("new@sores.test", "researcher", onboarding_completed=False)
        self.as_(self.user)

    def onboard(self, plan, pricing=None, period="year"):
        body = {"full_name": "Amina Warsame", "plan": plan, "billing_period": period}
        if pricing:
            body["pricing"] = pricing
        res = self.post("onboarding/complete", body)
        self.assertEqual(res.status_code, 200, res.data)
        return res

    def sub(self):
        return Subscription.objects.exclude(status="cancelled").get(user=self.user)

    def admin(self, path, body=None):
        self.as_(self.root)
        res = self.post(path, body or {})
        self.as_(self.user)
        return res

    def test_free_needs_no_pricing_and_no_verification(self):
        self.onboard("free")
        self.user.refresh_from_db()
        self.assertEqual((self.sub().status, self.user.account_type), ("active", ""))
        self.assertEqual(entitlements.for_user(self.user).limits["max_projects"], 2)
        self.assertEqual(self.get("billing/checkout").status_code, 404)

    def test_academic_pricing_waits_for_payment_and_verification(self):
        self.onboard("plus", "academic")
        self.assertEqual(self.sub().plan.slug, "plus-academic")
        data = self.get("billing/checkout").data
        self.assertEqual((data["pricing"], data["verification"]["required"], data["verification"]["status"]),
                         ("academic", True, ""))
        # No verification request yet: paying is refused.
        res = self.post("billing/checkout/pay", {"method": "bank"})
        self.assertEqual((res.status_code, res.data["code"]), (400, "verification_required"))
        # A personal mailbox is not institutional.
        bad = self.post("billing/verification", {**UNI, "institutional_email": "amina@gmail.com"})
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(self.post("billing/verification", UNI).data["verification"]["status"], "pending")
        self.assertEqual(self.post("billing/checkout/pay", {"method": "bank", "reference": "B-1"}).data["status"],
                         "awaiting_confirmation")
        # The admin confirms the payment: still locked until the academic status is verified.
        pay = Payment.objects.get()
        self.assertEqual(self.admin(f"admin/payments/{pay.id}/approve").status_code, 200)
        self.assertEqual(self.sub().status, "pending_payment")
        self.assertEqual(entitlements.for_user(self.user).tier, "free")
        v = AcademicVerification.objects.get(user=self.user)
        self.assertEqual(self.admin(f"admin/verifications/{v.id}/verify").status_code, 200)
        self.assertEqual(self.sub().status, "active")
        self.assertEqual(entitlements.for_user(self.user).tier, "plus")

    def test_verified_first_then_payment_opens_the_plan(self):
        self.onboard("pro", "academic")
        self.post("billing/verification", UNI)
        v = AcademicVerification.objects.get(user=self.user)
        self.admin(f"admin/verifications/{v.id}/verify")
        self.assertEqual(self.sub().status, "pending_payment")  # verified, not paid
        self.post("billing/checkout/pay", {"method": "bank"})
        self.admin(f"admin/payments/{Payment.objects.get().id}/approve")
        self.assertEqual(self.sub().status, "active")

    def test_rejected_verification(self):
        self.onboard("pro", "academic")
        self.post("billing/verification", UNI)
        v = AcademicVerification.objects.get(user=self.user)
        self.assertEqual(self.admin(f"admin/verifications/{v.id}/reject").status_code, 400)  # reason needed
        self.admin(f"admin/verifications/{v.id}/reject", {"reason": "Not a staff or student address."})
        self.assertEqual(self.get("billing/checkout").data["verification"]["status"], "rejected")
        self.assertEqual(self.post("billing/checkout/pay", {"method": "bank"}).status_code, 400)
        # Options: send a new request, or switch to standard pricing (no verification).
        self.assertEqual(self.post("billing/verification", {**UNI, "institutional_email": "a@uniso.edu.so"})
                         .data["verification"]["status"], "pending")
        res = self.post("billing/checkout/start", {"plan": "pro", "billing_period": "year", "pricing": "standard"})
        self.assertEqual(res.data["next"], "/checkout")
        self.assertEqual(self.sub().plan.slug, "pro-industry")
        self.assertEqual(self.get("billing/checkout").data["total"], "480.00")  # 40 x 12

    def test_standard_pricing_needs_no_verification(self):
        self.onboard("pro", "standard")
        data = self.get("billing/checkout").data
        self.assertEqual((data["pricing"], data["verification"]["required"]), ("standard", False))
        self.post("billing/checkout/pay", {"method": "bank"})
        self.admin(f"admin/payments/{Payment.objects.get().id}/approve")
        self.assertEqual(self.sub().status, "active")

    def test_onboarding_sends_the_verification_in_the_same_step(self):
        res = self.post("onboarding/complete", {"full_name": "Amina", "plan": "pro", "pricing": "academic",
                                                "institutional_email": "amina@gmail.com", "institution_name": "SIMAD"})
        self.assertEqual(res.status_code, 400)
        self.assertIn("institutional_email", res.data)
        self.user.refresh_from_db()
        # Nothing was saved: still not onboarded, no subscription, no request.
        self.assertFalse(self.user.onboarding_completed)
        self.assertFalse(Subscription.objects.filter(user=self.user).exists())
        self.assertFalse(AcademicVerification.objects.exists())

        res = self.post("onboarding/complete", {"full_name": "Amina", "plan": "pro", "pricing": "academic", **UNI})
        self.assertEqual(res.status_code, 200, res.data)
        data = self.get("billing/checkout").data
        self.assertEqual((data["verification"]["required"], data["verification"]["status"]), (True, "pending"))

    def test_onboarding_ignores_verification_fields_without_academic_prices(self):
        res = self.post("onboarding/complete", {"full_name": "Amina", "plan": "pro", "pricing": "standard", **UNI})
        self.assertEqual(res.status_code, 200, res.data)
        self.assertFalse(AcademicVerification.objects.exists())

    def test_plus_is_academic_only(self):
        res = self.post("onboarding/complete", {"full_name": "Amina", "plan": "plus", "pricing": "standard"})
        self.assertEqual(res.status_code, 400)

    def test_next_step_after_choosing(self):
        self.onboard("free")
        res = self.post("billing/checkout/start", {"plan": "pro", "billing_period": "month", "pricing": "academic"})
        self.assertEqual(res.data["next"], "/checkout/verify")
        self.post("billing/verification", UNI)
        res = self.post("billing/checkout/start", {"plan": "scale", "billing_period": "year", "pricing": "academic"})
        self.assertEqual(res.data["next"], "/checkout")

    def test_people_cannot_verify_themselves_or_change_their_status(self):
        self.onboard("pro", "academic")
        self.post("billing/verification", UNI)
        v = AcademicVerification.objects.get(user=self.user)
        self.assertEqual(self.post(f"admin/verifications/{v.id}/verify").status_code, 403)
        self.assertEqual(self.get("admin/verifications").status_code, 403)
        self.post("billing/checkout/pay", {"method": "bank"})
        self.assertEqual(self.post(f"admin/payments/{Payment.objects.get().id}/approve").status_code, 403)
        self.assertEqual(self.patch("billing/me", {"status": "active"}).status_code, 405)
        self.assertEqual(self.sub().status, "pending_payment")

    def test_paid_and_waiting_for_verification_cannot_switch_plans(self):
        self.onboard("pro", "academic")
        self.post("billing/verification", UNI)
        self.post("billing/checkout/pay", {"method": "bank"})
        self.admin(f"admin/payments/{Payment.objects.get().id}/approve")
        res = self.post("billing/checkout/start", {"plan": "free", "billing_period": "month"})
        self.assertEqual(res.status_code, 400)

    def test_upgrading_keeps_research_and_raises_limits(self):
        self.onboard("free")
        for t in ("One study", "Two study"):
            self.assertEqual(self.post("research/projects", {"title": t}).status_code, 201)
        self.assertEqual(self.post("research/projects", {"title": "Three study"}).status_code, 403)
        self.post("billing/checkout/start", {"plan": "pro", "billing_period": "year", "pricing": "standard"})
        self.assertEqual(self.post("research/projects", {"title": "Three study"}).status_code, 403)  # unpaid
        self.post("billing/checkout/pay", {"method": "bank"})
        self.admin(f"admin/payments/{Payment.objects.get().id}/approve")
        self.assertEqual(self.post("research/projects", {"title": "Three study"}).status_code, 201)
        self.assertEqual(ResearchProject.objects.filter(owner=self.user).count(), 3)
