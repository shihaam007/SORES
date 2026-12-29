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


def _json_answer(obj):
    import json
    return _gemini_answer({"text": json.dumps(obj)})


def paper(i, **extra):
    return {"id": f"W{i}", "title": f"Paper {i} on drought and schooling", "authors": ["A. Ali"], "year": 2020 + i % 5,
            "venue": "J. Arid Env.", "doi": f"10.1/p{i}", "url": f"https://doi.org/10.1/p{i}", "pdf_url": "",
            "open_access": False, "citations": 10 * i,
            "abstract": f"Droughts reduced school attendance by {i}0 percent in pastoral areas. Girls were hit hardest.",
            **extra}


SEARCH = {"functionCall": {"name": "search_papers", "args": {"query": "drought school attendance Somalia"}}, "thoughtSignature": "sig"}


@override_settings(GEMINI_API_KEY="test-key")
class ChatAgentTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="g@example.com", full_name="G", password="Sores-Pass-2026")
        give_plan(self.user, "pro")
        self.client.force_authenticate(self.user)

    def ask(self, *texts):
        msgs = [{"role": "user", "content": t} for t in (texts or ["How does drought affect school attendance?"])]
        return self.client.post("/api/v1/chat", {"messages": msgs}, format="json")

    def test_direct_answer_makes_no_tool_call(self):
        with mock.patch.object(agent, "gemini_generate", return_value=_gemini_answer({"text": "Hello!"})) as gen, \
                mock.patch.object(agent.papers, "search") as search:
            res = self.ask("hi")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data, {"role": "assistant", "content": "Hello!", "truncated": False, "papers": [], "results": 0})
        search.assert_not_called()
        self.assertEqual(gen.call_count, 1)  # nothing cited: no takeaway call
        body = gen.call_args.args[0]
        self.assertEqual(body["contents"], [{"role": "user", "parts": [{"text": "hi"}]}])
        self.assertIn("tools", body)

    def test_cited_papers_are_renumbered_enriched_and_quotes_verified(self):
        found = {"count": 812, "results": [paper(i) for i in range(1, 9)]}
        text = "## Drought and school\nDroughts cut attendance [3], girls most [5][3]. A made-up source [42]."
        enriched = {"papers": [
            {"n": 1, "takeaway": "Drought lowered attendance.", "quotes": ["Droughts reduced school attendance by 30 percent", "an invented quote that is not there"]},
            {"n": 2, "takeaway": "Girls were most affected.", "quotes": []},
        ]}
        answers = [_gemini_answer(SEARCH), _gemini_answer({"text": text}), _json_answer(enriched)]
        with mock.patch.object(agent, "gemini_generate", side_effect=answers) as gen, \
                mock.patch.object(agent.papers, "search", return_value=found) as search:
            res = self.ask()
        self.assertEqual(res.status_code, 200, res.data)
        search.assert_called_once_with("drought school attendance Somalia", from_year=None, user=self.user)
        self.assertEqual(res.data["content"], "## Drought and school\nDroughts cut attendance [1], girls most [2][1]. A made-up source.")
        self.assertEqual(res.data["results"], 812)
        first, second = res.data["papers"]
        self.assertEqual((first["n"], first["id"], second["n"], second["id"]), (1, "W3", 2, "W5"))
        self.assertEqual(first["quotes"], ["Droughts reduced school attendance by 30 percent"])  # invented one dropped
        self.assertEqual(first["takeaway"], "Drought lowered attendance.")
        # The model saw 6 numbered papers and its turn went back unchanged.
        second_call = gen.call_args_list[1].args[0]["contents"]
        self.assertEqual(second_call[1], {"role": "model", "parts": [SEARCH]})
        listed = second_call[2]["parts"][0]["functionResponse"]["response"]["papers"]
        self.assertEqual([p["n"] for p in listed], [1, 2, 3, 4, 5, 6])

    def test_takeaway_falls_back_to_the_abstract(self):
        answers = [_gemini_answer(SEARCH), _gemini_answer({"text": "Attendance fell [1]."}), AIUnavailable("gemini: 503")]
        with mock.patch.object(agent, "gemini_generate", side_effect=answers), \
                mock.patch.object(agent.papers, "search", return_value={"results": [paper(1, title="A systematic review of drought")]}):
            res = self.ask()
        p = res.data["papers"][0]
        self.assertEqual(p["takeaway"], "Droughts reduced school attendance by 10 percent in pastoral areas.")
        self.assertEqual((p["quotes"], p["study_type"]), ([], "Systematic review"))

    def test_every_unanswered_question_is_sent(self):
        with mock.patch.object(agent, "gemini_generate", return_value=_gemini_answer({"text": "Both answered."})) as gen:
            res = self.ask("How does drought affect school attendance?", "AI tools for content creation", "AI tools for content creation")
        self.assertEqual(res.status_code, 200, res.data)
        sent = gen.call_args.args[0]["contents"]
        self.assertEqual(len(sent), 1)  # one user turn: Gemini needs turns to alternate
        text = sent[0]["parts"][0]["text"]
        self.assertIn("1. How does drought affect school attendance?", text)
        self.assertIn("2. AI tools for content creation", text)
        self.assertNotIn("3.", text)  # the same question twice is asked once

    def test_searches_are_capped(self):
        call = _gemini_answer({"functionCall": {"name": "search_papers", "args": {"query": "x"}}})
        answers = [call, call, call, _gemini_answer({"text": "Done."})]
        with mock.patch.object(agent, "gemini_generate", side_effect=answers) as gen, \
                mock.patch.object(agent.papers, "search", return_value={"results": [paper(1)]}) as search:
            res = self.ask()
        self.assertEqual((res.status_code, res.data["content"]), (200, "Done."))
        self.assertEqual(search.call_count, 3)
        self.assertNotIn("tools", gen.call_args_list[-1].args[0])  # after 3 searches: no tools, must answer

    def test_time_budget_stops_searching(self):
        with mock.patch.object(agent, "gemini_generate", return_value=_gemini_answer({"text": "Quick answer."})) as gen, \
                mock.patch.object(agent, "SEARCH_BUDGET_S", -1):
            res = self.ask()
        self.assertEqual(res.data["content"], "Quick answer.")
        self.assertNotIn("tools", gen.call_args.args[0])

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
            self.assertEqual((res.status_code, res.data["content"], res.data["papers"]), (200, "From Claude", []))

    def test_plan_and_validation_unchanged(self):
        with mock.patch.object(agent, "gemini_generate") as gen:
            give_plan(self.user, "free")
            self.assertEqual(self.ask().data["code"], "plan_feature")
            give_plan(self.user, "pro")
            res = self.client.post("/api/v1/chat", {"messages": [{"role": "assistant", "content": "hi"}]}, format="json")
            self.assertEqual(res.status_code, 400)
        gen.assert_not_called()


class AgentCleanupTests(APITestCase):
    def test_template_headings_are_cleaned(self):
        text, _ = agent.finish("## <a Drought and School>\n\nText.\n\n### <Economic Pressures>\n\n### ### Twice", [])
        self.assertEqual(text, "## Drought and School\n\nText.\n\n### Economic Pressures\n\n### Twice")

    def test_remarks_about_the_abstract_are_not_takeaways(self):
        p = {**paper(1), "n": 1}
        with mock.patch.object(agent, "gemini_generate", return_value=_json_answer(
                {"papers": [{"n": 1, "takeaway": "The provided abstract does not contain information about it.", "quotes": []}]})):
            out = agent.enrich("q", [p], "English")
        self.assertEqual(out[0]["takeaway"], "Droughts reduced school attendance by 10 percent in pastoral areas.")

    def test_grouped_citations_are_split_and_renumbered(self):
        found = [{**paper(i), "n": i} for i in range(1, 7)]
        text, cited = agent.finish("A [2, 5]. B [3-4]. C [5].", found)
        self.assertEqual(text, "A [1][2]. B [3][4]. C [2].")
        self.assertEqual([p["id"] for p in cited], ["W2", "W5", "W3", "W4"])


class ChatPinsTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="p@example.com", full_name="P", password="Sores-Pass-2026")
        self.other = User.objects.create_user(email="q@example.com", full_name="Q", password="Sores-Pass-2026")
        self.client.force_authenticate(self.user)

    def test_pin_and_unpin_are_kept_on_the_account(self):
        self.assertEqual(self.client.get("/api/v1/chat/pins").data, {"pinned": []})
        self.client.post("/api/v1/chat/pins", {"id": "chat-a", "pinned": True}, format="json")
        res = self.client.post("/api/v1/chat/pins", {"id": "chat-b", "pinned": True}, format="json")
        self.assertEqual(res.data["pinned"], ["chat-b", "chat-a"])  # newest pin first
        res = self.client.post("/api/v1/chat/pins", {"id": "chat-b", "pinned": False}, format="json")
        self.assertEqual(res.data["pinned"], ["chat-a"])
        self.user.refresh_from_db()
        self.assertEqual(self.user.pinned_chats, ["chat-a"])

    def test_only_the_signed_in_users_own_list(self):
        self.other.pinned_chats = ["theirs"]
        self.other.save(update_fields=["pinned_chats"])
        self.client.post("/api/v1/chat/pins", {"id": "mine", "pinned": True}, format="json")
        self.assertEqual(self.client.get("/api/v1/chat/pins").data["pinned"], ["mine"])
        self.other.refresh_from_db()
        self.assertEqual(self.other.pinned_chats, ["theirs"])

    def test_bad_input_and_signed_out(self):
        for body in ({"id": "a b", "pinned": True}, {"id": "x" * 65, "pinned": True}, {"id": "a", "pinned": "yes"}, {}):
            self.assertEqual(self.client.post("/api/v1/chat/pins", body, format="json").status_code, 400, body)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get("/api/v1/chat/pins").status_code, 401)
