"""US7: chapter versions (list, open, restore) and resuming a thesis where it was left."""

from thesis.models import Chapter, ChapterVersion, Decision, GenerationJob

from .base import ThesisBase


def sections(text):
    return [{"key": "background", "title": "Background", "body_markdown": text}]


class VersionApiTests(ThesisBase):
    def setUp(self):
        super().setUp()
        self.give_access(self.student)
        self.as_(self.student)
        self.thesis = self.new_thesis()
        self.url = f"thesis/theses/{self.thesis.pk}/chapters/1"
        self.write_version(self.thesis, 1, sections("first draft words"))  # v1
        self.approve(self.thesis, 1)  # v2 approved
        self.write_version(self.thesis, 1, sections("third version"))  # v3 current draft

    def test_list_newest_first_with_flags(self):
        res = self.get(f"{self.url}/versions")
        self.assertEqual(res.status_code, 200)
        self.assertEqual([v["number"] for v in res.data], [3, 2, 1])
        self.assertTrue(res.data[0]["is_current"])
        self.assertTrue(res.data[1]["is_approved"])
        self.assertFalse(res.data[2]["is_current"] or res.data[2]["is_approved"])
        self.assertEqual(res.data[2]["words"], 3)
        self.assertNotIn("sections", res.data[0])  # the list carries no text

    def test_open_one_version(self):
        res = self.get(f"{self.url}/versions/1")
        self.assertEqual(res.data["sections"][0]["body_markdown"], "first draft words")
        self.assertFalse(res.data["is_current"])
        self.assertEqual(self.get(f"{self.url}/versions/99").status_code, 404)

    def test_restore_makes_a_new_draft_and_keeps_the_approved_version(self):
        res = self.post(f"{self.url}/versions/1/restore")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["current"]["number"], 4)
        self.assertEqual(res.data["current"]["origin"], "restore")
        self.assertEqual(res.data["current"]["sections"][0]["body_markdown"], "first draft words")
        self.assertEqual(res.data["approved_version"], 2)
        ch = Chapter.objects.get(thesis=self.thesis, number=1)
        self.assertEqual(ch.status, Chapter.Status.DRAFT)
        self.assertEqual(ch.approved_version.number, 2)
        self.assertEqual(ChapterVersion.objects.get(chapter=ch, number=1).sections[0]["body_markdown"],
                         "first draft words")  # versions are never edited
        self.assertEqual(ch.versions.count(), 4)
        self.assertTrue(Decision.objects.filter(thesis=self.thesis, text__contains="version 1 restored as version 4").exists())
        # restoring the current draft again is refused
        again = self.post(f"{self.url}/versions/4/restore")
        self.assertEqual(again.status_code, 409)
        self.assertEqual(again.data["code"], "already_current")

    def test_approving_a_restored_version_flags_later_chapters(self):
        self.approve(self.thesis, 2)
        self.post(f"{self.url}/versions/1/restore")
        res = self.post(f"{self.url}/approve", {"version": 4})
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(Chapter.objects.get(thesis=self.thesis, number=2).status, Chapter.Status.OUTDATED)
        workspace = self.get(f"thesis/theses/{self.thesis.pk}").data
        self.assertEqual([c["status"] for c in workspace["chapters"]][:2], ["approved", "outdated"])

    def test_refused_while_a_job_runs_and_for_others(self):
        GenerationJob.objects.create(thesis=self.thesis, kind=GenerationJob.Kind.CHAPTER, target={"chapter": 1},
                                     status=GenerationJob.Status.RUNNING)
        self.assertEqual(self.post(f"{self.url}/versions/1/restore").status_code, 409)
        GenerationJob.objects.all().delete()
        self.give_access(self.other)
        self.as_(self.other)
        self.assertEqual(self.get(f"{self.url}/versions").status_code, 404)
        self.assertEqual(self.post(f"{self.url}/versions/1/restore").status_code, 404)

    def test_resume_from_another_session(self):
        # a second sign-in (fresh client) sees the same stage, versions and decisions
        self.client.logout()
        self.as_(self.student)
        workspace = self.get(f"thesis/theses/{self.thesis.pk}").data
        self.assertEqual(workspace["stage"], self.thesis.stage)
        self.assertEqual(workspace["chapters"][0]["current_version"], 3)
        self.assertEqual(workspace["chapters"][0]["approved_version"], 2)
        self.assertEqual(workspace["chapters"][0]["versions"], 3)


class NoteCodeTests(ThesisBase):
    """Agent notes carry a code and values, so the page can show them in the reader's language."""

    def test_codes_and_values(self):
        self.give_access(self.student)
        self.as_(self.student)
        thesis = self.new_thesis()
        url = f"thesis/theses/{thesis.pk}/chapters/1"
        self.write_version(thesis, 1, sections("one"))
        self.post(f"{url}/approve", {"version": 1})
        self.write_version(thesis, 1, sections("two"))
        self.post(f"{url}/versions/1/restore")
        notes = {d["code"]: d for d in self.get(f"thesis/theses/{thesis.pk}/decisions").data if d["code"]}
        self.assertEqual(notes["approved"]["args"], {"chapter": 1, "version": 1})
        self.assertEqual(notes["restored"]["args"], {"chapter": 1, "from": 1, "to": 3})
        self.assertIn("Approved Chapter 1", notes["approved"]["text"])  # English text kept for the writer
        # a student's own decision has no code, and cannot set one
        res = self.post(f"thesis/theses/{thesis.pk}/decisions", {"text": "Use 384 mothers", "code": "approved"})
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data["code"], "")
