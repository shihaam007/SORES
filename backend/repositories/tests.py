from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

User = get_user_model()


class RepositoryApiTests(APITestCase):
    def setUp(self):
        self.alice = User.objects.create_user(email="alice@example.com", full_name="Alice", password="Sores-Pass-2026")
        self.bob = User.objects.create_user(email="bob@example.com", full_name="Bob", password="Sores-Pass-2026")

    def test_requires_auth(self):
        self.assertEqual(self.client.get("/api/v1/repositories").status_code, 401)

    def test_create_list_filter_and_isolation(self):
        self.client.force_authenticate(self.alice)
        res = self.client.post("/api/v1/repositories", {"name": "  Water study  ", "status": "active"}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["name"], "Water study")
        self.client.post("/api/v1/repositories", {"name": "Thesis drafts", "description": "chapter notes"}, format="json")

        res = self.client.get("/api/v1/repositories")
        self.assertEqual(len(res.data), 2)
        self.assertEqual(len(self.client.get("/api/v1/repositories?status=active").data), 1)
        self.assertEqual(len(self.client.get("/api/v1/repositories?search=chapter").data), 1)

        stats = self.client.get("/api/v1/repositories/stats").data
        self.assertEqual(stats, {"total": 2, "draft": 1, "active": 1, "archived": 0})

        repo_id = res.data[0]["id"]
        self.client.force_authenticate(self.bob)
        self.assertEqual(self.client.get("/api/v1/repositories").data, [])
        self.assertEqual(self.client.get(f"/api/v1/repositories/{repo_id}").status_code, 404)

    def test_blank_name_rejected(self):
        self.client.force_authenticate(self.alice)
        res = self.client.post("/api/v1/repositories", {"name": "   "}, format="json")
        self.assertEqual(res.status_code, 400)
