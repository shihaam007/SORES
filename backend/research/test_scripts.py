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
