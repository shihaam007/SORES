"""
Sign-up by sector and account type: university / student / lecturer (academic), organization / researcher
(industry). Students and lecturers join their university by proving a university email, then the university
admin approves; institutions are reviewed by SORES before their plan opens.
"""

import re

from django.core import mail

from accounts.models import EmailVerification, User
from accounts.rbac import P, can, managed_institution_id
from billing import entitlements, verification
from billing.models import Payment, Subscription
from billing.test_checkout import NO_WAAFI
from billing.test_entitlements import give_plan
from django.test import override_settings

from accounts.testing import RBACBase

from .models import Department, Institution, Membership


def last_code():
    return re.search(r"Your code: (\d{6})", mail.outbox[-1].body).group(1)


@override_settings(WAAFIPAY=NO_WAAFI)
class AccountKindTests(RBACBase):
    def setUp(self):
        super().setUp()
        self.A = self.uni["a"]["inst"]
        self.A.domain = "unia.edu.so"
        self.A.save()
        self.uni["b"]["inst"].domain = "unib.edu.so"
        self.uni["b"]["inst"].save()

    def newcomer(self, email="new@example.com"):
        u = self.make(email, "student", onboarding_completed=False)
        self.as_(u)
        return u

    def onboard(self, kind, **extra):
        body = {"full_name": "Amina Warsame", "account_kind": kind, "billing_period": "year", **extra}
        return self.post("onboarding/complete", body)

    def join(self, user, email):
        self.as_(user)
        res = self.post("affiliation/code", {"email": email})
        self.assertEqual(res.status_code, 200, res.data)
        res = self.post("affiliation/confirm", {"email": email, "code": last_code()})
        self.assertEqual(res.status_code, 201, res.data)
        return res.data["affiliation"]

    # ---------------------------------------------------------------- students and lecturers
    def test_student_starts_free_and_joins_after_email_and_approval(self):
        u = self.newcomer()
        res = self.onboard("student")
        self.assertEqual(res.status_code, 200, res.data)
        u.refresh_from_db()
        self.assertEqual((u.role, u.signup_type, u.account_type), ("student", "student", "academic"))
        self.assertEqual(entitlements.for_user(u).tier, "free")

        self.assertEqual(self.post("affiliation/code", {"email": "amina@gmail.com"}).status_code, 400)
        self.assertEqual(self.post("affiliation/code", {"email": "amina@nowhere.edu"}).status_code, 400)
        self.assertEqual(self.post("affiliation/code", {"email": "amina@unia.edu.so"}).status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        self.assertNotIn(last_code(), EmailVerification.objects.get().code_hash)  # only a hash is stored
        self.assertEqual(self.post("affiliation/confirm", {"email": "amina@unia.edu.so", "code": "000000"}).status_code, 400)
        res = self.post("affiliation/confirm", {"email": "amina@unia.edu.so", "code": last_code()})
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual((res.data["affiliation"]["status"], res.data["affiliation"]["role"]), ("pending", "student"))
        # Not a member until the university says so.
        self.assertIsNone(self.get("me").data["institution"])
        self.assertEqual(self.get("me").data["affiliation"]["institution"]["name"], "Uni A")

        self.as_(self.uni["a"]["admin"])
        pending = self.get("institution/members", status="pending").data["results"]
        self.assertEqual([m["user"]["email"] for m in pending], ["new@example.com"])
        res = self.post(f"institution/members/{pending[0]['id']}/approve")
        self.assertEqual((res.status_code, res.data["status"]), (200, "active"))

        self.as_(u)
        self.assertEqual(self.get("me").data["institution"]["name"], "Uni A")
        self.assertEqual(entitlements.for_user(u).tier, "free")  # still their own plan
        self.assertEqual(verification.status_of(u), "verified")  # academic prices without a second check
        give_plan(u, "pro")
        self.assertEqual(entitlements.for_user(u).tier, "pro")
        self.assertTrue(Membership.objects.filter(user=u, status="active").exists())  # upgrading keeps the link

    def test_wrong_codes_run_out(self):
        u = self.newcomer()
        self.onboard("student")
        self.post("affiliation/code", {"email": "amina@unia.edu.so"})
        for _ in range(5):
            self.assertEqual(self.post("affiliation/confirm", {"email": "amina@unia.edu.so", "code": "111111"}).status_code, 400)
        res = self.post("affiliation/confirm", {"email": "amina@unia.edu.so", "code": last_code()})
        self.assertEqual(res.status_code, 400)
        self.assertFalse(Membership.objects.filter(user=u).exists())

    def test_lecturer_role_only_after_the_university_approves(self):
        u = self.newcomer("teacher@example.com")
        self.onboard("lecturer")
        u.refresh_from_db()
        self.assertEqual((u.role, u.signup_type), ("researcher", "lecturer"))
        aff = self.join(u, "teacher@unia.edu.so")
        self.assertEqual(aff["role"], "lecturer")
        u.refresh_from_db()
        self.assertFalse(can(u, P.RESEARCH_SUPERVISE))  # email alone grants nothing

        self.as_(self.uni["a"]["admin"])
        self.post(f"institution/members/{aff['id']}/approve")
        u.refresh_from_db()
        self.assertEqual(u.role, "lecturer")
        self.assertTrue(can(u, P.RESEARCH_SUPERVISE))

    def test_rejection_needs_a_reason_and_the_person_can_ask_again(self):
        u = self.newcomer()
        self.onboard("student")
        aff = self.join(u, "amina@unia.edu.so")
        self.as_(self.uni["a"]["admin"])
        self.assertEqual(self.post(f"institution/members/{aff['id']}/reject").status_code, 400)
        res = self.post(f"institution/members/{aff['id']}/reject", {"reason": "Not one of our students."})
        self.assertEqual(res.data["status"], "rejected")
        self.as_(u)
        self.assertEqual(self.get("affiliation").data["affiliation"]["note"], "Not one of our students.")
        self.assertEqual(self.join(u, "amina@unia.edu.so")["status"], "pending")

    def test_admins_only_see_their_own_requests(self):
        u = self.newcomer()
        self.onboard("student")
        aff = self.join(u, "amina@unib.edu.so")
        self.as_(self.uni["a"]["admin"])
        self.assertEqual(self.get("institution/members", status="pending").data["results"], [])
        self.assertEqual(self.post(f"institution/members/{aff['id']}/approve").status_code, 404)
        self.as_(u)
        self.assertEqual(self.post(f"institution/members/{aff['id']}/approve").status_code, 403)

    def test_one_institution_at_a_time(self):
        u = self.newcomer()
        self.onboard("student")
        self.join(u, "amina@unia.edu.so")
        self.assertEqual(self.post("affiliation/code", {"email": "amina@unib.edu.so"}).status_code, 400)
        self.assertEqual(self.post("affiliation/withdraw").status_code, 200)
        self.assertEqual(self.post("affiliation/code", {"email": "amina@unib.edu.so"}).status_code, 200)

    # ---------------------------------------------------------------- institutions
    def test_university_signs_up_is_reviewed_then_free_opens(self):
        u = self.newcomer("rector@simad.edu.so")
        res = self.onboard("university", institution_plan="university-free",
                           institution={"name": "SIMAD University", "domain": "simad.edu.so", "country": "Somalia"})
        self.assertEqual(res.status_code, 200, res.data)
        u.refresh_from_db()
        inst = Institution.objects.get(name="SIMAD University")
        self.assertEqual((u.role, u.signup_type, inst.kind, inst.status), ("inst_admin", "university", "university", "pending"))
        self.assertIsNone(managed_institution_id(u))  # nothing until SORES approves
        self.assertFalse(self.get("me").data["university"]["entitled"])
        self.assertEqual(self.post("institution/billing", {"billing_period": "month", "provider": "cash", "reference": "x"}).status_code, 403)

        self.as_(self.root)
        self.assertEqual(self.post(f"admin/institutions/{inst.id}/approve").status_code, 200)
        self.as_(u)
        self.assertEqual(Subscription.objects.get(institution=inst).status, "active")
        self.assertEqual(managed_institution_id(u), inst.id)
        self.assertEqual(entitlements.for_user(u).tier, "university")
        self.assertEqual(self.get("institution").data["member_limit"], 10)

    def test_paid_university_pays_after_approval(self):
        u = self.newcomer("rector@simad.edu.so")
        self.onboard("university", institution_plan="university-pro",
                     institution={"name": "SIMAD University", "domain": "simad.edu.so"})
        inst = Institution.objects.get(name="SIMAD University")
        self.as_(self.root)
        self.post(f"admin/institutions/{inst.id}/approve")
        sub = Subscription.objects.get(institution=inst)
        self.assertEqual(sub.status, "pending_payment")
        self.as_(u)
        u.refresh_from_db()
        self.assertEqual(u.role, "inst_admin")
        self.assertIsNone(managed_institution_id(u))  # approved, but the paid plan waits for its payment
        res = self.post("institution/billing", {"billing_period": "year", "provider": "cash", "reference": "TX-1"})
        self.assertEqual(res.status_code, 201, res.data)
        self.as_(self.root)
        res = self.post(f"admin/payments/{Payment.objects.get(subscription=sub).id}/approve")
        self.assertEqual(res.status_code, 200, res.data)
        sub.refresh_from_db()
        self.assertEqual(sub.status, "active", sub.status_reason)
        self.assertEqual(managed_institution_id(u), inst.id)

    def test_free_institution_upgrades_only_when_the_payment_is_confirmed(self):
        u = self.newcomer("ceo@acme.so")
        self.onboard("organization", institution_plan="organization-free", institution={"name": "Acme Research"})
        inst = Institution.objects.get(name="Acme Research")
        self.as_(self.root)
        self.post(f"admin/institutions/{inst.id}/approve")
        sub = Subscription.objects.get(institution=inst)
        self.assertEqual((sub.status, sub.plan.slug), ("active", "organization-free"))
        self.as_(u)
        body = {"billing_period": "month", "provider": "cash", "reference": "TX-9"}
        # The plan to move to is needed, and only plans of its own kind.
        self.assertEqual(self.post("institution/billing", body).status_code, 400)
        self.assertEqual(self.post("institution/billing", {**body, "plan": "university-pro"}).status_code, 400)
        res = self.post("institution/billing", {**body, "plan": "organization-pro"})
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual([p["slug"] for p in res.data["plans"]], ["organization-pro"])
        sub.refresh_from_db()
        payment = Payment.objects.get(subscription=sub)
        # Still Free (and still open) until SORES confirms the payment.
        self.assertEqual((sub.status, sub.plan.slug, str(payment.amount)), ("active", "organization-free", "300.00"))
        self.as_(self.root)
        self.assertEqual(self.post(f"admin/payments/{payment.id}/approve").status_code, 200)
        sub.refresh_from_db()
        self.assertEqual((sub.status, sub.plan.slug), ("active", "organization-pro"))
        self.assertIsNotNone(sub.current_period_end)

    def test_university_needs_its_domain_once(self):
        self.newcomer("rector@simad.edu.so")
        self.assertEqual(self.onboard("university", institution_plan="university-free",
                                      institution={"name": "SIMAD"}).status_code, 400)
        self.assertEqual(self.onboard("university", institution_plan="university-free",
                                      institution={"name": "Copy", "domain": "unia.edu.so"}).status_code, 400)
        # An organization plan for a university is refused.
        self.assertEqual(self.onboard("university", institution_plan="organization-free",
                                      institution={"name": "SIMAD", "domain": "simad.edu.so"}).status_code, 400)

    def test_organization_and_its_members(self):
        u = self.newcomer("ceo@acme.so")
        res = self.onboard("organization", institution_plan="organization-free", institution={"name": "Acme Research"})
        self.assertEqual(res.status_code, 200, res.data)
        inst = Institution.objects.get(name="Acme Research")
        self.assertEqual((inst.kind, User.objects.get(pk=u.pk).signup_type), ("organization", "organization"))
        self.as_(self.root)
        self.post(f"admin/institutions/{inst.id}/approve")
        self.as_(u)
        self.assertEqual(self.post("institution/members", {"email": "x@acme.so", "full_name": "X", "role": "student"}).status_code, 400)
        res = self.post("institution/members", {"email": "x@acme.so", "full_name": "X", "role": "member"})
        self.assertEqual(res.status_code, 201, res.data)
        self.assertIn("temporary_password", res.data)
        self.assertEqual(User.objects.get(email="x@acme.so").role, "researcher")
        # Students cannot ask to join an organization by email.
        s = self.newcomer("s@acme.so")
        self.onboard("student")
        self.assertEqual(self.post("affiliation/code", {"email": "s@acme.so"}).status_code, 400)

    def test_free_plan_member_limit(self):
        u = self.newcomer("ceo@acme.so")
        self.onboard("organization", institution_plan="organization-free", institution={"name": "Acme"})
        inst = Institution.objects.get(name="Acme")
        self.as_(self.root)
        self.post(f"admin/institutions/{inst.id}/approve")
        self.as_(u)
        for i in range(10):
            self.assertEqual(self.post("institution/members", {"email": f"m{i}@acme.so", "full_name": "M", "role": "member"}).status_code, 201)
        res = self.post("institution/members", {"email": "m10@acme.so", "full_name": "M", "role": "member"})
        self.assertEqual(res.status_code, 400)

    def test_researcher_gets_industry_prices(self):
        u = self.newcomer("indie2@example.com")
        res = self.onboard("researcher", plan="pro")
        self.assertEqual(res.status_code, 200, res.data)
        sub = Subscription.objects.get(user=u)
        self.assertEqual((sub.plan.slug, sub.status), ("pro-industry", "pending_payment"))

    # ---------------------------------------------------------------- departments
    def test_departments_and_assignment(self):
        self.as_(self.uni["a"]["admin"])
        res = self.post("institution/departments", {"name": "Public Health"})
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(self.post("institution/departments", {"name": "public health"}).status_code, 400)
        dept = res.data["id"]
        m = Membership.objects.get(user=self.uni["a"]["student"])
        res = self.patch(f"institution/members/{m.id}", {"department": dept})
        self.assertEqual(res.data["department"]["name"], "Public Health")
        self.as_(self.uni["b"]["admin"])
        self.assertEqual(self.get("institution/departments").data, [])
        self.assertEqual(self.patch(f"institution/members/{m.id}", {"department": dept}).status_code, 404)
        self.assertEqual(Department.objects.count(), 1)
