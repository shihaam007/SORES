"""First-time onboarding: server-side gate, plan rules from billing/catalog.py, and what gets saved."""

import shutil
import tempfile
from decimal import Decimal

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework.test import APIClient, APITestCase

from billing import catalog
from billing.models import Plan, Subscription
from billing.services import is_awaiting_payment
from billing.university import is_entitled

from .models import User

PW = "Strong-Pass-2026"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


class OnboardingBase(APITestCase):
    def setUp(self):
        self.media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.media, ignore_errors=True)
        override = override_settings(MEDIA_ROOT=__import__("pathlib").Path(self.media))
        override.enable()
        self.addCleanup(override.disable)

    def signup(self, email="new@sores.test"):
        # Sign-up itself now gives a ready Free account (see SignupGivesFreeAccountTests); /onboarding is
        # still there for older accounts that never finished it, made directly here.
        User.objects.create_user(email, PW, full_name="", role=User.Role.RESEARCHER, onboarding_completed=False)
        res = APIClient().post("/api/v1/auth/login", {"email": email, "password": PW}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        return User.objects.get(email=email)

    def complete(self, fmt="json", **body):
        data = {"full_name": "Amina Warsame", "account_type": "academic", "plan": "pro", "billing_period": "year", **body}
        return self.client.post("/api/v1/onboarding/complete", data, format=fmt)


class SignupGivesFreeAccountTests(APITestCase):
    def test_signup_goes_straight_to_a_free_personal_account(self):
        res = self.client.post("/api/v1/auth/register", {"email": "Free@Sores.test", "password": PW}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertTrue(res.data["user"]["onboarding_completed"])
        user = User.objects.get(email="free@sores.test")
        self.assertEqual((user.role, user.full_name), (User.Role.RESEARCHER, "free"))
        sub = Subscription.objects.get(user=user)
        self.assertEqual((sub.plan.slug, sub.status), (catalog.FREE_SLUG, Subscription.Status.ACTIVE))
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        self.assertEqual(self.client.get("/api/v1/billing/me").status_code, 200)
        # Upgrading later: a paid plan goes to checkout (pending payment), nothing opens before that.
        start = self.client.post("/api/v1/billing/checkout/start", {"plan": "pro", "billing_period": "year", "pricing": "standard"}, format="json")
        self.assertEqual(start.status_code, 201, start.data)
        self.assertEqual(start.data["next"], "/checkout")

    def test_a_given_name_is_kept(self):
        res = self.client.post("/api/v1/auth/register", {"email": "n@sores.test", "password": PW, "full_name": "Hodan Ali"}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(User.objects.get(email="n@sores.test").full_name, "Hodan Ali")


class GateTests(OnboardingBase):
    def test_new_accounts_must_finish_onboarding_first(self):
        self.signup()
        res = self.client.get("/api/v1/billing/me")
        self.assertEqual(res.status_code, 403)
        self.assertEqual(res.data["detail"].code, "onboarding_required")
        self.assertEqual(self.client.get("/api/v1/notifications").status_code, 403)
        # Open while setting up: the profile, public pricing, and signing out.
        me = self.client.get("/api/v1/me")
        self.assertEqual((me.status_code, me.data["onboarding_completed"]), (200, False))
        self.assertEqual(self.client.get("/api/v1/public/plans").status_code, 200)
        self.assertEqual(self.complete(plan="free").status_code, 200)
        self.assertEqual(self.client.get("/api/v1/billing/me").status_code, 200)

    def test_logout_works_before_onboarding(self):
        self.signup()
        self.assertEqual(self.client.post("/api/v1/auth/logout").status_code, 204)

    def test_existing_and_admin_made_accounts_are_not_interrupted(self):
        user = User.objects.create_user("old@sores.test", PW, full_name="Old", role="student")
        self.assertTrue(user.onboarding_completed)
        root = User.objects.create_superuser("root@sores.test", PW, full_name="Root")
        self.assertTrue(root.onboarding_completed)

    def test_logged_out_visitors_get_401(self):
        self.assertEqual(self.client.post("/api/v1/onboarding/complete", {}, format="json").status_code, 401)
        self.assertEqual(self.client.get("/api/v1/me").status_code, 401)


class PlanRuleTests(OnboardingBase):
    def test_full_name_is_required(self):
        self.signup()
        for name in ("", "   ", "A"):
            res = self.complete(full_name=name)
            self.assertEqual(res.status_code, 400, name)
            self.assertIn("full_name", res.data)
        self.assertFalse(User.objects.get(email="new@sores.test").onboarding_completed)

    def test_plus_is_academic_only(self):
        self.signup()
        res = self.complete(account_type="industry", plan="plus")
        self.assertEqual(res.status_code, 400)
        self.assertIn("plan", res.data)
        self.assertEqual(Subscription.objects.count(), 0)

    def test_unknown_values_are_refused(self):
        self.signup()
        for bad in ({"plan": "enterprise"}, {"account_type": "government"}, {"billing_period": "week"}):
            self.assertEqual(self.complete(**bad).status_code, 400, bad)

    def test_catalog_offers_the_right_plans_and_prices(self):
        self.assertEqual(catalog.plans_for("academic"), ["plus", "pro", "scale"])
        self.assertEqual(catalog.plans_for("industry"), ["pro", "scale"])
        self.assertEqual(catalog.fallback_plan("plus", "industry"), "pro")
        expected = {
            ("plus", "academic"): ("15", "10", "120"),
            ("pro", "academic"): ("45", "30", "360"),
            ("pro", "industry"): ("60", "40", "480"),
            ("scale", "academic"): ("100", "70", "840"),
            ("scale", "industry"): ("200", "150", "1800"),
        }
        public = self.client.get("/api/v1/public/plans").data["catalog"]
        self.assertEqual(public["default_plan"], "pro")
        for (key, kind), (monthly, annual, total) in expected.items():
            row = next(p for p in public["plans"][kind] if p["key"] == key)
            self.assertEqual((row["monthly"], row["annual_monthly"], row["annual_total"]), (monthly, annual, total))
            self.assertEqual(catalog.amount(key, kind, "month"), Decimal(monthly))
            self.assertEqual(catalog.amount(key, kind, "year"), Decimal(total))
        self.assertEqual([p["key"] for p in public["plans"]["industry"]], ["pro", "scale"])
        self.assertTrue(next(p for p in public["plans"]["academic"] if p["key"] == "scale")["per_user"])


class SavingTests(OnboardingBase):
    def test_skip_gives_an_active_free_plan(self):
        self.signup()
        res = self.complete(plan="free", account_type="industry")
        self.assertEqual(res.status_code, 200, res.data)
        user = User.objects.get(email="new@sores.test")
        self.assertEqual((user.full_name, user.account_type, user.onboarding_completed), ("Amina Warsame", "industry", True))
        self.assertEqual(user.signup_type, "industry")  # admin Clients page: Industry
        self.assertEqual(user.role, "researcher")  # role is not changed by account type or plan
        sub = Subscription.objects.get(user=user)
        self.assertEqual((sub.plan.slug, sub.status), ("free", "active"))
        self.assertTrue(is_entitled(sub))
        self.assertEqual(res.data["subscription"]["plan"]["slug"], "free")

    def test_paid_plan_is_pending_and_unlocks_nothing(self):
        self.signup()
        # A price sent by the browser is ignored: the catalog decides.
        res = self.complete(plan="scale", account_type="industry", billing_period="year", price="1")
        self.assertEqual(res.status_code, 200, res.data)
        sub = Subscription.objects.get(user__email="new@sores.test")
        self.assertEqual((sub.plan.slug, sub.status, sub.billing_period), ("scale-industry", "pending_payment", "year"))
        self.assertEqual((sub.plan.price, sub.plan.yearly_price), (Decimal("200"), Decimal("1800")))
        self.assertFalse(is_entitled(sub))
        self.assertTrue(is_awaiting_payment(sub))
        self.assertFalse(sub.payments.exists())  # no payment is taken or invented
        self.assertTrue(res.data["subscription"]["awaiting_payment"])
        user = User.objects.get(email="new@sores.test")
        self.assertEqual((user.role, user.is_staff, user.is_superuser), ("researcher", False, False))

    def test_onboarding_happens_once(self):
        self.signup()
        self.assertEqual(self.complete().status_code, 200)
        self.assertEqual(self.complete(plan="free").status_code, 400)
        self.assertEqual(Subscription.objects.filter(user__email="new@sores.test").count(), 1)

    def test_pending_plan_can_be_paid_later_on_the_plan_page(self):
        self.signup()
        self.complete(plan="pro", account_type="academic", billing_period="month")
        res = self.client.post("/api/v1/billing/me", {
            "plan": "pro-academic", "billing_period": "month",
            "provider": "waafi_evc", "reference": "TX-1",
        }, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        current = Subscription.objects.exclude(status="cancelled").get(user__email="new@sores.test")
        self.assertEqual(current.payments.get().amount, Decimal("45.00"))
        self.assertFalse(is_entitled(current))

    def test_profile_photo_is_saved_checked_and_served(self):
        self.signup()
        bad = SimpleUploadedFile("me.png", b"<html>not an image</html>", content_type="image/png")
        res = self.complete(fmt="multipart", plan="free", avatar=bad)
        self.assertEqual(res.status_code, 400)
        self.assertIn("avatar", res.data)
        good = SimpleUploadedFile("me.png", PNG, content_type="image/png")
        res = self.complete(fmt="multipart", plan="free", avatar=good)
        self.assertEqual(res.status_code, 200, res.data)
        url = res.data["avatar_url"]
        self.assertRegex(url, r"^public/avatars/[0-9a-f]{32}\.png$")
        photo = APIClient().get(f"/api/v1/{url}")
        self.assertEqual((photo.status_code, photo["Content-Type"]), (200, "image/png"))
        self.assertEqual(APIClient().get("/api/v1/public/avatars/" + "0" * 32 + ".png").status_code, 404)
        self.assertEqual(APIClient().get("/api/v1/public/avatars/..%2Fsecret.png").status_code, 404)

    def test_admin_sees_account_type_and_status(self):
        self.signup()
        self.complete(plan="pro", account_type="industry", billing_period="month")
        root = User.objects.create_superuser("root@sores.test", PW, full_name="Root")
        self.client.force_authenticate(root)
        row = next(u for u in self.client.get("/api/v1/admin/users").data["results"] if u["email"] == "new@sores.test")
        self.assertEqual((row["account_type"], row["onboarding_completed"]), ("industry", True))
        client = next(c for c in self.client.get("/api/v1/admin/clients").data["results"]
                      if c.get("email") == "new@sores.test")
        self.assertEqual(client["segment"], "industry")


class SyncTests(APITestCase):
    def test_sync_plans_matches_the_catalog_and_retires_old_plans(self):
        from django.core.management import call_command
        import io

        Plan.objects.create(name="Student Pro", slug="student-pro", price=4)
        call_command("sync_plans", stdout=io.StringIO())
        call_command("sync_plans", stdout=io.StringIO())
        self.assertFalse(Plan.objects.get(slug="student-pro").is_active)
        slugs = set(Plan.objects.filter(is_active=True).values_list("slug", flat=True))
        self.assertEqual(slugs, {"free", "plus-academic", "pro-academic", "pro-industry", "scale-academic", "scale-industry"} | (
            slugs & {"university-pro", "institution"}))
        self.assertEqual(Plan.objects.get(slug="pro-industry").yearly_price, Decimal("480"))
