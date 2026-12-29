from accounts.testing import RBACBase


class ScriptTests(RBACBase):
    def test_private_drafts(self):
        self.as_(self.uni["a"]["student"])
        draft = {"title": "Gaheyr", "body": ".LAB\n@ALI\nAsc!\n"}
        created = self.post("scripts", draft)
        self.assertEqual(created.status_code, 201, created.data)
        path = f"scripts/{created.data['id']}"
        self.assertEqual(self.get(path).data["body"], draft["body"])
        self.assertNotIn("body", self.get("scripts").data[0])
        self.assertEqual(self.patch(path, {"title": "Lab"}).status_code, 200)
        self.as_(self.uni["b"]["student"])
        self.assertEqual(self.get("scripts").data, [])
        self.assertEqual(self.get(path).status_code, 404)
        self.assertEqual(self.patch(path, draft).status_code, 404)


class DirectorTests(RBACBase):
    def test_scene_context(self):
        from unittest.mock import patch
        self.as_(self.uni["a"]["student"])
        params = {"provider": "groq", "language": "so", "task": "rewrite"}
        with self.settings(STUDIO_GROQ_KEY="fake"), patch("research.director._post") as post:
            self.assertEqual(self.post("scripts/director", params).status_code, 400)
            post.assert_not_called()
            post.return_value = {"choices": [{"finish_reason": "stop", "message": {"content": "! New"}}]}
            params["context"] = ". INT. LAB\n! Old"
            result = self.post("scripts/director", params)
            self.assertEqual(result.data["body"], ". INT. LAB\n! New")
            self.assertIn("Old", post.call_args.args[1]["messages"][1]["content"])
            params["task"] = "continue"
            self.assertEqual(self.post("scripts/director", params).data["body"], "! New")
            params.update(task="create", prompt="A library")
            self.post("scripts/director", params)
            self.assertNotIn("Old", post.call_args.args[1]["messages"][1]["content"])

    def test_automatic_routing(self):
        from unittest.mock import patch
        self.as_(self.uni["a"]["student"])
        with self.settings(STUDIO_GROQ_KEY="g", STUDIO_GEMINI_KEY="m"), patch("research.director.generate") as call:
            call.return_value = "! Done"
            for task, size, expected in [
                ("create", 0, "gemini"), ("continue", 40, "gemini"),
                ("rewrite", 4000, "groq"), ("rewrite", 4001, "gemini"),
            ]:
                data = {"language": "so", "task": task, "prompt": "Test", "context": "a" * size}
                self.assertEqual(self.post("scripts/director", data).status_code, 200)
                self.assertEqual(call.call_args.args[0]["provider"], expected)
            call.reset_mock()
            call.side_effect = [TimeoutError(), "! Done"]
            self.assertEqual(self.post("scripts/director", data).status_code, 200)
            self.assertEqual([c.args[0]["provider"] for c in call.call_args_list], ["gemini", "groq"])

    def test_free_ai_used_up(self):
        from unittest.mock import patch
        from urllib.error import HTTPError
        self.as_(self.uni["a"]["student"])
        brief = {"language": "so", "task": "create", "prompt": "Test"}

        def failed(code):
            return HTTPError("https://ai.test", code, "", {}, None)

        with self.settings(STUDIO_GROQ_KEY="g", STUDIO_GEMINI_KEY="m"), patch("research.director.generate") as call:
            call.side_effect = [failed(429), "! Done"]  # the other free provider still answers
            self.assertEqual(self.post("scripts/director", brief).status_code, 200)
            for codes in [(429, 429), (429, 503), (503, 429)]:
                call.side_effect = [failed(c) for c in codes]
                reply = self.post("scripts/director", brief)
                self.assertEqual((reply.status_code, reply.data["detail"]), (429, "ai_credits_used"))
            call.side_effect = [failed(503), failed(503)]
            self.assertEqual(self.post("scripts/director", brief).data["detail"], "provider_unavailable")
