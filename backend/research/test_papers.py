"""Paper search: OpenAlex answers are turned into simple rows; the key never leaves the server."""

import json
from unittest import mock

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
