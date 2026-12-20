"""Caawiyeyaasha tests-ka RBAC: laba jaamacad (A, B) oo mid kasta leedahay admin, macallin, arday."""

from rest_framework.test import APITestCase

from .models import User

PW = "Sores-Pass-2026"
API = "/api/v1/"


class RBACBase(APITestCase):
    def make(self, email, role="student", **extra):
        name = extra.pop("full_name", email.split("@")[0])
        if role == "super_admin":
            return User.objects.create_superuser(email, PW, full_name=name, **extra)
        return User.objects.create_user(email, PW, full_name=name, role=role, **extra)

    def tokens(self, user, password=PW):
        res = self.client.post(API + "auth/login", {"email": user.email, "password": password}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        return res.data

    def as_(self, user):
        """Ku gal user-kan (Authorization header). Soo celi token-yada."""
        self.client.credentials()
        t = self.tokens(user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {t['access']}")
        return t

    def get(self, path, **params):
        return self.client.get(API + path, params)

    def post(self, path, data=None):
        return self.client.post(API + path, data or {}, format="json")

    def patch(self, path, data):
        return self.client.patch(API + path, data, format="json")

    def delete(self, path, data=None):
        return self.client.delete(API + path, data or {}, format="json")

    def setUp(self):
        from institutions.models import Institution, Membership

        self.root = self.make("root@sores.test", "super_admin")
        self.uni = {}
        for key in ("a", "b"):
            inst = Institution.objects.create(name=f"Uni {key.upper()}", slug=f"uni-{key}", status="approved")
            admin = self.make(f"admin.{key}@sores.test", "inst_admin")
            lecturer = self.make(f"lecturer.{key}@sores.test", "lecturer")
            student = self.make(f"student.{key}@sores.test", "student")
            for u, r in ((admin, "admin"), (lecturer, "lecturer"), (student, "student")):
                Membership.objects.create(user=u, institution=inst, role=r)
            self.uni[key] = {"inst": inst, "admin": admin, "lecturer": lecturer, "student": student}
        self.Membership = Membership
        self.researcher = self.make("indie@sores.test", "researcher")
