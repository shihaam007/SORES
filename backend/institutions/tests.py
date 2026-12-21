from accounts.models import AuditLog, User
from accounts.tests import PW, AdminBase
from billing.models import Plan
from institutions.models import Institution, Membership


def inst_plan(slug="institution", price=None):
    return Plan.objects.create(name=slug.title(), slug=slug, audience="institution", price=price, interval="year")


class InstitutionBase(AdminBase):
    def inst(self, name="SIMAD", status="approved", **kw):
        return Institution.objects.create(name=name, slug=Institution.unique_slug(name), status=status, **kw)

    def audit(self, action, **filters):
        return AuditLog.objects.filter(action=action, **filters).first()


class InstitutionAccessTests(InstitutionBase):
    def test_regular_user_403_and_anonymous_401(self):
        self.login_as(self.make("s@example.com"))
        self.assertEqual(self.client.get("/api/v1/admin/institutions").status_code, 403)
        self.assertEqual(self.client.post("/api/v1/admin/institutions", {"name": "X"}, format="json").status_code, 403)
        self.client.credentials()
        self.assertEqual(self.client.get("/api/v1/admin/institutions").status_code, 401)


class PublicRegistrationTests(InstitutionBase):
    """Faahfaahinta socodka cusub: billing/test_university.py."""

    BODY = {"name": "Jazeera University", "domain": "@Jazeera.edu.so", "admin_full_name": "Ali Admin",
            "admin_email": "ali@jazeera.edu.so", "admin_password": "Strong-Pass-2026", "message": "We want to join",
            "plan": "university-pro", "billing_period": "month", "start_trial": True}

    def test_request_creates_pending_and_is_logged(self):
        anon = self.client_class()
        res = anon.post("/api/v1/public/institutions/register", self.BODY, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["status"], "pending")
        inst = Institution.objects.get(name="Jazeera University")
        self.assertEqual(inst.domain, "jazeera.edu.so")
        self.assertEqual(self.audit("institution.registered").target_id, str(inst.id))
        self.assertEqual(self.client.get("/api/v1/admin/overview").data["totals"]["pending_approvals"], 1)
        self.assertEqual(self.client.get("/api/v1/admin/institutions?status=pending").data["count"], 1)

    def test_validation_and_duplicates(self):
        anon = self.client_class()
        bad = anon.post("/api/v1/public/institutions/register", {"name": "No Contact"}, format="json")
        self.assertEqual(bad.status_code, 400)
        anon.post("/api/v1/public/institutions/register", self.BODY, format="json")
        dup = anon.post("/api/v1/public/institutions/register",
                        {**self.BODY, "name": "jazeera university", "admin_email": "x@jazeera.edu.so"}, format="json")
        self.assertEqual(dup.status_code, 400)


class ApprovalTests(InstitutionBase):
    def test_approve_with_plan_then_cannot_approve_again(self):
        inst_plan()
        i = self.inst("Pending U", status="pending")
        res = self.client.post(f"/api/v1/admin/institutions/{i.id}/approve", {"plan": "institution"}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["status"], "approved")
        self.assertEqual(res.data["decided_by"]["full_name"], "Admin Boss")
        self.assertEqual(res.data["subscription"]["status"], "active")
        self.assertEqual(res.data["subscription"]["plan"]["slug"], "institution")
        self.assertIsNotNone(self.audit("institution.approved", target_id=str(i.id)))
        self.assertIsNotNone(self.audit("subscription.created"))
        again = self.client.post(f"/api/v1/admin/institutions/{i.id}/approve", {}, format="json")
        self.assertEqual(again.status_code, 400)

    def test_reject_needs_reason_only_pending_and_is_logged(self):
        i = self.inst("Bad U", status="pending")
        url = f"/api/v1/admin/institutions/{i.id}/reject"
        for body in ({}, {"reason": ""}, {"reason": "ab"}):
            self.assertEqual(self.client.post(url, body, format="json").status_code, 400)
        res = self.client.post(url, {"reason": "Not accredited"}, format="json")
        self.assertEqual((res.status_code, res.data["status"], res.data["rejection_reason"]), (200, "rejected", "Not accredited"))
        self.assertEqual(self.audit("institution.rejected").meta["reason"], "Not accredited")
        self.assertEqual(self.client.post(url, {"reason": "again please"}, format="json").status_code, 400)
        approved = self.inst("Ok U")
        self.assertEqual(self.client.post(f"/api/v1/admin/institutions/{approved.id}/reject", {"reason": "nope nope"}, format="json").status_code, 400)

    def test_rejected_can_later_be_approved(self):
        i = self.inst("Retry U", status="rejected")
        res = self.client.post(f"/api/v1/admin/institutions/{i.id}/approve", {}, format="json")
        self.assertEqual((res.status_code, res.data["status"], res.data["rejection_reason"]), (200, "approved", ""))


class CreateAndUpdateTests(InstitutionBase):
    def test_admin_adds_university_with_plan(self):
        inst_plan()
        res = self.client.post(
            "/api/v1/admin/institutions",
            {"name": "SIMAD University", "domain": "simad.edu.so", "contact_email": "info@simad.edu.so", "plan": "institution"},
            format="json",
        )
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual((res.data["status"], res.data["slug"]), ("approved", "simad-university"))
        self.assertEqual(res.data["subscription"]["status"], "active")
        self.assertEqual(self.audit("institution.created").meta["name"], "SIMAD University")
        dup = self.client.post("/api/v1/admin/institutions", {"name": "simad university"}, format="json")
        self.assertEqual(dup.status_code, 400)
        wrong = self.client.post("/api/v1/admin/institutions", {"name": "Other", "plan": "nope"}, format="json")
        self.assertEqual(wrong.status_code, 400)

    def test_patch_logs_changes(self):
        i = self.inst("Old Name")
        res = self.client.patch(f"/api/v1/admin/institutions/{i.id}", {"name": "New Name", "verified": True}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        log = self.audit("institution.updated")
        self.assertEqual(log.meta["changes"]["name"], ["Old Name", "New Name"])
        self.assertEqual(log.meta["changes"]["verified"], ["False", "True"])
        self.assertEqual(self.client.delete(f"/api/v1/admin/institutions/{i.id}").status_code, 405)


class UniversityAdminTests(InstitutionBase):
    def url(self, i):
        return f"/api/v1/admin/institutions/{i.id}/admins"

    def test_creates_new_account_with_temp_password(self):
        i = self.inst()
        res = self.client.post(self.url(i), {"email": "Dean@SIMAD.edu.so", "full_name": "Dean"}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["user"]["role"], "inst_admin")
        pw = res.data["temporary_password"]
        self.assertTrue(Membership.objects.filter(institution=i, user__email="dean@simad.edu.so", role="admin").exists())
        login = self.client_class().post("/api/v1/auth/login", {"email": "dean@simad.edu.so", "password": pw}, format="json")
        self.assertEqual(login.status_code, 200)
        self.assertNotIn("temporary_password", str(self.audit("institution.admin_created").meta))
        self.assertEqual(self.client.post(self.url(i), {"email": "new2@simad.edu.so"}, format="json").status_code, 400)

    def test_promotes_existing_user_and_logs_previous_role(self):
        i = self.inst()
        self.make("lec@example.com", "lecturer")
        res = self.client.post(self.url(i), {"email": "lec@example.com"}, format="json")
        self.assertEqual((res.status_code, res.data["user"]["role"]), (200, "inst_admin"))
        self.assertNotIn("temporary_password", res.data)
        self.assertEqual(self.audit("institution.admin_assigned").meta["previous_role"], "lecturer")

    def test_refusals(self):
        i, other = self.inst("A U"), self.inst("B U")
        self.assertEqual(self.client.post(self.url(i), {"email": "admin@example.com"}, format="json").status_code, 400)  # super admin
        self.client.post(self.url(other), {"email": "x@example.com", "full_name": "X"}, format="json")
        self.assertEqual(self.client.post(self.url(i), {"email": "x@example.com"}, format="json").status_code, 400)  # admin elsewhere
        pending = self.inst("P U", status="pending")
        self.assertEqual(self.client.post(self.url(pending), {"email": "y@example.com", "full_name": "Y"}, format="json").status_code, 400)
        sus = self.make("sus@example.com")
        sus.set_status("suspended", by=self.admin, reason="spam")
        self.assertEqual(self.client.post(self.url(i), {"email": "sus@example.com"}, format="json").status_code, 400)


class CountsAndMembersTests(InstitutionBase):
    def test_counts_filters_ordering_and_members(self):
        a, b = self.inst("Alpha U"), self.inst("Beta U")
        for n in range(3):
            Membership.objects.create(user=self.make(f"s{n}@example.com"), institution=a, role="student")
        Membership.objects.create(user=self.make("l0@example.com", "lecturer"), institution=a, role="lecturer")
        Membership.objects.create(user=self.make("l1@example.com", "lecturer"), institution=a, role="lecturer", status="removed")
        Membership.objects.create(user=self.make("s9@example.com"), institution=b, role="student")

        rows = {r["name"]: r for r in self.client.get("/api/v1/admin/institutions").data["results"]}
        self.assertEqual((rows["Alpha U"]["students_count"], rows["Alpha U"]["lecturers_count"]), (3, 1))  # removed ma tirsamo
        self.assertEqual((rows["Beta U"]["students_count"], rows["Beta U"]["lecturers_count"]), (1, 0))
        top = self.client.get("/api/v1/admin/institutions?ordering=-students_count").data["results"][0]
        self.assertEqual(top["name"], "Alpha U")
        self.assertEqual(self.client.get("/api/v1/admin/institutions?search=beta").data["count"], 1)

        members = self.client.get(f"/api/v1/admin/institutions/{a.id}/members?role=student")
        self.assertEqual(members.data["count"], 3)
        self.assertEqual(self.client.get(f"/api/v1/admin/institutions/{a.id}/members").data["count"], 4)
        detail = self.client.get(f"/api/v1/admin/institutions/{a.id}").data
        self.assertEqual(detail["students_count"], 3)


class InstitutionSubscriptionTests(InstitutionBase):
    def test_suspend_and_activate_subscription(self):
        inst_plan()
        i = self.inst()
        self.client.post("/api/v1/admin/subscriptions", {"owner_type": "institution", "owner_id": str(i.id),
                         "plan": str(Plan.objects.get(slug="institution").id)}, format="json")
        base = f"/api/v1/admin/institutions/{i.id}"
        self.assertEqual(self.client.post(f"{base}/suspend-subscription", {}, format="json").status_code, 400)  # sabab
        res = self.client.post(f"{base}/suspend-subscription", {"reason": "Unpaid invoice"}, format="json")
        self.assertEqual((res.status_code, res.data["subscription"]["status"]), (200, "suspended"))
        self.assertEqual(res.data["subscription"]["status_reason"], "Unpaid invoice")
        self.assertEqual(self.client.get("/api/v1/admin/institutions?subscription_status=suspended").data["count"], 1)
        self.assertEqual(self.client.get("/api/v1/admin/institutions?subscription_status=active").data["count"], 0)
        res = self.client.post(f"{base}/activate-subscription", {}, format="json")
        self.assertEqual(res.data["subscription"]["status"], "active")
        log = self.audit("subscription.suspended")
        self.assertEqual((log.meta["owner"], log.meta["reason"], log.actor_id), ("SIMAD", "Unpaid invoice", self.admin.id))

    def test_no_subscription_is_400(self):
        i = self.inst()
        res = self.client.post(f"/api/v1/admin/institutions/{i.id}/suspend-subscription", {"reason": "because"}, format="json")
        self.assertEqual(res.status_code, 400)
