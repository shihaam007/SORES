"""Paper search: OpenAlex answers are turned into simple rows; the key never leaves the server."""

import io
import json
import zipfile
from unittest import mock

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework.test import APITestCase

from accounts.models import User

from . import papers

WORK = {
    "id": "https://openalex.org/W123",
    "doi": "https://doi.org/10.1000/xyz",
    "display_name": "Malaria in Somalia",
    "publication_year": 2020,
    "authorships": [{"author": {"display_name": n}} for n in ("A. One", "B. Two", "C. Three", "D. Four")],
    "primary_location": {"source": {"display_name": "Lancet"}},
    "best_oa_location": {"pdf_url": "https://example.org/p.pdf"},
    "open_access": {"is_oa": True},
    "cited_by_count": 12,
    "abstract_inverted_index": {"Malaria": [0], "is": [1], "common": [2]},
}


class FakeResponse:
    def __init__(self, data):
        self.data = json.dumps(data).encode()

    def read(self, *a):
        return self.data

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


@override_settings(OPENALEX_API_KEY="test-key")
class PaperSearchTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user("r@sores.test", "Strong-Pass-2026", full_name="R")
        self.client.force_authenticate(self.user)

    def test_results_are_real_rows_and_the_key_stays_server_side(self):
        with mock.patch("urllib.request.urlopen", return_value=FakeResponse({"meta": {"count": 1}, "results": [WORK]})) as call:
            res = self.client.get("/api/v1/research/papers/search", {"q": "malaria somalia", "from_year": 2015, "open_access": "true"})
        self.assertEqual(res.status_code, 200, res.data)
        row = res.data["results"][0]
        self.assertEqual((row["id"], row["title"], row["year"], row["venue"], row["citations"]), ("W123", "Malaria in Somalia", 2020, "Lancet", 12))
        self.assertEqual(row["authors"], ["A. One", "B. Two", "C. Three", "et al."])
        self.assertEqual((row["doi"], row["url"]), ("10.1000/xyz", "https://doi.org/10.1000/xyz"))
        self.assertEqual(row["abstract"], "Malaria is common")
        self.assertTrue(row["open_access"])
        self.assertNotIn("test-key", json.dumps(res.data))
        url = call.call_args[0][0].full_url
        self.assertIn("api_key=test-key", url)
        self.assertIn("search.semantic=malaria", url)
        self.assertIn("publication_year%3A2015-2100", url)
        self.assertEqual(res.data["mode"], "semantic")
        self.assertIn("is_oa%3Atrue", url)

    def test_busy_semantic_search_falls_back_to_keyword_search(self):
        import urllib.error

        busy = urllib.error.HTTPError("u", 429, "busy", {}, None)
        ok = FakeResponse({"meta": {"count": 900}, "results": [WORK]})
        with mock.patch("urllib.request.urlopen", side_effect=[busy, ok]) as call:
            res = self.client.get("/api/v1/research/papers/search", {"q": "malaria"})
        self.assertEqual((res.status_code, res.data["mode"], res.data["count"]), (200, "keyword", 900))
        self.assertIn("search=malaria", call.call_args_list[1][0][0].full_url)
        # Later pages keep keyword mode; semantic stops after its 50 results.
        with mock.patch("urllib.request.urlopen", return_value=ok) as call:
            self.client.get("/api/v1/research/papers/search", {"q": "malaria", "page": 3, "mode": "keyword"})
        self.assertNotIn("semantic", call.call_args[0][0].full_url)
        with mock.patch("urllib.request.urlopen") as call:
            res = self.client.get("/api/v1/research/papers/search", {"q": "malaria", "page": 3})
        self.assertEqual(res.data["results"], [])
        call.assert_not_called()

    def test_needs_sign_in_and_a_query(self):
        self.assertEqual(self.client.get("/api/v1/research/papers/search", {"q": "x"}).status_code, 400)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get("/api/v1/research/papers/search", {"q": "malaria"}).status_code, 401)

    def test_openalex_down_gives_a_clear_503(self):
        import urllib.error

        with mock.patch("urllib.request.urlopen", side_effect=urllib.error.URLError("down")) as call:
            res = self.client.get("/api/v1/research/papers/search", {"q": "malaria"})
        self.assertEqual((res.status_code, res.data["detail"].code), (503, "search_unavailable"))
        self.assertEqual(call.call_count, 2)  # semantic, then keyword

    @override_settings(OPENALEX_API_KEY="")
    def test_missing_key_says_not_configured(self):
        res = self.client.get("/api/v1/research/papers/search", {"q": "malaria"})
        self.assertEqual((res.status_code, res.data["detail"].code), (503, "not_configured"))

    def test_abstract_rebuild(self):
        self.assertEqual(papers.abstract_text({"b": [1], "a": [0], "c": [2, 3]}), "a b c c")
        self.assertEqual(papers.abstract_text(None), "")


LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "paper-tests"}}
ABSTRACT = "Abstract\nThis study measures how repeated drought changes school attendance for pastoralist children."


@override_settings(OPENALEX_API_KEY="test-key", CACHES=LOCMEM)
class PaperCreditTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
        self.user = User.objects.create_user("c@sores.test", "Strong-Pass-2026", full_name="C")
        self.client.force_authenticate(self.user)

    def ask(self, q, **extra):
        return self.client.post("/api/v1/research/papers/search", {"q": q, **extra}, format="json")

    def test_one_paid_request_serves_every_semantic_page(self):
        rows = [{**WORK, "id": f"https://openalex.org/W{i}"} for i in range(40)]
        with mock.patch("urllib.request.urlopen", return_value=FakeResponse({"meta": {"count": 40}, "results": rows})) as call:
            first, second = self.ask("malaria"), self.ask("malaria", page=2)
        self.assertEqual((len(first.data["results"]), len(second.data["results"]), first.data["count"]), (25, 15, 40))
        self.assertEqual(call.call_count, 1)

    @override_settings(PAPER_SEARCHES_PER_USER_DAY=1)
    def test_daily_limit_per_person_does_not_count_cached_answers(self):
        with mock.patch("urllib.request.urlopen", return_value=FakeResponse({"meta": {"count": 1}, "results": [WORK]})) as call:
            self.assertEqual([self.ask(q).status_code for q in ("malaria", "malaria", "cholera")], [200, 200, 429])
        self.assertEqual(call.call_count, 1)

    @override_settings(OPENALEX_DAILY_LIMIT_USD=0.001)
    def test_site_spending_limit(self):
        with mock.patch("urllib.request.urlopen", return_value=FakeResponse({"meta": {"count": 1}, "results": [WORK]})) as call:
            self.assertEqual([self.ask(q).status_code for q in ("malaria", "cholera")], [200, 503])
        self.assertEqual(call.call_count, 1)

    def test_long_text_becomes_key_terms_for_keyword_search(self):
        import urllib.error

        busy = urllib.error.HTTPError("u", 429, "busy", {}, None)
        with mock.patch("urllib.request.urlopen", side_effect=[busy, FakeResponse({"meta": {"count": 1}, "results": [WORK]})]) as call:
            self.assertEqual(self.ask("Drought and schooling\n" + "drought schooling attendance " * 20).status_code, 200)
        self.assertIn("search=drought+OR+schooling", call.call_args[0][0].full_url)


@override_settings(OPENALEX_API_KEY="test-key")
class PaperFileTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user("f@sores.test", "Strong-Pass-2026", full_name="F")
        self.client.force_authenticate(self.user)

    def send(self, name, data):
        return self.client.post("/api/v1/research/papers/from-file", {"file": SimpleUploadedFile(name, data)}, format="multipart")

    def zipped(self, **members):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            for name, body in members.items():
                z.writestr(name, body)
        return buf.getvalue()

    def test_text_file_gives_title_and_abstract_only(self):
        body = f"Drought and school attendance in Somalia\nAn Author\n{ABSTRACT}\nKeywords: x\nIntroduction\nSECRET-BODY"
        res = self.send("thesis.txt", body.encode())
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["title"], "Drought and school attendance in Somalia")
        self.assertIn("pastoralist children", res.data["query"])
        self.assertNotIn("SECRET-BODY", res.data["query"])

    def test_office_and_rtf_files(self):
        line = "Mobile money adoption among small businesses"
        docx = self.zipped(**{"[Content_Types].xml": "<a/>", "word/document.xml": f"<d><p><t>{line}</t></p></d>"})
        pptx = self.zipped(**{"[Content_Types].xml": "<a/>", "ppt/slides/slide1.xml": f"<d><p><t>{line}</t></p></d>"})
        odt = self.zipped(**{"mimetype": "x", "content.xml": f"<d><h>{line}</h></d>"})
        rtf = ("{\\rtf1{\\fonttbl{\\f0 Arial;}}\\f0 " + line + "\\par more}").encode()
        for name, data in (("a.docx", docx), ("a.pptx", pptx), ("a.odt", odt), ("a.rtf", rtf)):
            res = self.send(name, data)
            self.assertEqual((name, res.status_code, res.data.get("title")), (name, 200, line))

    def test_spreadsheet_rows_are_never_used(self):
        res = self.send("survey.csv", b"household income,school attendance,drought exposure\nAmina Private,1,2\n")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertIn("school attendance", res.data["query"])
        self.assertNotIn("Amina", res.data["query"])

    def test_bad_files_are_refused(self):
        entity = self.zipped(**{"mimetype": "x", "content.xml": '<!DOCTYPE a [<!ENTITY b "c">]><a>&b;</a>'})
        for name, data in (("a.exe", b"MZ"), ("a.doc", b"x"), ("fake.pdf", b"<html>"), ("broken.pdf", b"%PDF-1.4 nope"),
                           ("empty.txt", b"  12 "), ("binary.txt", b"abc\x00" * 30), ("entity.odt", entity)):
            res = self.send(name, data)
            self.assertEqual((name, res.status_code), (name, 400))
            self.assertIn("file", res.data)

    def test_known_doi_uses_the_published_abstract_and_wrong_doi_is_ignored(self):
        for title, known in (("Malaria in Somalia", True), ("Another paper about cholera", False)):
            with mock.patch("urllib.request.urlopen", return_value=FakeResponse(WORK)):
                res = self.send("p.txt", f"{title}\nhttps://doi.org/10.1000/xyz\nLong enough words in this text".encode())
            self.assertEqual(bool(res.data["paper"]), known)
            self.assertEqual("Malaria is common" in res.data["query"], known)

    def test_needs_sign_in(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.send("a.txt", b"x").status_code, 401)

    def test_pdf_title_is_the_largest_text(self):
        ops = b"BT /F1 9 Tf 50 750 Td (Permission is granted to copy this work freely) Tj ET " \
              b"BT /F1 20 Tf 50 700 Td (Drought and schooling in Somalia) Tj ET BT /F1 10 Tf 50 650 Td (Body text of the paper) Tj ET"
        objs = [b"<</Type/Catalog/Pages 2 0 R>>", b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
                b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
                b"<</Length %d>>stream\n%s\nendstream" % (len(ops), ops), b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"]
        pdf, offsets = b"%PDF-1.4\n", []
        for i, obj in enumerate(objs, 1):
            offsets.append(len(pdf))
            pdf += b"%d 0 obj\n%s\nendobj\n" % (i, obj)
        table = b"xref\n0 6\n0000000000 65535 f \n" + b"".join(b"%010d 00000 n \n" % o for o in offsets)
        pdf += table + b"trailer\n<</Root 1 0 R/Size 6>>\nstartxref\n%d\n%%%%EOF" % len(pdf)
        res = self.send("paper.pdf", pdf)
        self.assertEqual((res.status_code, res.data.get("title")), (200, "Drought and schooling in Somalia"), res.data)


@override_settings(OPENALEX_API_KEY="test-key")
class SavedPaperTests(APITestCase):
    URL = "/api/v1/research/papers/saved"

    def setUp(self):
        self.user = User.objects.create_user("s@sores.test", "Strong-Pass-2026", full_name="S")
        self.other = User.objects.create_user("o@sores.test", "Strong-Pass-2026", full_name="O")
        self.client.force_authenticate(self.user)

    def save(self, ref="W123", **extra):
        with mock.patch("urllib.request.urlopen", return_value=FakeResponse(WORK)):
            return self.client.post(self.URL, {"id": ref, **extra}, format="json")

    def test_save_list_and_remove(self):
        # Data sent by the browser is ignored; saving twice keeps one row.
        res = self.save(title="Fake", url="javascript:alert(1)")
        self.assertEqual((res.status_code, res.data["title"], res.data["url"]), (201, "Malaria in Somalia", "https://doi.org/10.1000/xyz"))
        self.assertEqual(res.data["all_authors"], ["A. One", "B. Two", "C. Three", "D. Four"])
        self.assertEqual(self.save().status_code, 200)
        self.assertEqual([p["id"] for p in self.client.get(self.URL).data["results"]], ["W123"])
        self.assertEqual(self.client.delete(f"{self.URL}/W123").status_code, 204)
        self.assertEqual(self.client.get(self.URL).data["results"], [])

    def test_saved_papers_are_private(self):
        self.save()
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(self.URL).data["results"], [])
        self.client.delete(f"{self.URL}/W123")
        self.client.force_authenticate(self.user)
        self.assertEqual(len(self.client.get(self.URL).data["results"]), 1)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.URL).status_code, 401)

    def test_bad_ids_limit_and_openalex_down(self):
        import urllib.error

        for ref in ("", "123", "W1/../x", "W١", None, ["W1"]):
            self.assertEqual((ref, self.save(ref).status_code), (ref, 400))
        for code, status in ((404, 400), (500, 503)):
            with mock.patch("urllib.request.urlopen", side_effect=urllib.error.HTTPError("u", code, "x", {}, None)):
                self.assertEqual(self.client.post(self.URL, {"id": "W9"}, format="json").status_code, status)
        self.save()
        with mock.patch.object(papers, "MAX_SAVED", 1):
            self.assertEqual(self.save("W2").status_code, 400)
