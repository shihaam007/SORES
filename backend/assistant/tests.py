from types import SimpleNamespace
from unittest import mock

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase
from billing.testing import give_plan

from . import views

User = get_user_model()


class ChatApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="c@example.com", full_name="C", password="Sores-Pass-2026")
        give_plan(self.user, "pro")  # the assistant is a Pro feature
        self.client.force_authenticate(self.user)

    def test_free_and_plus_plans_cannot_use_the_assistant(self):
        for tier in ("free", "plus"):
            give_plan(self.user, tier)
            res = self.client.post("/api/v1/chat", {"messages": [{"role": "user", "content": "hi"}]}, format="json")
            self.assertEqual((res.status_code, res.data["code"]), (403, "plan_feature"), tier)

    def test_requires_auth(self):
        self.client.force_authenticate(None)
        res = self.client.post("/api/v1/chat", {"messages": [{"role": "user", "content": "hi"}]}, format="json")
        self.assertEqual(res.status_code, 401)

    def test_last_message_must_be_user(self):
        res = self.client.post("/api/v1/chat", {"messages": [{"role": "assistant", "content": "hi"}]}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_reply(self):
        fake = mock.Mock()
        fake.beta.messages.create.return_value = SimpleNamespace(
            stop_reason="end_turn", content=[SimpleNamespace(type="text", text="Hello!")]
        )
        with mock.patch.object(views, "get_client", return_value=fake):
            res = self.client.post("/api/v1/chat", {"messages": [{"role": "user", "content": "hi"}]}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["content"], "Hello!")
        kwargs = fake.beta.messages.create.call_args.kwargs
        self.assertEqual(kwargs["model"], "claude-opus-5-5")
        self.assertEqual(kwargs["messages"], [{"role": "user", "content": "hi"}])

    def test_refusal(self):
        fake = mock.Mock()
        fake.beta.messages.create.return_value = SimpleNamespace(stop_reason="refusal", content=[])
        with mock.patch.object(views, "get_client", return_value=fake):
            res = self.client.post("/api/v1/chat", {"messages": [{"role": "user", "content": "x"}]}, format="json")
        self.assertEqual(res.status_code, 422)
        self.assertEqual(res.data["code"], "refused")

    def test_not_configured(self):
        fake = mock.Mock()
        fake.beta.messages.create.side_effect = TypeError("Could not resolve authentication method.")
        with mock.patch.object(views, "get_client", return_value=fake):
            res = self.client.post("/api/v1/chat", {"messages": [{"role": "user", "content": "x"}]}, format="json")
        self.assertEqual(res.status_code, 503)
        self.assertEqual(res.data["code"], "not_configured")
