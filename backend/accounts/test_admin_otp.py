"""Super Admin sign-in with an email code (accounts/otp.py). Resend is mocked: no email leaves the tests."""

import io
import json
import re
import urllib.error
from datetime import timedelta
from unittest import mock

from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from .models import LoginAttempt, LoginChallenge, User

PW = "Sores-Pass-2026"
API = "/api/v1/"
OTP_ON = dict(ADMIN_OTP_REQUIRED=True, RESEND_API_KEY="re_test_key", RESEND_FROM="SORES <no-reply@sores.so>", DEBUG=False)


def sent_codes(urlopen):
    """The codes in the emails given to the mocked Resend call, oldest first."""
    codes = []
    for call in urlopen.call_args_list:
        body = json.loads(call.args[0].data)
        codes.append(re.search(r"\b(\d{6})\b", body["text"]).group(1))
    return codes


@override_settings(**OTP_ON)
class AdminOtpTests(APITestCase):
    def setUp(self):
        self.root = User.objects.create_superuser("root@sores.test", PW, full_name="Root")
        self.student = User.objects.create_user("student@sores.test", PW, full_name="Stu", role="student")
        patcher = mock.patch("notifications.email.urllib.request.urlopen")
        self.urlopen = patcher.start()
        self.addCleanup(patcher.stop)

    def login(self, email="root@sores.test", password=PW):
        return self.client.post(API + "auth/login", {"email": email, "password": password}, format="json")

    def verify(self, challenge, code):
        return self.client.post(API + "auth/login/verify", {"challenge": challenge, "code": code}, format="json")

    def test_super_admin_gets_a_code_not_tokens(self):
        res = self.login()
        self.assertEqual(res.status_code, 200, res.data)
        self.assertTrue(res.data["otp_required"])
        self.assertNotIn("access", res.data)
        self.assertEqual(res.data["email_hint"], "r***@sores.test")
        self.assertEqual(self.urlopen.call_count, 1)
        req = self.urlopen.call_args.args[0]
        self.assertEqual(req.full_url, "https://api.resend.com/emails")
        self.assertEqual(req.get_header("Authorization"), "Bearer re_test_key")
        body = json.loads(req.data)
        self.assertEqual(body["to"], ["root@sores.test"])
        self.assertEqual(body["from"], "SORES <no-reply@sores.so>")
        # Only a hash is stored, never the code itself.
        code = sent_codes(self.urlopen)[0]
        challenge = LoginChallenge.objects.get(pk=res.data["challenge"])
        self.assertNotIn(code, challenge.code_hash)
        self.assertTrue(LoginAttempt.objects.filter(email=self.root.email, result="otp_sent").exists())
        self.assertFalse(self.root.sessions.exists())

    def test_right_code_signs_in_once(self):
        challenge = self.login().data["challenge"]
        code = sent_codes(self.urlopen)[0]
        res = self.verify(challenge, code)
        self.assertEqual(res.status_code, 200, res.data)
        me = APIClient()
        me.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        self.assertEqual(me.get(API + "me").data["email"], "root@sores.test")
        again = self.verify(challenge, code)
        self.assertEqual(again.status_code, 401)
        self.assertEqual(again.data["detail"].code, "otp_invalid")

    def test_code_with_spaces_is_accepted(self):
        challenge = self.login().data["challenge"]
        code = sent_codes(self.urlopen)[0]
        self.assertEqual(self.verify(challenge, f" {code[:3]} {code[3:]} ").status_code, 200)

    def test_wrong_code_is_refused_and_counted(self):
        challenge = self.login().data["challenge"]
        code = sent_codes(self.urlopen)[0]
        wrong = "000000" if code != "000000" else "111111"
        res = self.verify(challenge, wrong)
        self.assertEqual(res.status_code, 401)
        self.assertEqual(res.data["detail"].code, "otp_invalid")
        self.assertEqual(LoginAttempt.objects.filter(email=self.root.email, result="otp_failed").count(), 1)
        self.assertEqual(LoginChallenge.objects.get(pk=challenge).attempts, 1)
        self.assertEqual(self.verify(challenge, code).status_code, 200)

    def test_five_wrong_codes_lock_the_account(self):
        challenge = self.login().data["challenge"]
        code = sent_codes(self.urlopen)[0]
        wrong = "000000" if code != "000000" else "111111"
        for _ in range(5):
            self.assertEqual(self.verify(challenge, wrong).status_code, 401)
        self.assertEqual(self.verify(challenge, code).status_code, 429)
        self.assertEqual(self.login().status_code, 429)

    def test_expired_code_is_refused(self):
        challenge = self.login().data["challenge"]
        code = sent_codes(self.urlopen)[0]
        LoginChallenge.objects.filter(pk=challenge).update(expires_at=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.verify(challenge, code).status_code, 401)

    def test_unknown_challenge_is_refused(self):
        self.assertEqual(self.verify("not-a-uuid", "123456").status_code, 401)
        self.assertEqual(self.verify("8d3f1c1e-3a52-4c4b-9a43-9d6bfb1b7f10", "123456").status_code, 401)

    def test_wrong_password_sends_no_email(self):
        self.assertEqual(self.login(password="wrong-pass").status_code, 401)
        self.urlopen.assert_not_called()

    def test_other_roles_sign_in_with_password_only(self):
        res = self.login("student@sores.test")
        self.assertEqual(res.status_code, 200)
        self.assertIn("access", res.data)
        self.urlopen.assert_not_called()

    def test_resend_waits_a_minute_then_replaces_the_code(self):
        challenge = self.login().data["challenge"]
        first = sent_codes(self.urlopen)[0]
        early = self.client.post(API + "auth/login/resend", {"challenge": challenge}, format="json")
        self.assertEqual(early.status_code, 429)
        self.assertEqual(early.data["detail"].code, "otp_cooldown")
        LoginChallenge.objects.filter(pk=challenge).update(last_sent_at=timezone.now() - timedelta(seconds=61))
        res = self.client.post(API + "auth/login/resend", {"challenge": challenge}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        second = sent_codes(self.urlopen)[1]
        if first != second:
            self.assertEqual(self.verify(challenge, first).status_code, 401)
        self.assertEqual(self.verify(challenge, second).status_code, 200)

    def test_resend_failure_blocks_sign_in(self):
        self.urlopen.side_effect = urllib.error.HTTPError(
            "https://api.resend.com/emails", 403, "Forbidden", {}, io.BytesIO(b'{"message":"domain not verified"}')
        )
        with self.assertLogs("accounts.otp", "ERROR"):
            res = self.login()
        self.assertEqual(res.status_code, 503)
        self.assertEqual(res.data["detail"].code, "otp_unavailable")
        self.assertFalse(LoginChallenge.objects.exists())
        self.assertFalse(self.root.sessions.exists())

    @override_settings(RESEND_API_KEY="")
    def test_no_key_in_production_blocks_sign_in(self):
        with self.assertLogs("accounts.otp", "ERROR"):
            self.assertEqual(self.login().status_code, 503)

    @override_settings(RESEND_API_KEY="", DEBUG=True)
    def test_no_key_in_debug_logs_the_code(self):
        with self.assertLogs("accounts.otp", "WARNING") as logs:
            res = self.login()
        self.assertEqual(res.status_code, 200)
        code = re.search(r"\b(\d{6})\b", logs.output[0]).group(1)
        self.assertEqual(self.verify(res.data["challenge"], code).status_code, 200)
        self.urlopen.assert_not_called()

    @override_settings(ADMIN_OTP_REQUIRED=False)
    def test_switched_off(self):
        res = self.login()
        self.assertIn("access", res.data)
        self.urlopen.assert_not_called()

    def test_demoted_admin_cannot_finish_with_the_code(self):
        challenge = self.login().data["challenge"]
        code = sent_codes(self.urlopen)[0]
        User.objects.filter(pk=self.root.pk).update(role=User.Role.RESEARCHER)
        self.assertEqual(self.verify(challenge, code).status_code, 401)
