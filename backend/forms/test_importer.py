"""Questionnaire import (forms/importer.py): tables in Word and spreadsheets, and the formats that worked before."""

import io
import zipfile
from xml.sax.saxutils import escape

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase

from .importer import parse_upload

LIKERT = ["Strongly agree", "Agree", "Neutral", "Disagree", "Strongly disagree"]


def _p(text):
    return f'<w:p><w:r><w:t xml:space="preserve">{escape(text)}</w:t></w:r></w:p>'


def _table(rows):
    """rows of cells; a cell is text (lines split by \\n) or (text, merged columns)."""
    out = "<w:tbl>"
    for r in rows:
        out += "<w:tr>"
        for c in r:
            text, span = c if isinstance(c, tuple) else (c, 1)
            props = f'<w:tcPr><w:gridSpan w:val="{span}"/></w:tcPr>' if span > 1 else ""
            out += f"<w:tc>{props}{''.join(_p(t) for t in text.split(chr(10))) if text else '<w:p/>'}</w:tc>"
        out += "</w:tr>"
    return out + "</w:tbl>"


def _docx(*blocks):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                   f"<w:body>{''.join(blocks)}</w:body></w:document>")
    return buf.getvalue()


def _import(data, name):
    return parse_upload(SimpleUploadedFile(name, data))


def _qs(result):
    return [(q["label"], q["choices"]) for q in result["questions"]]


class TableImportTests(SimpleTestCase):
    def test_word_likert_table(self):
        rows = [["No", "Statement"] + LIKERT, ["1", "I enjoy studying.", "", "", "", "", ""], ["2", "My teacher explains well.", "☐", "☐", "☐", "☐", "☐"]]
        res = _import(_docx(_p("Section B"), _table(rows)), "q.docx")
        self.assertEqual(_qs(res), [("I enjoy studying.", LIKERT), ("My teacher explains well.", LIKERT)])
        self.assertTrue(all(q["type"] == "multiple_choice" for q in res["questions"]))

    def test_word_options_column_merged_section_and_two_row_header(self):
        res = _import(_docx(
            _table([["No", "Question", "Options"], [("Section A", 3)], ["1", "What is your gender?", "Male\nFemale"], ["2", "", ""]]),
            _table([["No", "Statement", ("Agreement", 3)], ["", "", "Agree", "Neutral", "Disagree"], ["1", "Lessons are clear.", "", "", ""]]),
        ), "q.docx")
        self.assertEqual(_qs(res), [("What is your gender?", ["Male", "Female"]), ("Lessons are clear.", ["Agree", "Neutral", "Disagree"])])
        self.assertTrue(any("section title" in w for w in res["warnings"]))
        self.assertTrue(any("without question text" in w for w in res["warnings"]))  # never dropped silently

    def test_tables_and_lines_keep_document_order(self):
        res = _import(_docx(
            _p("1. What is your name?"),
            _table([["No", "Statement", "Never", "Sometimes", "Always"], ["1", "I read daily.", "", "", ""]]),
            _p("2. Any comments?"),
        ), "q.docx")
        self.assertEqual([q["label"] for q in res["questions"]], ["What is your name?", "I read daily.", "Any comments?"])

    def test_arabic_and_somali_and_no_header_rows(self):
        res = _import(_docx(
            _table([["رقم", "العبارة", "أوافق", "محايد", "لا أوافق"], ["١", "أحب الدراسة.", "", "", ""]]),
            _table([["1", "Jinsigaaga?", "☐ Lab", "☐ Dhedig"]]),
        ), "q.docx")
        self.assertEqual(_qs(res), [("أحب الدراسة.", ["أوافق", "محايد", "لا أوافق"]), ("Jinsigaaga?", ["Lab", "Dhedig"])])

    def test_spreadsheet_likert_table_long(self):
        rows = [["No", "Statement"] + LIKERT] + [[str(i), f"Statement {i}."] + [""] * 5 for i in range(1, 61)]
        res = _import("\n".join(",".join(r) for r in rows).encode(), "q.csv")
        self.assertEqual(len(res["questions"]), 60)
        self.assertEqual(res["questions"][0]["label"], "Statement 1.")
        self.assertEqual(res["questions"][59]["choices"], LIKERT)


class ExistingImportTests(SimpleTestCase):
    """Formats that worked before the table reader keep the same result."""

    def test_numbered_word_list(self):
        res = _import(_docx(_p("1. What is your gender?"), _p("a) Male"), _p("b) Female"), _p("2. Where do you live?")), "q.docx")
        self.assertEqual(_qs(res), [("What is your gender?", ["Male", "Female"]), ("Where do you live?", [])])

    def test_question_type_options_sheet(self):
        res = _import(b"Question,Type,Options\nWhat is your gender?,multiple choice,Male;Female\nYour age?,number,\n", "q.csv")
        self.assertEqual(_qs(res), [("What is your gender?", ["Male", "Female"]), ("Your age?", [])])
        self.assertEqual(res["questions"][1]["validation"], {"kind": "number"})

    def test_data_export_sheet(self):
        res = _import(b"Gender,Age,Region\nMale,20,Banadir\nFemale,22,Banadir\nMale,25,Hiiraan\nFemale,30,Banadir\n", "q.csv")
        self.assertEqual([q["label"] for q in res["questions"]], ["Gender", "Age", "Region"])
        self.assertEqual(res["questions"][0]["choices"], ["Male", "Female"])

    def test_layout_table_is_still_read_line_by_line(self):
        res = _import(_docx(_table([["1. Do you work?\na) Yes\nb) No"]])), "q.docx")
        self.assertEqual(_qs(res), [("Do you work?", ["Yes", "No"])])
