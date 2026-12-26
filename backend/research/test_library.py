"""Research Library (research/library.py): published research for everyone; the file for signed-in readers."""

import shutil
import tempfile
from datetime import timedelta

from django.core.files.base import ContentFile
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from accounts.models import User

from .models import ResearchProject

MEDIA = tempfile.mkdtemp(prefix="sores-test-library-")
PW = "Sores-Pass-2026"


@override_settings(MEDIA_ROOT=MEDIA)
class LibraryTests(APITestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def setUp(self):
        self.amina = User.objects.create_user("amina@x.test", PW, full_name="Amina Ali", role="researcher")
        now = timezone.now()
        self.malaria = self.make("Malaria in Baidoa", field="Public Health", language="so", keywords=["malaria"],
                                 co_authors=["Omar Yusuf"], published_at=now, file=("study.pdf", b"%PDF-1.4 data"))
        self.water = self.make("Clean water access", field="Engineering", published_at=now - timedelta(days=3),
                               file=("notes.docx", b"PK docx"))
        self.draft = self.make("My private draft", field="Public Health", visibility="private")

    def make(self, title, *, visibility="published", file=None, **extra):
        p = ResearchProject.objects.create(owner=self.amina, title=title, abstract=f"About {title}.",
                                           visibility=visibility, **extra)
        if file:
            p.attachment.save(file[0], ContentFile(file[1]), save=False)
            p.attachment_name = file[0]
            p.save()
        return p

    def anon(self):
        return APIClient()

    def signed_in(self):
        c = APIClient()
        tok = c.post("/api/v1/auth/login", {"email": "amina@x.test", "password": PW}, format="json").data["access"]
        c.credentials(HTTP_AUTHORIZATION=f"Bearer {tok}")
        return c

    def test_everyone_sees_only_published_research(self):
        res = self.anon().get("/api/v1/public/library")
        self.assertEqual(res.status_code, 200)
        titles = [r["title"] for r in res.data["results"]]
        self.assertEqual(titles, ["Malaria in Baidoa", "Clean water access"])  # newest first
        item = res.data["results"][0]
        self.assertEqual(item["authors"], ["Amina Ali", "Omar Yusuf"])
        self.assertEqual(item["file"], {"name": "study.pdf", "type": "pdf"})
        self.assertNotIn("email", str(res.data))
        self.assertNotIn("notes", item)

    def test_a_stale_token_does_not_break_the_public_list(self):
        c = APIClient()
        c.credentials(HTTP_AUTHORIZATION="Bearer not-a-token")
        self.assertEqual(c.get("/api/v1/public/library").status_code, 200)

    def test_search_filters_and_sort(self):
        get = lambda **q: [r["title"] for r in self.anon().get("/api/v1/public/library", q).data["results"]]  # noqa: E731
        self.assertEqual(get(q="malaria"), ["Malaria in Baidoa"])
        self.assertEqual(get(q="omar"), [])  # co-authors are not searched, the owner is
        self.assertEqual(get(q="amina"), ["Malaria in Baidoa", "Clean water access"])
        self.assertEqual(get(field="engineering"), ["Clean water access"])
        self.assertEqual(get(language="so"), ["Malaria in Baidoa"])
        self.assertEqual(get(sort="title"), ["Clean water access", "Malaria in Baidoa"])
        self.assertEqual(get(q="private draft"), [])

    def test_facets(self):
        res = self.anon().get("/api/v1/public/library/facets").data
        self.assertEqual(res["total"], 2)
        self.assertEqual({f["value"] for f in res["fields"]}, {"Public Health", "Engineering"})

    def test_detail_is_public_but_drafts_are_hidden(self):
        self.assertEqual(self.anon().get(f"/api/v1/public/library/{self.malaria.pk}").status_code, 200)
        self.assertEqual(self.anon().get(f"/api/v1/public/library/{self.draft.pk}").status_code, 404)

    def test_file_needs_sign_in(self):
        self.assertEqual(self.anon().get(f"/api/v1/research/library/{self.malaria.pk}/file").status_code, 401)

    def test_pdf_opens_in_the_browser_or_downloads(self):
        c = self.signed_in()
        res = c.get(f"/api/v1/research/library/{self.malaria.pk}/file")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res["Content-Type"], "application/pdf")
        self.assertTrue(res["Content-Disposition"].startswith("inline"))
        self.assertEqual(b"".join(res.streaming_content), b"%PDF-1.4 data")
        res.close()
        dl = c.get(f"/api/v1/research/library/{self.malaria.pk}/file", {"download": "1"})
        self.assertTrue(dl["Content-Disposition"].startswith("attachment"))
        dl.close()

    def test_other_files_always_download(self):
        res = self.signed_in().get(f"/api/v1/research/library/{self.water.pk}/file")
        self.assertTrue(res["Content-Disposition"].startswith("attachment"))
        self.assertEqual(res["Content-Security-Policy"], "sandbox")
        res.close()

    def test_unpublished_file_is_not_served(self):
        self.draft.attachment.save("d.pdf", ContentFile(b"%PDF"), save=True)
        self.assertEqual(self.signed_in().get(f"/api/v1/research/library/{self.draft.pk}/file").status_code, 404)
