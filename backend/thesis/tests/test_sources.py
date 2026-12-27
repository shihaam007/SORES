"""Registry parsers (thesis/agents/sources.py): OpenAlex, Semantic Scholar, Crossref, DOI lookup, OA only."""

from unittest import mock

from django.test import SimpleTestCase

from research import literature, papers
from thesis.agents import sources

OPENALEX_WORK = {
    "id": "https://openalex.org/W123", "display_name": "Malaria knowledge among mothers",
    "authorships": [{"author": {"display_name": "Amina Hassan"}}, {"author": {"display_name": "Ali Omar"}}],
    "publication_year": 2021, "primary_location": {"source": {"display_name": "Malaria Journal"}},
    "best_oa_location": {"pdf_url": "https://example.org/p.pdf"}, "open_access": {"is_oa": True},
    "doi": "https://doi.org/10.1186/MJ.2021.1", "abstract_inverted_index": {"Mothers": [0], "know": [1]},
    "cited_by_count": 12,
}
S2_ITEM = {
    "paperId": "abc123", "title": "Bed net use in Somalia", "authors": [{"name": "Hodan Ali"}], "year": 2019,
    "venue": "BMC Public Health", "abstract": "We studied bed nets.", "externalIds": {"DOI": "10.1234/BN.2019"},
    "openAccessPdf": None, "url": "https://www.semanticscholar.org/paper/abc123", "citationCount": 3,
    "isOpenAccess": True,
}
CROSSREF_ITEM = {
    "DOI": "10.5555/CR.1", "title": ["Prevention of malaria"], "author": [{"given": "Fatima", "family": "Noor"}],
    "issued": {"date-parts": [[2020]]}, "container-title": ["Tropical Health"], "abstract": "<jats:p>Text</jats:p>",
    "is-referenced-by-count": 5, "URL": "https://doi.org/10.5555/cr.1",
}


class SourcesTests(SimpleTestCase):
    def test_normalize_doi(self):
        self.assertEqual(sources.normalize_doi("https://doi.org/10.1186/ABC.12."), "10.1186/abc.12")
        self.assertEqual(sources.normalize_doi("not a doi"), "")

    def test_openalex_candidate(self):
        with mock.patch.object(literature, "_openalex", return_value=[OPENALEX_WORK]):
            [c] = sources.search_openalex("malaria mothers")
        self.assertEqual((c["source"], c["source_id"], c["doi"]), ("openalex", "W123", "10.1186/mj.2021.1"))
        self.assertEqual(c["authors"], ["Amina Hassan", "Ali Omar"])
        self.assertEqual((c["year"], c["venue"], c["is_open_access"]), (2021, "Malaria Journal", True))
        self.assertEqual(c["pdf_url"], "https://example.org/p.pdf")
        self.assertEqual(c["abstract"], "Mothers know")

    def test_registry_failure_returns_nothing(self):
        with mock.patch.object(literature, "_openalex", side_effect=TimeoutError()):
            self.assertEqual(sources.search_openalex("x"), [])
        with mock.patch.object(literature, "_crossref_fetch", side_effect=TimeoutError()):
            self.assertEqual(sources.search_crossref("x"), [])
        with mock.patch.object(sources, "_s2_get", side_effect=TimeoutError()):
            self.assertEqual(sources.search_semantic_scholar("x"), [])

    def test_semantic_scholar_pdf_only_when_open_access_pdf_given(self):
        with mock.patch.object(sources, "_s2_get", return_value={"data": [S2_ITEM]}):
            [c] = sources.search_semantic_scholar("bed nets")
        self.assertEqual((c["source"], c["source_id"], c["doi"]), ("semantic_scholar", "abc123", "10.1234/bn.2019"))
        self.assertEqual((c["pdf_url"], c["is_open_access"]), ("", False))
        item = {**S2_ITEM, "openAccessPdf": {"url": "https://oa.example/x.pdf"}}
        with mock.patch.object(sources, "_s2_get", return_value={"data": [item]}):
            [c] = sources.search_semantic_scholar("bed nets")
        self.assertEqual((c["pdf_url"], c["is_open_access"]), ("https://oa.example/x.pdf", True))

    def test_crossref_candidate(self):
        with mock.patch.object(literature, "_crossref_fetch", return_value=[CROSSREF_ITEM, {"title": ["No DOI"]}]):
            found = sources.search_crossref("malaria")
        self.assertEqual(len(found), 1)
        c = found[0]
        self.assertEqual((c["source"], c["doi"], c["authors"], c["year"]), ("crossref", "10.5555/cr.1", ["Fatima Noor"], 2020))
        self.assertEqual((c["pdf_url"], c["is_open_access"]), ("", False))

    def test_resolve_doi_tries_registries_in_order(self):
        with mock.patch.object(papers, "_work", return_value=OPENALEX_WORK):
            self.assertEqual(sources.resolve_doi("10.1186/mj.2021.1")["source"], "openalex")
        with mock.patch.object(papers, "_work", side_effect=ValueError("404")), \
                mock.patch.object(sources, "_s2_get", return_value=S2_ITEM):
            self.assertEqual(sources.resolve_doi("10.1234/bn.2019")["source"], "semantic_scholar")
        with mock.patch.object(papers, "_work", side_effect=ValueError("404")), \
                mock.patch.object(sources, "_s2_get", side_effect=TimeoutError()), \
                mock.patch.object(sources.urllib.request, "urlopen", side_effect=TimeoutError()):
            self.assertIsNone(sources.resolve_doi("10.9999/invented"))
        self.assertIsNone(sources.resolve_doi("hello"))

    def test_fulltext_only_open_access(self):
        with mock.patch.object(literature, "pdf_text", return_value="Full text") as pdf:
            self.assertEqual(sources.fulltext({"is_open_access": False, "pdf_url": "https://x/p.pdf"}), "")
            pdf.assert_not_called()
            self.assertEqual(sources.fulltext({"is_open_access": True, "pdf_url": "https://x/p.pdf"}), "Full text")
