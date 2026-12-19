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
