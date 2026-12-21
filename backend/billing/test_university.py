from datetime import timedelta
from decimal import Decimal

from django.utils import timezone

from accounts.models import AuditLog, User
from accounts.tests import AdminBase
from billing.models import Plan, Subscription, TrialRecord
from institutions.models import Institution
from notifications.models import Notification

REGISTER = "/api/v1/public/institutions/register"
ADMIN_PW = "Strong-Pass-2026"


def body(**kw):
    return {"name": "Hargeisa University", "domain": "hu.edu.so", "country": "Somalia", "city": "Hargeisa",
            "admin_full_name": "Hodan Admin", "admin_email": "hodan@hu.edu.so", "admin_password": ADMIN_PW,
            "plan": "university-pro", "billing_period": "month", "start_trial": True, **kw}


class UniversityBase(AdminBase):
    def setUp(self):
        super().setUp()
        self.anon = self.client_class()

    def register(self, **kw):
        return self.anon.post(REGISTER, body(**kw), format="json")

    def uni_client(self, email="hodan@hu.edu.so"):
        c = self.client_class()
        res = c.post("/api/v1/auth/login", {"email": email, "password": ADMIN_PW}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        c.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        return c

    def sub(self, name="Hargeisa University"):
        return Subscription.objects.exclude(status="cancelled").get(institution__name=name)


class PlansAndRegistrationTests(UniversityBase):
    def test_public_plans_monthly_yearly_trial_and_no_free_plan(self):
        Plan.objects.create(name="Legacy", slug="legacy", audience="institution", price=None)
        res = self.anon.get("/api/v1/public/institutions/plans")
        self.assertEqual(res.status_code, 200)
        self.assertEqual([p["slug"] for p in res.data["plans"]], ["university-pro"])
        p = res.data["plans"][0]
        self.assertEqual((p["monthly_price"], p["yearly_price"], p["yearly_saving_percent"]), ("150.00", "1500.00", 17))
        self.assertEqual((p["trial_enabled"], p["trial_days"], res.data["trial_days"]), (True, 3, 3))
        # Individual plans are untouched and separate
        self.assertNotIn("university-pro", [x["slug"] for x in self.client.get("/api/v1/billing/plans").data["plans"]])

    def test_trial_registration_creates_university_admin_and_exact_3_day_trial(self):
        before = timezone.now()
        res = self.register()
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual((res.data["status"], res.data["subscription"]["status"]), ("pending", "trial"))
        inst = Institution.objects.get(name="Hargeisa University")
        admin = User.objects.get(email="hodan@hu.edu.so")
        self.assertEqual(admin.role, "inst_admin")
        self.assertEqual(inst.contact_email, "hodan@hu.edu.so")
        sub = self.sub()
        self.assertEqual(sub.trial_ends_at - sub.current_period_start, timedelta(days=3))
        self.assertTrue(before + timedelta(days=3) <= sub.trial_ends_at <= timezone.now() + timedelta(days=3))
        self.assertIsNone(sub.user_id)
        # Works right away (no prior approval): the university area is open during the trial
        c = self.uni_client()
        me = c.get("/api/v1/me").data
        self.assertEqual(me["institution"]["role"], "admin")
        self.assertEqual((me["university"]["subscription_status"], me["university"]["entitled"]), ("trial", True))
        self.assertEqual(c.get("/api/v1/institution").status_code, 200)
        self.assertTrue(AuditLog.objects.filter(action="institution.registered", target_id=str(inst.id)).exists())
        self.assertTrue(Notification.objects.filter(recipient=self.admin, link="/admin/institutions").exists())

    def test_trial_cannot_be_reused_by_same_university(self):
        self.assertEqual(self.register().status_code, 201)
        # same domain, other name + email
        again = self.register(name="HU Campus Two", admin_email="other@hu.edu.so")
        self.assertEqual(again.status_code, 400)
        self.assertIn("start_trial", again.data)
        # same name (case / punctuation) with another domain
        again = self.register(name="hargeisa  university!", domain="hu2.edu.so", admin_email="x@hu2.edu.so")
        self.assertEqual(again.status_code, 400)
        # rejected university re-registering under the same name still has no trial
        inst = Institution.objects.get(name="Hargeisa University")
        self.client.post(f"/api/v1/admin/institutions/{inst.id}/reject", {"reason": "Duplicate"}, format="json")
        again = self.register(admin_email="new@gmail.com", domain="")
        self.assertEqual(again.status_code, 400)
        self.assertIn("start_trial", again.data)
        # ...but it can register by paying
        paid = self.register(admin_email="new@gmail.com", domain="", start_trial=False)
        self.assertEqual((paid.status_code, paid.data["subscription"]["status"]), (201, "pending_payment"))

    def test_public_email_domain_is_not_a_university_key(self):
        self.assertEqual(self.register(domain="", admin_email="a@gmail.com").status_code, 201)
        other = self.register(name="Another Uni", domain="", admin_email="b@gmail.com")
        self.assertEqual(other.status_code, 201, other.data)
        self.assertFalse(TrialRecord.objects.filter(kind="domain", value="gmail.com").exists())

    def test_validation(self):
        self.assertEqual(self.register(plan="free").status_code, 400)  # individual plan
        self.assertEqual(self.register(billing_period="week").status_code, 400)
        self.assertEqual(self.register(admin_password="short").status_code, 400)
        self.make("taken@hu.edu.so")
        self.assertIn("admin_email", self.register(admin_email="taken@hu.edu.so").data)
        no_ref = self.register(start_trial=False, provider="zaad", reference="")
        self.assertIn("reference", no_ref.data)
        Plan.objects.filter(slug="university-pro").update(trial_enabled=False)
        self.assertIn("start_trial", self.register().data)
        Plan.objects.filter(slug="university-pro").update(trial_enabled=True, yearly_price=None)
        self.assertIn("billing_period", self.register(billing_period="year").data)
        self.assertFalse(Institution.objects.exists())  # nothing half-created
        self.assertFalse(User.objects.filter(email="hodan@hu.edu.so").exists())


class PaymentVerificationTests(UniversityBase):
    def test_pay_at_registration_no_pro_until_verified_then_active(self):
        res = self.register(start_trial=False, billing_period="year", provider="waafi_evc", reference="EVC-123")
        self.assertEqual(res.data["subscription"]["status"], "pending_verification")
        sub = self.sub()
        pay = sub.payments.get()
        self.assertEqual((pay.status, pay.amount, pay.reference), ("pending", Decimal("1500.00"), "EVC-123"))
        c = self.uni_client()
        self.assertEqual(c.get("/api/v1/institution").status_code, 403)  # no Pro before verification
        self.assertFalse(c.get("/api/v1/me").data["university"]["entitled"])
        self.assertEqual(c.get("/api/v1/institution/billing").status_code, 200)  # billing still open

        listed = self.client.get("/api/v1/admin/subscriptions?status=pending_verification&owner_type=institution").data
        self.assertEqual(listed["count"], 1)
        self.assertEqual(listed["results"][0]["pending_payment"]["reference"], "EVC-123")
        self.assertEqual(listed["results"][0]["billing_period"], "year")
        res = self.client.post(f"/api/v1/admin/payments/{pay.id}/approve", format="json")
        self.assertEqual(res.status_code, 200, res.data)
        sub.refresh_from_db()
        self.assertEqual(sub.status, "active")
        self.assertEqual((sub.current_period_end - sub.current_period_start).days, 365)
        self.assertEqual(c.get("/api/v1/institution").status_code, 200)
        self.assertTrue(AuditLog.objects.filter(action="payment.approved", actor=self.admin).exists())
        self.assertTrue(Notification.objects.filter(recipient__email="hodan@hu.edu.so", title__contains="active").exists())
        self.assertEqual(self.client.post(f"/api/v1/admin/payments/{pay.id}/approve").status_code, 400)  # once

    def test_reject_payment_then_resubmit(self):
        self.register(start_trial=False, provider="zaad", reference="Z-1")
        pay = self.sub().payments.get()
        self.assertEqual(self.client.post(f"/api/v1/admin/payments/{pay.id}/reject", {}, format="json").status_code, 400)
        res = self.client.post(f"/api/v1/admin/payments/{pay.id}/reject", {"reason": "Reference not found"}, format="json")
        self.assertEqual(res.status_code, 200)
        sub = self.sub()
        self.assertEqual((sub.status, sub.status_reason), ("rejected", "Reference not found"))
        c = self.uni_client()
        data = c.get("/api/v1/institution/billing").data
        self.assertEqual(data["subscription"]["status"], "rejected")
        res = c.post("/api/v1/institution/billing", {"billing_period": "month", "provider": "zaad", "reference": "Z-2"},
                     format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["subscription"]["status"], "pending_verification")
        self.assertEqual(res.data["subscription"]["pending_payment"]["amount"], "150.00")
        dup = c.post("/api/v1/institution/billing", {"billing_period": "month", "provider": "zaad", "reference": "Z-3"},
                     format="json")
        self.assertEqual(dup.status_code, 400)

    def test_payment_during_trial_keeps_trial_until_verified(self):
        self.register()
        c = self.uni_client()
        res = c.post("/api/v1/institution/billing", {"billing_period": "year", "provider": "sahal", "reference": "S-9"},
                     format="json")
        self.assertEqual(res.data["subscription"]["status"], "trial")
        self.assertIsNotNone(res.data["subscription"]["pending_payment"])
        # Trial runs out before the admin checks: pending verification, no Pro
        Subscription.objects.filter(pk=self.sub().pk).update(trial_ends_at=timezone.now() - timedelta(minutes=1))
        self.assertEqual(c.get("/api/v1/institution/billing").data["subscription"]["status"], "pending_verification")
        self.assertEqual(c.get("/api/v1/institution").status_code, 403)

    def test_patch_status_paid_also_activates_university(self):
        self.register(start_trial=False, provider="cash", reference="BANK-7")
        pay = self.sub().payments.get()
        res = self.client.patch(f"/api/v1/admin/payments/{pay.id}/status", {"status": "paid"}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(self.sub().status, "active")


class ExpiryAndAdminTests(UniversityBase):
    def test_trial_expires_and_blocks_access_but_not_billing(self):
        self.register()
        Subscription.objects.filter(pk=self.sub().pk).update(trial_ends_at=timezone.now() - timedelta(seconds=1))
        c = self.uni_client()
        self.assertEqual(c.get("/api/v1/institution").status_code, 403)  # even before the sync runs
        data = c.get("/api/v1/institution/billing").data
        self.assertEqual(data["subscription"]["status"], "expired")
        self.assertTrue(AuditLog.objects.filter(action="subscription.trial_ended").exists())
        res = c.post("/api/v1/institution/billing", {"billing_period": "month", "provider": "zaad", "reference": "Z"},
                     format="json")
        self.assertEqual(res.data["subscription"]["status"], "pending_verification")

    def test_paid_period_expires(self):
        self.register(start_trial=False, provider="zaad", reference="Z")
        self.client.post(f"/api/v1/admin/payments/{self.sub().payments.get().id}/approve")
        Subscription.objects.filter(pk=self.sub().pk).update(current_period_end=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.client.get("/api/v1/admin/subscriptions?status=expired").data["count"], 1)

    def test_grant_and_end_trial(self):
        self.register(start_trial=False)
        sub = self.sub()
        base = f"/api/v1/admin/subscriptions/{sub.id}"
        res = self.client.post(f"{base}/grant-trial", {"reason": "Pilot"}, format="json")
        self.assertEqual((res.status_code, res.data["status"]), (200, "trial"))
        self.assertTrue(AuditLog.objects.filter(action="subscription.trial_granted", meta__reason="Pilot").exists())
        self.assertEqual(self.client.post(f"{base}/grant-trial").status_code, 400)  # already on trial
        res = self.client.post(f"{base}/end-trial", {}, format="json")
        self.assertEqual(res.data["status"], "expired")
        # individual subscriptions have no trial
        plan = Plan.objects.get(slug="university-pro")
        ind = Plan.objects.create(name="Pro", slug="pro", price=4)
        user_sub = Subscription.objects.create(plan=ind, user=self.make("s@x.com"), status="expired",
                                               started_at=timezone.now(), current_period_start=timezone.now())
        self.assertEqual(self.client.post(f"/api/v1/admin/subscriptions/{user_sub.id}/grant-trial").status_code, 400)
        self.assertTrue(plan.trial_enabled)

    def test_suspend_then_reactivate_restores_trial_not_paid(self):
        self.register()
        sub = self.sub()
        base = f"/api/v1/admin/subscriptions/{sub.id}"
        self.assertEqual(self.client.post(f"{base}/suspend", {"reason": "Abuse"}, format="json").data["status"], "suspended")
        self.assertEqual(self.client.post(f"{base}/activate", {}, format="json").data["status"], "trial")
        self.client.post(f"{base}/suspend", {"reason": "Abuse"}, format="json")
        Subscription.objects.filter(pk=sub.pk).update(trial_ends_at=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.client.post(f"{base}/activate", {}, format="json").status_code, 400)

    def test_university_suspend_activate_and_reject_keep_subscription_in_sync(self):
        self.register()
        inst = Institution.objects.get()
        c = self.uni_client()
        base = f"/api/v1/admin/institutions/{inst.id}"
        self.assertEqual(self.client.post(f"{base}/suspend", {}, format="json").status_code, 400)  # reason
        res = self.client.post(f"{base}/suspend", {"reason": "Fake university"}, format="json")
        self.assertEqual((res.data["status"], res.data["suspension_reason"]), ("suspended", "Fake university"))
        self.assertEqual(c.get("/api/v1/institution").status_code, 403)
        self.assertEqual(c.post("/api/v1/institution/billing", {"billing_period": "month", "provider": "zaad",
                                                                "reference": "Z"}, format="json").status_code, 403)
        res = self.client.post(f"{base}/activate", format="json")
        self.assertEqual(res.data["status"], "pending")  # never approved: back to review
        self.assertEqual(c.get("/api/v1/institution").status_code, 200)
        res = self.client.post(f"{base}/reject", {"reason": "Not a real university"}, format="json")
        self.assertEqual(res.data["subscription"]["status"], "rejected")
        self.assertEqual(c.get("/api/v1/institution").status_code, 403)
        self.assertEqual(c.get("/api/v1/institution/billing").data["institution"]["rejection_reason"],
                         "Not a real university")
        res = self.client.post(f"{base}/approve", {}, format="json")
        self.assertEqual((res.data["status"], res.data["subscription"]["status"]), ("approved", "pending_payment"))
        detail = self.client.get(base).data
        self.assertTrue(detail["trial_used"])
        for action in ("institution.suspended", "institution.activated", "institution.rejected", "institution.approved"):
            self.assertTrue(AuditLog.objects.filter(action=action, actor=self.admin).exists(), action)

    def test_university_plans_cannot_be_free(self):
        res = self.client.post("/api/v1/admin/plans", {"name": "Uni Free", "audience": "institution", "price": "0"},
                               format="json")
        self.assertEqual(res.status_code, 400)
        res = self.client.post("/api/v1/admin/plans", {"name": "Ind", "price": "3", "yearly_price": "30"}, format="json")
        self.assertIn("yearly_price", res.data)
        plan = Plan.objects.get(slug="university-pro")
        res = self.client.patch(f"/api/v1/admin/plans/{plan.id}", {"price": "120.00", "yearly_price": "1100.00"},
                                format="json")
        self.assertEqual((res.status_code, res.data["yearly_price"]), (200, "1100.00"))
        self.assertTrue(AuditLog.objects.filter(action="plan.updated", meta__name="University Pro").exists())

    def test_non_admins_cannot_use_university_billing(self):
        self.login_as(self.make("s@example.com"))
        self.assertEqual(self.client.get("/api/v1/institution/billing").status_code, 403)
        self.assertEqual(self.client.post("/api/v1/admin/payments/00000000-0000-0000-0000-000000000000/approve").status_code,
                         403)
