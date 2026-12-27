"""AI literature search (research/literature.py). No network: OpenAI, Gemini and OpenAlex are mocked."""

import json
import urllib.error
from unittest import mock

from django.test import override_settings
from rest_framework.test import APITestCase

from accounts.models import User
from billing.testing import give_plan

from . import literature, papers
from .models import LiteratureReview


def work(n, title, doi="", year=2021, cites=10, abstract="mobile money small business growth Somalia", authors=("Amina Yusuf Ali", "Omar Hassan")):
    return {
        "id": f"https://openalex.org/W{n}",
        "doi": f"https://doi.org/{doi}" if doi else None,
        "display_name": title,
        "publication_year": year,
        "authorships": [{"author": {"display_name": a}} for a in authors],
        "primary_location": {"source": {"display_name": "Journal of African Business"}},
        "best_oa_location": None,
        "open_access": {"is_oa": False},
        "cited_by_count": cites,
        "abstract_inverted_index": {w: [i] for i, w in enumerate(abstract.split())},
    }


KEYWORDS = {"keywords": ["mobile money", "small business", "Somalia"], "synonyms": ["digital payments", "SMEs"],
            "boolean_query": "(\"mobile money\" OR \"digital payments\") AND (SME OR \"small business\")",
            "search_queries": ["mobile money SMEs Somalia"]}

OPENALEX = [work(i, f"Mobile money and SME growth study number {i}", doi=f"10.1000/oa{i}", cites=i * 3) for i in range(1, 15)]
# The same paper again (same DOI) and a near-identical title: both are duplicates.
OPENALEX += [work(99, "Mobile money and SME growth study number 1", doi="10.1000/oa1"),
             work(98, "Mobile money and SME growth study number 2.", doi="")]


def gemini(system, user, max_tokens, search=False):
    if search:  # Google Scholar via Google Search: one real DOI, one made up
        return "```json\n" + json.dumps([{"title": "Real", "doi": "10.2000/real"}, {"title": "Fake", "doi": "10.9999/fake"}]) + "\n```"
    if system == literature.KEYWORDS_PROMPT:
        return json.dumps(KEYWORDS)
    return json.dumps({
        "overview": "Mobile money helps small firms [1][2]. A made-up source [99] is removed.",
        "findings": "- Sales rise [3]", "methods": "Surveys [1]", "gaps": "Few studies in Mogadishu", "directions": "Longitudinal work",
        "papers": [{"n": 1, "finding": "Sales up", "method": "Survey", "gap": ""}, {"n": 50, "finding": "ignored"}],
    })


def fake_work(ref):
    if ref == "doi:10.2000/real":
        return work(500, "Mobile wallets and informal traders in Mogadishu", doi="10.2000/real", year=2024)
    raise urllib.error.HTTPError(ref, 404, "not found", {}, None)


@override_settings(LITERATURE_RUN_INLINE=True, OPENAI_API_KEY="", GEMINI_API_KEY="g-key", OPENALEX_API_KEY="oa-key")
class LiteratureApiTests(APITestCase):
    URL = "/api/v1/research/literature"

    def setUp(self):
        self.user = User.objects.create_user(email="lit@example.com", full_name="Lit", password="Sores-Pass-2026")
        give_plan(self.user, "pro")
        self.client.force_authenticate(self.user)
        # Crossref is never called for real in tests; tests that need it set `self.crossref.return_value`.
        patcher = mock.patch.object(literature, "_crossref_fetch", return_value=[])
        self.crossref = patcher.start()
        self.addCleanup(patcher.stop)

    def start(self, title="Effect of mobile money on small business growth in Mogadishu"):
        with mock.patch.object(literature, "_gemini", side_effect=gemini), \
             mock.patch.object(papers, "_fetch", side_effect=lambda params: {"results": OPENALEX if "search.semantic" in params else OPENALEX[:5]}), \
             mock.patch.object(papers, "_work", side_effect=fake_work):
            return self.client.post(self.URL, {"title": title}, format="json")

    def test_full_run_with_gemini_when_openai_has_no_key(self):
        res = self.start()
        self.assertEqual(res.status_code, 201, res.data)
        run = self.client.get(f"{self.URL}/{res.data['id']}").data
        self.assertEqual((run["status"], run["stage"], run["provider"]), ("done", 9, "gemini"), run["error"])
        self.assertEqual(run["keywords"]["keywords"], KEYWORDS["keywords"])
        # 16 + 5 from OpenAlex, 1 checked DOI from Google Scholar (the made-up one is dropped).
        self.assertEqual(run["sources"], {"openalex": 21, "crossref": 0, "google_scholar": 1})
        self.assertEqual(run["collected"], 22)
        self.assertEqual(run["unique"], 15)  # 14 different OpenAlex papers + the Scholar one
        self.assertTrue(10 <= len(run["papers"]) <= 20)
        self.assertNotIn("[99]", run["analysis"]["overview"])
        self.assertIn("[1][2]", run["analysis"]["overview"])
        first = run["papers"][0]
        self.assertEqual(first["n"], 1)
        self.assertEqual(first["finding"], "Sales up")
        self.assertIn("(20", first["apa"])
        self.assertTrue(first["ieee"].startswith("[1] "))
        self.assertTrue(any(p["sources"] == ["google_scholar"] for p in run["papers"]))

    def test_crossref_is_a_third_database(self):
        self.crossref.return_value = [
            {"DOI": "10.1000/OA1", "title": ["Mobile money and SME growth study number 1"], "abstract": "<jats:p>Same paper.</jats:p>"},
            {"DOI": "10.2000/cr1", "title": ["Mobile wallets and small traders in Mogadishu"],
             "author": [{"given": "Hodan", "family": "Warsame"}], "issued": {"date-parts": [[2023, 5]]},
             "container-title": ["Journal of African Business"], "is-referenced-by-count": 7,
             "abstract": "<jats:title>Abstract</jats:title><jats:p>Mobile money raised small business sales.</jats:p>"},
            {"DOI": "", "title": ["No DOI, dropped"]},
        ]
        run = self.client.get(f"{self.URL}/{self.start().data['id']}").data
        self.assertEqual(run["status"], "done", run["error"])
        self.assertEqual(run["sources"]["crossref"], 2)
        self.assertEqual((run["collected"], run["unique"]), (24, 16))  # the shared DOI is merged, not counted twice
        new = next(p for p in run["papers"] if p["doi"] == "10.2000/cr1")
        self.assertEqual(new["sources"], ["crossref"])
        self.assertEqual((new["year"], new["venue"]), (2023, "Journal of African Business"))
        self.assertIn("Warsame, H.", new["apa"])
        self.assertEqual(literature._crossref_out(self.crossref.return_value[1], 0)["abstract"], "Mobile money raised small business sales.")
        same = next(p for p in run["papers"] if p["doi"] == "10.1000/oa1")
        self.assertIn("crossref", same["sources"])

    def test_crossref_down_is_skipped(self):
        self.crossref.side_effect = urllib.error.URLError("down")
        run = self.client.get(f"{self.URL}/{self.start().data['id']}").data
        self.assertEqual(run["status"], "done")
        self.assertIsNone(run["sources"]["crossref"])
        self.assertIn("crossref", run["sources"]["crossref_error"])

    def test_openai_is_used_first_when_it_answers(self):
        with override_settings(OPENAI_API_KEY="o-key"), \
             mock.patch.object(literature, "_openai", side_effect=lambda s, u, m: gemini(s, u, m)) as oa:
            res = self.start()
        run = LiteratureReview.objects.get(pk=res.data["id"])
        self.assertEqual((run.status, run.provider), ("done", "openai"))
        self.assertEqual(oa.call_count, 2)  # keywords + analysis

    def test_fails_cleanly_when_no_ai_answers(self):
        with override_settings(GEMINI_API_KEY=""):  # and OpenAI has no key either (class settings)
            res = self.client.post(self.URL, {"title": "Mobile money and SMEs"}, format="json")
        run = LiteratureReview.objects.get(pk=res.data["id"])
        self.assertEqual(run.status, "failed")
        self.assertIn("no key", run.error)

    def test_scholar_quota_error_is_skipped(self):
        def no_search(system, user, max_tokens, search=False):
            if search:
                raise literature.AIUnavailable("gemini: 429")
            return gemini(system, user, max_tokens)

        with mock.patch.object(literature, "_gemini", side_effect=no_search), \
             mock.patch.object(papers, "_fetch", return_value={"results": OPENALEX}), \
             mock.patch.object(papers, "_work", side_effect=fake_work):
            res = self.client.post(self.URL, {"title": "Mobile money and SMEs"}, format="json")
        run = LiteratureReview.objects.get(pk=res.data["id"])
        self.assertEqual(run.status, "done")
        self.assertIsNone(run.sources["google_scholar"])
        self.assertIn("429", run.sources["google_scholar_error"])

    def test_plan_feature_daily_limit_and_owner_only(self):
        give_plan(self.user, "free")
        self.assertEqual(self.client.post(self.URL, {"title": "Mobile money and SMEs"}, format="json").status_code, 403)
        give_plan(self.user, "pro")
        with override_settings(LITERATURE_RUNS_PER_USER_DAY=1):
            self.assertEqual(self.start().status_code, 201)
            self.assertEqual(self.start().status_code, 429)
        run = LiteratureReview.objects.get(owner=self.user)
        other = User.objects.create_user(email="o@example.com", full_name="O", password="Sores-Pass-2026")
        self.client.force_authenticate(other)
        self.assertEqual(self.client.get(f"{self.URL}/{run.id}").status_code, 404)
        self.assertEqual(self.client.delete(f"{self.URL}/{run.id}").status_code, 404)
        self.assertEqual(self.client.get(self.URL).data["results"], [])
        self.client.force_authenticate(self.user)
        listed = self.client.get(self.URL).data["results"]
        self.assertEqual([r["id"] for r in listed], [str(run.id)])
        self.assertNotIn("papers", listed[0])
        self.assertEqual(self.client.delete(f"{self.URL}/{run.id}").status_code, 204)

    def test_title_is_required(self):
        self.assertEqual(self.client.post(self.URL, {"title": "abc"}, format="json").status_code, 400)


class ReferenceFormatTests(APITestCase):
    def test_apa_and_ieee(self):
        p = {"authors": ["Amina Yusuf Ali", "Omar Hassan"], "year": 2023, "title": "Mobile money in Somalia.",
             "venue": "Journal of African Business", "doi": "10.1/x"}
        self.assertEqual(literature.apa(p), "Ali, A. Y., & Hassan, O. (2023). Mobile money in Somalia. Journal of African Business. https://doi.org/10.1/x")
        self.assertEqual(literature.ieee(p, 3), '[3] A. Y. Ali and O. Hassan, "Mobile money in Somalia," Journal of African Business, 2023, doi: 10.1/x.')

    def test_dedupe_merges_sources(self):
        a = {"title": "Mobile money and SMEs in Somalia", "doi": "10.1/a", "sources": ["openalex"], "abstract": "", "order": 3}
        b = {"title": "Mobile Money and SMEs in Somalia!", "doi": "", "sources": ["google_scholar"], "abstract": "text", "order": 1}
        out = literature.dedupe([a, b])
        self.assertEqual(len(out), 1)
        self.assertEqual((out[0]["sources"], out[0]["abstract"], out[0]["order"]), (["google_scholar", "openalex"], "text", 1))


@override_settings(LITERATURE_RUN_INLINE=True, OPENAI_API_KEY="", GEMINI_API_KEY="g-key", OPENALEX_API_KEY="oa-key")
class LiteratureGraphTests(APITestCase):
    """The LangGraph pipeline (research/literature_graph.py) and step 7 (read abstract / PDF)."""

    def setUp(self):
        self.user = User.objects.create_user(email="g@example.com", full_name="G", password="Sores-Pass-2026")
        give_plan(self.user, "pro")
        self.client.force_authenticate(self.user)
        # Crossref is never called for real in tests; tests that need it set `self.crossref.return_value`.
        patcher = mock.patch.object(literature, "_crossref_fetch", return_value=[])
        self.crossref = patcher.start()
        self.addCleanup(patcher.stop)

    def test_graph_runs_every_step_in_order(self):
        from . import literature_graph

        stages = []
        real_save = literature_graph._save

        def spy(run, **fields):
            if "stage" in fields:
                stages.append(fields["stage"])
            return real_save(run, **fields)

        with mock.patch.object(literature_graph, "_save", side_effect=spy), \
             mock.patch.object(literature, "_gemini", side_effect=gemini), \
             mock.patch.object(papers, "_fetch", return_value={"results": OPENALEX}), \
             mock.patch.object(papers, "_work", side_effect=fake_work):
            res = self.client.post("/api/v1/research/literature", {"title": "Mobile money and SMEs"}, format="json")
        self.assertEqual(res.data["status"], "done")
        self.assertEqual(stages, [2, 3, 4, 5, 6, 7, 8, 9])
        self.assertEqual(literature_graph.ORDER[0], "keywords")

    def test_paper_without_abstract_reads_its_open_access_pdf(self):
        no_abstract = [work(i, f"Paper {i} about mobile money in Somalia", doi=f"10.3000/p{i}", abstract="") for i in range(1, 4)]
        no_abstract[0]["best_oa_location"] = {"pdf_url": "https://example.org/p1.pdf"}
        with mock.patch.object(literature, "_gemini", side_effect=gemini), \
             mock.patch.object(papers, "_fetch", return_value={"results": no_abstract}), \
             mock.patch.object(papers, "_work", side_effect=fake_work), \
             mock.patch.object(literature, "pdf_text", side_effect=lambda url: "Full text: mobile money raised sales." if url.endswith("p1.pdf") else "") as pdf:
            res = self.client.post("/api/v1/research/literature", {"title": "Mobile money and SMEs"}, format="json")
        run = self.client.get(f"/api/v1/research/literature/{res.data['id']}").data
        self.assertEqual(run["status"], "done", run["error"])
        by_title = {p["title"]: p for p in run["papers"]}
        first = by_title["Paper 1 about mobile money in Somalia"]
        self.assertEqual((first["read_from"], first["abstract"]), ("pdf", "Full text: mobile money raised sales."))
        self.assertEqual(by_title["Paper 2 about mobile money in Somalia"]["read_from"], "title")
        pdf.assert_called_once_with("https://example.org/p1.pdf")

    def test_only_public_https_pdfs_are_fetched(self):
        def resolve(host, *a, **k):
            return [(None, None, None, "", ({"public.example": "93.184.216.34", "inside.example": "10.0.0.5"}[host], 443))]

        with mock.patch.object(literature.socket, "getaddrinfo", side_effect=resolve):
            self.assertTrue(literature.public_https("https://public.example/a.pdf"))
            self.assertFalse(literature.public_https("https://inside.example/a.pdf"))
            self.assertFalse(literature.public_https("http://public.example/a.pdf"))
            self.assertFalse(literature.public_https("file:///etc/passwd"))
        with mock.patch.object(literature.urllib.request, "build_opener") as opener:
            self.assertEqual(literature.pdf_text("http://public.example/a.pdf"), "")
            opener.assert_not_called()
