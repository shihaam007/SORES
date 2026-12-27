"""Research agent and papers API (US3): only registry papers stored, invented ids ignored, Chapter 2 gate."""

from unittest import mock

from thesis import stages
from thesis.agents import llm, research, sources
from thesis.models import Decision, SourcePaper, Thesis

from .base import ThesisBase


def cand(i, source="openalex", doi=None, title=None, abstract="Mothers and malaria prevention."):
    doi = f"10.1234/p{i}" if doi is None else doi
    return {"source": source, "source_id": f"S{i}" if source != "crossref" else doi, "doi": doi,
            "title": title or f"Malaria prevention paper {i}", "authors": [f"Author {i}"], "year": 2015 + i % 8,
            "venue": "Journal", "abstract": abstract, "url": f"https://doi.org/{doi}" if doi else "", "pdf_url": "",
            "is_open_access": False, "citations": i, "sources": [source], "order": i}


def registries(openalex=(), s2=(), crossref=()):
    return (mock.patch.object(sources, "search_openalex", return_value=list(openalex)),
            mock.patch.object(sources, "search_semantic_scholar", return_value=list(s2)),
            mock.patch.object(sources, "search_crossref", return_value=list(crossref)))


class ResearchAgentTests(ThesisBase):
    def setUp(self):
        super().setUp()
        self.thesis = self.new_thesis()
        self.approve(self.thesis, 1)

    def run_agent(self, ai, openalex=(), s2=(), crossref=()):
        a, b, c = registries(openalex, s2, crossref)
        with a, b, c, mock.patch.object(llm, "research_json", side_effect=ai):
            return research.run(self.thesis)

    def test_only_our_ids_are_stored_and_metadata_comes_from_the_registry(self):
        found = [cand(i) for i in range(1, 15)]

        def ai(system, user, max_tokens=2000):
            if "queries" in system:
                return {"queries": ["malaria prevention mothers"], "keywords": ["malaria"]}, {"provider": "gemini"}
            return {"selected": [{"id": "c2", "relevance": 0.9, "reason": "Same population"},
                                 {"id": "c999", "relevance": 1},  # not one of ours
                                 {"id": "10.9999/invented", "relevance": 1},
                                 {"id": "c3", "relevance": 0.8, "reason": "Same topic", "title": "AI TITLE"}]}, {
                "provider": "gemini", "input_tokens": 50, "output_tokens": 20}

        stored, usage = self.run_agent(ai, openalex=found)
        dois = {p.doi for p in stored}
        self.assertNotIn("10.9999/invented", dois)
        self.assertTrue(all(d.startswith("10.1234/") for d in dois))
        self.assertGreaterEqual(len(stored), research.PICK_MIN)  # topped up from the keyword ranking
        first = SourcePaper.objects.get(thesis=self.thesis, number=1)
        self.assertEqual(first.relevance_reason, "Same population")
        self.assertNotIn("AI TITLE", list(SourcePaper.objects.values_list("title", flat=True)))
        self.assertEqual(usage["provider"], "gemini")

    def test_duplicates_merged_by_doi_and_numbers_continue(self):
        same = cand(1)
        twin = {**cand(1, source="crossref"), "title": "Malaria prevention paper 1 (Crossref copy)"}
        no_ai = mock.Mock(side_effect=llm.AIUnavailable("down"))
        stored, _ = self.run_agent(no_ai, openalex=[same, cand(2)], crossref=[twin])
        self.assertEqual(len(stored), 2)
        self.assertEqual(sorted(p.number for p in stored), [1, 2])
        stored, _ = self.run_agent(no_ai, openalex=[cand(1), cand(3)])
        self.assertEqual([p.number for p in stored], [3])  # paper 1 already stored, kept

    def test_fallback_without_ai_and_no_papers(self):
        no_ai = mock.Mock(side_effect=llm.AIUnavailable("down"))
        stored, usage = self.run_agent(no_ai, s2=[cand(i, source="semantic_scholar") for i in range(1, 8)])
        self.assertEqual(len(stored), 7)
        with self.assertRaises(research.NoPapers):
            self.run_agent(no_ai)


class PapersApiTests(ThesisBase):
    def setUp(self):
        super().setUp()
        self.give_access(self.student)
        self.as_(self.student)
        self.thesis = self.new_thesis()
        self.base = f"thesis/theses/{self.thesis.pk}"

    def research(self, n):
        a, b, c = registries(openalex=[cand(i) for i in range(1, n + 1)])
        with a, b, c, mock.patch.object(llm, "research_json", side_effect=llm.AIUnavailable("down")):
            return self.post(f"{self.base}/research")

    def test_research_needs_chapter_one_approved(self):
        res = self.research(6)
        self.assertEqual((res.status_code, res.data["needs"]), (409, "approve_chapter_1"))
        self.assertEqual(self.post(f"{self.base}/papers", {"doi": "10.1234/x"}).status_code, 409)

    def test_research_then_chapter_two_cites_only_included_papers(self):
        self.approve(self.thesis, 1)
        res = self.research(3)
        self.assertEqual(res.status_code, 202, res.data)
        self.assertEqual(res.data["job"]["status"], "done")
        listed = self.get(f"{self.base}/papers").data
        self.assertEqual((listed["total"], listed["included"], listed["min"]), (3, 3, 5))
        self.assertEqual(self.post(f"{self.base}/chapters/2/generate").data["needs"], "papers")
        self.thesis.refresh_from_db()
        self.assertEqual(self.thesis.stage, "research")
        # Two more by DOI -> 5 papers -> Chapter 2 opens.
        for i in (4, 5):
            with mock.patch.object(sources, "resolve_doi", return_value=cand(i, source="crossref")):
                res = self.post(f"{self.base}/papers", {"doi": f"https://doi.org/10.1234/P{i}"})
            self.assertEqual(res.status_code, 201, res.data)
            self.assertEqual(res.data["added_by"], "student_doi")
        self.thesis.refresh_from_db()
        self.assertEqual(self.thesis.stage, "ch2")
        # Remove paper 3: it must not be cited.
        p3 = SourcePaper.objects.get(thesis=self.thesis, number=3)
        self.assertEqual(self.patch(f"{self.base}/papers/{p3.pk}", {"included": False}).status_code, 200)
        self.assertTrue(Decision.objects.filter(thesis=self.thesis, text__startswith="Removed paper [3]").exists())
        self.assertEqual(self.post(f"{self.base}/chapters/2/generate").data["needs"], "papers")  # 4 left
        with mock.patch.object(sources, "resolve_doi", return_value=cand(6, source="crossref")):
            self.post(f"{self.base}/papers", {"doi": "10.1234/p6"})
        calls = []

        def writer(system, user, max_tokens=4000):
            calls.append((system, user))
            if '"summary"' in system:
                return {"summary": "Ch2 summary"}, {"provider": "openai"}
            return {"body_markdown": "Mothers know [1]. Nets [3]. Invented [42]. Range [4-6]."}, {"provider": "openai"}

        with mock.patch.object(llm, "write_json", side_effect=writer):
            res = self.post(f"{self.base}/chapters/2/generate")
        self.assertEqual(res.status_code, 202, res.data)
        self.assertIn("verified_papers", calls[0][1])
        self.assertIn("literature review", calls[0][0])
        ch = self.get(f"{self.base}/chapters/2").data
        body = ch["current"]["sections"][0]["body_markdown"]
        self.assertEqual(body, "Mothers know [1]. Nets. Invented. Range [4][5][6].")
        self.assertEqual(ch["current"]["sections"][0]["citations"], [1, 4, 5, 6])
        self.assertEqual(sorted(ch["cited"]), ["1", "4", "5", "6"])
        self.assertEqual(len(ch["references"]), 4)

    def test_add_doi_errors_and_duplicates(self):
        self.approve(self.thesis, 1)
        self.assertEqual(self.post(f"{self.base}/papers", {"doi": "hello"}).status_code, 400)
        with mock.patch.object(sources, "resolve_doi", return_value=None):
            res = self.post(f"{self.base}/papers", {"doi": "10.9999/invented"})
        self.assertEqual(res.status_code, 400)
        self.assertEqual(SourcePaper.objects.count(), 0)
        with mock.patch.object(sources, "resolve_doi", return_value=cand(1)):
            self.assertEqual(self.post(f"{self.base}/papers", {"doi": "10.1234/p1"}).status_code, 201)
        res = self.post(f"{self.base}/papers", {"doi": "10.1234/P1"})
        self.assertEqual((res.status_code, res.data["number"]), (200, 1))

    def test_registries_down_fails_job_safely(self):
        self.approve(self.thesis, 1)
        res = self.research(0)
        self.assertEqual(res.data["job"]["status"], "failed")
        self.assertIn("No papers could be found", res.data["job"]["error"])

    def test_other_users_cannot_see_papers(self):
        self.approve(self.thesis, 1)
        self.research(2)
        self.give_access(self.other)
        self.as_(self.other)
        self.assertEqual(self.get(f"{self.base}/papers").status_code, 404)
        pid = SourcePaper.objects.first().pk
        self.assertEqual(self.patch(f"{self.base}/papers/{pid}", {"included": False}).status_code, 404)

    def test_stage_gate_helper(self):
        self.approve(self.thesis, 1)
        for i in range(1, 6):
            SourcePaper.objects.create(thesis=self.thesis, number=i, source="openalex", source_id=f"W{i}", title="t")
        self.assertTrue(stages.papers_changed(Thesis.objects.get(pk=self.thesis.pk)))
        self.assertEqual(Thesis.objects.get(pk=self.thesis.pk).stage, "ch2")

