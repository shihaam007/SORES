"""Pricing page and yearly billing for individual plans (prices always come from the Super Admin)."""

from decimal import Decimal

from rest_framework.test import APIClient

from accounts.testing import RBACBase

from .models import Payment, Plan, Subscription


class PricingTests(RBACBase):
    def setUp(self):
        super().setUp()
        self.free = Plan.objects.create(name="Free", slug="free", price=0)
        self.pro = Plan.objects.create(name="Student Pro", slug="student-pro", price=4, yearly_price=Decimal("36.00"))
        self.res = Plan.objects.create(name="Researcher", slug="researcher", price=12)
        Plan.objects.create(name="Hidden", slug="hidden", price=9, is_active=False)
        Plan.objects.create(name="Enterprise", slug="enterprise", price=None, audience="institution")
        self.student = self.make("fresh@sores.test", "student")

    def test_public_plans_for_both_audiences(self):
        res = APIClient().get("/api/v1/public/plans")
        self.assertEqual(res.status_code, 200)
        ind = {p["slug"]: p for p in res.data["individual"]}
        self.assertEqual(list(ind), ["free", "student-pro", "researcher"])  # inactive hidden, by price
        self.assertTrue(ind["free"]["is_free"])
        self.assertEqual((ind["student-pro"]["monthly_price"], ind["student-pro"]["yearly_price"]), ("4.00", "36.00"))
        self.assertEqual(ind["student-pro"]["yearly_saving_percent"], 25)
        self.assertIsNone(ind["researcher"]["yearly_price"])  # monthly only until the admin sets one
        inst = {p["slug"]: p for p in res.data["institution"]}
        self.assertEqual(list(inst), ["university-pro", "enterprise"])  # custom price last
        self.assertTrue(inst["enterprise"]["custom"])
        self.assertTrue(inst["university-pro"]["trial_enabled"])
        self.assertEqual(res.data["trial_days"], 3)

    def test_logged_in_plans_include_yearly_prices(self):
        self.as_(self.student)
        plans = {p["slug"]: p for p in self.get("billing/plans").data["plans"]}
        self.assertEqual((plans["student-pro"]["price"], plans["student-pro"]["yearly_price"]), ("4.00", "36.00"))

    def test_choose_yearly_charges_the_yearly_price_and_runs_a_year(self):
        self.as_(self.student)
        res = self.post("billing/me", {"plan": "student-pro", "billing_period": "year", "provider": "zaad", "reference": "Z1"})
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["subscription"]["billing_period"], "year")
        pay = Payment.objects.get()
        self.assertEqual(pay.amount, Decimal("36.00"))
        self.as_(self.root)
        self.assertEqual(self.post(f"admin/payments/{pay.id}/approve").status_code, 200)
        sub = Subscription.objects.get(user=self.student)
        self.assertEqual(sub.status, "active")
        self.assertEqual((sub.current_period_end - sub.current_period_start).days, 365)

    def test_monthly_by_default_and_switching_period_while_waiting(self):
        self.as_(self.student)
        self.post("billing/me", {"plan": "student-pro", "provider": "zaad", "reference": "Z1"})
        self.assertEqual(Payment.objects.get().amount, Decimal("4.00"))
        res = self.post("billing/me", {"plan": "student-pro", "billing_period": "year", "provider": "zaad", "reference": "Z2"})
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(Payment.objects.get(status="pending").amount, Decimal("36.00"))

    def test_yearly_needs_a_yearly_price(self):
        self.as_(self.student)
        res = self.post("billing/me", {"plan": "researcher", "billing_period": "year", "provider": "zaad", "reference": "Z"})
        self.assertEqual(res.status_code, 400)
        self.assertIn("billing_period", res.data)

    def test_admin_sets_yearly_price_on_individual_plans_but_no_trial(self):
        self.as_(self.root)
        res = self.patch(f"admin/plans/{self.res.id}", {"yearly_price": "100.00"})
        self.assertEqual((res.status_code, res.data["yearly_price"]), (200, "100.00"))
        res = self.patch(f"admin/plans/{self.res.id}", {"trial_enabled": True})
        self.assertEqual(res.status_code, 400)
        self.assertEqual(self.patch(f"admin/plans/{self.res.id}", {"yearly_price": "0"}).status_code, 400)
