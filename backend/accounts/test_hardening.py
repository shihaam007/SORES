"""Security rules that must not slip back: admin promotion, admin sessions, caller IP, public endpoints."""

import subprocess
import sys
from datetime import timedelta

from django.conf import settings
from django.test import RequestFactory, SimpleTestCase
from django.urls import get_resolver
from django.utils import timezone
from rest_framework.permissions import AllowAny
from rest_framework.test import APIClient

from .audit import client_ip
from .models import LoginAttempt, User, UserSession
from .testing import PW, RBACBase


def routes(patterns, prefix=""):
    for p in patterns:
        path = prefix + str(p.pattern)
        if hasattr(p, "url_patterns"):
            yield from routes(p.url_patterns, path)
        else:
            yield path, getattr(p.callback, "cls", None) or getattr(p.callback, "view_class", None)


class PromotionTests(RBACBase):
    def url(self, user, what="role"):
        return f"admin/users/{user.pk}/{what}"

    def test_super_admin_needs_the_acting_admins_password(self):
        self.as_(self.root)
        for body in ({}, {"current_password": "wrong-pass"}):
            res = self.patch(self.url(self.researcher), {"role": "super_admin", **body})
            self.assertEqual(res.status_code, 400)
            self.assertIn("current_password", res.data)
        self.researcher.refresh_from_db()
        self.assertEqual(self.researcher.role, "researcher")
        self.assertFalse(self.researcher.is_superuser)
        self.assertEqual(LoginAttempt.objects.filter(user=self.root, result="bad_credentials").count(), 1)

    def test_promotion_ends_sessions_opened_without_the_email_code(self):
        other = APIClient()
        access = other.post("/api/v1/auth/login", {"email": self.researcher.email, "password": PW}, format="json").data["access"]
        other.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        self.as_(self.root)
        res = self.patch(self.url(self.researcher), {"role": "super_admin", "current_password": PW})
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(other.get("/api/v1/admin/stats").status_code, 401)

    def test_other_roles_need_no_password(self):
        self.as_(self.root)
        self.assertEqual(self.patch(self.url(self.researcher), {"role": "lecturer"}).status_code, 200)

    def test_super_admin_email_cannot_be_changed_from_the_users_page(self):
        self.as_(self.root)
        res = self.patch(self.url(self.root, "profile"), {"email": "thief@sores.test"})
        self.assertEqual(res.status_code, 400)
        self.assertEqual(self.patch(self.url(self.researcher, "profile"), {"email": "new@sores.test"}).status_code, 200)


class AdminSessionTests(RBACBase):
    def test_admin_session_is_short_and_not_extended(self):
        t = self.tokens(self.root)
        session = UserSession.objects.get(user=self.root)
        self.assertLessEqual(session.expires_at, timezone.now() + timedelta(hours=12))
        self.assertEqual(self.post("auth/refresh", {"refresh": t["refresh"]}).status_code, 200)
        before, _ = session.expires_at, session.refresh_from_db()
        self.assertEqual(session.expires_at, before)
        UserSession.objects.filter(pk=session.pk).update(expires_at=timezone.now())
        self.assertEqual(self.post("auth/refresh", {"refresh": t["refresh"]}).status_code, 401)

    def test_other_sessions_still_last_a_week(self):
        self.tokens(self.researcher)
        self.assertGreater(UserSession.objects.get(user=self.researcher).expires_at, timezone.now() + timedelta(days=6))


class AdminApiTests(RBACBase):
    def test_no_admin_endpoint_opens_for_anyone_else(self):
        """Every api/v1/admin/... route: 401 without sign-in, 403 for all other roles."""
        found = 0
        paths = []
        for path, _view in routes(get_resolver().url_patterns):
            if not path.startswith(("api/v1/admin/", "api/v1/^admin/")):
                continue
            found += 1
            path = path.replace("(?P<pk>[^/.]+)", str(self.researcher.pk)).replace("^", "").replace("$", "")
            for conv in ("uuid:pk", "uuid:user_id"):
                path = path.replace(f"<{conv}>", str(self.researcher.pk))
            paths.append("/" + path.replace("<str:kind>", "individual").replace("<str:decision>", "verify"))
        self.assertGreater(found, 50)
        self.assertFalse([p for p in paths if "<" in p or "(" in p])
        for user in (None, self.researcher, self.uni["a"]["student"], self.uni["a"]["lecturer"], self.uni["a"]["admin"]):
            self.client.credentials()
            if user:
                self.as_(user)
            for path in paths:
                for method in ("get", "post", "put", "patch", "delete"):
                    code = getattr(self.client, method)(path, {}, format="json").status_code
                    # 405: the route has no such method (DRF may answer that before the permission check).
                    self.assertIn(code, (401, 405) if user is None else (403, 405), f"{method} {path} as {user}")

    def test_forged_token_and_role_are_refused(self):
        import jwt

        t = self.tokens(self.researcher)
        body = jwt.decode(t["access"], options={"verify_signature": False})
        for key, alg in (("x" * 40, "HS256"), ("", "none")):
            forged = jwt.encode({**body, "user_id": str(self.root.pk)}, key, algorithm=alg)
            self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {forged}")
            self.assertEqual(self.get("admin/stats").status_code, 401)
        self.as_(self.researcher)
        self.patch("me", {"role": "super_admin", "is_superuser": True, "is_staff": True})
        self.researcher.refresh_from_db()
        self.assertEqual((self.researcher.role, self.researcher.is_superuser, self.researcher.is_staff), ("researcher", False, False))
        res = APIClient().post("/api/v1/auth/register", {
            "email": "fake@sores.test", "password": PW, "role": "super_admin", "is_superuser": True}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(User.objects.get(email="fake@sores.test").role, "researcher")


class PublicSurfaceTests(SimpleTestCase):
    # Endpoints that work without signing in. A new one must be added here on purpose.
    PUBLIC = (
        "auth/", "public/", "billing/return/", "billing/webhooks/waafipay", "whatsapp/webhook", "^public/forms/",
    )

    def test_only_known_endpoints_are_public(self):
        for path, view in routes(get_resolver().url_patterns):
            if path.startswith("api/v1/") and AllowAny in getattr(view, "permission_classes", []):
                self.assertTrue(path.removeprefix("api/v1/").startswith(self.PUBLIC), path)

    def test_client_ip_ignores_what_the_caller_made_up(self):
        r = RequestFactory().get("/", HTTP_X_FORWARDED_FOR="1.2.3.4, 9.9.9.9", REMOTE_ADDR="172.18.0.2")
        self.assertEqual(client_ip(r), "9.9.9.9")

    def test_production_hides_django_admin_and_api_docs(self):
        code = (
            "import django; django.setup()\n"
            "from django.conf import settings as s\n"
            "from django.urls import resolve, Resolver404\n"
            "for p in ('/admin/', '/api/docs/', '/api/schema/'):\n"
            "    try: resolve(p); print('OPEN', p)\n"
            "    except Resolver404: pass\n"
            "print(s.SESSION_COOKIE_SECURE, s.SECURE_HSTS_SECONDS > 0, 'filebased' in s.CACHES['default']['BACKEND'])"
        )
        env = {"DJANGO_SETTINGS_MODULE": "config.settings", "DJANGO_DEBUG": "False", "DJANGO_SECRET_KEY": "k" * 50,
               "DATABASE_URL": "sqlite://:memory:", "DATABASE_SSL": "disable"}
        out = subprocess.run([sys.executable, "-c", code], cwd=settings.BASE_DIR, env=env, capture_output=True, text=True, timeout=60)
        self.assertEqual(out.stdout.strip(), "True True True", out.stderr[-500:])
