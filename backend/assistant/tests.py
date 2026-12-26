from types import SimpleNamespace
from unittest import mock

from django.contrib.auth import get_user_model
from django.test import override_settings
from rest_framework.test import APITestCase
from billing.testing import give_plan

from research.literature import AIUnavailable

from . import agent, views

User = get_user_model()


@override_settings(GEMINI_API_KEY="")  # no agent: these test the Claude path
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


def _gemini_answer(*parts, finish="STOP"):
    return {"candidates": [{"content": {"role": "model", "parts": list(parts)}, "finishReason": finish}]}


PAPER = {"title": "Drought and pastoralism in Somalia", "authors": ["A. Ali"], "year": 2022, "venue": "J. Arid Env.",
         "doi": "10.1/drought", "url": "https://doi.org/10.1/drought", "citations": 12, "abstract": "We study droughts."}


@override_settings(GEMINI_API_KEY="test-key")
class ChatAgentTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="g@example.com", full_name="G", password="Sores-Pass-2026")
        give_plan(self.user, "pro")
        self.client.force_authenticate(self.user)

    def ask(self, text="How do droughts affect pastoralists?"):
        return self.client.post("/api/v1/chat", {"messages": [{"role": "user", "content": text}]}, format="json")

    def test_direct_answer_makes_no_tool_call(self):
        with mock.patch.object(agent, "gemini_generate", return_value=_gemini_answer({"text": "Hello!"})) as gen, \
                mock.patch.object(agent.papers, "search") as search:
            res = self.ask("hi")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data, {"role": "assistant", "content": "Hello!", "truncated": False})
        search.assert_not_called()
        body = gen.call_args.args[0]
        self.assertEqual(body["contents"], [{"role": "user", "parts": [{"text": "hi"}]}])
        self.assertIn("tools", body)

    def test_tool_call_searches_papers_then_answers(self):
        call = {"functionCall": {"name": "search_papers", "args": {"query": "drought pastoralism Somalia", "from_year": 2015}},
                "thoughtSignature": "sig"}
        answers = [_gemini_answer(call), _gemini_answer({"text": "Droughts cut herd sizes (Ali, 2022)."})]
        with mock.patch.object(agent, "gemini_generate", side_effect=answers) as gen, \
                mock.patch.object(agent.papers, "search", return_value={"results": [PAPER] * 8}) as search:
            res = self.ask()
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["content"], "Droughts cut herd sizes (Ali, 2022).")
        search.assert_called_once_with("drought pastoralism Somalia", from_year=2015, user=self.user)
        second = gen.call_args_list[1].args[0]["contents"]
        self.assertEqual(second[1], {"role": "model", "parts": [call]})  # model turn echoed unchanged
        result = second[2]["parts"][0]["functionResponse"]
        self.assertEqual(result["name"], "search_papers")
        self.assertEqual(len(result["response"]["papers"]), 5)
        self.assertEqual(result["response"]["papers"][0]["doi"], "10.1/drought")

    def test_searches_are_capped(self):
        call = _gemini_answer({"functionCall": {"name": "search_papers", "args": {"query": "x"}}})
        answers = [call, call, call, _gemini_answer({"text": "Done."})]
        with mock.patch.object(agent, "gemini_generate", side_effect=answers) as gen, \
                mock.patch.object(agent.papers, "search", return_value={"results": [PAPER]}) as search:
            res = self.ask()
        self.assertEqual((res.status_code, res.data["content"]), (200, "Done."))
        self.assertEqual(search.call_count, 3)
        self.assertNotIn("tools", gen.call_args_list[-1].args[0])  # after 3 searches: no tools, must answer

    def test_search_limit_goes_back_to_the_model(self):
        call = _gemini_answer({"functionCall": {"name": "search_papers", "args": {"query": "x"}}})
        with mock.patch.object(agent, "gemini_generate", side_effect=[call, _gemini_answer({"text": "Sorry."})]) as gen, \
                mock.patch.object(agent.papers, "search", side_effect=agent.papers.SearchLimit()):
            res = self.ask()
        self.assertEqual((res.status_code, res.data["content"]), (200, "Sorry."))
        self.assertIn("error", gen.call_args_list[1].args[0]["contents"][2]["parts"][0]["functionResponse"]["response"])

    def test_truncated_flag(self):
        with mock.patch.object(agent, "gemini_generate", return_value=_gemini_answer({"text": "Long"}, finish="MAX_TOKENS")):
            res = self.ask()
        self.assertTrue(res.data["truncated"])

    def test_gemini_failure_falls_back_to_claude(self):
        fake = mock.Mock()
        fake.beta.messages.create.return_value = SimpleNamespace(
            stop_reason="end_turn", content=[SimpleNamespace(type="text", text="From Claude")]
        )
        for failure in (AIUnavailable("gemini: 503"), lambda *a, **k: {"candidates": []}):
            with mock.patch.object(agent, "gemini_generate", side_effect=failure), \
                    mock.patch.object(views, "get_client", return_value=fake):
                res = self.ask()
            self.assertEqual((res.status_code, res.data["content"]), (200, "From Claude"))

    def test_plan_and_validation_unchanged(self):
        with mock.patch.object(agent, "gemini_generate") as gen:
            give_plan(self.user, "free")
            self.assertEqual(self.ask().data["code"], "plan_feature")
            give_plan(self.user, "pro")
            res = self.client.post("/api/v1/chat", {"messages": [{"role": "assistant", "content": "hi"}]}, format="json")
            self.assertEqual(res.status_code, 400)
        gen.assert_not_called()
