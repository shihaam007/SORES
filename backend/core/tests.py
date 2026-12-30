from unittest import mock

from django.db import OperationalError, connection
from django.test import TestCase

from accounts.models import AuditLog
from accounts.testing import RBACBase

from .models import SystemSetting


class SettingsTests(RBACBase):
    def test_super_admin_reads_and_updates(self):
        self.as_(self.root)
        keys = {s["key"]: s for s in self.get("admin/settings").data["settings"]}
        self.assertEqual(keys["default_form_response_quota"]["value"], 500)
        res = self.patch("admin/settings", {"default_form_response_quota": 800, "maintenance_message": " Back soon "})
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(sorted(res.data["changed"]), ["default_form_response_quota", "maintenance_message"])
        self.assertEqual(SystemSetting.objects.get(key="maintenance_message").value, "Back soon")
        log = AuditLog.objects.get(action="settings.updated")
        self.assertEqual(log.meta["changes"]["default_form_response_quota"], [500, 800])

    def test_validation_is_all_or_nothing(self):
        self.as_(self.root)
        res = self.patch("admin/settings", {"max_upload_mb": 10, "login_max_failures": 1, "nope": 1, "allow_registration": "yes"})
        self.assertEqual(res.status_code, 400)
        self.assertEqual(set(res.data), {"login_max_failures", "nope", "allow_registration"})
        self.assertFalse(SystemSetting.objects.exists())

    def test_only_super_admin(self):
        for user in (self.uni["a"]["admin"], self.uni["a"]["student"]):
            self.as_(user)
            self.assertEqual(self.get("admin/settings").status_code, 403)
            self.assertEqual(self.patch("admin/settings", {"max_upload_mb": 5}).status_code, 403)

    def test_public_settings_hide_private_keys(self):
        data = self.get("public/settings").data
        self.assertIn("allow_registration", data)
        self.assertNotIn("login_max_failures", data)

    def test_institution_requests_can_be_closed(self):
        SystemSetting.objects.create(key="allow_institution_requests", value=False)
        res = self.post("public/institutions/register", {"name": "New U", "contact_name": "X", "contact_email": "x@new.test"})
        self.assertEqual(res.status_code, 403)


class ReportTests(RBACBase):
    def test_platform_reports(self):
        self.as_(self.root)
        usage = self.get("admin/reports/usage", **{"from": "2026-01-01", "to": "2026-01-31"})
        self.assertEqual(usage.status_code, 200, usage.data)
        self.assertEqual(len(usage.data["daily"]["new_users"]), 31)
        self.assertEqual(self.get("admin/reports/usage").data["users"]["total"], 8)
        rows = self.get("admin/reports/institutions").data["institutions"]
        self.assertEqual([(r["name"], r["students"], r["lecturers"]) for r in rows], [("Uni A", 1, 1), ("Uni B", 1, 1)])
        self.assertEqual(self.get("admin/reports/usage", **{"from": "2026-02-01", "to": "2026-01-01"}).status_code, 400)
        self.assertEqual(self.get("admin/reports/usage", **{"from": "2024-01-01", "to": "2026-01-01"}).status_code, 400)

    def test_reports_forbidden_for_others(self):
        for user in (self.uni["a"]["admin"], self.uni["a"]["lecturer"], self.researcher):
            self.as_(user)
            self.assertEqual(self.get("admin/reports/usage").status_code, 403)
            self.assertEqual(self.get("admin/reports/institutions").status_code, 403)


class DatabaseUnavailableTests(TestCase):
    """A network drop to the database gives a clear 503, and a short drop is retried."""

    DNS_ERROR = OperationalError("failed to resolve host 'db.example': [Errno 11001] getaddrinfo failed")
    LOGIN = "/api/v1/auth/login"
    BODY = {"email": "nobody@example.com", "password": "x"}

    def setUp(self):
        patcher = mock.patch("core.middleware.time.sleep")  # no real waiting in tests
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_database_down_gives_503_with_message(self):
        with mock.patch("core.middleware.connection.ensure_connection", side_effect=self.DNS_ERROR) as ensure:
            res = self.client.post(self.LOGIN, self.BODY, content_type="application/json", HTTP_ACCEPT_LANGUAGE="so")
        self.assertEqual(res.status_code, 503)
        self.assertEqual(res.json()["code"], "database_unavailable")
        self.assertIn("internet", res.json()["detail"])
        self.assertEqual(res["Retry-After"], "5")
        self.assertEqual(ensure.call_count, 3)  # first try + 2 retries

    def test_short_drop_is_retried(self):
        real = connection.ensure_connection
        calls = {"n": 0}

        def flaky():
            calls["n"] += 1
            if calls["n"] == 1:
                raise self.DNS_ERROR
            return real()

        with mock.patch("core.middleware.connection.ensure_connection", side_effect=flaky):
            res = self.client.post(self.LOGIN, self.BODY, content_type="application/json")
        self.assertEqual(res.status_code, 401)  # reached the real login view

    def test_drop_inside_view_gives_503(self):
        with mock.patch("accounts.security.login", side_effect=self.DNS_ERROR):
            res = self.client.post(self.LOGIN, self.BODY, content_type="application/json")
        self.assertEqual(res.status_code, 503)
        self.assertEqual(res.json()["code"], "database_unavailable")

    def test_other_database_errors_are_not_hidden(self):
        with mock.patch("accounts.security.login", side_effect=OperationalError("deadlock detected")):
            with self.assertRaises(OperationalError):
                self.client.post(self.LOGIN, self.BODY, content_type="application/json")


class WebsiteAnalyticsTests(RBACBase):
    def _service(self, data, key):
        return next(s for s in data["services"] if s["key"] == key)

    def test_only_super_admin_reads_analytics(self):
        for user in (self.uni["a"]["admin"], self.uni["a"]["student"]):
            self.as_(user)
            self.assertEqual(self.get("admin/analytics").status_code, 403)
        self.client.credentials()
        self.assertEqual(self.get("admin/analytics").status_code, 401)
        self.as_(self.root)
        self.assertEqual(self.get("admin/analytics", range="all").status_code, 200)
        self.assertEqual(self.get("admin/analytics", range="99").status_code, 400)

    def test_numbers_match_the_records(self):
        from datetime import timedelta

        from django.utils import timezone

        from accounts.models import User
        from forms.models import Form
        from research.models import Script

        from .models import ServiceActivity

        student, lecturer = self.uni["a"]["student"], self.uni["b"]["student"]
        # Visits: the same account twice on one day counts once; unknown services are refused.
        self.as_(student)
        for _ in range(2):
            self.assertEqual(self.post("track/visit", {"service": "forms"}).status_code, 204)
        self.assertEqual(self.post("track/visit", {"service": "nope"}).status_code, 400)
        self.as_(lecturer)
        self.post("track/visit", {"service": "forms"})
        self.client.credentials()
        self.assertEqual(self.post("track/visit", {"service": "forms"}).status_code, 401)
        self.assertEqual(ServiceActivity.objects.filter(kind="visit").count(), 2)

        # Users: two forms by one owner = one user; an old script counts only in "all".
        Form.objects.create(owner=student, title="A")
        Form.objects.create(owner=student, title="B")
        old = Script.objects.create(owner=lecturer, title="Old")
        Script.objects.filter(pk=old.pk).update(created_at=timezone.now() - timedelta(days=40))

        self.as_(self.root)
        week = self.get("admin/analytics", range="7").data
        self.assertEqual(week["total_accounts"], User.objects.exclude(status=User.Status.DELETED).count())
        self.assertEqual(week["tracking_since"], str(timezone.localdate()))
        self.assertEqual(self._service(week, "forms"), {"key": "forms", "visitors": 2, "users": 1})
        self.assertEqual(self._service(week, "scripts")["users"], 0)
        self.assertEqual(self._service(self.get("admin/analytics", range="all").data, "scripts")["users"], 1)
        self.assertEqual(self._service(week, "thesis"), {"key": "thesis", "visitors": 0, "users": 0})

    def test_user_lists_match_the_users_numbers(self):
        from datetime import timedelta

        from django.utils import timezone

        from forms.models import Form
        from research.models import Script

        from .analytics import SERVICES, record

        student, other = self.uni["a"]["student"], self.uni["b"]["student"]
        Form.objects.create(owner=student, title="A")
        Form.objects.create(owner=student, title="B")
        Form.objects.create(owner=other, title="C")
        old = Script.objects.create(owner=other, title="Old")
        Script.objects.filter(pk=old.pk).update(created_at=timezone.now() - timedelta(days=40))
        record(student, "search")
        record(other, "search")

        # Only the super admin gets the lists.
        for user in (self.uni["a"]["admin"], student):
            self.as_(user)
            self.assertEqual(self.get("admin/analytics/users", service="forms").status_code, 403)
        self.as_(self.root)
        self.assertEqual(self.get("admin/analytics/users", service="nope").status_code, 400)

        for r in ("7", "30", "all"):
            numbers = {s["key"]: s["users"] for s in self.get("admin/analytics", range=r).data["services"]}
            for service in SERVICES:
                data = self.get("admin/analytics/users", service=service, range=r).data
                self.assertEqual(data["count"], numbers[service], (service, r))
                self.assertEqual(len(data["users"]), numbers[service], (service, r))
                self.assertEqual(len({u["id"] for u in data["users"]}), len(data["users"]))  # once per list

        forms = {u["email"]: u for u in self.get("admin/analytics/users", service="forms", range="7").data["users"]}
        self.assertEqual(forms[student.email]["count"], 2)
        self.assertEqual(forms[student.email]["last_used"], str(timezone.localdate()))
        self.assertEqual(forms[student.email]["name"], student.full_name)
        # A day of use is known, a number of times is not.
        search = self.get("admin/analytics/users", service="search", range="7").data["users"]
        self.assertEqual({u["count"] for u in search}, {None})
        self.assertEqual(self.get("admin/analytics/users", service="scripts", range="7").data["users"], [])
        self.assertEqual(len(self.get("admin/analytics/users", service="scripts", range="all").data["users"]), 1)
