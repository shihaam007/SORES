"""Writer agent (thesis/agents/writer.py): sections, citations, fallback, context and summary."""

from unittest import mock

from research.literature import AIUnavailable
from thesis.agents import llm, outline, writer
from thesis.models import Chapter, ChapterVersion, Decision

from .base import ThesisBase


def fake_writer(calls=None):
    """A write_json stand-in: section prompts get a body, summary prompts get a summary."""

    def write(system, user, max_tokens=4000):
        if calls is not None:
            calls.append((system, user))
        if '"summary"' in system:
            return {"summary": "Short summary of the chapter."}, {"provider": "openai", "input_tokens": 10,
                                                                   "output_tokens": 5}
        return {"body_markdown": "Text of the section [1] and [Add: local figure]."}, {
            "provider": "openai", "input_tokens": 100, "output_tokens": 50}

    return write


class WriterTests(ThesisBase):
    def setUp(self):
        super().setUp()
        self.thesis = self.new_thesis(details={"study_area": "Baidoa district"}, requirements="Use Times New Roman.")

    def test_write_chapter_saves_every_section_and_summary(self):
        calls = []
        with mock.patch.object(llm, "write_json", side_effect=fake_writer(calls)):
            version, usage = writer.write_chapter(self.thesis, 1)
        self.assertEqual([s["key"] for s in version.sections], outline.keys(1))
        self.assertEqual(version.origin, ChapterVersion.Origin.AI)
        self.assertEqual(version.summary, "Short summary of the chapter.")
        self.assertEqual(len(calls), len(outline.keys(1)) + 1)
        self.assertEqual(usage["input_tokens"], 100 * len(outline.keys(1)) + 10)
        # No papers yet: the invented citation [1] is removed, the student's marker stays.
        body = version.sections[0]["body_markdown"]
        self.assertNotIn("[1]", body)
        self.assertIn("[Add: local figure]", body)
        self.assertEqual(version.sections[0]["citations"], [])
        ch = Chapter.objects.get(thesis=self.thesis, number=1)
        self.assertEqual((ch.status, ch.current_version_id), (Chapter.Status.DRAFT, version.pk))

    def test_context_has_settings_details_decisions_and_quoted_requirements(self):
        Decision.objects.create(thesis=self.thesis, stage="ch1", text="Use a cross-sectional design.")
        calls = []
        with mock.patch.object(llm, "write_json", side_effect=fake_writer(calls)):
            writer.write_chapter(self.thesis, 1)
        system, user = calls[0]
        self.assertIn("Never invent", system)
        self.assertIn("do not cite any source", system)
        self.assertIn("Malaria in Baidoa", user)
        self.assertIn("Baidoa district", user)
        self.assertIn("cross-sectional design", user)
        self.assertIn('<data name="university_requirements">', user)
        # Later sections see what was written before them in the same chapter.
        self.assertIn("this_chapter_so_far", calls[1][1])

    def test_rewrite_section_changes_only_that_section(self):
        with mock.patch.object(llm, "write_json", side_effect=fake_writer()):
            first, _ = writer.write_chapter(self.thesis, 1)

        def other(system, user, max_tokens=4000):
            if '"summary"' in system:
                return {"summary": "New summary"}, {"provider": "gemini"}
            self.assertIn("current_text_of_this_section", user)
            self.assertIn("more specific", user)
            return {"body_markdown": "A sharper problem statement."}, {"provider": "gemini"}

        with mock.patch.object(llm, "write_json", side_effect=other):
            second, _ = writer.rewrite_section(self.thesis, 1, "problem", instruction="Make it more specific")
        self.assertEqual(second.number, first.number + 1)
        self.assertEqual(second.origin, ChapterVersion.Origin.REGENERATE_SECTION)
        before = {s["key"]: s["body_markdown"] for s in first.sections}
        after = {s["key"]: s["body_markdown"] for s in second.sections}
        self.assertEqual(after["problem"], "A sharper problem statement.")
        self.assertEqual({k: v for k, v in after.items() if k != "problem"},
                         {k: v for k, v in before.items() if k != "problem"})
        self.assertTrue(Decision.objects.filter(thesis=self.thesis, kind="instruction",
                                                text__contains="more specific").exists())

    def test_falls_back_to_gemini_when_openai_fails(self):
        with mock.patch.object(llm, "call_openai", side_effect=AIUnavailable("openai: no key")), \
                mock.patch.object(llm, "call_gemini",
                                  return_value=('{"body_markdown": "From Gemini"}',
                                                {"provider": "gemini", "input_tokens": 3, "output_tokens": 4})):
            data, usage = llm.write_json("system", "user")
        self.assertEqual((data["body_markdown"], usage["provider"]), ("From Gemini", "gemini"))

    def test_dropped_connection_is_retried_not_a_crash(self):
        import http.client
        from django.test import override_settings
        answer = {"candidates": [{"content": {"parts": [{"text": '{"ok": true}'}]}}],
                  "usageMetadata": {"promptTokenCount": 5, "candidatesTokenCount": 2}}
        drop = http.client.RemoteDisconnected("Remote end closed connection without response")
        with override_settings(GEMINI_API_KEY="k", OPENAI_API_KEY="k"), mock.patch.object(llm.time, "sleep"):
            with mock.patch.object(llm, "_post", side_effect=[drop, answer]):
                text, usage = llm.call_gemini("s", "u", 10)
            self.assertEqual((text, usage["output_tokens"]), ('{"ok": true}', 2))
            with mock.patch.object(llm, "_post", side_effect=drop):
                with self.assertRaises(AIUnavailable):
                    llm.call_openai("s", "u", 10)
                with self.assertRaises(AIUnavailable):
                    llm.call_gemini("s", "u", 10)

    def test_busy_gemini_waits_and_tries_again(self):
        import urllib.error
        from django.test import override_settings
        answer = {"candidates": [{"content": {"parts": [{"text": '{"ok": true}'}]}}], "usageMetadata": {}}
        busy = urllib.error.HTTPError("u", 503, "busy", {}, None)
        with override_settings(GEMINI_API_KEY="k"), mock.patch.object(llm.time, "sleep") as sleep, \
                mock.patch.object(llm, "_post", side_effect=[busy, busy, answer]) as post:
            text, _ = llm.call_gemini("s", "u", 10)
        self.assertEqual(text, '{"ok": true}')
        self.assertEqual(post.call_count, 3)  # all on the main model, before the backup
        self.assertEqual([c.args[0] for c in sleep.call_args_list], list(llm.GEMINI_WAITS[1:]))

    def test_no_provider_raises_writer_unavailable(self):
        with mock.patch.object(llm, "call_openai", side_effect=AIUnavailable("x")), \
                mock.patch.object(llm, "call_gemini", side_effect=AIUnavailable("y")):
            with self.assertRaises(writer.WriterUnavailable):
                writer.write_chapter(self.thesis, 1)
        self.assertEqual(ChapterVersion.objects.filter(chapter__thesis=self.thesis).count(), 0)

    def test_approved_summaries_reach_later_chapters(self):
        v = ChapterVersion.objects.create(chapter=Chapter.objects.get(thesis=self.thesis, number=1), number=1,
                                          origin="ai", sections=[], summary="Objective: assess malaria knowledge.")
        Chapter.objects.filter(thesis=self.thesis, number=1).update(approved_version=v)
        self.assertIn("assess malaria knowledge", writer.context(self.thesis, 2))
        self.assertNotIn("assess malaria knowledge", writer.context(self.thesis, 1))

    def test_clean_citations(self):
        self.assertEqual(writer.clean_citations("A [1, 7]. B [9]. C [2-4].", {1, 3}), "A [1]. B. C [3].")
