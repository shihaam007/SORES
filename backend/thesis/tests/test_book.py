"""US6: Chapter Five, the abstract, the full thesis book (book.py + docx.py) and its endpoints."""

import io
import shutil
import tempfile
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from unittest import mock

from django.core.files.base import ContentFile
from django.test import override_settings
from django.utils import timezone

from forms.services import create_draft_form
from thesis import stages
from thesis.agents import llm, questionnaire, writer
from thesis.analysis import data, plan
from thesis.analysis.words import w
from thesis.documents import book, docx
from thesis.models import AnalysisResult, Chapter, ChapterVersion, Dataset, Stage, ThesisDocument

from .base import ThesisBase

FIXTURE = (Path(__file__).parent / "fixtures" / "survey.csv").read_bytes()
USAGE = {"provider": "openai", "input_tokens": 3, "output_tokens": 2}


class BookBase(ThesisBase):
    def setUp(self):
        super().setUp()
        media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media, True)
        self.enterContext(override_settings(MEDIA_ROOT=media))
        self.thesis = self.new_thesis(university="Uni A", details={"student_name": "Ayaan Ali", "supervisor": "Dr. X"})

    def analyse(self):
        header, rows, raw, _ = data.read_upload(_upload())
        schema, _ = data.detect(header, rows, self.thesis.language)
        for c in schema:
            if c["name"] == "Gender":
                c["role"] = "independent"
            if c["name"] == "Knowledge score":
                c["role"] = "dependent"
        d = Dataset(thesis=self.thesis, origin="upload", rows=len(rows), columns=len(header), schema=schema)
        d.file.save("x.csv", ContentFile(raw), save=False)
        d.confirmed_at = timezone.now()
        d.save()
        return AnalysisResult.objects.create(dataset=d, **plan.build(d, self.thesis))

    def approve_with(self, n, sections):
        ch = Chapter.objects.get(thesis=self.thesis, number=n)
        v = ChapterVersion.objects.create(chapter=ch, number=ch.versions.count() + 1, origin="ai", sections=sections,
                                          summary=f"Summary of chapter {n}.")
        stages.approve(self.thesis, ch, v)
        self.thesis.refresh_from_db()
        return v

    def all_approved(self, with_form=True):
        result = self.analyse()
        for n in (1, 2, 3):
            self.approve_with(n, [{"key": "a", "title": f"Section {n}", "body_markdown": "Text of chapter."}])
        t_ids = [t["id"] for t in result.tables]
        f_ids = [f["id"] for f in result.figures]
        self.approve_with(4, [
            {"key": "response", "title": "Response rate", "body_markdown": "As Table 4.1 shows.", "tables": t_ids[:1]},
            {"key": "findings", "title": "Findings", "body_markdown": "Text.\n\n| A | B |\n|---|---|\n| x | y |",
             "tables": t_ids[1:], "figures": f_ids},
        ])
        self.approve_with(5, [{"key": "summary", "title": "Summary", "body_markdown": "Findings in words."}])
        if with_form:
            doc = questionnaire.to_document({"title": "Malaria survey", "sections": [{"title": "About you", "questions": [
                {"type": "multiple_choice", "label": "What is your gender?", "choices": ["Female", "Male"]},
                {"type": "linear_scale", "label": "Nets prevent malaria", "scale": {"max": 5, "min_label": "No",
                                                                                   "max_label": "Yes"}},
                {"type": "paragraph", "label": "Any comments?"},
            ]}]}, "Questionnaire")
            self.thesis.form = create_draft_form(self.student, doc)
            self.thesis.save()
        return result


def _upload():
    from django.core.files.uploadedfile import SimpleUploadedFile

    return SimpleUploadedFile("survey.csv", FIXTURE, content_type="text/csv")


class AssembleBookTests(BookBase):
    def test_structure(self):
        result = self.all_approved()
        doc = book.assemble(self.thesis, "book")
        self.assertEqual([c["number"] for c in doc["chapters"]], [1, 2, 3, 4, 5])
        self.assertEqual(doc["chapters"][4]["label"], "CHAPTER FIVE")
        self.assertIn("Ayaan Ali", "".join(t for t, _ in doc["declaration"]["runs"]))
        self.assertIn("Dr. X", " ".join(doc["approval"]["lines"]))
        # no abstract yet: a marker the student sees
        self.assertTrue(doc["abstract"]["runs"][0][1].get("mark"))
        # every computed table and figure, labelled in order, plus the table written in the text
        tables = doc["lists"]["tables"]["items"]
        self.assertEqual([t["label"] for t in tables[:len(result.tables)]],
                         [f"Table 4.{i}" for i in range(1, len(result.tables) + 1)])
        self.assertEqual(tables[-1]["label"], f"Table 4.{len(result.tables) + 1}")  # the markdown table
        self.assertEqual(len(doc["lists"]["figures"]["items"]), len(result.figures))
        ch4 = doc["chapters"][3]
        first = ch4["sections"][0]["blocks"]
        self.assertEqual(first[-1]["label"], "Table 4.1")
        self.assertEqual(first[-1]["rows"], result.tables[0]["rows"])
        figure = next(b for b in ch4["sections"][1]["blocks"] if b["type"] == "figure")
        self.assertEqual(figure["label"], "Figure 4.1")
        self.assertIn("chart", figure)
        # the questionnaire as an appendix
        app = doc["appendices"][0]
        self.assertEqual((app["label"], app["title"]), ("Appendix A", "Questionnaire"))
        text = " ".join(t for b in app["blocks"] for t, _ in b["runs"])
        for part in ("What is your gender?", "☐ Female", "☐ Male", "☐ 1", "☐ 5", "No – Yes", "Any comments?"):
            self.assertIn(part, text)

    def test_proposal_unchanged_by_book_parts(self):
        self.all_approved()
        doc = book.assemble(self.thesis, "proposal")
        self.assertEqual(len(doc["chapters"]), 3)
        for key in ("declaration", "abstract", "lists", "appendices"):
            self.assertNotIn(key, doc)

    def test_no_form_means_no_appendix(self):
        self.all_approved(with_form=False)
        self.assertEqual(book.assemble(self.thesis, "book")["appendices"], [])

    def test_somali_words(self):
        self.thesis.language = "so"
        self.thesis.save()
        result = self.all_approved()
        self.assertEqual(result.tables[0]["title"], w("so", "t_responses"))  # no planned sample: responses received
        doc = book.assemble(self.thesis, "book")
        self.assertEqual(doc["lists"]["tables"]["items"][0]["label"], "Shaxda 4.1")
        self.assertEqual(doc["lists"]["figures"]["items"][0]["label"], "Jaantuska 4.1")
        self.assertEqual(doc["abstract"]["title"], "Soo koobid")
        self.assertEqual(doc["appendices"][0]["label"], "Lifaaqa A")
        self.assertEqual(doc["chapters"][4]["label"], "CUTUBKA SHANAAD")

    def test_docx_with_images(self):
        result = self.all_approved()
        self.thesis.abstract = "This study examined nets."
        self.thesis.save()
        z = zipfile.ZipFile(io.BytesIO(docx.build(book.assemble(self.thesis, "book"))))
        names = set(z.namelist())
        media = sorted(n for n in names if n.startswith("word/media/"))
        self.assertEqual(len(media), len(result.figures))
        self.assertEqual(z.read(media[0])[:4], b"\x89PNG")
        for part in names:
            if part.endswith(".xml") or part.endswith(".rels"):
                ET.fromstring(z.read(part))
        rels = z.read("word/_rels/document.xml.rels").decode()
        self.assertIn('Id="rIdImg1"', rels)
        self.assertIn('Target="media/image1.png"', rels)
        document = z.read("word/document.xml").decode()
        self.assertIn('r:embed="rIdImg1"', document)
        self.assertIn("<wp:inline", document)
        self.assertIn('cx="5486400"', document)  # 6 inches wide
        for text in ("Declaration", "Approval", "Abstract", "This study examined nets.", "List of Tables",
                     "List of Figures", "Table 4.1: ", "Figure 4.1: ", "CHAPTER FIVE", "Appendix A: Questionnaire",
                     "What is your gender?"):
            self.assertIn(text, document)
        self.assertIn('image/png', z.read("[Content_Types].xml").decode())

    def test_png_size(self):
        self.assertIsNone(docx.png_size(b"not a png"))
        self.assertEqual(docx.png_size(_tiny_png()), (2, 3))


def _tiny_png():
    import struct

    return b"\x89PNG\r\n\x1a\n" + struct.pack(">I", 13) + b"IHDR" + struct.pack(">II", 2, 3) + b"\x08\x02\x00\x00\x00"


class ChapterFiveTests(BookBase):
    def test_numbers_only_from_results_and_chapter_four_in_context(self):
        result = self.all_approved(with_form=False)
        Chapter.objects.filter(thesis=self.thesis, number=5).update(approved_version=None, status="draft")
        calls = []

        def ai(system, user, max_tokens=4000):
            calls.append((system, user))
            if '"summary"' in system:
                return {"summary": "s"}, USAGE
            return {"body_markdown": "Half of the respondents (50.0%) were women; 64.2% invented."}, USAGE

        with mock.patch.object(llm, "write_json", side_effect=ai):
            version, _ = writer.write_chapter(self.thesis, 5)
        body = version.sections[0]["body_markdown"]
        self.assertIn("50.0%", body)
        self.assertNotIn("64.2", body)
        self.assertIn("[Add:", body)
        system, prompt = calls[0]
        self.assertIn("final chapter", system)
        self.assertIn("computed_results", prompt)
        self.assertIn("approved_chapter_4", prompt)
        self.assertNotIn("252615550101", prompt)
        self.assertIn("50.0", str(result.tables))


class BookApiTests(BookBase):
    def setUp(self):
        super().setUp()
        self.give_access(self.student)
        self.as_(self.student)
        self.url = f"thesis/theses/{self.thesis.pk}"

    def test_gate(self):
        for n in (1, 2, 3):
            self.approve(self.thesis, n)
        res = self.post(f"{self.url}/documents", {"kind": "book"})
        self.assertEqual(res.status_code, 409)
        self.assertEqual(res.data["needs"], "approve_chapters")
        self.assertIn("4, 5", res.data["detail"])
        self.assertEqual(self.get(f"{self.url}/print", kind="book").status_code, 409)
        self.assertIn("proposal", self.get(self.url).data["next_actions"])
        self.assertNotIn("book", self.get(self.url).data["next_actions"])

    def test_build_book_writes_abstract_and_completes(self):
        self.all_approved()
        self.assertEqual(self.thesis.stage, Stage.BOOK)
        calls = []

        def ai(system, user, max_tokens=4000):
            calls.append((system, user))
            return {"abstract": "This study of nets found that 50.0% were women and 91.7% slept under nets [3]."}, USAGE

        with mock.patch.object(llm, "write_json", side_effect=ai):
            res = self.post(f"{self.url}/documents", {"kind": "book"})
        self.assertEqual(res.status_code, 202, res.data)
        self.assertEqual(res.data["job"]["status"], "done", res.data)
        self.assertEqual(res.data["job"]["provider"], "openai")
        self.assertIn("300 words", calls[0][0])
        self.assertIn("approved_chapter_5", calls[0][1])
        self.thesis.refresh_from_db()
        self.assertIn("50.0%", self.thesis.abstract)
        self.assertNotIn("91.7", self.thesis.abstract)  # not a computed number
        self.assertNotIn("[3]", self.thesis.abstract)  # no citations in the abstract
        self.assertEqual(self.thesis.stage, Stage.COMPLETE)
        self.assertEqual(self.thesis.status, "active")
        self.assertTrue(self.thesis.decisions.filter(text__contains="Thesis book built").exists())
        item = ThesisDocument.objects.get(thesis=self.thesis, kind="book")
        self.assertEqual(set(item.versions), {"1", "2", "3", "4", "5"})
        download = self.get(f"{self.url}/documents/{item.pk}")
        self.assertIn("thesis.docx", download["Content-Disposition"])

        printed = self.get(f"{self.url}/print", kind="book").data
        self.assertEqual(len(printed["chapters"]), 5)
        self.assertIn("50.0%", printed["abstract"]["runs"][0][0])
        self.assertNotIn("chart", str(printed["chapters"][3]))
        self.assertEqual(printed["appendices"][0]["title"], "Questionnaire")
        self.assertTrue(printed["lists"]["figures"]["items"])
        self.assertIn("book", self.get(self.url).data["next_actions"])

    def test_book_without_ai_keeps_a_marker(self):
        self.all_approved()

        def down(system, user, max_tokens=4000):
            exc = llm.AIUnavailable("no keys")
            exc.usage = {"provider": "", "input_tokens": 0, "output_tokens": 0}
            raise exc

        with mock.patch.object(llm, "write_json", side_effect=down):
            res = self.post(f"{self.url}/documents", {"kind": "book"})
        self.assertEqual(res.data["job"]["status"], "done", res.data)
        self.thesis.refresh_from_db()
        self.assertEqual(self.thesis.abstract, "")
        printed = self.get(f"{self.url}/print", kind="book").data
        self.assertTrue(printed["abstract"]["runs"][0][1]["mark"])

    def test_owner_only(self):
        self.all_approved()
        self.give_access(self.other)
        self.as_(self.other)
        self.assertEqual(self.get(f"{self.url}/print", kind="book").status_code, 404)
        self.assertEqual(self.post(f"{self.url}/documents", {"kind": "book"}).status_code, 404)
