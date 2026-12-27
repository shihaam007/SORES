"""T086: one thesis from intake to the thesis book through the API, with the AI and the registries mocked."""

import io
import shutil
import tempfile
import zipfile
from pathlib import Path
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings

from thesis.agents import llm, sources
from thesis.models import Stage, Thesis

from .base import ThesisBase
from .test_chapters_api import INTAKE
from .test_research import cand

FIXTURE = (Path(__file__).parent / "fixtures" / "survey.csv").read_bytes()
USAGE = {"provider": "openai", "input_tokens": 50, "output_tokens": 20}


def writer(system, user, max_tokens=4000):
    """One stand-in for every writer call, answering by what the prompt asks for."""
    if '"summary"' in system:
        return {"summary": "Summary of the chapter."}, USAGE
    if '"abstract"' in system:
        return {"abstract": "This study found that 50.0% of the respondents were women."}, USAGE
    if "questionnaire" in system.lower() and '"sections"' in system:
        return {"title": "Malaria survey", "sections": [{"title": "About you", "questions": [
            {"type": "multiple_choice", "label": "Gender", "choices": ["Female", "Male"]}]}]}, USAGE
    if "computed_results" in user and '"tables"' in system:
        return {"body_markdown": "Half of the respondents (50.0%) were women.", "tables": [], "figures": []}, USAGE
    cite = " Studies agree [1][2]." if "verified_papers" in user else ""
    return {"body_markdown": f"Section text.{cite} [Add: local figure]"}, USAGE


def researcher(system, user, max_tokens=2000):
    if "queries" in system:
        return {"queries": ["malaria prevention mothers"], "keywords": ["malaria"]}, {"provider": "gemini"}
    return {"selected": [{"id": f"c{i}", "relevance": 0.9, "reason": "Same population."} for i in range(1, 9)]}, \
        {"provider": "gemini"}


class FullFlowTests(ThesisBase):
    def setUp(self):
        super().setUp()
        media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media, True)
        self.enterContext(override_settings(MEDIA_ROOT=media))
        self.give_access(self.student)
        self.as_(self.student)
        for patch in (mock.patch.object(llm, "write_json", side_effect=writer),
                      mock.patch.object(llm, "research_json", side_effect=researcher),
                      mock.patch.object(sources, "search_openalex", return_value=[cand(i) for i in range(1, 10)]),
                      mock.patch.object(sources, "search_semantic_scholar", return_value=[]),
                      mock.patch.object(sources, "search_crossref", return_value=[]),
                      mock.patch.object(sources, "fulltext", return_value="")):
            self.enterContext(patch)

    def stage(self):
        return self.get(f"{self.url}").data["stage"]

    def write_and_approve(self, n):
        res = self.post(f"{self.url}/chapters/{n}/generate")
        self.assertEqual(res.status_code, 202, res.data)
        self.assertEqual(res.data["job"]["status"], "done", res.data)
        current = self.get(f"{self.url}/chapters/{n}").data["current"]["number"]
        res = self.post(f"{self.url}/chapters/{n}/approve", {"version": current})
        self.assertEqual(res.status_code, 200, res.data)

    def test_intake_to_book(self):
        res = self.post("thesis/theses", INTAKE)
        self.assertEqual(res.status_code, 201, res.data)
        self.url = f"thesis/theses/{res.data['id']}"
        self.assertEqual(self.stage(), Stage.CH1)

        self.write_and_approve(1)
        self.assertEqual(self.stage(), Stage.RESEARCH)
        res = self.post(f"{self.url}/research", {})
        self.assertEqual(res.status_code, 202, res.data)
        self.assertEqual(res.data["job"]["status"], "done", res.data)
        papers = self.get(f"{self.url}/papers").data
        included = [p for p in (papers["papers"] if isinstance(papers, dict) else papers) if p["included"]]
        self.assertGreaterEqual(len(included), 5)
        self.assertEqual(self.stage(), Stage.CH2)

        self.write_and_approve(2)
        ch2 = self.get(f"{self.url}/chapters/2").data
        self.assertTrue(ch2["references"])  # citations resolved to stored papers
        self.write_and_approve(3)
        self.assertEqual(self.stage(), Stage.PROPOSAL)

        res = self.post(f"{self.url}/questionnaire")
        self.assertEqual(res.status_code, 202, res.data)
        self.assertEqual(res.data["job"]["status"], "done", res.data)
        res = self.post(f"{self.url}/documents", {"kind": "proposal"})
        self.assertEqual(res.data["job"]["status"], "done", res.data)
        res = self.patch(self.url, {"proposal_status": "approved"})
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(self.stage(), Stage.DATA)

        f = SimpleUploadedFile("survey.csv", FIXTURE, content_type="text/csv")
        res = self.client.post(f"/api/v1/{self.url}/datasets", {"file": f}, format="multipart")
        self.assertEqual(res.status_code, 201, res.data)
        cols = [{"index": c["index"], "role": "independent" if c["name"] == "Gender" else
                 "dependent" if c["name"] == "Knowledge score" else c["role"], "label": c["label"]}
                for c in res.data["schema"]]
        res = self.client.put(f"/api/v1/{self.url}/datasets/{res.data['id']}/mapping", {"columns": cols}, format="json")
        self.assertEqual(res.data["job"]["status"], "done", res.data)
        self.assertEqual(self.stage(), Stage.CH4)

        self.write_and_approve(4)
        self.assertEqual(self.stage(), Stage.CH5)
        self.write_and_approve(5)
        self.assertEqual(self.stage(), Stage.BOOK)

        res = self.post(f"{self.url}/documents", {"kind": "book"})
        self.assertEqual(res.data["job"]["status"], "done", res.data)
        self.assertEqual(self.stage(), Stage.COMPLETE)
        thesis = Thesis.objects.get(pk=self.url.rsplit("/", 1)[1])
        self.assertIn("50.0%", thesis.abstract)
        self.assertGreater(thesis.tokens_used, 0)
        book = next(d for d in self.get(f"{self.url}/documents").data if d["kind"] == "book")
        body = b"".join(self.get(f"{self.url}/documents/{book['id']}").streaming_content)
        z = zipfile.ZipFile(io.BytesIO(body))
        document = z.read("word/document.xml").decode()
        for text in ("CHAPTER FIVE", "Appendix A", "References", "Half of the respondents"):
            self.assertIn(text, document)
        self.assertTrue(any(n.startswith("word/media/") for n in z.namelist()))
        # every step's tokens were recorded and nothing failed
        workspace = self.get(self.url).data
        self.assertTrue(all(c["status"] == "approved" for c in workspace["chapters"]))
        self.assertIn("book", workspace["next_actions"])
