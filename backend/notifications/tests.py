import json
from unittest import mock

from django.test import override_settings
from rest_framework.test import APITestCase

from accounts.models import User
from accounts.testing import RBACBase

from .models import Notification
from .services import notify


class BroadcastTests(RBACBase):
    def test_super_admin_broadcasts_to_role_and_everyone(self):
        self.as_(self.root)
        res = self.post("admin/notifications/broadcasts", {"title": "Hi", "body": "Lecturers", "audience": "role", "role": "lecturer"})
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["recipients_count"], 2)
        res = self.post("admin/notifications/broadcasts", {"title": "All", "body": "Everyone", "audience": "all"})
        self.assertEqual(res.data["recipients_count"], 8)

    def test_institution_admin_only_reaches_own_university(self):
        a, b = self.uni["a"], self.uni["b"]
        self.as_(a["admin"])
        url = "institution/notifications/broadcasts"
        self.assertEqual(self.post(url, {"title": "x", "body": "y", "audience": "all"}).status_code, 400)
        self.assertEqual(self.post(url, {"title": "x", "body": "y", "audience": "institution",
                                         "institution": str(b["inst"].pk)}).status_code, 400)
        self.assertEqual(self.post(url, {"title": "x", "body": "y", "audience": "users",
                                         "user_ids": [str(b["student"].pk)]}).status_code, 400)
        res = self.post(url, {"title": "Exam", "body": "Tomorrow", "audience": "institution", "role": "student"})
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["recipients_count"], 1)
        self.assertFalse(Notification.objects.filter(recipient=b["student"]).exists())
        # Super Admin endpoint-ka: 403.
        self.assertEqual(self.post("admin/notifications/broadcasts", {"title": "x", "body": "y", "audience": "all"}).status_code, 403)
        # Liiska: kaliya kuwa jaamacaddiisa.
        self.as_(self.root)
        self.post("admin/notifications/broadcasts", {"title": "B", "body": "b", "audience": "institution", "institution": str(b["inst"].pk)})
        self.as_(a["admin"])
        self.assertEqual([x["title"] for x in self.get(url).data["results"]], ["Exam"])

    def test_external_links_are_rejected(self):
        self.as_(self.root)
        for link in ("https://evil.example", "//evil.example", "javascript:alert(1)"):
            res = self.post("admin/notifications/broadcasts", {"title": "x", "body": "y", "audience": "all", "link": link})
            self.assertEqual(res.status_code, 400, link)

    def test_retract_removes_from_inboxes(self):
        self.as_(self.root)
        b = self.post("admin/notifications/broadcasts", {"title": "Oops", "body": "y", "audience": "all"}).data
        self.post(f"admin/notifications/broadcasts/{b['id']}/retract")
        self.assertEqual(Notification.objects.count(), 0)
        self.assertEqual(self.post(f"admin/notifications/broadcasts/{b['id']}/retract").status_code, 400)

    def test_institution_admin_cannot_retract_super_admin_broadcast(self):
        a = self.uni["a"]
        self.as_(self.root)
        b = self.post("admin/notifications/broadcasts",
                      {"title": "Platform", "body": "y", "audience": "institution", "institution": str(a["inst"].pk)}).data
        self.as_(a["admin"])
        url = "institution/notifications/broadcasts"
        self.assertEqual(self.get(url).data["results"], [])
        self.assertEqual(self.post(f"{url}/{b['id']}/retract").status_code, 404)
        self.assertTrue(Notification.objects.filter(broadcast_id=b["id"]).exists())
        # Kuwa uu isagu diray wuu ka noqon karaa.
        own = self.post(url, {"title": "Mine", "body": "y", "audience": "institution"}).data
        self.assertEqual(self.post(f"{url}/{own['id']}/retract").status_code, 200)


class InboxTests(RBACBase):
    def test_inbox_is_private(self):
        s, other = self.uni["a"]["student"], self.uni["b"]["student"]
        notify(s, "Mine")
        notify(other, "Theirs")
        theirs = Notification.objects.get(recipient=other)
        self.as_(s)
        self.assertEqual([n["title"] for n in self.get("notifications").data["results"]], ["Mine"])
        self.assertEqual(self.get("notifications/unread-count").data["unread"], 1)
        self.assertEqual(self.post(f"notifications/{theirs.pk}/read").status_code, 404)
        self.assertEqual(self.delete(f"notifications/{theirs.pk}").status_code, 404)
        self.post("notifications/read-all")
        self.assertEqual(self.get("notifications", unread="true").data["count"], 0)
        theirs.refresh_from_db()
        self.assertIsNone(theirs.read_at)


def switch_on():
    from core.models import SystemSetting
    from core.registry import clear_cache

    SystemSetting.objects.update_or_create(key="whatsapp_enabled", defaults={"value": True})
    clear_cache()


class WhatsAppDashboardTests(RBACBase):
    def test_super_admin_switches_whatsapp_and_sees_if_server_is_ready(self):
        self.as_(self.root)
        res = self.get("admin/settings")
        self.assertEqual(res.data["integrations"], {"whatsapp": False})
        self.assertFalse({s["key"]: s for s in res.data["settings"]}["whatsapp_enabled"]["value"])
        res = self.patch("admin/settings", {"whatsapp_enabled": True})
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["changed"], ["whatsapp_enabled"])
        with override_settings(WHATSAPP_API_URL="https://wa.invalid", WHATSAPP_API_TOKEN="t"):
            from .whatsapp import enabled

            self.assertTrue(enabled())
            self.assertEqual(self.get("admin/settings").data["integrations"], {"whatsapp": True})
            self.assertNotIn("wa.invalid", str(self.get("admin/settings").data))  # secrets never sent

    def test_others_cannot_switch_it(self):
        self.as_(self.make("plain@sores.test"))
        self.assertEqual(self.patch("admin/settings", {"whatsapp_enabled": True}).status_code, 403)
        self.assertEqual(self.get("admin/whatsapp/session").status_code, 403)
        self.assertEqual(self.post("admin/whatsapp/session", {"action": "start"}).status_code, 403)

    def test_session_when_server_not_configured(self):
        self.as_(self.root)
        res = self.get("admin/whatsapp/session")
        self.assertEqual(res.status_code, 200)
        self.assertFalse(res.data["configured"])

    @override_settings(WHATSAPP_API_URL="http://waha:3000", WHATSAPP_API_TOKEN="k")
    def test_start_shows_qr_then_connected(self):
        self.as_(self.root)
        calls = []

        def fake(method, path="", body=None, timeout=10):
            calls.append((method, path))
            if path == "/api/sessions/default":
                return {"status": "SCAN_QR_CODE"} if len(calls) < 4 else {"status": "WORKING", "me": {"id": "252612345678@c.us", "pushName": "SORES"}}
            if path.startswith("/api/default/auth/qr"):
                return {"mimetype": "image/png", "data": "QUJD"}
            return {}

        with mock.patch("notifications.whatsapp._request", side_effect=fake):
            res = self.post("admin/whatsapp/session", {"action": "start"})
            self.assertEqual(res.status_code, 200, res.data)
            self.assertEqual(res.data["status"], "SCAN_QR_CODE")
            self.assertEqual(res.data["qr"], "data:image/png;base64,QUJD")
            res = self.get("admin/whatsapp/session")
            self.assertEqual(res.data["status"], "WORKING")
            self.assertIsNone(res.data["qr"])
            self.assertEqual(res.data["me"]["id"], "252612345678@c.us")
        self.assertIn(("POST", "/api/sessions/default/start"), calls)
        self.assertNotIn("waha:3000", str(res.data))
        self.assertEqual(self.post("admin/whatsapp/session", {"action": "nope"}).status_code, 400)

    @override_settings(WHATSAPP_API_URL="http://waha:3000", WHATSAPP_API_TOKEN="k")
    def test_waha_down_is_502_not_500(self):
        self.as_(self.root)
        with mock.patch("notifications.whatsapp._request", side_effect=OSError("refused")):
            self.assertEqual(self.get("admin/whatsapp/session").status_code, 502)


class WhatsAppTests(APITestCase):
    """Phone on sign-up (optional, normalised) and the WhatsApp notice: off by default, never blocking."""

    PW = "Sores-Pass-2026"

    def register(self, **extra):
        return self.client.post("/api/v1/auth/register", {"email": "wa@example.com", "password": self.PW, **extra}, format="json")

    def test_normalize_phone(self):
        from .whatsapp import normalize_phone

        self.assertEqual(normalize_phone("+252 61-234 5678"), "+252612345678")
        self.assertEqual(normalize_phone("00252 (61) 234.5678"), "+252612345678")
        for bad in ("", None, "0612345678", "+0123456789", "+25261", "+2526123456789012", "abc"):
            self.assertIsNone(normalize_phone(bad), bad)

    def test_register_without_phone_still_works(self):
        res = self.register()
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(User.objects.get(email="wa@example.com").phone, "")

    def test_register_stores_normalised_phone_and_rejects_bad(self):
        self.assertEqual(self.register(phone="061 234 5678").status_code, 400)
        res = self.register(phone="00252 61 234 5678")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(User.objects.get(email="wa@example.com").phone, "+252612345678")

    def test_not_sent_when_disabled(self):
        with mock.patch("notifications.whatsapp._post") as post, self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(self.register(phone="+252612345678").status_code, 201)
        post.assert_not_called()

    @override_settings(WHATSAPP_API_URL="https://wa.invalid/messages", WHATSAPP_API_TOKEN="t")
    def test_configured_but_switched_off_in_dashboard_sends_nothing(self):
        with mock.patch("notifications.whatsapp._post") as post, self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(self.register(phone="+252612345678").status_code, 201)
        post.assert_not_called()

    @override_settings(WHATSAPP_API_URL="https://wa.invalid/messages", WHATSAPP_API_TOKEN="t")
    def test_sent_after_commit_and_api_errors_never_break_sign_up(self):
        switch_on()

        class Inline:  # run the background thread inline so the test can see it
            def __init__(self, target, args, daemon):
                self.target, self.args = target, args

            def start(self):
                self.target(*self.args)

        with mock.patch("notifications.whatsapp.threading.Thread", Inline), \
                mock.patch("notifications.whatsapp.urllib.request.urlopen", side_effect=OSError("down")) as urlopen, \
                self.captureOnCommitCallbacks(execute=True):
            res = self.register(phone="+252612345678")
        self.assertEqual(res.status_code, 201, res.data)
        req = urlopen.call_args.args[0]  # WAHA (default provider)
        self.assertEqual(req.full_url, "https://wa.invalid/messages/api/sendText")
        self.assertEqual(req.get_header("X-api-key"), "t")
        self.assertEqual(json.loads(req.data), {"session": "default", "chatId": "252612345678@c.us", "text": mock.ANY})

    @override_settings(WHATSAPP_API_URL="https://graph.facebook.com/v21.0/1/messages", WHATSAPP_API_TOKEN="t")
    def test_meta_cloud_api_body(self):
        from .whatsapp import _post

        with mock.patch("notifications.whatsapp.urllib.request.urlopen") as urlopen:
            urlopen.return_value.__enter__.return_value.read.return_value = b"{}"
            _post("+252612345678", "hi")
        req = urlopen.call_args.args[0]
        self.assertEqual(req.get_header("Authorization"), "Bearer t")
        self.assertEqual(json.loads(req.data)["to"], "252612345678")


@override_settings(WHATSAPP_WEBHOOK_SECRET="s3cret", PUBLIC_API_URL="https://sores.so/api/v1")
class WhatsAppRepliesTests(RBACBase):
    """Replies people send to the SORES number: stored from WAHA's webhook, listed for the Super Admin."""

    def event(self, **payload):
        base = {"id": "false_252612345678@c.us_ABC", "timestamp": 1767000000, "from": "252612345678@c.us",
                "fromMe": False, "body": "Mahadsanid!", "hasMedia": False, "_data": {"notifyName": "Asha"}}
        return {"event": "message", "session": "default", "payload": {**base, **payload}}

    def hook(self, data, token="s3cret"):
        self.client.credentials()
        return self.client.post(f"/api/v1/whatsapp/webhook?token={token}", data, format="json")

    def test_reply_is_stored_once_and_linked_to_the_account(self):
        from .models import WhatsAppMessage

        asha = self.make("asha@sores.test", phone="+252612345678")
        self.assertEqual(self.hook(self.event()).status_code, 200)
        self.assertEqual(self.hook(self.event()).status_code, 200)  # WAHA retry: still one row
        m = WhatsAppMessage.objects.get()
        self.assertEqual((m.phone, m.name, m.body, m.user), ("+252612345678", "Asha", "Mahadsanid!", asha))

        self.as_(self.root)
        res = self.get("admin/whatsapp/messages")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["count"], 1)
        self.assertEqual(res.data["results"][0]["user"]["email"], "asha@sores.test")
        self.assertEqual(self.get("admin/whatsapp/messages", search="nothing").data["count"], 0)

    def test_wrong_token_and_skipped_events(self):
        from .models import WhatsAppMessage

        self.assertEqual(self.hook(self.event(), token="nope").status_code, 403)
        self.assertEqual(self.hook(self.event(), token="").status_code, 403)
        self.hook(self.event(id="a", fromMe=True))  # our own message
        self.hook(self.event(id="b", **{"from": "12036304@g.us"}))  # a group
        self.hook({"event": "session.status", "payload": {}})
        self.hook(["not", "an", "object"])
        self.assertEqual(WhatsAppMessage.objects.count(), 0)

    def test_only_settings_managers_see_replies(self):
        self.as_(self.make("plain@sores.test"))
        self.assertEqual(self.get("admin/whatsapp/messages").status_code, 403)

    @override_settings(WHATSAPP_API_URL="http://waha:3000", WHATSAPP_API_TOKEN="k")
    def test_linked_session_gets_the_webhook_added(self):
        from . import whatsapp

        calls = []

        def fake(method, path="", body=None, timeout=10):
            calls.append((method, path, body))
            return {"status": "WORKING", "config": {}} if method == "GET" else {}

        with mock.patch("notifications.whatsapp._request", side_effect=fake):
            whatsapp.session_status()
        put = [c for c in calls if c[0] == "PUT"]
        self.assertEqual(put[0][2]["config"]["webhooks"][0]["url"], "https://sores.so/api/v1/whatsapp/webhook?token=s3cret")
