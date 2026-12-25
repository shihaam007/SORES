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


class _NowThread:
    """threading.Thread stand-in: runs the target at start() so the test can see the email."""

    def __init__(self, target, args=(), daemon=None):
        self.target, self.args = target, args

    def start(self):
        self.target(*self.args)


@override_settings(GOOGLE_CLIENT_ID=CID, RESEND_API_KEY="re_test_key", RESEND_FROM="SORES <no-reply@sores.so>",
                   FRONTEND_URL="https://sores.so")
class GoogleWelcomeEmailTests(APITestCase):
    def setUp(self):
        # Google's tokeninfo and Resend both go through urllib.request.urlopen: one mock, split by URL.
        self.google_claims = claims()
        self.resend = mock.MagicMock()
        self.resend.return_value = google_says({"id": "email-1"})

        def urlopen(req, timeout=None):
            url = req.full_url
            if url.startswith("https://api.resend.com/"):
                return self.resend(req, timeout=timeout)
            return google_says(self.google_claims)

        for target, new in (
            ("urllib.request.urlopen", urlopen),
            ("notifications.email.threading.Thread", _NowThread),
        ):
            p = mock.patch(target, new)
            p.start()
            self.addCleanup(p.stop)

    def sign_up(self, locale=None, data=None):
        self.google_claims = data or claims()
        body = {"credential": "h.p.s", **({"locale": locale} if locale else {})}
        with self.captureOnCommitCallbacks(execute=True):
            return self.client.post(URL, body, format="json")

    def emails(self):
        return [json.loads(c.args[0].data) for c in self.resend.call_args_list]

    def test_new_account_gets_a_welcome_email_in_its_language(self):
        res = self.sign_up(locale="so")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(User.objects.get(email="amina@gmail.com").locale, "so")
        [mail] = self.emails()
        self.assertEqual(mail["to"], ["amina@gmail.com"])
        self.assertEqual(mail["from"], "SORES <no-reply@sores.so>")
        self.assertEqual(mail["subject"], "Ku soo dhawoow SORES, Amina!")
        self.assertIn("https://sores.so/dashboard", mail["html"])
        self.assertIn("https://sores.so/dashboard", mail["text"])

    def test_english_by_default(self):
        self.sign_up()
        self.assertEqual(self.emails()[0]["subject"], "Welcome to SORES, Amina!")

    def test_existing_account_gets_no_welcome(self):
        User.objects.create_user("amina@gmail.com", "Sores-Pass-2026", full_name="Amina", role="student")
        self.assertEqual(self.sign_up().status_code, 200)
        self.resend.assert_not_called()

    def test_email_failure_does_not_block_sign_up(self):
        self.resend.side_effect = OSError("network down")
        with self.assertLogs("notifications.email", "WARNING"):
            res = self.sign_up()
        self.assertEqual(res.status_code, 201)
        self.assertTrue(User.objects.filter(email="amina@gmail.com").exists())

    @override_settings(RESEND_API_KEY="")
    def test_no_email_without_resend_key(self):
        self.assertEqual(self.sign_up().status_code, 201)
        self.resend.assert_not_called()


class WelcomeTemplateTests(APITestCase):
    def test_arabic_is_right_to_left_and_names_are_escaped(self):
        from notifications.welcome import build

        user = User(email="x@gmail.com", full_name="<b>Ali</b> Omar", locale="ar")
        subject, text, html = build(user)
        self.assertIn('dir="rtl"', html)
        self.assertIn("&lt;b&gt;Ali&lt;/b&gt;", html)
        self.assertNotIn("<b>Ali</b>", html)
        self.assertIn("SORES", subject)


def token_info(**over):
    """What tokeninfo?access_token= returns for a token from our account chooser."""
    c = {"aud": CID, "azp": CID, "email": "Amina@Gmail.com", "email_verified": "true", "expires_in": "3599",
         "scope": "openid email profile"}
    c.update(over)
    return c


@override_settings(GOOGLE_CLIENT_ID=CID)
class GoogleAccessTokenTests(APITestCase):
    """The plain "Continue with Google" button: Google's account chooser gives an access token."""

    def setUp(self):
        self.info = token_info()
        self.profile = {"email": "amina@gmail.com", "name": "Amina Ali", "email_verified": True}
        self.urls = []

        def urlopen(req, timeout=None):
            self.urls.append(req.full_url)
            if req.full_url.startswith("https://oauth2.googleapis.com/tokeninfo?access_token="):
                return google_says(self.info)
            if req.full_url.startswith("https://openidconnect.googleapis.com/v1/userinfo"):
                self.assertEqual(req.get_header("Authorization"), "Bearer ya29.token")
                return google_says(self.profile)
            raise AssertionError(f"unexpected URL {req.full_url}")

        p = mock.patch("urllib.request.urlopen", urlopen)
        p.start()
        self.addCleanup(p.stop)

    def post(self, **body):
        return self.client.post(URL, {"access_token": "ya29.token", **body}, format="json")

    def test_new_account_from_the_account_chooser(self):
        res = self.post(locale="so")
        self.assertEqual(res.status_code, 201, res.data)
        user = User.objects.get(email="amina@gmail.com")
        self.assertEqual(user.full_name, "Amina Ali")
        self.assertEqual(user.locale, "so")

    def test_existing_account_signs_in(self):
        User.objects.create_user("amina@gmail.com", "Sores-Pass-2026", full_name="Amina", role="student")
        res = self.post()
        self.assertEqual(res.status_code, 200)
        self.assertIn("access", res.data)

    def test_token_made_for_another_app_is_refused(self):
        self.info = token_info(aud="other.apps.googleusercontent.com", azp="other.apps.googleusercontent.com")
        self.assertEqual(self.post().status_code, 401)
        self.assertFalse(User.objects.exists())

    def test_unverified_or_expired_is_refused(self):
        self.info = token_info(email_verified="false")
        self.assertEqual(self.post().status_code, 401)
        self.info = token_info(expires_in="0")
        self.assertEqual(self.post().status_code, 401)

    def test_name_from_another_account_is_ignored(self):
        self.profile = {"email": "someone@else.com", "name": "Mallory"}
        self.post()
        self.assertEqual(User.objects.get(email="amina@gmail.com").full_name, "amina")

    def test_super_admin_cannot_use_google(self):
        User.objects.create_superuser("amina@gmail.com", "Sores-Pass-2026", full_name="Root")
        self.assertEqual(self.post().status_code, 403)

    def test_a_token_is_required(self):
        self.assertEqual(self.client.post(URL, {"locale": "en"}, format="json").status_code, 400)
