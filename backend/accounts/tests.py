from rest_framework.test import APITestCase


class AuthFlowTests(APITestCase):
    def test_register_login_me(self):
        res = self.client.post(
            "/api/v1/auth/register",
            {"email": "Arday@Example.com", "full_name": "Arday Tijaabo", "password": "Sores-Pass-2026"},
            format="json",
        )
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["user"]["email"], "arday@example.com")
        self.assertEqual(res.data["user"]["role"], "researcher")

        res = self.client.post(
            "/api/v1/auth/login",
            {"email": "arday@example.com", "password": "Sores-Pass-2026"},
            format="json",
        )
        self.assertEqual(res.status_code, 200, res.data)
        access = res.data["access"]

        self.assertEqual(self.client.get("/api/v1/me").status_code, 401)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        res = self.client.get("/api/v1/me")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["full_name"], "Arday Tijaabo")

    def test_register_cannot_set_role(self):
        res = self.client.post(
            "/api/v1/auth/register",
            {"email": "x@example.com", "full_name": "X", "password": "Sores-Pass-2026", "role": "super_admin"},
            format="json",
        )
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data["user"]["role"], "researcher")

    def test_duplicate_email_rejected(self):
        data = {"email": "d@example.com", "full_name": "D", "password": "Sores-Pass-2026"}
        self.client.post("/api/v1/auth/register", data, format="json")
        res = self.client.post("/api/v1/auth/register", {**data, "email": "D@example.com"}, format="json")
        self.assertEqual(res.status_code, 400)


PW = "Sores-Pass-2026"


class AdminBase(APITestCase):
    def make(self, email, role="student", **extra):
        from .models import User

        if role == "super_admin":
            return User.objects.create_superuser(email, PW, full_name=extra.pop("full_name", email), **extra)
        return User.objects.create_user(email, PW, full_name=extra.pop("full_name", email), role=role, **extra)

    def login_as(self, user):
        res = self.client.post("/api/v1/auth/login", {"email": user.email, "password": PW}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")

    def setUp(self):
        self.admin = self.make("admin@example.com", "super_admin", full_name="Admin Boss")
        self.login_as(self.admin)


class AdminAccessTests(AdminBase):
    def test_regular_user_gets_403_everywhere(self):
        u = self.make("s@example.com")
        self.login_as(u)
        for url in ("overview", "stats", "activities", "users", f"users/{u.id}"):
            self.assertEqual(self.client.get(f"/api/v1/admin/{url}").status_code, 403, url)
        self.assertEqual(self.client.post(f"/api/v1/admin/users/{u.id}/suspend", {"reason": "abc"}).status_code, 403)

    def test_anonymous_gets_401(self):
        self.client.credentials()
        self.assertEqual(self.client.get("/api/v1/admin/overview").status_code, 401)


class AdminOverviewTests(AdminBase):
    def test_totals_pending_and_recent_activities(self):
        from institutions.models import Institution

        self.make("s1@example.com", "student")
        self.make("l1@example.com", "lecturer")
        gone = self.make("gone@example.com", "student")
        gone.set_status("deleted", by=self.admin, reason="spam")
        Institution.objects.create(name="SIMAD", slug="simad", status="approved")
        Institution.objects.create(name="Pending U", slug="pending-u", status="pending")
        Institution.objects.create(name="Pending 2", slug="pending-2", status="pending")
        self.client.post(
            "/api/v1/auth/register", {"email": "new@example.com", "full_name": "N", "password": PW}, format="json"
        )
        self.login_as(self.admin)

        res = self.client.get("/api/v1/admin/overview")
        self.assertEqual(res.status_code, 200)
        t = res.data["totals"]
        self.assertEqual(t["researchers"], 3)  # s1, l1, new  (deleted ma ku jiro)
        self.assertEqual(t["universities"], 1)
        self.assertEqual(t["pending_approvals"], 2)
        self.assertEqual(t["research_projects"], 0)
        self.assertEqual(t["forms"], 0)
        self.assertEqual(res.data["pending_approvals"]["institutions"], 2)
        self.assertEqual(len(res.data["signups_last_30_days"]), 30)
        actions = [a["action"] for a in res.data["recent_activities"]]
        self.assertIn("user.registered", actions)
        self.assertLessEqual(len(actions), 10)


class AdminUserListTests(AdminBase):
    def setUp(self):
        super().setUp()
        self.s1 = self.make("ali@example.com", "student", full_name="Ali Student")
        self.l1 = self.make("lec@example.com", "lecturer", full_name="Hodan Lecturer")
        self.s2 = self.make("sus@example.com", "student", full_name="Sus Pended")
        self.s2.set_status("suspended", by=self.admin, reason="spam")
        self.gone = self.make("gone@example.com", "student", full_name="Gone")
        self.gone.set_status("deleted", by=self.admin, reason="request")

    def emails(self, qs=""):
        res = self.client.get(f"/api/v1/admin/users{qs}")
        self.assertEqual(res.status_code, 200, res.data)
        return {u["email"] for u in res.data["results"]}

    def test_list_hides_deleted_and_is_paginated(self):
        res = self.client.get("/api/v1/admin/users")
        self.assertEqual(res.data["count"], 4)  # admin, ali, lec, sus
        self.assertNotIn("gone@example.com", self.emails())
        self.assertEqual(len(self.client.get("/api/v1/admin/users?page_size=2").data["results"]), 2)

    def test_filters(self):
        self.assertEqual(self.emails("?role=lecturer"), {"lec@example.com"})
        self.assertEqual(self.emails("?status=suspended"), {"sus@example.com"})
        self.assertEqual(self.emails("?status=deleted"), {"gone@example.com"})
        self.assertEqual(self.emails("?search=hodan"), {"lec@example.com"})
        self.assertEqual(self.emails("?search=ali@"), {"ali@example.com"})
        self.assertEqual(self.emails("?joined_after=2999-01-01"), set())
        self.assertIn("ali@example.com", self.emails("?joined_before=2999-01-01"))
        self.assertEqual(self.client.get("/api/v1/admin/users?role=bogus").status_code, 400)

    def test_ordering(self):
        res = self.client.get("/api/v1/admin/users?ordering=full_name")
        names = [u["full_name"] for u in res.data["results"]]
        self.assertEqual(names, sorted(names))


class AdminUserActionTests(AdminBase):
    def setUp(self):
        super().setUp()
        self.target = self.make("t@example.com", "student", full_name="Target")
        self.url = f"/api/v1/admin/users/{self.target.id}"

    def audit(self, action):
        from .models import AuditLog

        return AuditLog.objects.filter(action=action, target_id=str(self.target.id)).first()

    def test_deactivate_blocks_login_and_activate_restores(self):
        res = self.client.post(f"{self.url}/deactivate", {"reason": "left uni"}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["status"], "deactivated")
        self.assertFalse(res.data["is_active"])
        self.assertEqual(res.data["status_changed_by"]["email"], "admin@example.com")

        anon = self.client_class()
        bad = anon.post("/api/v1/auth/login", {"email": self.target.email, "password": PW}, format="json")
        self.assertEqual(bad.status_code, 401)

        res = self.client.post(f"{self.url}/activate", {}, format="json")
        self.assertEqual(res.data["status"], "active")
        ok = anon.post("/api/v1/auth/login", {"email": self.target.email, "password": PW}, format="json")
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(self.audit("user.deactivated").meta["reason"], "left uni")
        self.assertIsNotNone(self.audit("user.activated"))

    def test_existing_token_stops_working_after_suspend(self):
        self.login_as(self.target)
        self.assertEqual(self.client.get("/api/v1/me").status_code, 200)
        token = self.client._credentials["HTTP_AUTHORIZATION"]
        self.login_as(self.admin)
        self.client.post(f"{self.url}/suspend", {"reason": "abuse"}, format="json")
        self.client.credentials(HTTP_AUTHORIZATION=token)
        self.assertEqual(self.client.get("/api/v1/me").status_code, 401)

    def test_suspend_and_delete_require_reason(self):
        for verb, call in (
            ("suspend", lambda b: self.client.post(f"{self.url}/suspend", b, format="json")),
            ("delete", lambda b: self.client.delete(self.url, b, format="json")),
        ):
            for body in ({}, {"reason": ""}, {"reason": "  "}, {"reason": "ab"}):
                res = call(body)
                self.assertEqual(res.status_code, 400, (verb, body, res.data))
        self.target.refresh_from_db()
        self.assertEqual(self.target.status, "active")

    def test_suspend_then_delete_is_soft_and_audited(self):
        res = self.client.post(f"{self.url}/suspend", {"reason": "plagiarism"}, format="json")
        self.assertEqual((res.status_code, res.data["status"], res.data["status_reason"]), (200, "suspended", "plagiarism"))
        self.assertEqual(self.client.post(f"{self.url}/suspend", {"reason": "again"}, format="json").status_code, 400)

        res = self.client.delete(self.url, {"reason": "user request"}, format="json")
        self.assertEqual((res.status_code, res.data["status"]), (200, "deleted"))
        from .models import User

        self.assertTrue(User.objects.filter(pk=self.target.pk).exists())  # soft delete
        listed = {u["email"] for u in self.client.get("/api/v1/admin/users").data["results"]}
        self.assertNotIn("t@example.com", listed)
        self.assertEqual(self.audit("user.deleted").meta["reason"], "user request")
        self.assertEqual(self.audit("user.deleted").meta["from"], "suspended")

    def test_change_role(self):
        res = self.client.patch(f"{self.url}/role", {"role": "lecturer", "reason": "promoted"}, format="json")
        self.assertEqual((res.status_code, res.data["role"]), (200, "lecturer"))
        self.assertEqual(self.client.patch(f"{self.url}/role", {"role": "lecturer"}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(f"{self.url}/role", {"role": "nope"}, format="json").status_code, 400)
        log = self.audit("user.role_changed")
        self.assertEqual((log.meta["from"], log.meta["to"]), ("student", "lecturer"))

        res = self.client.patch(f"{self.url}/role", {"role": "super_admin", "current_password": PW}, format="json")
        self.target.refresh_from_db()
        self.assertTrue(self.target.is_staff and self.target.is_superuser)
        self.client.patch(f"{self.url}/role", {"role": "student"}, format="json")
        self.target.refresh_from_db()
        self.assertFalse(self.target.is_staff or self.target.is_superuser)

    def test_cannot_act_on_yourself(self):
        me = f"/api/v1/admin/users/{self.admin.id}"
        for res in (
            self.client.post(f"{me}/deactivate", {}, format="json"),
            self.client.post(f"{me}/suspend", {"reason": "oops"}, format="json"),
            self.client.patch(f"{me}/role", {"role": "student"}, format="json"),
            self.client.delete(me, {"reason": "oops"}, format="json"),
        ):
            self.assertEqual(res.status_code, 400, res.data)
        self.admin.refresh_from_db()
        self.assertEqual((self.admin.status, self.admin.role), ("active", "super_admin"))

    def test_deleted_user_can_be_restored_and_unknown_id_404(self):
        self.client.delete(self.url, {"reason": "mistake"}, format="json")
        res = self.client.post(f"{self.url}/activate", {}, format="json")
        self.assertEqual(res.data["status"], "active")
        import uuid

        self.assertEqual(self.client.get(f"/api/v1/admin/users/{uuid.uuid4()}").status_code, 404)


class ActivityLogTests(AdminBase):
    def test_records_who_did_what_and_when_with_filters(self):
        target = self.make("t@example.com", full_name="Target")
        url = f"/api/v1/admin/users/{target.id}"
        self.client.patch(f"{url}/role", {"role": "lecturer", "reason": "promotion"}, format="json", REMOTE_ADDR="10.1.2.3")
        self.client.delete(url, {"reason": "duplicate account"}, format="json")

        res = self.client.get("/api/v1/admin/activities")
        self.assertEqual(res.status_code, 200)
        self.assertIn("count", res.data)
        deleted = self.client.get("/api/v1/admin/activities?action=user.deleted").data["results"][0]
        self.assertEqual(deleted["actor"]["email"], "admin@example.com")  # yaa
        self.assertEqual(deleted["target_id"], str(target.id))           # kee
        self.assertEqual(deleted["meta"]["reason"], "duplicate account")
        self.assertIsNotNone(deleted["created_at"])                       # goorma
        role = self.client.get("/api/v1/admin/activities?action=user.role_changed").data["results"][0]
        self.assertEqual((role["meta"]["from"], role["meta"]["to"], role["ip_address"]), ("student", "lecturer", "10.1.2.3"))

        get = lambda qs: self.client.get(f"/api/v1/admin/activities{qs}").data["count"]
        self.assertEqual(get("?action_prefix=user."), 2)
        self.assertEqual(get(f"?actor={self.admin.id}"), 2)
        self.assertEqual(get(f"?target_id={target.id}"), 2)
        self.assertEqual(get("?search=admin@example"), 2)
        self.assertEqual(get("?created_after=2999-01-01"), 0)
        self.assertEqual(get("?created_before=2999-01-01"), 2)

    def test_bad_forwarded_ip_is_ignored(self):
        t = self.make("t2@example.com")
        res = self.client.post(f"/api/v1/admin/users/{t.id}/deactivate", {}, format="json", HTTP_X_FORWARDED_FOR="not-an-ip")
        self.assertEqual(res.status_code, 200)
        from .models import AuditLog

        self.assertEqual(AuditLog.objects.get(action="user.deactivated").ip_address, "127.0.0.1")

    def test_regular_user_403(self):
        self.login_as(self.make("s@example.com"))
        self.assertEqual(self.client.get("/api/v1/admin/activities").status_code, 403)


class AdminProfileEditTests(AdminBase):
    def setUp(self):
        super().setUp()
        self.target = self.make("client@example.com", "researcher", full_name="Old Name", signup_type="researcher")
        self.url = f"/api/v1/admin/users/{self.target.id}/profile"

    def test_edit_contact_details_and_type(self):
        from .models import AuditLog

        res = self.client.patch(
            self.url,
            {"full_name": "New Name", "email": "NEW@Example.com", "phone": "+252 61 000", "signup_type": "industry"},
            format="json",
        )
        self.assertEqual(res.status_code, 200, res.data)
        self.target.refresh_from_db()
        self.assertEqual(
            (self.target.full_name, self.target.email, self.target.phone, self.target.signup_type),
            ("New Name", "new@example.com", "+252 61 000", "industry"),
        )
        log = AuditLog.objects.get(action="user.updated", target_id=str(self.target.id))
        self.assertEqual(log.meta["changes"]["full_name"], {"from": "Old Name", "to": "New Name"})

    def test_email_must_be_unique(self):
        self.make("taken@example.com")
        res = self.client.patch(self.url, {"email": "Taken@example.com"}, format="json")
        self.assertEqual(res.status_code, 400)
        self.assertIn("email", res.data)

    def test_no_change_writes_no_log(self):
        from .models import AuditLog

        self.assertEqual(self.client.patch(self.url, {"full_name": "Old Name"}, format="json").status_code, 200)
        self.assertFalse(AuditLog.objects.filter(action="user.updated").exists())

    def test_deleted_account_cannot_be_edited(self):
        self.client.delete(f"/api/v1/admin/users/{self.target.id}", {"reason": "spam account"}, format="json")
        self.assertEqual(self.client.patch(self.url, {"full_name": "X Y"}, format="json").status_code, 400)

    def test_only_super_admin(self):
        self.login_as(self.make("s@example.com", "student"))
        self.assertEqual(self.client.patch(self.url, {"full_name": "X Y"}, format="json").status_code, 403)
