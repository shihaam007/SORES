"""Institution Admin: kaliya jaamacaddiisa. Jaamacad kale -> 404; endpoints-ka Super Admin -> 403."""

from accounts.models import User
from accounts.testing import RBACBase


class InstitutionAdminScopeTests(RBACBase):
    def setUp(self):
        super().setUp()
        self.a, self.b = self.uni["a"], self.uni["b"]
        self.as_(self.a["admin"])

    def member_id(self, uni, who):
        return self.Membership.objects.get(user=uni[who], institution=uni["inst"]).pk

    def test_sees_only_own_university(self):
        res = self.get("institution")
        self.assertEqual(res.data["name"], "Uni A")
        emails = {m["user"]["email"] for m in self.get("institution/members").data["results"]}
        self.assertEqual(emails, {"admin.a@sores.test", "lecturer.a@sores.test", "student.a@sores.test"})

    def test_cannot_touch_other_university_members(self):
        other = self.member_id(self.b, "student")
        self.assertEqual(self.get(f"institution/members/{other}").status_code, 404)
        self.assertEqual(self.patch(f"institution/members/{other}", {"role": "lecturer"}).status_code, 404)
        self.assertEqual(self.delete(f"institution/members/{other}").status_code, 404)
        self.b["student"].refresh_from_db()
        self.assertEqual(self.b["student"].role, "student")

    def test_super_admin_endpoints_are_forbidden(self):
        for path in ("admin/users", "admin/institutions", "admin/overview", "admin/activities",
                     "admin/plans", "admin/settings", "admin/reports/usage", "admin/support/tickets"):
            self.assertEqual(self.get(path).status_code, 403, path)
        bid = self.b["inst"].pk
        self.assertEqual(self.get(f"admin/institutions/{bid}/members").status_code, 403)

    def test_profile_update_limited_to_contact_fields(self):
        res = self.patch("institution", {"contact_phone": "+252 61 000", "name": "Hacked", "verified": True})
        self.assertEqual(res.status_code, 200)
        inst = self.a["inst"]
        inst.refresh_from_db()
        self.assertEqual((inst.name, inst.verified, inst.contact_phone), ("Uni A", False, "+252 61 000"))

    def test_add_new_member_with_temporary_password(self):
        res = self.post("institution/members", {"email": "New@Uni.test", "full_name": "New Lecturer", "role": "lecturer"})
        self.assertEqual(res.status_code, 201, res.data)
        self.assertIn("temporary_password", res.data)
        user = User.objects.get(email="new@uni.test")
        self.assertEqual(user.role, "lecturer")
        self.assertTrue(user.check_password(res.data["temporary_password"]))

    def test_add_existing_user_rules(self):
        # Xubin jaamacad kale -> diid (adoon magaca jaamacadda muujin).
        res = self.post("institution/members", {"email": self.b["student"].email, "role": "student"})
        self.assertEqual(res.status_code, 400)
        self.assertNotIn("Uni B", str(res.data))
        # Admin / super admin lama dari karo.
        for u in (self.root, self.b["admin"]):
            self.assertEqual(self.post("institution/members", {"email": u.email, "role": "student"}).status_code, 400)
        # Cilmi-baare madax-bannaan -> arday jaamacadda.
        res = self.post("institution/members", {"email": self.researcher.email, "role": "student"})
        self.assertEqual(res.status_code, 201, res.data)
        self.assertNotIn("temporary_password", res.data)
        self.researcher.refresh_from_db()
        self.assertEqual(self.researcher.role, "student")

    def test_change_role_and_remove(self):
        mid = self.member_id(self.a, "student")
        self.assertEqual(self.patch(f"institution/members/{mid}", {"role": "lecturer"}).status_code, 200)
        self.a["student"].refresh_from_db()
        self.assertEqual(self.a["student"].role, "lecturer")
        self.assertEqual(self.patch(f"institution/members/{mid}", {"role": "admin"}).status_code, 400)
        self.assertEqual(self.delete(f"institution/members/{mid}").status_code, 204)
        self.a["student"].refresh_from_db()
        self.assertEqual(self.a["student"].role, "researcher")
        # Admin-ka laftiisa wax lagama beddeli karo.
        own = self.member_id(self.a, "admin")
        self.assertEqual(self.delete(f"institution/members/{own}").status_code, 400)

    def test_admin_without_active_membership_loses_access(self):
        self.Membership.objects.filter(user=self.a["admin"]).update(status="removed")
        self.assertEqual(self.get("institution").status_code, 403)
        self.assertEqual(self.get("institution/members").status_code, 403)
        self.assertEqual(self.get("institution/reports/usage").status_code, 403)

    def test_other_roles_cannot_use_institution_endpoints(self):
        for user in (self.root, self.a["lecturer"], self.a["student"], self.researcher):
            self.as_(user)
            self.assertEqual(self.get("institution").status_code, 403, user.role)
            self.assertEqual(self.get("institution/members").status_code, 403, user.role)

    def test_institution_report_is_scoped(self):
        from research.models import ResearchProject

        ResearchProject.objects.create(owner=self.a["student"], institution=self.a["inst"], title="A one")
        ResearchProject.objects.create(owner=self.b["student"], institution=self.b["inst"], title="B one")
        ResearchProject.objects.create(owner=self.b["student"], institution=self.b["inst"], title="B two")
        res = self.get("institution/reports/usage", institution=str(self.b["inst"].pk))  # param-ka waa la iska indho tiraa
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["research"]["total_projects"], 1)
        self.assertEqual(res.data["users"]["total"], 3)
