"""PATCH /me: profile details, self-service role switch, email change with password."""

from .models import AuditLog
from .testing import PW, RBACBase


class ProfileTests(RBACBase):
    def test_update_profile_details(self):
        student = self.uni["a"]["student"]
        self.as_(student)
        res = self.patch("me", {
            "full_name": "  Hodan   Ali ", "phone": "+252 61 234 5678", "organization": " SIMAD University ",
            "research_interests": "Public health", "bio": "MSc student.", "locale": "so",
        })
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["full_name"], "Hodan Ali")
        self.assertEqual(res.data["organization"], "SIMAD University")
        self.assertEqual(res.data["locale"], "so")
        self.assertIn("permissions", res.data)  # full user payload comes back
        self.assertTrue(AuditLog.objects.filter(actor=student, action="user.profile_updated").exists())

    def test_validation(self):
        self.as_(self.uni["a"]["student"])
        self.assertEqual(self.patch("me", {"full_name": " "}).status_code, 400)
        self.assertEqual(self.patch("me", {"phone": "call me"}).status_code, 400)
        self.assertEqual(self.patch("me", {"locale": "fr"}).status_code, 400)
        self.assertEqual(self.patch("me", {"bio": "x" * 1001}).status_code, 400)

    def test_locale_only_patch_still_works(self):
        # The language switcher sends just {locale}.
        self.as_(self.researcher)
        res = self.patch("me", {"locale": "ar"})
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["locale"], "ar")

    def test_role_switch_is_limited_to_self_service_roles(self):
        student = self.uni["a"]["student"]
        self.as_(student)
        res = self.patch("me", {"role": "researcher"})
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["role"], "researcher")
        for role in ("lecturer", "inst_admin", "super_admin"):
            self.assertEqual(self.patch("me", {"role": role}).status_code, 400, role)

        lecturer = self.uni["a"]["lecturer"]
        self.as_(lecturer)
        self.assertEqual(self.patch("me", {"role": "student"}).status_code, 400)
        self.assertEqual(self.patch("me", {"role": "lecturer", "phone": "+252 61 000 0000"}).status_code, 400)
        self.assertEqual(self.patch("me", {"phone": "+252 61 000 0000"}).status_code, 200)

    def test_email_change_needs_current_password(self):
        student = self.uni["a"]["student"]
        self.as_(student)
        res = self.patch("me", {"email": "new@sores.test"})
        self.assertEqual(res.status_code, 400)
        self.assertIn("current_password", res.data)
        res = self.patch("me", {"email": "new@sores.test", "current_password": "wrong"})
        self.assertEqual(res.status_code, 400)
        res = self.patch("me", {"email": "student.b@sores.test", "current_password": PW})
        self.assertEqual(res.status_code, 400)
        self.assertIn("email", res.data)
        res = self.patch("me", {"email": " New@SORES.test ", "current_password": PW})
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["email"], "new@sores.test")
        # Same email again needs no password.
        self.assertEqual(self.patch("me", {"email": "new@sores.test"}).status_code, 200)
        # Can sign in with the new email.
        login = self.client.post("/api/v1/auth/login", {"email": "new@sores.test", "password": PW}, format="json")
        self.assertEqual(login.status_code, 200)

    def test_put_is_not_allowed(self):
        self.as_(self.researcher)
        self.assertEqual(self.client.put("/api/v1/me", {}, format="json").status_code, 405)
