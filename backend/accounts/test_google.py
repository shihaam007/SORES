"""Continue with Google (accounts/google.py). Google's tokeninfo is mocked: nothing leaves the tests."""

import io
import json
import time
import urllib.error
from unittest import mock

from django.test import override_settings
from rest_framework.test import APIClient, APITestCase

from .models import LoginAttempt, User

CID = "123-test.apps.googleusercontent.com"
URL = "/api/v1/auth/google"


def claims(**over):
    c = {
        "aud": CID,
        "iss": "https://accounts.google.com",
        "email": "Amina@Gmail.com",
        "email_verified": "true",
        "name": "Amina Ali",
        "exp": str(int(time.time()) + 600),
    }
    c.update(over)
    return c


def google_says(data):
    res = mock.MagicMock()
    res.__enter__.return_value = io.BytesIO(json.dumps(data).encode())
    return res


@override_settings(GOOGLE_CLIENT_ID=CID)
class GoogleSignInTests(APITestCase):
    def setUp(self):
        patcher = mock.patch("accounts.google.urllib.request.urlopen")
        self.urlopen = patcher.start()
        self.addCleanup(patcher.stop)

    def post(self, data=None):
        self.urlopen.return_value = google_says(data if data is not None else claims())
        return self.client.post(URL, {"credential": "header.payload.signature"}, format="json")

    def test_new_email_gets_a_free_account(self):
        res = self.post()
        self.assertEqual(res.status_code, 201, res.data)
        self.assertTrue(res.data["created"])
        user = User.objects.get(email="amina@gmail.com")
        self.assertEqual(user.full_name, "Amina Ali")
        self.assertEqual(user.role, User.Role.RESEARCHER)
        self.assertTrue(user.onboarding_completed)
        self.assertFalse(user.has_usable_password())
        me = APIClient()
        me.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        body = me.get("/api/v1/me").data
        self.assertEqual(body["email"], "amina@gmail.com")
        # The token is checked at Google's tokeninfo endpoint.
        self.assertIn("oauth2.googleapis.com/tokeninfo?id_token=", self.urlopen.call_args.args[0].full_url)

    def test_existing_account_signs_in(self):
        user = User.objects.create_user("amina@gmail.com", "Sores-Pass-2026", full_name="Amina", role="student")
        res = self.post()
        self.assertEqual(res.status_code, 200, res.data)
        self.assertFalse(res.data["created"])
        self.assertEqual(User.objects.filter(email="amina@gmail.com").count(), 1)
        self.assertTrue(LoginAttempt.objects.filter(user=user, result="success").exists())
        user.refresh_from_db()
        self.assertTrue(user.check_password("Sores-Pass-2026"))  # password left as it was

    def test_super_admin_cannot_use_google(self):
        User.objects.create_superuser("amina@gmail.com", "Sores-Pass-2026", full_name="Root")
        res = self.post()
        self.assertEqual(res.status_code, 403)
        self.assertNotIn("access", res.data)

    def test_inactive_account_is_refused(self):
        User.objects.create_user("amina@gmail.com", "Sores-Pass-2026", full_name="A", is_active=False)
        self.assertEqual(self.post().status_code, 401)

    def test_token_for_another_app_is_refused(self):
        self.assertEqual(self.post(claims(aud="someone-else.apps.googleusercontent.com")).status_code, 401)
        self.assertFalse(User.objects.exists())

    def test_unverified_email_is_refused(self):
        self.assertEqual(self.post(claims(email_verified="false")).status_code, 401)

    def test_expired_or_foreign_issuer_is_refused(self):
        self.assertEqual(self.post(claims(exp=str(int(time.time()) - 5))).status_code, 401)
        self.assertEqual(self.post(claims(iss="https://evil.example")).status_code, 401)

    def test_google_rejects_the_token(self):
        self.urlopen.side_effect = urllib.error.HTTPError("u", 400, "Bad", {}, io.BytesIO(b"{}"))
        res = self.client.post(URL, {"credential": "bad"}, format="json")
        self.assertEqual(res.status_code, 401)

    def test_google_unreachable(self):
        self.urlopen.side_effect = OSError("network down")
        with self.assertLogs("accounts.google", "ERROR"):
            res = self.client.post(URL, {"credential": "x.y.z"}, format="json")
        self.assertEqual(res.status_code, 503)

    @override_settings(GOOGLE_CLIENT_ID="")
    def test_off_without_client_id(self):
        self.assertEqual(self.post().status_code, 503)
        self.urlopen.assert_not_called()

    def test_closed_registration_blocks_new_accounts_only(self):
        with mock.patch("accounts.google.get_setting", return_value=False):
            self.assertEqual(self.post().status_code, 403)
        self.assertFalse(User.objects.exists())
