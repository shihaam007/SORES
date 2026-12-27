"""Workspace API (contracts/api.md "Theses", "Chapters"): intake, Chapter 1, edit, regenerate, approve."""

import io
import shutil
import tempfile
import zipfile
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings

from thesis.agents import llm, outline
from thesis.models import Chapter, ChapterVersion, GenerationJob, Thesis

from .base import ThesisBase
from .test_writer import fake_writer

INTAKE = {"title": "Knowledge of malaria prevention among mothers in Baidoa", "field": "Public health",
          "level": "bachelor", "language": "en", "university": "Uni A", "requirements": "Five chapters.",
          "details": {"study_area": "Baidoa", "population": "Mothers of children under five"}}


def docx(text):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("[Content_Types].xml", "<Types/>")
        z.writestr("word/document.xml",
                   '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
                   f"<w:p><w:r><w:t>{text}</w:t></w:r></w:p></w:body></w:document>")
    return buf.getvalue()


class ChaptersApiTests(ThesisBase):
    def setUp(self):
        super().setUp()
        self.give_access(self.student)
        self.as_(self.student)
        self.ai = mock.patch.object(llm, "write_json", side_effect=fake_writer())
        self.ai.start()
        self.addCleanup(self.ai.stop)

    def create(self, **extra):
        res = self.post("thesis/theses", {**INTAKE, **extra})
        self.assertEqual(res.status_code, 201, res.data)
        return res.data

    def test_needs_access_and_owner(self):
        self.as_(self.other)
        self.assertEqual(self.get("thesis/theses").status_code, 403)
        self.assertEqual(self.post("thesis/theses", INTAKE).data["code"], "thesis_access_required")
        self.as_(self.student)
        tid = self.create()["id"]
        self.give_access(self.other)
        self.as_(self.other)
        self.assertEqual(self.get(f"thesis/theses/{tid}").status_code, 404)
        self.assertEqual(self.get(f"thesis/theses/{tid}/chapters/1").status_code, 404)
        self.assertEqual(self.post(f"thesis/theses/{tid}/chapters/1/approve", {"version": 1}).status_code, 404)

    def test_intake_creates_thesis_and_writes_chapter_one(self):
        data = self.create()
        self.assertEqual(data["stage"], "ch1")
        self.assertEqual(data["chapters"][0]["status"], "draft")
        self.assertEqual(data["chapters"][0]["current_version"], 1)
        self.assertEqual(data["last_job"]["status"], "done")
        self.assertEqual(data["details"]["study_area"], "Baidoa")
        self.assertEqual([t["title"] for t in self.get("thesis/theses").data], [INTAKE["title"]])
        ch = self.get(f"thesis/theses/{data['id']}/chapters/1").data
        self.assertEqual([s["key"] for s in ch["current"]["sections"]], outline.keys(1))
        thesis = Thesis.objects.get(pk=data["id"])
        self.assertGreater(thesis.tokens_used, 0)

    def test_intake_validation(self):
        res = self.post("thesis/theses", {**INTAKE, "title": "Short"})
        self.assertEqual(res.status_code, 400)
        self.assertIn("title", res.data)
        res = self.post("thesis/theses", {**INTAKE, "level": "kindergarten"})
        self.assertEqual(res.status_code, 400)
        res = self.post("thesis/theses", {**INTAKE, "status": "archived"})
        self.assertEqual(res.status_code, 400)

    @override_settings(THESIS_MAX_ACTIVE=2)
    def test_max_active_theses(self):
        first = self.create()
        self.create()
        res = self.post("thesis/theses", INTAKE)
        self.assertEqual((res.status_code, res.data["code"]), (409, "thesis_max_active"))
        self.assertEqual(self.patch(f"thesis/theses/{first['id']}", {"status": "archived"}).status_code, 200)
        self.create()
        res = self.patch(f"thesis/theses/{first['id']}", {"status": "active"})
        self.assertEqual((res.status_code, res.data["code"]), (409, "thesis_max_active"))

    def test_chapter_two_locked_until_chapter_one_approved(self):
        tid = self.create()["id"]
        res = self.post(f"thesis/theses/{tid}/chapters/2/generate")
        self.assertEqual((res.status_code, res.data["needs"]), (409, "approve_chapter_1"))
        res = self.post(f"thesis/theses/{tid}/chapters/2/approve", {"version": 1})
        self.assertEqual(res.status_code, 409)
        res = self.post(f"thesis/theses/{tid}/chapters/1/approve", {"version": 1})
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["thesis"]["stage"], "research")
        self.assertEqual(res.data["chapter"]["approved_version"], 1)
        self.assertIn("research", res.data["thesis"]["next_actions"])
        # Chapter 2 now waits for papers (US3), not for Chapter 1.
        res = self.post(f"thesis/theses/{tid}/chapters/2/generate")
        self.assertEqual((res.status_code, res.data["needs"]), (409, "papers"))

    def test_edit_regenerate_and_stale_version(self):
        tid = self.create()["id"]
        base = f"thesis/theses/{tid}/chapters/1"
        res = self.client.put("/api/v1/" + base, {"base_version": 1, "sections": [
            {"key": "background", "body_markdown": "My own background [3]."}]}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["current"]["number"], 2)
        self.assertEqual(res.data["current"]["origin"], "edit")
        self.assertEqual(res.data["current"]["sections"][0]["body_markdown"], "My own background.")
        stale = self.client.put("/api/v1/" + base, {"base_version": 1, "sections": [
            {"key": "background", "body_markdown": "Old tab"}]}, format="json")
        self.assertEqual((stale.status_code, stale.data["code"], stale.data["current"]), (409, "stale_version", "2"))
        bad = self.client.put("/api/v1/" + base, {"base_version": 2, "sections": [
            {"key": "nope", "body_markdown": "x"}]}, format="json")
        self.assertEqual(bad.status_code, 400)
        res = self.post(f"{base}/sections/problem/regenerate", {"instruction": "More specific"})
        self.assertEqual(res.status_code, 202, res.data)
        self.assertEqual(res.data["job"]["status"], "done")
        ch = self.get(base).data
        self.assertEqual((ch["current"]["number"], ch["current"]["origin"]), (3, "regenerate_section"))
        self.assertEqual(ch["current"]["sections"][0]["body_markdown"], "My own background.")
        self.assertEqual(self.post(f"{base}/sections/unknown/regenerate").status_code, 404)
        decisions = self.get(f"thesis/theses/{tid}/decisions").data
        self.assertTrue(any("More specific" in d["text"] for d in decisions))

    def test_reapproval_marks_later_chapters_outdated(self):
        tid = self.create()["id"]
        thesis = Thesis.objects.get(pk=tid)
        self.post(f"thesis/theses/{tid}/chapters/1/approve", {"version": 1})
        self.approve(thesis, 2)
        self.post(f"thesis/theses/{tid}/chapters/1/sections/problem/regenerate")
        res = self.post(f"thesis/theses/{tid}/chapters/1/approve", {"version": 2})
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(Chapter.objects.get(thesis=thesis, number=2).status, Chapter.Status.OUTDATED)
        self.assertEqual(res.data["thesis"]["stage"], "ch3")  # never moves back

    def test_job_running_and_job_endpoint(self):
        tid = self.create()["id"]
        thesis = Thesis.objects.get(pk=tid)
        job = GenerationJob.objects.create(thesis=thesis, kind="chapter", target={"chapter": 1}, status="running")
        res = self.post(f"thesis/theses/{tid}/chapters/1/generate")
        self.assertEqual((res.status_code, res.data["code"]), (409, "job_running"))
        res = self.post(f"thesis/theses/{tid}/chapters/1/approve", {"version": 1})
        self.assertEqual(res.status_code, 409)
        self.assertEqual(self.get(f"thesis/jobs/{job.pk}").data["status"], "running")
        self.as_(self.root)
        self.assertEqual(self.get(f"thesis/jobs/{job.pk}").status_code, 404)

    def test_writer_down_fails_job_and_keeps_chapter(self):
        self.ai.stop()
        with mock.patch.object(llm, "write_json", side_effect=llm.AIUnavailable("down")):
            data = self.create()
        self.ai.start()
        self.assertEqual(data["last_job"]["status"], "failed")
        self.assertIn("not available", data["last_job"]["error"])
        self.assertEqual(data["chapters"][0]["status"], "locked")
        res = self.post(f"thesis/theses/{data['id']}/chapters/1/generate", {"instruction": "Short paragraphs"})
        self.assertEqual(res.status_code, 202)
        self.assertEqual(self.get(f"thesis/theses/{data['id']}/chapters/1").data["status"], "draft")

    def test_read_only_after_revoke(self):
        tid = self.create()["id"]
        from thesis.models import ThesisAccess

        ThesisAccess.objects.filter(user=self.student).update(active=False)
        res = self.get(f"thesis/theses/{tid}")
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data["read_only"])
        self.assertEqual(res.data["next_actions"], [])
        self.assertEqual(self.post(f"thesis/theses/{tid}/chapters/1/approve", {"version": 1}).data["code"],
                         "thesis_read_only")

    def test_archived_thesis_cannot_change(self):
        tid = self.create()["id"]
        self.patch(f"thesis/theses/{tid}", {"status": "archived"})
        res = self.post(f"thesis/theses/{tid}/chapters/1/approve", {"version": 1})
        self.assertEqual((res.status_code, res.data["code"]), (409, "thesis_not_active"))
        self.assertEqual(self.patch(f"thesis/theses/{tid}", {"title": "A changed research title"}).status_code, 409)

    def test_decisions_and_guideline(self):
        media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media, True)
        self.enterContext(override_settings(MEDIA_ROOT=media))
        tid = self.create()["id"]
        res = self.post(f"thesis/theses/{tid}/decisions", {"text": "Sample of 384 mothers", "kind": "choice"})
        self.assertEqual(res.status_code, 201, res.data)
        did = res.data["id"]
        self.assertEqual(self.delete(f"thesis/theses/{tid}/decisions/{did}").status_code, 204)
        self.assertEqual(self.delete(f"thesis/theses/{tid}/decisions/{did}").status_code, 404)
        url = f"/api/v1/thesis/theses/{tid}/guideline"
        good = SimpleUploadedFile("guide.docx", docx("Chapter one must have eight sections and use APA style."))
        res = self.client.post(url, {"file": good}, format="multipart")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertTrue(res.data["has_guideline"])
        self.assertIn("eight sections", Thesis.objects.get(pk=tid).guideline_text)
        fake = SimpleUploadedFile("guide.pdf", b"not a pdf at all")
        self.assertEqual(self.client.post(url, {"file": fake}, format="multipart").status_code, 400)
        exe = SimpleUploadedFile("guide.exe", b"MZ")
        self.assertEqual(self.client.post(url, {"file": exe}, format="multipart").status_code, 400)

    def test_delete_thesis(self):
        tid = self.create()["id"]
        self.assertEqual(self.delete(f"thesis/theses/{tid}").status_code, 204)
        self.assertFalse(Thesis.objects.filter(pk=tid).exists())
        self.assertFalse(ChapterVersion.objects.filter(chapter__thesis_id=tid).exists())
