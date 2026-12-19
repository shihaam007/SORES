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
        self.assertEqual(res.data["user"]["role"], "student")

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
        self.assertEqual(res.data["user"]["role"], "student")

    def test_duplicate_email_rejected(self):
        data = {"email": "d@example.com", "full_name": "D", "password": "Sores-Pass-2026"}
        self.client.post("/api/v1/auth/register", data, format="json")
        res = self.client.post("/api/v1/auth/register", {**data, "email": "D@example.com"}, format="json")
        self.assertEqual(res.status_code, 400)


class AdminApiTests(APITestCase):
    def _login(self, email, password="Sores-Pass-2026"):
        res = self.client.post("/api/v1/auth/login", {"email": email, "password": password}, format="json")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")

    def test_regular_user_gets_403(self):
        from .models import User

        User.objects.create_user("s@example.com", "Sores-Pass-2026", full_name="S")
        self._login("s@example.com")
        self.assertEqual(self.client.get("/api/v1/admin/stats").status_code, 403)
        self.assertEqual(self.client.get("/api/v1/admin/users").status_code, 403)

    def test_anonymous_gets_401(self):
        self.assertEqual(self.client.get("/api/v1/admin/stats").status_code, 401)

    def test_super_admin_sees_stats_and_users(self):
        from .models import User

        User.objects.create_user("s@example.com", "Sores-Pass-2026", full_name="Arday")
        User.objects.create_superuser("a@example.com", "Sores-Pass-2026", full_name="Admin")
        self._login("a@example.com")
        stats = self.client.get("/api/v1/admin/stats")
        self.assertEqual(stats.status_code, 200)
        self.assertEqual(stats.data["users_total"], 2)
        self.assertEqual(stats.data["users_by_role"]["super_admin"], 1)
        self.assertEqual(len(stats.data["signups_last_30_days"]), 30)
        users = self.client.get("/api/v1/admin/users?search=arday")
        self.assertEqual(users.status_code, 200)
        self.assertEqual(len(users.data["results"] if "results" in users.data else users.data), 1)
