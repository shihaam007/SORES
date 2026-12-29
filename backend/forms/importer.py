"""Turn an uploaded file into draft questions for the builder (POST forms/{id}/import).

Nothing is saved here: the builder shows the drafts for review, and the person applies them
through the normal builder save (PUT forms/{id}/content, checked by schema.clean_document).

Formats:
    .xlsx / .xls / .csv / .tsv   a question per row (columns like Question, Type, Options,
                                 Required), an XLSForm ("survey" + "choices" sheets), or a data
                                 table (one column per question; repeated values become options)
    .docx / .txt / .pdf          numbered or bulleted lines: "1. Question?" then "a) option",
                                 "- option", "☐ option" ...; Word list numbering is read too
    .txt / .csv with a type,name,label header   XLSForm survey rows

.xlsx and .docx are read with the standard library (they are zip files of XML); .pdf needs
pypdf and old .xls needs xlrd (both small, pure Python; see requirements.txt).

A draft question: {"type", "label", "help_text", "required", "choices": [label, ...],
"validation": {...}, "options": {...}}. The frontend gives it ids.
"""

import csv
import io
import re
import zipfile
from collections import Counter
from xml.etree import ElementTree as ET

from rest_framework import serializers

from .files import extension
from .schema import MAX_CHOICES, MAX_QUESTIONS

MAX_IMPORT_BYTES = 5 * 1024 * 1024
MAX_UNZIPPED = 40 * 1024 * 1024  # zip bombs: refuse archives that expand beyond this
MAX_ROWS, MAX_COLS, MAX_PAGES = 5000, 200, 60
FORMATS = (".pdf", ".xlsx", ".xls", ".docx", ".csv", ".tsv", ".txt")


def fail(message):
    raise serializers.ValidationError({"file": message})


def parse_upload(f):
    ext = extension(f.name)
    if ext not in FORMATS:
        fail("Upload a PDF, Excel (.xlsx, .xls), Word (.docx), CSV or TXT file.")
    if f.size > MAX_IMPORT_BYTES:
        fail("The file is larger than 5 MB.")
    data = f.read()
    if not data:
        fail("The file is empty.")
    warnings = []
    if ext == ".pdf":
        drafts, source = from_lines(pdf_lines(data, warnings), warnings), "pdf"
    elif ext == ".docx":
        drafts, source = from_lines(docx_lines(data, warnings), warnings), "docx"
    elif ext in (".xlsx", ".xls"):
        sheets = xlsx_sheets(data) if ext == ".xlsx" else xls_sheets(data)
        drafts, source = from_sheets(sheets, warnings)
    else:
        text = decode(data, warnings)
        table = text_table(text, ext)
        if table is not None and not any(any(c for c in r) for r in table):
            fail("The file is empty.")
        if table is not None:
            drafts, source = from_sheets({"survey" if is_xlsform_header(table[0]) else "sheet": table}, warnings)
        else:
            drafts, source = from_lines([(None, line) for line in text.splitlines()], warnings), "txt"
    drafts, removed = clean(drafts)
    if len(drafts) > MAX_QUESTIONS:
        warnings.append(f"Only the first {MAX_QUESTIONS} questions were kept (a form holds at most {MAX_QUESTIONS}).")
        drafts = drafts[:MAX_QUESTIONS]
    if not drafts:
        fail("No questions were found in this file. Number the questions (1. 2. 3.) and put each option on its own line, "
             "or use a spreadsheet with a Question column.")
    return {"source": source, "questions": drafts, "warnings": warnings, "removed": removed}


# ---------------------------------------------------------------------------- reading files


def decode(data, warnings):
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        return data.decode("utf-16")
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        warnings.append("The file is not UTF-8; some letters may look wrong. Save it as UTF-8 for best results.")
        return data.decode("cp1252", errors="replace")


def safe_zip(data, what):
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        fail(f"This file is damaged or is not a real {what} file.")
    if sum(i.file_size for i in z.infolist()) > MAX_UNZIPPED:
        fail(f"This {what} file is too large to read.")
    return z


def xml(z, name):
    raw = z.read(name)
    if b"<!DOCTYPE" in raw or b"<!ENTITY" in raw:  # never expand entities from uploads
        fail("This file contains content that cannot be read safely.")
    return ET.fromstring(raw)


def local(tag):
    return tag.rsplit("}", 1)[-1]


def pdf_lines(data, warnings):
    try:
        from pypdf import PdfReader
    except ImportError:
        fail("PDF import is not available on this server (install the packages in requirements.txt).")
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted and not reader.decrypt(""):
            fail("This PDF is password-protected. Remove the password and upload it again.")
        pages = reader.pages
        if len(pages) > MAX_PAGES:
            warnings.append(f"Only the first {MAX_PAGES} pages were read.")
        text = "\n".join((p.extract_text() or "") for p in list(pages)[:MAX_PAGES])
    except serializers.ValidationError:
        raise
    except Exception:
        fail("This PDF could not be read. It may be damaged; try saving it again or upload the Word file instead.")
    if len(re.sub(r"\W", "", text)) < 20:
        fail("This PDF has no readable text: it looks like a scanned image. Upload the original Word file, "
             "or run the PDF through text recognition (OCR) first.")
    return [(None, line) for line in text.splitlines()]


def docx_lines(data, warnings=None):
    """Paragraphs of a Word file in order, with a hint from Word's own list numbering: "q" for
    numbered items at the first level, "opt" for bullets and deeper levels. A table written as a
    questionnaire (rows of questions, answer options in columns) becomes ("table", drafts); any other
    table is read cell by cell, as before."""
    z = safe_zip(data, "Word")
    if "word/document.xml" not in z.namelist():
        fail("This Word file is damaged or not really a .docx file (old .doc files: save as .docx first).")
    formats = {}
    if "word/numbering.xml" in z.namelist():
        num = xml(z, "word/numbering.xml")
        abstract = {}
        for a in num:
            if local(a.tag) == "abstractNum":
                aid = _attr(a, "abstractNumId")
                abstract[aid] = {_attr(lvl, "ilvl"): _attr(next((c for c in lvl if local(c.tag) == "numFmt"), lvl), "val")
                                 for lvl in a if local(lvl.tag) == "lvl"}
        for n in num:
            if local(n.tag) == "num":
                ref = next((c for c in n if local(c.tag) == "abstractNumId"), None)
                if ref is not None:
                    formats[_attr(n, "numId")] = abstract.get(_attr(ref, "val"), {})

    def para(p):
        parts, hint = [], None
        for el in p.iter():
            name = local(el.tag)
            if name == "t" and el.text:
                parts.append(el.text)
            elif name in ("tab", "br"):
                parts.append(" ")
            elif name == "numPr":
                ilvl = next((_attr(c, "val") for c in el if local(c.tag) == "ilvl"), "0")
                num_id = next((_attr(c, "val") for c in el if local(c.tag) == "numId"), None)
                fmt = formats.get(num_id, {}).get(ilvl, "decimal")
                if num_id != "0":
                    hint = "opt" if fmt in ("bullet", "lowerLetter", "upperLetter", "lowerRoman") or ilvl != "0" else "q"
        return hint, "".join(parts)

    def cell_paras(tc):
        return [para(p) for p in tc.iter() if local(p.tag) == "p"]

    out = []

    def walk(el):
        for child in el:
            name = local(child.tag)
            if name == "p":
                out.append(para(child))
            elif name == "tbl":
                grid = []  # rows of cells; a cell is its paragraphs [(hint, text), ...]
                for tr in child:
                    if local(tr.tag) != "tr":
                        continue
                    row = []
                    for tc in tr:
                        if local(tc.tag) != "tc":
                            continue
                        span = next((_attr(g, "val") for g in tc.iter() if local(g.tag) == "gridSpan"), "1")
                        row.append(cell_paras(tc))
                        # A merged cell keeps the columns after it in their place.
                        row += [[] for _ in range(max(0, int(span) - 1 if str(span).isdigit() else 0))]
                    grid.append(row)
                texts = [["\n".join(t for _, t in c if t.strip()) for c in r] for r in grid]
                drafts = table_questions(texts, warnings if warnings is not None else [])
                if drafts is not None:
                    out.append(("table", drafts))
                else:
                    out.extend(pt for r in grid for c in r for pt in c)
            else:
                walk(child)  # body, content controls (sdt), ...

    walk(xml(z, "word/document.xml"))
    return out


def _attr(el, name):
    for k, v in el.attrib.items():
        if local(k) == name:
            return v
    return None


def xlsx_sheets(data):
    z = safe_zip(data, "Excel")
    names = z.namelist()
    if "xl/workbook.xml" not in names:
        fail("This Excel file is damaged or not really an .xlsx file.")
    shared = []
    if "xl/sharedStrings.xml" in names:
        for si in xml(z, "xl/sharedStrings.xml"):
            shared.append("".join(t.text or "" for t in si.iter() if local(t.tag) == "t"))
    rels = {}
    if "xl/_rels/workbook.xml.rels" in names:
        for r in xml(z, "xl/_rels/workbook.xml.rels"):
            target = r.get("Target", "")
            rels[r.get("Id")] = target.lstrip("/") if target.startswith("/") else "xl/" + target
    sheets = {}
    for s in xml(z, "xl/workbook.xml").iter():
        if local(s.tag) != "sheet":
            continue
        path = rels.get(_attr(s, "id"))
        if not path or path not in names:
            continue
        rows = []
        for row in xml(z, path).iter():
            if local(row.tag) != "row" or len(rows) >= MAX_ROWS:
                continue
            cells = {}
            for c in row:
                if local(c.tag) != "c":
                    continue
                col = _col(c.get("r", "")) if c.get("r") else len(cells)
                if col >= MAX_COLS:
                    continue
                kind = c.get("t")
                v = next((x.text for x in c if local(x.tag) == "v"), None)
                if kind == "s" and v is not None:
                    value = shared[int(v)] if v.isdigit() and int(v) < len(shared) else ""
                elif kind == "inlineStr":
                    value = "".join(t.text or "" for t in c.iter() if local(t.tag) == "t")
                elif kind == "b":
                    value = "TRUE" if v == "1" else "FALSE"
                else:
                    value = _num(v) if v is not None else ""
                cells[col] = value
            rows.append([cells.get(i, "") for i in range(max(cells) + 1)] if cells else [])
        sheets[s.get("name") or f"Sheet{len(sheets) + 1}"] = rows
    return sheets


def _col(ref):
    n = 0
    for ch in re.match(r"[A-Z]*", ref.upper()).group():
        n = n * 26 + ord(ch) - 64
    return max(0, n - 1)


def _num(v):
    try:
        f = float(v)
        return str(int(f)) if f.is_integer() else str(f)
    except (TypeError, ValueError):
        return str(v)


def xls_sheets(data):
    try:
        import xlrd
    except ImportError:
        fail("Old Excel (.xls) import is not available on this server (install the packages in requirements.txt).")
    try:
        book = xlrd.open_workbook(file_contents=data, on_demand=True)
        sheets = {}
        for sh in book.sheets():
            rows = []
            for r in range(min(sh.nrows, MAX_ROWS)):
                rows.append([_num(v) if isinstance(v, float) else str(v) for v in sh.row_values(r)[:MAX_COLS]])
            sheets[sh.name] = rows
        return sheets
    except Exception:
        fail("This .xls file could not be read. Open it in Excel and save it as .xlsx, then upload it again.")


def text_table(text, ext):
    """Rows of a CSV / TSV (or a TXT that is really a tab/comma table with a type,label header)."""
    sample = text[:5000]
    if ext == ".txt":
        first = sample.splitlines()[0] if sample.strip() else ""
        if not (("\t" in first or "," in first) and is_xlsform_header(re.split(r"[\t,]", first))):
            return None
    if ext == ".tsv":
        delimiter = "\t"
    else:
        counts = {d: sample.count(d) for d in (",", ";", "\t", "|")}
        delimiter = max(counts, key=counts.get) if any(counts.values()) else ","
    rows = []
    for row in csv.reader(io.StringIO(text), delimiter=delimiter):
        rows.append([c.strip() for c in row[:MAX_COLS]])
        if len(rows) >= MAX_ROWS:
            break
    return rows


# ---------------------------------------------------------------------------- lines -> questions

# "1. Question", "2) Question", "Q3: Question"; "-" and ":" need a space after them so times
# like 10:30 and ranges like 1-5 are not taken for numbers.
NUMBERED = re.compile(r"^(?:(?:q(?:uestion)?|su'?aal(?:da)?|سؤال)\s*)?([0-9]{1,3}|[٠-٩]{1,3})\s*(?:[.)]\s*|[\-:–]\s+)(\S.*)$", re.I)
Q_PREFIX = re.compile(r"^q\s*([0-9]{1,3})\s+(\S.*)$", re.I)
BOX = "☐□▢■☑☒◻◯○●◉"
# Bullets and boxes may touch the text; letters and roman numerals need a space ("e.g." is not an option).
OPTION = re.compile(r"^(?:(?:[-*•◦▪‣►➢✓" + BOX + r"]|\(\s*\)|\[\s*\])\s*|(?:\(?[a-hA-H]\)|[a-hA-H][.)]|[ivxIVX]{1,4}[.)])\s+)(\S.*)$")
INLINE_BOXES = re.compile(r"[" + BOX + r"]|\(\s\)|\[\s\]")

CHECK_ALL = ("select all", "tick all", "check all", "all that apply", "dhammaan", "kuwa khuseeya", "كل ما ينطبق", "اختر كل")
KEYWORDS = (
    ("date", ("date", "taariikh", "تاريخ", "dob")),
    ("time", ("what time", "time of", "saacadda", "الوقت", "الساعة")),
    ("email", ("email", "e-mail", "iimayl", "البريد")),
    ("number", ("how many", "how much", "number of", "age", "da'da", "tirada", "imisa", "عدد", "عمر", "كم")),
    ("gps", ("gps", "coordinates", "geolocation", "isku-dubbaridka", "إحداثيات")),
    ("paragraph", ("describe", "explain", "comment", "why", "sharax", "faahfaahi", "اشرح", "صف", "لماذا", "ملاحظات")),
)


def from_lines(lines, warnings):
    drafts, cur, intro, between = [], None, 0, 0
    for hint, raw in lines:
        if hint == "table":  # a questionnaire table (docx_lines): its questions, in place
            drafts.extend(raw)
            cur = None
            continue
        text = " ".join((raw or "").split())
        if not text:
            continue
        # "Gender: ☐ Male ☐ Female" on one line (common in PDF forms).
        boxes = INLINE_BOXES.findall(text)
        if len(boxes) >= 2:
            head, *opts = INLINE_BOXES.split(text)
            head = head.strip(" :")
            if head:
                cur = _new(drafts, _strip_number(head))
            if cur is not None:
                cur["choices"] += [o.strip(" ,;") for o in opts if o.strip(" ,;")]
                cur["_multi"] = cur["_multi"] or "☐" in boxes or "□" in boxes
            continue
        numbered = NUMBERED.match(text) or Q_PREFIX.match(text)
        option = OPTION.match(text)
        is_question_text = text.endswith(("?", "؟"))
        if numbered and hint != "opt":
            cur = _new(drafts, numbered.group(2))
        elif (hint == "opt" or option) and cur is not None and not (is_question_text and cur["choices"]):
            label = option.group(1) if option else text
            cur["choices"].append(label)
            if text[0] in "☐□▢[":
                cur["_multi"] = True
        elif hint == "q" or is_question_text:
            cur = _new(drafts, text)
        elif cur is not None and not cur["choices"]:
            if not cur["label"].endswith(("?", "؟", ":", ".")) and len(cur["label"]) + len(text) < 450:
                cur["label"] += " " + text  # the question went on to a second line
            elif not cur["help_text"] and len(text) <= 300:
                cur["help_text"] = text
        elif cur is None:
            if drafts:
                between += 1  # after a table, before the next question
            else:
                intro += 1
    if not drafts:
        # Nothing numbered: offer every short line as a question (the review step lets them fix it).
        for hint, raw in lines:
            if hint == "table":
                continue
            text = " ".join((raw or "").split())
            if 3 <= len(text) <= 200:
                _new(drafts, text)
        if drafts:
            warnings.append("No numbered questions were found, so every line became a question. Check them below.")
    if intro and drafts:
        warnings.append(f"{intro} line{'s were' if intro != 1 else ' was'} left out before the first question (titles, instructions).")
    if between:
        warnings.append(f"{between} line{'s' if between != 1 else ''} after a table {'were' if between != 1 else 'was'} left out "
                        "(not numbered as questions). Check them below.")
    for d in drafts:
        _finish(d)
    return drafts


def _strip_number(text):
    m = NUMBERED.match(text) or Q_PREFIX.match(text)
    return m.group(2) if m else text


def _new(drafts, label):
    d = {"type": "short_text", "label": label.strip(), "help_text": "", "required": False, "choices": [],
         "validation": {}, "options": {}, "_multi": False}
    drafts.append(d)
    return d


def _finish(d):
    """Choose the type from the options and the wording."""
    label = d["label"]
    if label.endswith("*"):
        d["label"], d["required"] = label.rstrip("* ").strip(), True
    low = d["label"].casefold()
    yes_no = re.search(r"\((?:yes|haa)\s*/\s*(?:no|maya)\)|\(نعم\s*/\s*لا\)", low)
    if yes_no and not d["choices"]:
        d["label"] = d["label"][: yes_no.start()].strip() or d["label"]
        d["choices"] = ["Yes", "No"] if "yes" in yes_no.group() else (["Haa", "Maya"] if "haa" in yes_no.group() else ["نعم", "لا"])
    multi = d.pop("_multi", False)
    if d["choices"]:
        if multi or any(k in low for k in CHECK_ALL):
            d["type"] = "checkboxes"
        else:
            d["type"] = "dropdown" if len(d["choices"]) > 10 else "multiple_choice"
        return
    for kind, words in KEYWORDS:
        if any(re.search(r"(?<!\w)" + re.escape(w) + r"(?!\w)", low) for w in words):
            if kind in ("date", "time", "gps", "paragraph"):
                d["type"] = kind
            elif kind == "email":
                d["validation"] = {"kind": "email"}
            elif kind == "number":
                d["validation"] = {"kind": "number"}
            return


# ---------------------------------------------------------------------------- sheets -> questions

HEAD_QUESTION = ("question", "questions", "label", "title", "text", "su'aal", "su'aasha", "suaal", "السؤال", "سؤال")
HEAD_TYPE = ("type", "question type", "nooca", "النوع")
HEAD_OPTIONS = ("options", "choices", "answers", "doorashooyinka", "jawaabaha", "الخيارات", "الإجابات")
HEAD_REQUIRED = ("required", "mandatory", "qasab", "مطلوب", "إلزامي")
HEAD_HELP = ("help", "hint", "description", "help text", "sharaxaad", "تلميح", "وصف")

TYPE_WORDS = (
    ("short_text", ("short", "short answer", "text", "string", "qoraal")),
    ("paragraph", ("paragraph", "long", "long answer", "textarea", "faahfaahin")),
    ("multiple_choice", ("multiple choice", "mc", "radio", "single", "select one", "select_one", "one")),
    ("checkboxes", ("checkbox", "checkboxes", "multi", "multiple", "select multiple", "select_multiple")),
    ("dropdown", ("dropdown", "drop-down", "list", "select")),
    ("linear_scale", ("scale", "rating", "likert", "linear scale", "range")),
    ("date", ("date",)),
    ("time", ("time",)),
    ("file_upload", ("file", "upload", "file upload", "image", "photo")),
    ("gps", ("gps", "location", "geopoint", "goobta")),
    ("number", ("number", "integer", "decimal", "numeric", "int", "tiro")),
)


def _norm(v):
    return " ".join(str(v or "").split()).casefold()


def is_xlsform_header(row):
    cols = [_norm(c) for c in row]
    return "type" in cols and any(c == "label" or c.startswith("label::") for c in cols) and "name" in cols


def from_sheets(sheets, warnings):
    by_name = {_norm(k): v for k, v in sheets.items()}
    survey = by_name.get("survey")
    if survey and survey and is_xlsform_header(survey[0]):
        return from_xlsform(survey, by_name.get("choices") or [], warnings), "xlsform"
    rows = next((r for r in sheets.values() if any(any(c.strip() for c in row) for row in r)), [])
    rows = [r for r in rows if any(str(c).strip() for c in r)]
    if not rows:
        fail("The spreadsheet is empty.")
    if is_xlsform_header(rows[0]):
        return from_xlsform(rows, [], warnings), "xlsform"
    # A questionnaire table (answer-scale columns, or No + Statement). Later sheets that are such
    # tables too are added after it, in order.
    table = table_questions(rows, warnings, sheet=True)
    if table is not None:
        names = list(sheets)
        first = next(i for i, k in enumerate(names) if any(any(str(c).strip() for c in row) for row in sheets[k]))
        for k in names[first + 1:]:
            table += table_questions(sheets[k], warnings, sheet=True) or []
        for d in table:
            _finish(d)
        return table, "sheet"
    head = [_norm(c) for c in rows[0]]

    def col(names):
        return next((i for i, h in enumerate(head) if h in names), None)

    q_col = col(HEAD_QUESTION)
    if q_col is not None:
        return from_question_rows(rows[1:], q_col, col(HEAD_TYPE), col(HEAD_OPTIONS), col(HEAD_REQUIRED), col(HEAD_HELP)), "sheet"
    if _looks_like_data(rows):
        warnings.append("The first row was read as the questions and the rows below as answers; repeated answers became options.")
        return from_data_columns(rows), "sheet"
    # A question per row: the first cell is the question, the other cells its options.
    drafts = []
    for r in rows:
        cells = [str(c).strip() for c in r if str(c).strip()]
        d = _new(drafts, cells[0])
        d["choices"] = cells[1:]
        _finish(d)
    return drafts, "sheet"


def _split_options(text):
    text = str(text or "")
    for sep in ("\n", ";", "|"):
        if sep in text:
            return [p.strip() for p in text.split(sep) if p.strip()]
    return [p.strip() for p in text.split(",") if p.strip()]


def _type_from_word(word):
    w = _norm(word).replace("_", " ")
    for kind, words in TYPE_WORDS:
        if w in [x.replace("_", " ") for x in words]:
            return kind
    return w if w in ("short_text", "paragraph", "multiple_choice", "checkboxes", "dropdown", "linear_scale", "grid", "date", "time", "file_upload", "gps") else None


def _yes(v):
    return _norm(v) in ("yes", "y", "true", "true()", "1", "haa", "نعم", "x", "✓")


def from_question_rows(rows, q, t, o, r, h):
    drafts = []
    get = lambda row, i: str(row[i]).strip() if i is not None and i < len(row) else ""
    for row in rows:
        label = get(row, q)
        if not label:
            continue
        d = _new(drafts, label)
        d["choices"] = _split_options(get(row, o))
        d["required"] = _yes(get(row, r))
        d["help_text"] = get(row, h)[:2000]
        kind = _type_from_word(get(row, t)) if t is not None else None
        if kind:
            _apply_kind(d, kind)
            d.pop("_multi", None)
        else:
            _finish(d)
    return drafts


def _apply_kind(d, kind):
    if kind == "number":
        d["type"], d["validation"] = "short_text", {"kind": "number"}
    elif kind in ("multiple_choice", "checkboxes", "dropdown") and not d["choices"]:
        d["type"] = "short_text"  # no options were given
    elif kind == "linear_scale":
        d["type"], d["options"] = "linear_scale", {"min": 1, "max": 5}
        d["choices"] = []
    elif kind == "grid":
        d["type"] = "short_text"  # a grid needs rows and columns: build it in the builder
    else:
        d["type"] = kind
        if kind not in ("multiple_choice", "checkboxes", "dropdown"):
            d["choices"] = []


def _looks_like_data(rows):
    """A header of questions with answers below (e.g. a survey export), not a question list."""
    if len(rows) < 3 or len(rows[0]) < 2:
        return False
    header = [str(c).strip() for c in rows[0]]
    if sum(1 for c in header if c) < 2:
        return False
    first_col = [str(r[0]).strip() for r in rows[1:] if r]
    questions_down = sum(1 for c in first_col if c.endswith(("?", "؟")))
    questions_across = sum(1 for c in header if c.endswith(("?", "؟")))
    repeated = any(_has_repeats([r[i] for r in rows[1:] if i < len(r)]) for i in range(len(header)))
    return questions_down * 3 < len(first_col) and (questions_across > 0 or repeated)


def _has_repeats(values):
    vals = [_norm(v) for v in values if str(v).strip()]
    return len(vals) >= 3 and len(set(vals)) <= len(vals) * 0.6


def from_data_columns(rows):
    drafts = []
    header = [str(c).strip() for c in rows[0]]
    for i, label in enumerate(header):
        if not label:
            continue
        values = [str(r[i]).strip() for r in rows[1:] if i < len(r) and str(r[i]).strip()]
        d = _new(drafts, label)
        counts = Counter(values)
        if values and all(re.fullmatch(r"-?\d+(\.\d+)?", v) for v in values):
            d["validation"] = {"kind": "number"}
        elif values and all(re.fullmatch(r"\d{4}-\d{2}-\d{2}.*", v) for v in values):
            d["type"] = "date"
        elif _has_repeats(values) and 2 <= len(counts) <= 15:
            # keep the spelling most people used, in order of first appearance
            seen = {}
            for v in values:
                seen.setdefault(_norm(v), v)
            d["choices"] = list(seen.values())
        elif values and sum(len(v) for v in values) / len(values) > 80:
            d["type"] = "paragraph"
        _finish(d) if d["choices"] else d.pop("_multi", None)
    return drafts


def from_xlsform(survey, choices_rows, warnings):
    head = [_norm(c) for c in survey[0]]
    idx = lambda name: head.index(name) if name in head else None
    label_i = next((i for i, h in enumerate(head) if h == "label" or h.startswith("label::")), None)
    hint_i = next((i for i, h in enumerate(head) if h == "hint" or h.startswith("hint::")), None)
    type_i, name_i, req_i, app_i, rel_i, par_i = idx("type"), idx("name"), idx("required"), idx("appearance"), idx("relevant"), idx("parameters")

    lists = {}
    if choices_rows:
        ch = [_norm(c) for c in choices_rows[0]]
        li = ch.index("list_name") if "list_name" in ch else (ch.index("list name") if "list name" in ch else None)
        ci = next((i for i, h in enumerate(ch) if h == "label" or h.startswith("label::")), None)
        ni = ch.index("name") if "name" in ch else None
        if li is not None and (ci is not None or ni is not None):
            for row in choices_rows[1:]:
                get = lambda i: str(row[i]).strip() if i is not None and i < len(row) else ""
                if get(li):
                    lists.setdefault(get(li), []).append(get(ci) or get(ni))

    drafts, skipped, groups, relevant, missing_lists = [], Counter(), 0, 0, set()
    for row in survey[1:]:
        get = lambda i: str(row[i]).strip() if i is not None and i < len(row) else ""
        parts = get(type_i).split()
        if not parts:
            continue
        base = parts[0].casefold()
        label = get(label_i) or get(name_i)
        if base in ("begin_group", "end_group", "begin_repeat", "end_repeat") or base in ("begin", "end"):
            groups += 1
            continue
        kind, extra = {
            "text": "short_text", "integer": "number", "decimal": "number", "select_one": "multiple_choice",
            "select_multiple": "checkboxes", "date": "date", "time": "time", "datetime": "date", "geopoint": "gps",
            "image": "file_upload", "audio": "file_upload", "video": "file_upload", "file": "file_upload", "range": "linear_scale",
        }.get(base, None), {}
        if kind is None:
            skipped[base] += 1  # note, calculate, hidden, start, end, deviceid, ...
            continue
        d = _new(drafts, label)
        d["help_text"] = get(hint_i)[:2000]
        d["required"] = _yes(get(req_i))
        d.pop("_multi", None)
        if get(rel_i):
            relevant += 1
        if kind in ("multiple_choice", "checkboxes"):
            name = parts[1] if len(parts) > 1 else ""
            d["choices"] = lists.get(name, [])
            if not d["choices"]:
                missing_lists.add(name or "?")
                d["type"] = "short_text"
                continue
            d["type"] = "dropdown" if kind == "multiple_choice" and ("minimal" in get(app_i) or "autocomplete" in get(app_i) or len(d["choices"]) > 10) else kind
        elif kind == "number":
            d["validation"] = {"kind": "number", **({"integer": True} if base == "integer" else {})}
        elif kind == "short_text" and "multiline" in get(app_i):
            d["type"] = "paragraph"
        elif kind == "linear_scale":
            p = dict(re.findall(r"(\w+)\s*=\s*(-?\d+)", get(par_i)))
            lo, hi = int(p.get("start", 1)), int(p.get("end", 5))
            if lo in (0, 1) and 2 <= hi <= 10 and int(p.get("step", 1)) == 1:
                d["type"], d["options"] = "linear_scale", {"min": lo, "max": hi}
            else:
                d["validation"] = {"kind": "number", "min": lo, "max": hi}
        elif kind == "file_upload":
            d["type"], d["options"] = "file_upload", {"max_files": 1, "max_size_mb": 10, "types": ["image"] if base == "image" else []}
        else:
            d["type"] = kind
    if groups:
        warnings.append("Groups and repeats were flattened into one list of questions.")
    if relevant:
        warnings.append(f"{relevant} question{'s have' if relevant != 1 else ' has'} XLSForm skip logic (relevant); add it again with \"Show only if…\".")
    if missing_lists:
        warnings.append(f"Choice lists not found ({', '.join(sorted(missing_lists))}); those questions became short answers.")
    if skipped:
        warnings.append("Not imported (no matching question type): " + ", ".join(f"{k} ×{n}" for k, n in skipped.most_common()) + ".")
    return drafts


# ---------------------------------------------------------------------------- questionnaire tables

# A questionnaire written as a table, in Word or a spreadsheet:
#   No | Statement                | Strongly agree | Agree | Neutral | Disagree | Strongly disagree
#   1  | I enjoy studying.        |                |       |         |          |
#   No | Question                 | Options
#   1  | What is your gender?     | Male / Female (one per line, or ; , | between them)
#   1  | What is your gender?     | ☐ Male         | ☐ Female        (no header row)
HEAD_NUMBER = ("no", "no.", "#", "s/n", "sn", "s.n", "sr", "sr.", "item no", "q", "q.", "q.no", "q no", "number", "num",
               "lambar", "lambarka", "tirsi", "rqm", "رقم", "الرقم", "م", "ت")
HEAD_STATEMENT = ("statement", "statements", "item", "items", "indicator", "indicators", "weedh", "weedha", "weedhaha",
                  "qodob", "qodobka", "العبارة", "العبارات", "البند", "البنود", "الفقرة", "الفقرات", "المؤشر")
SECTION_WORDS = ("section", "part", "qaybta", "qeybta", "qayb", "القسم", "الجزء", "المحور")
NUMBER_CELL = re.compile(r"^(?:q|s|su'?aal)?\s*\.?\s*([0-9]{1,3}|[٠-٩]{1,3})\s*[.):]?$", re.I)
# What an answer cell of a scale column may hold: nothing, a box or a tick to fill in.
MARKS = {"", "☐", "□", "▢", "◻", "○", "◯", "❍", "( )", "()", "[ ]", "[]", "_", "__", "___", "x", "✓", "✔"}


def _clean_option(text):
    text = " ".join(str(text).split())
    m = OPTION.match(text)
    return (m.group(1) if m else text).strip(" ,;")


def table_questions(rows, warnings, sheet=False):
    """Questions from a questionnaire table, in its row order; None when the table is not one
    (a layout table, a data export...), so the caller reads it the way it did before.
    `sheet`: spreadsheets already understand Question / Type / Options columns, so only tables with
    answer-scale columns, or a number column and a Statement / Item column, are taken here."""
    rows = [[str(c or "").strip() for c in r] for r in rows]
    rows = [r for r in rows if any(r)]
    if len(rows) < 2:
        return None
    width = max(len(r) for r in rows)
    rows = [r + [""] * (width - len(r)) for r in rows]
    one = lambda c: " ".join(c.split())

    # The header: the first row with two or more filled cells, unless the table has none (its first
    # row already starts with a question number). Single-cell rows above it are titles.
    hi = next((i for i, r in enumerate(rows) if sum(1 for c in r if c) >= 2), None)
    if hi is None:
        return None
    has_header = not NUMBER_CELL.match(one(rows[hi][0]))
    head = [one(c) for c in rows[hi]] if has_header else [""] * width
    body_start = hi + 1 if has_header else hi
    # A second header row (e.g. "Agreement" merged above "Strongly agree | Agree | ..."): its first cell is empty.
    if has_header and body_start < len(rows) and not rows[body_start][0] and sum(1 for c in rows[body_start] if c) >= 2:
        head = [one(b) or a for a, b in zip(head, rows[body_start])]
        body_start += 1
    body = rows[body_start:]
    if not body:
        return None
    norm = [_norm(c) for c in head]
    column = lambda i: [one(r[i]) for r in body]

    num_col = next((i for i, h in enumerate(norm) if h in HEAD_NUMBER), None)
    if num_col is None:
        filled = [c for c in column(0) if c]
        if filled and sum(1 for c in filled if NUMBER_CELL.match(c)) >= max(1, len(filled) * 0.6):
            num_col = 0
    named_q = next((i for i, h in enumerate(norm) if h in HEAD_QUESTION or h in HEAD_STATEMENT), None)
    statement_named = named_q is not None and norm[named_q] in HEAD_STATEMENT
    opt_col = next((i for i, h in enumerate(norm) if h in HEAD_OPTIONS), None)

    def is_scale(i):
        values = {_norm(c) for c in column(i) if _norm(c) not in MARKS}
        return bool(head[i]) and len(values) <= 1 and (not values or len(body) > 1)

    q_col = named_q
    if q_col is None:
        # The column with the most text that is not the number column.
        texts = {i: sum(len(c) for c in column(i)) for i in range(width) if i != num_col and i != opt_col}
        q_col = max(texts, key=texts.get) if texts and max(texts.values()) else None
    if q_col is None:
        return None
    scale = [i for i in range(q_col + 1, width) if i != opt_col and is_scale(i)] if has_header else []
    if len(scale) < 2:
        scale = []

    if sheet and not scale and not (num_col is not None and statement_named):
        return None
    if not sheet and not scale and opt_col is None and num_col is None and named_q is None:
        return None
    labels = [head[i] for i in scale]

    drafts, sections, no_question = [], 0, []
    for n, r in enumerate(body, start=body_start + 1):
        cells = [one(c) for c in r]
        q = cells[q_col]
        filled = [i for i, c in enumerate(cells) if c]
        # A repeated header row (a second table under the first): its labels become the new scale.
        if has_header and _norm(q) == norm[q_col]:
            if scale:
                labels = [cells[i] or labels[k] for k, i in enumerate(scale)]
            continue
        if filled == [num_col] and NUMBER_CELL.match(cells[num_col]):
            no_question.append(n)  # a numbered row left empty
            continue
        if len(filled) == 1 and (filled[0] != q_col or (q and _norm(q).split()[0].strip(":") in SECTION_WORDS)):
            sections += 1  # a section title across the row
            continue
        if not q:
            if any(cells[i] for i in range(width) if i != num_col):
                no_question.append(n)
            continue
        d = _new(drafts, _strip_number(q))
        if scale:
            d["choices"] = list(labels)
        elif opt_col is not None:
            d["choices"] = [_clean_option(o) for o in _split_options(r[opt_col])]
        else:
            # The other cells of the row are its options (one per cell, or one per line in a cell).
            for i in range(width):
                if i in (num_col, q_col) or not r[i].strip():
                    continue
                if has_header and _norm(head[i]) in ("answer", "answers", "response", "jawaab", "jawaabta", "الإجابة", "الجواب"):
                    continue
                parts = [p for p in r[i].split("\n") if p.strip()]
                d["choices"] += [c for c in (_clean_option(p) for p in parts) if c and _norm(c) not in MARKS]
    if not drafts:
        return None
    if sections:
        warnings.append(f"{sections} section title{'s' if sections != 1 else ''} in a table {'were' if sections != 1 else 'was'} "
                        "not imported as questions.")
    if no_question:
        warnings.append("Table rows without question text were left out (row "
                        + ", ".join(str(n) for n in no_question[:10]) + ("…" if len(no_question) > 10 else "") + "). Add those questions below if they are needed.")
    return drafts


# ---------------------------------------------------------------------------- cleanup


def clean(drafts):
    """Trim to the builder's limits, drop empty and repeated questions and options."""
    out, seen, removed = [], set(), {"duplicates": 0, "empty": 0}
    for d in drafts:
        d.pop("_multi", None)
        d["label"] = d["label"].strip(" \t:–-")[:500].strip()
        if not d["label"]:
            removed["empty"] += 1
            continue
        key = d["label"].casefold()
        if key in seen:
            removed["duplicates"] += 1
            continue
        seen.add(key)
        choices, labels = [], set()
        for c in d["choices"]:
            c = " ".join(str(c).split())[:300]
            if c and c.casefold() not in labels:
                labels.add(c.casefold())
                choices.append(c)
        d["choices"] = choices[:MAX_CHOICES]
        if d["type"] in ("multiple_choice", "checkboxes", "dropdown") and not d["choices"]:
            d["type"] = "short_text"
        out.append(d)
    return out, removed
