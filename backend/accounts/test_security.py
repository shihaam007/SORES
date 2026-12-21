from rest_framework_simplejwt.tokens import RefreshToken

from core.models import SystemSetting

from .models import AuditLog, LoginAttempt, User, UserSession
from .testing import API, PW, RBACBase


class LoginSecurityTests(RBACBase):
    def login(self, email, password):
        return self.client.post(API + "auth/login", {"email": email, "password": password}, format="json")

    def test_attempts_are_recorded(self):
        s = self.uni["a"]["student"]
        self.assertEqual(self.login(s.email, "wrong").status_code, 401)
        self.assertEqual(self.login("nobody@x.test", "wrong").status_code, 401)
        self.assertEqual(self.login(s.email.upper(), PW).status_code, 200)
        results = list(LoginAttempt.objects.order_by("created_at").values_list("email", "result"))
        self.assertEqual(results, [
            (s.email, "bad_credentials"), ("nobody@x.test", "bad_credentials"), (s.email, "success"),
        ])
        self.assertTrue(UserSession.objects.filter(user=s).exists())

    def test_lockout_after_repeated_failures_then_admin_unlock(self):
        s = self.uni["a"]["student"]
        for _ in range(5):
            self.assertEqual(self.login(s.email, "wrong").status_code, 401)
        # Xitaa password sax ah: xannibaad.
        res = self.login(s.email, PW)
        self.assertEqual(res.status_code, 429)
        self.assertTrue(AuditLog.objects.filter(action="security.account_locked", target_id=str(s.pk)).exists())

        self.as_(self.root)
        summary = self.get("admin/security/summary").data
        self.assertIn(s.email, summary["locked_accounts"])
        self.assertEqual(self.post("admin/security/unlock", {"email": s.email}).status_code, 200)
        self.client.credentials()
        self.assertEqual(self.login(s.email, PW).status_code, 200)

    def test_lockout_threshold_comes_from_system_settings(self):
        SystemSetting.objects.create(key="login_max_failures", value=3)
        s = self.uni["a"]["student"]
        for _ in range(3):
            self.login(s.email, "wrong")
        self.assertEqual(self.login(s.email, PW).status_code, 429)

    def test_inactive_account_gets_generic_error(self):
        s = self.uni["a"]["student"]
        s.set_status(User.Status.SUSPENDED, reason="x")
        res = self.login(s.email, PW)
        self.assertEqual(res.status_code, 401)
        self.assertEqual(LoginAttempt.objects.get().result, "inactive")


class SessionTests(RBACBase):
    def test_token_without_session_is_rejected(self):
        s = self.uni["a"]["student"]
        legacy = RefreshToken.for_user(s)  # token aan sid lahayn (sidii hore)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {legacy.access_token}")
        self.assertEqual(self.get("me").status_code, 401)
        res = self.client.post(API + "auth/refresh", {"refresh": str(legacy)}, format="json")
        self.assertEqual(res.status_code, 401)

    def test_logout_ends_the_session(self):
        t = self.as_(self.uni["a"]["student"])
        self.assertEqual(self.get("me").status_code, 200)
        self.assertEqual(self.post("auth/logout").status_code, 204)
        self.assertEqual(self.get("me").status_code, 401)
        self.client.credentials()
        self.assertEqual(self.client.post(API + "auth/refresh", {"refresh": t["refresh"]}, format="json").status_code, 401)

    def test_refresh_rotates_and_keeps_session(self):
        t = self.as_(self.uni["a"]["student"])
        res = self.client.post(API + "auth/refresh", {"refresh": t["refresh"]}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertNotEqual(res.data["refresh"], t["refresh"])
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        self.assertEqual(self.get("me").status_code, 200)
        self.assertEqual(UserSession.objects.count(), 1)

    def test_my_sessions_are_private_and_revocable(self):
        s, other = self.uni["a"]["student"], self.uni["b"]["student"]
        self.tokens(other)
        other_session = UserSession.objects.get(user=other)
        old = self.tokens(s)  # qalab kale
        self.as_(s)
        res = self.get("me/sessions")
        self.assertEqual(len(res.data), 2)
        self.assertEqual(sum(1 for x in res.data if x["current"]), 1)
        # Session qof kale: 404.
        self.assertEqual(self.delete(f"me/sessions/{other_session.pk}").status_code, 404)
        self.assertEqual(self.post("me/sessions/revoke-others").data["revoked"], 1)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {old['access']}")
        self.assertEqual(self.get("me").status_code, 401)

    def test_admin_revokes_session_and_suspension_ends_all_sessions(self):
        s = self.uni["a"]["student"]
        t = self.tokens(s)
        self.as_(self.root)
        sessions = self.get("admin/security/sessions", user=str(s.pk), active="true").data["results"]
        self.assertEqual(len(sessions), 1)
        self.assertEqual(self.post(f"admin/security/sessions/{sessions[0]['id']}/revoke", {"reason": "test"}).status_code, 200)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {t['access']}")
        self.assertEqual(self.get("me").status_code, 401)

        self.tokens(s)
        self.as_(self.root)
        self.assertEqual(self.post(f"admin/users/{s.pk}/suspend", {"reason": "spam"}).status_code, 200)
        self.assertEqual(UserSession.active().filter(user=s).count(), 0)

    def test_security_endpoints_are_super_admin_only(self):
        for user in (self.uni["a"]["admin"], self.uni["a"]["lecturer"], self.uni["a"]["student"]):
            self.as_(user)
            for path in ("admin/security/summary", "admin/security/login-attempts", "admin/security/sessions"):
                self.assertEqual(self.get(path).status_code, 403, (user.role, path))
            self.assertEqual(self.post("admin/security/unlock", {"email": "x@y.z"}).status_code, 403)

    def test_failed_attempts_listing(self):
        self.client.post(API + "auth/login", {"email": "ghost@x.test", "password": "nope"}, format="json")
        self.as_(self.root)
        res = self.get("admin/security/login-attempts", failed="true")
        self.assertEqual([r["email"] for r in res.data["results"]], ["ghost@x.test"])


class MaintenanceAndRegistrationTests(RBACBase):
    def test_maintenance_mode_blocks_everyone_but_super_admin(self):
        t = self.tokens(self.uni["a"]["student"])
        SystemSetting.objects.create(key="maintenance_mode", value=True)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {t['access']}")
        self.assertEqual(self.get("me").status_code, 503)
        self.client.credentials()
        res = self.client.post(API + "auth/login", {"email": "student.a@sores.test", "password": PW}, format="json")
        self.assertEqual(res.status_code, 503)
        self.as_(self.root)
        self.assertEqual(self.get("admin/overview").status_code, 200)
        self.client.credentials()
        self.assertTrue(self.get("public/settings").data["maintenance_mode"])

    def test_registration_roles_and_switch(self):
        data = {"email": "new@x.test", "full_name": "New Person", "password": PW}
        res = self.post("auth/register", {**data, "account_type": "researcher", "role": "super_admin"})
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["user"]["role"], "researcher")
        self.assertIn("research.own", res.data["user"]["permissions"])
        self.assertNotIn("platform.admin", res.data["user"]["permissions"])
        # Doorar maamul lama dooran karo.
        for role in ("inst_admin", "super_admin"):
            self.assertEqual(self.post("auth/register", {**data, "email": "n2@x.test", "account_type": role}).status_code, 400)
        # "lecturer" waa codsi keliya: awoodda kormeerka lama siinayo ilaa jaamacad / admin u xaqiijiyo.
        res = self.post("auth/register", {**data, "email": "n2@x.test", "account_type": "lecturer"})
        self.assertEqual((res.status_code, res.data["user"]["role"]), (201, "researcher"))
        self.assertNotIn("research.supervise", res.data["user"]["permissions"])
        # Industry: an independent account (researcher role) whose plans come from the Industry section.
        res = self.post("auth/register", {**data, "email": "n4@x.test", "account_type": "industry"})
        self.assertEqual((res.status_code, res.data["user"]["role"]), (201, "researcher"))
        self.assertEqual(User.objects.get(email="n4@x.test").signup_type, "industry")

        SystemSetting.objects.create(key="allow_registration", value=False)
        self.assertEqual(self.post("auth/register", {**data, "email": "n3@x.test"}).status_code, 403)


class MePermissionsTests(RBACBase):
    def test_me_reports_permissions_and_institution(self):
        self.as_(self.uni["a"]["admin"])
        me = self.get("me").data
        self.assertEqual(me["institution"]["name"], "Uni A")
        self.assertIn("institution.members", me["permissions"])
        self.assertNotIn("settings.manage", me["permissions"])
        self.as_(self.root)
        self.assertIn("settings.manage", self.get("me").data["permissions"])
