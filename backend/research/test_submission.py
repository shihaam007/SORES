"""Research submission details: language, co-authors, linked repository, notes and the attached file."""

import shutil
import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings

from repositories.models import Repository

from .models import PublicationRequest, ResearchProject
from .tests import ResearchBase

MEDIA = tempfile.mkdtemp(prefix="sores-test-media-")


@override_settings(MEDIA_ROOT=MEDIA)
class SubmissionDetailsTests(ResearchBase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def upload(self, project_id, name="paper.pdf", content=b"%PDF-1.4 test", ctype="application/pdf"):
        f = SimpleUploadedFile(name, content, content_type=ctype)
        return self.client.post(f"/api/v1/research/projects/{project_id}/attachment", {"file": f}, format="multipart")

    def test_details_are_saved_and_cleaned(self):
        student = self.a["student"]
        repo = Repository.objects.create(owner=student, name="Thesis", institution=self.a["inst"])
        p = self.create_project(
            student,
            language="so",
            co_authors=["  Amina  Yusuf ", "amina yusuf", "", "Omar Ali"],
            keywords=["health", " Health ", "water"],
            repository=str(repo.id),
            notes="Please check chapter 2.",
        )
        self.assertEqual(p["language"], "so")
        self.assertEqual(p["co_authors"], ["Amina Yusuf", "Omar Ali"])
        self.assertEqual(p["keywords"], ["health", "water"])
        self.assertEqual(p["repository"], {"id": str(repo.id), "name": "Thesis"})
        self.assertEqual(p["notes"], "Please check chapter 2.")
        self.assertIsNone(p["attachment"])

    def test_bad_values_are_rejected(self):
        student = self.a["student"]
        other_repo = Repository.objects.create(owner=self.b["student"], name="Not mine")
        self.as_(student)
        res = self.post("research/projects", {"title": "X study", "repository": str(other_repo.id)})
        self.assertEqual(res.status_code, 400)
        self.assertIn("repository", res.data)
        res = self.post("research/projects", {"title": "X study", "language": "fr"})
        self.assertEqual(res.status_code, 400)
        res = self.post("research/projects", {"title": "X study", "co_authors": [f"P{i}" for i in range(11)]})
        self.assertEqual(res.status_code, 400)

    def test_notes_become_the_submission_note(self):
        p = self.create_project(self.researcher, notes="Ready for review.")
        res = self.post(f"research/projects/{p['id']}/submit", {})
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(PublicationRequest.objects.get(project_id=p["id"]).note, "Ready for review.")

    def test_attachment_upload_download_replace_delete(self):
        student = self.a["student"]
        p = self.create_project(student)
        res = self.upload(p["id"])
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["attachment"], {"name": "paper.pdf"})
        first = ResearchProject.objects.get(pk=p["id"]).attachment.name

        res = self.client.get(f"/api/v1/research/projects/{p['id']}/attachment")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(b"".join(res.streaming_content), b"%PDF-1.4 test")
        self.assertIn("paper.pdf", res["Content-Disposition"])

        # Replacing removes the old file from storage.
        res = self.upload(p["id"], name="v2.docx", content=b"doc", ctype="application/octet-stream")
        self.assertEqual(res.status_code, 200, res.data)
        storage = ResearchProject._meta.get_field("attachment").storage
        self.assertFalse(storage.exists(first))

        # Private research: another user can't download it.
        self.as_(self.b["student"])
        self.assertEqual(self.client.get(f"/api/v1/research/projects/{p['id']}/attachment").status_code, 404)

        self.as_(student)
        second = ResearchProject.objects.get(pk=p["id"]).attachment.name
        res = self.client.delete(f"/api/v1/research/projects/{p['id']}/attachment")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertIsNone(res.data["attachment"])
        self.assertFalse(storage.exists(second))

    def test_attachment_validation(self):
        p = self.create_project(self.a["student"])
        res = self.upload(p["id"], name="virus.exe", content=b"MZ", ctype="application/octet-stream")
        self.assertEqual(res.status_code, 400)
        big = b"0" * (10 * 1024 * 1024 + 1)
        res = self.upload(p["id"], name="big.pdf", content=big)
        self.assertEqual(res.status_code, 400)

    def test_only_owner_uploads_and_not_while_pending(self):
        student = self.a["student"]
        p = self.create_project(student)
        self.as_(self.a["admin"])  # can see the project (same university) but does not own it
        self.assertEqual(self.upload(p["id"]).status_code, 403)
        self.as_(student)
        self.assertEqual(self.post(f"research/projects/{p['id']}/submit", {}).status_code, 201)
        self.assertEqual(self.upload(p["id"]).status_code, 400)

    def test_delete_project_removes_file(self):
        p = self.create_project(self.researcher)
        self.upload(p["id"])
        name = ResearchProject.objects.get(pk=p["id"]).attachment.name
        self.assertEqual(self.delete(f"research/projects/{p['id']}").status_code, 204)
        storage = ResearchProject._meta.get_field("attachment").storage
        self.assertFalse(storage.exists(name))
