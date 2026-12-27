"""US4: proposal assembly (book.py), the stdlib DOCX writer (docx.py) and the document endpoints."""

import io
import shutil
import tempfile
import zipfile

from django.test import override_settings

from thesis.documents import book, docx
from thesis.models import Chapter, ChapterVersion, SourcePaper, ThesisDocument
from thesis import stages

from .base import ThesisBase

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def paper(thesis, number, authors, year, title):
    return SourcePaper.objects.create(thesis=thesis, number=number, source="crossref", source_id=f"10.1234/x{number}",
                                      doi=f"10.1234/x{number}", title=title, authors=authors, year=year,
                                      venue="Journal of Tests", included=True)


class AssemblyTests(ThesisBase):
    def setUp(self):
        super().setUp()
        self.thesis = self.new_thesis(university="Uni A", details={"student_name": "Ayaan Ali", "supervisor": "Dr. X"})
        paper(self.thesis, 1, ["Amina Hassan"], 2020, "Bed nets in Somalia")
        paper(self.thesis, 2, ["John Smith", "Mary Jones"], 2019, "Malaria knowledge")
        paper(self.thesis, 3, ["Zed Unused"], 2018, "Not cited")
        body = ("Malaria is common [1][2] and **important**.\n\n- first point [9]\n- second [Add: district figure]\n\n"
                "| Group | n |\n|---|---|\n| Mothers | [Add: number] |\n\n1. Ordered item")
        for n in (1, 2, 3):
            self.approve_with(n, [{"key": "a", "title": f"Section {n}", "body_markdown": body}])

    def approve_with(self, n, sections):
        ch = Chapter.objects.get(thesis=self.thesis, number=n)
        v = ChapterVersion.objects.create(chapter=ch, number=ch.versions.count() + 1, origin="ai", sections=sections)
        stages.approve(self.thesis, ch, v)
        self.thesis.refresh_from_db()
        return v

    def test_blocks(self):
        blocks = book.blocks("A **b** [Add: x] [1]\n\n* li\n2) two", lambda n: f"<{n}>")
        self.assertEqual(blocks[0]["runs"], [("A ", {}), ("b", {"bold": True}), (" ", {}), ("[Add: x]", {"mark": True}),
                                             (" ", {}), ("<1>", {})])
        self.assertEqual([b["type"] for b in blocks], ["p", "li", "li"])
        self.assertTrue(blocks[2]["ordered"])
        self.assertEqual(blocks[2]["n"], 2)

    def test_proposal_uses_approved_versions_and_apa_citations(self):
        doc = book.assemble(self.thesis, "proposal")
        self.assertEqual([c["label"] for c in doc["chapters"]], ["CHAPTER ONE", "CHAPTER TWO", "CHAPTER THREE"])
        first = doc["chapters"][0]["sections"][0]
        self.assertEqual(first["number"], "1.1")
        text = "".join(t for t, _ in first["blocks"][0]["runs"])
        self.assertIn("(Hassan, 2020; Smith & Jones, 2019)", text)
        bullet = "".join(t for t, _ in first["blocks"][1]["runs"])
        self.assertNotIn("[9]", bullet)  # not a stored paper: dropped
        table = first["blocks"][3]
        self.assertEqual(table["type"], "table")
        self.assertEqual(table["columns"], ["Group", "n"])
        refs = doc["references"]["items"]
        self.assertEqual(len(refs), 2)  # only cited papers
        self.assertTrue(refs[0].startswith("Hassan"))
        self.assertIn("Ayaan Ali", " ".join(doc["front"]))
        self.assertEqual(set(doc["versions"]), {"1", "2", "3"})
        # a newer draft is not used: only the approved version
        ch = Chapter.objects.get(thesis=self.thesis, number=1)
        ChapterVersion.objects.create(chapter=ch, number=9, origin="edit",
                                      sections=[{"key": "a", "title": "Draft", "body_markdown": "draft only"}])
        self.assertEqual(book.assemble(self.thesis, "proposal")["chapters"][0]["sections"][0]["title"], "Section 1")

    def test_ieee_keeps_numbers(self):
        self.thesis.citation_style = "ieee"
        self.thesis.save()
        doc = book.assemble(self.thesis, "proposal")
        text = "".join(t for t, _ in doc["chapters"][0]["sections"][0]["blocks"][0]["runs"])
        self.assertIn("[1][2]", text)
        self.assertTrue(doc["references"]["items"][0].startswith("[1]"))

    def test_docx_parts(self):
        self.thesis.format = {"font": "Arial", "font_size": 11, "line_spacing": 2, "margins": "3cm"}
        self.thesis.save()
        data = docx.build(book.assemble(self.thesis, "proposal"))
        z = zipfile.ZipFile(io.BytesIO(data))
        names = set(z.namelist())
        for part in ("[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/styles.xml",
                     "word/settings.xml", "word/footer1.xml", "word/_rels/document.xml.rels", "docProps/core.xml"):
            self.assertIn(part, names)
        import xml.etree.ElementTree as ET

        for part in names:
            if part.endswith(".xml") or part.endswith(".rels"):
                ET.fromstring(z.read(part))  # every part is well-formed XML
        document = z.read("word/document.xml").decode()
        styles = z.read("word/styles.xml").decode()
        self.assertIn('w:ascii="Arial"', styles)
        self.assertIn('w:val="22"', styles)  # 11 pt
        self.assertIn('w:line="480"', styles)  # double spacing
        self.assertIn("TOC \\o", document)
        self.assertIn('w:val="Heading1"', document)
        self.assertIn('w:val="Heading2"', document)
        self.assertIn("1.1 Section 1", document)
        self.assertIn("CHAPTER THREE", document)
        self.assertIn("<w:tbl>", document)
        self.assertIn("Table 1.1: ", document)  # numbered within the chapter
        self.assertIn('w:highlight w:val="yellow"', document)
        self.assertIn('w:hanging="720"', document)  # references
        self.assertIn('w:pgMar w:top="1700"', document)  # 3 cm
        self.assertIn("PAGE", z.read("word/footer1.xml").decode())
        self.assertIn("updateFields", z.read("word/settings.xml").decode())

    def test_docx_escapes_and_rtl(self):
        doc = book.assemble(self.thesis, "proposal")
        doc["title"] = "A & B <c> \x01"
        doc["language"] = "ar"
        document = zipfile.ZipFile(io.BytesIO(docx.build(doc))).read("word/document.xml").decode()
        self.assertIn("A &amp; B &lt;c&gt;", document)
        self.assertIn("<w:bidi/>", document)

    def test_twips(self):
        self.assertEqual(docx.twips("2.54cm"), 1440)
        self.assertEqual(docx.twips("1in"), 1440)
        self.assertEqual(docx.twips("nonsense"), 1440)
        self.assertEqual(docx.twips("50cm"), 1440)  # out of range -> default


class DocumentApiTests(ThesisBase):
    def setUp(self):
        super().setUp()
        media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media, True)
        self.enterContext(override_settings(MEDIA_ROOT=media))
        self.give_access(self.student)
        self.as_(self.student)
        self.thesis = self.new_thesis()

    def test_proposal_needs_three_approved_chapters(self):
        self.approve(self.thesis, 1)
        res = self.post(f"thesis/theses/{self.thesis.pk}/documents", {"kind": "proposal"})
        self.assertEqual(res.status_code, 409)
        self.assertIn("2, 3", res.data["detail"])
        self.assertEqual(self.get(f"thesis/theses/{self.thesis.pk}/print", kind="proposal").status_code, 409)
        self.assertEqual(self.post(f"thesis/theses/{self.thesis.pk}/documents", {"kind": "zine"}).status_code, 400)

    def test_build_download_and_print(self):
        for n in (1, 2, 3):
            self.approve(self.thesis, n)
        res = self.post(f"thesis/theses/{self.thesis.pk}/documents", {"kind": "proposal"})
        self.assertEqual(res.status_code, 202, res.data)
        self.assertEqual(res.data["job"]["status"], "done")
        self.assertEqual(res.data["job"]["provider"], "none")
        item = ThesisDocument.objects.get(thesis=self.thesis)
        self.assertEqual(item.kind, "proposal")
        self.assertEqual(set(item.versions), {"1", "2", "3"})
        listed = self.get(f"thesis/theses/{self.thesis.pk}/documents").data
        self.assertEqual(listed[0]["id"], str(item.pk))
        self.assertGreater(listed[0]["size"], 1000)
        self.assertEqual(self.get(f"thesis/theses/{self.thesis.pk}").data["documents"][0]["id"], str(item.pk))

        res = self.get(f"thesis/theses/{self.thesis.pk}/documents/{item.pk}")
        self.assertEqual(res.status_code, 200)
        self.assertIn("attachment", res["Content-Disposition"])
        self.assertIn("proposal.docx", res["Content-Disposition"])
        body = b"".join(res.streaming_content)
        self.assertTrue(zipfile.is_zipfile(io.BytesIO(body)))

        printed = self.get(f"thesis/theses/{self.thesis.pk}/print", kind="proposal")
        self.assertEqual(printed.status_code, 200)
        self.assertEqual(len(printed.data["chapters"]), 3)
        self.assertNotIn("markdown", printed.data["chapters"][0]["sections"][0])

        # the book needs all five chapters
        self.assertEqual(self.post(f"thesis/theses/{self.thesis.pk}/documents", {"kind": "book"}).status_code, 409)

        # owner only
        self.give_access(self.other)
        self.as_(self.other)
        self.assertEqual(self.get(f"thesis/theses/{self.thesis.pk}/documents/{item.pk}").status_code, 404)
        self.assertEqual(self.get(f"thesis/theses/{self.thesis.pk}/print").status_code, 404)
