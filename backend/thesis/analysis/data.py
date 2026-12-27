"""
The data for Chapter Four (research.md R10, spec FR-022): an uploaded CSV/XLSX or the linked SORES
form's valid responses, read with the standard library.

Limits: 10 MB, 20,000 rows, 200 columns. The table is stored privately as the uploaded file (or a CSV
snapshot of the form responses), so the analysis can be re-run on exactly the same data.

Each column gets a detected type (number / category / text / empty) and a suggested role:
    variable     described (frequencies or descriptives)
    independent  a grouping or predictor variable for the tests
    dependent    an outcome variable for the tests
    identifier   names, phones, emails, IDs: never analysed, masked in the preview, never sent to AI
    ignore       free text, timestamps, empty columns
The student confirms or changes the roles and labels before anything is computed.
"""

import csv
import io
import re

from rest_framework import serializers

from forms import files as form_files
from forms import importer

MAX_BYTES = 10 * 1024 * 1024
MAX_ROWS = 20000
MAX_COLS = 200
PREVIEW_ROWS = 20
CATEGORY_MAX = 20  # more distinct answers than this and the column is treated as text
ROLES = ("variable", "independent", "dependent", "identifier", "ignore")
TYPES = ("number", "category", "text", "empty")
MASK = "•••"

IDENTIFIER_WORDS = re.compile(
    r"\b(name|full ?name|first ?name|last ?name|surname|phone|mobile|tel|telephone|e-?mail|email address|"
    r"id|id ?number|national ?id|passport|student ?id|address|magac|magaca|taleefan|telefoon|lambarka|"
    r"الاسم|اسم|الهاتف|البريد|رقم الهوية|العنوان|ip address|respondent ?id)\b", re.I)
TEXT_WORDS = re.compile(r"\b(comment|comments|remark|remarks|other|specify|suggestion|suggestions|explain|why|"
                        r"faallo|fikrad|sharax|ملاحظات|تعليق|اقتراح)\b", re.I)
TIME_WORDS = re.compile(r"\b(submitted at|timestamp|time stamp|date submitted|start ?time|end ?time)\b", re.I)
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[a-z]{2,}$", re.I)
PHONE = re.compile(r"^\+?[\d\s\-()]{7,}$")
NUMBER = re.compile(r"^[+-]?(\d+([.,]\d+)?|\.\d+)$")


def fail(message):
    raise serializers.ValidationError({"file": message})


# ------------------------------------------------------------------ reading
def _csv_rows(text):
    sample = text[:5000]
    counts = {d: sample.count(d) for d in (",", ";", "\t", "|")}
    delimiter = max(counts, key=counts.get) if any(counts.values()) else ","
    rows = []
    for row in csv.reader(io.StringIO(text), delimiter=delimiter):
        if len(rows) > MAX_ROWS:
            fail(f"The file has more than {MAX_ROWS:,} rows. Split it or remove empty rows.")
        rows.append([c.strip() for c in row])
    return rows


def _xlsx_rows(data):
    """The first worksheet of an .xlsx file (forms.importer's helpers, with this module's limits)."""
    z = importer.safe_zip(data, "Excel")
    names = z.namelist()
    if "xl/workbook.xml" not in names:
        fail("This Excel file is damaged or not really an .xlsx file.")
    shared = []
    if "xl/sharedStrings.xml" in names:
        for si in importer.xml(z, "xl/sharedStrings.xml"):
            shared.append("".join(t.text or "" for t in si.iter() if importer.local(t.tag) == "t"))
    rels = {}
    if "xl/_rels/workbook.xml.rels" in names:
        for r in importer.xml(z, "xl/_rels/workbook.xml.rels"):
            target = r.get("Target", "")
            rels[r.get("Id")] = target.lstrip("/") if target.startswith("/") else "xl/" + target
    sheet = next((s for s in importer.xml(z, "xl/workbook.xml").iter() if importer.local(s.tag) == "sheet"), None)
    path = rels.get(importer._attr(sheet, "id")) if sheet is not None else None
    if not path or path not in names:
        fail("No worksheet was found in this Excel file.")
    rows = []
    for row in importer.xml(z, path).iter():
        if importer.local(row.tag) != "row":
            continue
        if len(rows) > MAX_ROWS:
            fail(f"The file has more than {MAX_ROWS:,} rows. Split it or remove empty rows.")
        cells = {}
        for c in row:
            if importer.local(c.tag) != "c":
                continue
            col = importer._col(c.get("r", "")) if c.get("r") else len(cells)
            if col > MAX_COLS:
                fail(f"The file has more than {MAX_COLS} columns.")
            kind = c.get("t")
            v = next((x.text for x in c if importer.local(x.tag) == "v"), None)
            if kind == "s" and v is not None:
                value = shared[int(v)] if v.isdigit() and int(v) < len(shared) else ""
            elif kind == "inlineStr":
                value = "".join(t.text or "" for t in c.iter() if importer.local(t.tag) == "t")
            elif kind == "b":
                value = "TRUE" if v == "1" else "FALSE"
            else:
                value = importer._num(v) if v is not None else ""
            cells[col] = str(value).strip()
        rows.append([cells.get(i, "") for i in range(max(cells) + 1)] if cells else [])
    return rows


def read_upload(f):
    """(header, rows, filename) from an uploaded CSV or XLSX; raises ValidationError with a clear message."""
    ext = form_files.extension(f.name)
    if ext not in (".csv", ".tsv", ".txt", ".xlsx"):
        fail("Upload your data as CSV or Excel (.xlsx).")
    if f.size == 0 or f.size > MAX_BYTES:
        fail("The file must be between 1 byte and 10 MB.")
    if ext == ".xlsx" and not form_files.content_matches(f, ext):
        fail("The file's contents do not match its type.")
    f.seek(0)
    data = f.read()
    if ext == ".xlsx":
        rows = _xlsx_rows(data)
    else:
        if b"\x00" in data[:4096] and not data.startswith((b"\xff\xfe", b"\xfe\xff")):
            fail("This does not look like a text (CSV) file.")
        rows = _csv_rows(importer.decode(data, []))
    header, body = split_header(rows)
    return header, body, data, ext


def split_header(rows):
    rows = [r for r in rows if any(str(c).strip() for c in r)]
    if not rows:
        fail("The file is empty.")
    header = [str(c).strip() for c in rows[0]]
    if len(header) > MAX_COLS:
        fail(f"The file has more than {MAX_COLS} columns.")
    if all(NUMBER.match(h or "x") for h in header):
        fail("The first row must hold the column names (the questions), not answers.")
    width = len(header)
    body = [[str(c).strip() for c in (r + [""] * width)[:width]] for r in rows[1:]]
    return header, body


def from_form(form):
    """(header, rows) of the form's valid responses, from the Forms export code (forms.results)."""
    from forms.results import export_table

    header, rows = export_table(form)
    if len(rows) > MAX_ROWS:
        rows = rows[:MAX_ROWS]
    return [str(h) for h in header], [[str(c) if c is not None else "" for c in r] for r in rows]


def to_csv(header, rows):
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(header)
    w.writerows(rows)
    return buf.getvalue().encode("utf-8-sig")


def load(dataset):
    """(header, rows) of a stored dataset."""
    with dataset.file.open("rb") as fh:
        data = fh.read()
    if dataset.file.name.lower().endswith(".xlsx"):
        return split_header(_xlsx_rows(data))
    return split_header(_csv_rows(importer.decode(data, [])))


# ------------------------------------------------------------------ detection
def number(value):
    """A cell as float, or None ('3,5' and '3.5' both work; blanks and text are None)."""
    if value is None:
        return None
    text = str(value).strip().replace(" ", "")
    if not NUMBER.match(text):
        return None
    try:
        return float(text.replace(",", "."))
    except ValueError:
        return None


def _type(values):
    filled = [v for v in values if str(v).strip()]
    if not filled:
        return "empty"
    nums = [number(v) for v in filled]
    distinct = {str(v).strip().lower() for v in filled}
    if sum(1 for x in nums if x is not None) >= 0.95 * len(filled):
        # a few codes (1-5, 0/1) are categories as much as numbers; keep them numbers (Likert means work)
        return "number"
    if len(distinct) <= CATEGORY_MAX or len(distinct) <= 0.05 * len(filled):
        return "category"
    return "text"


def _identifier(name, values, ctype):
    if IDENTIFIER_WORDS.search(name or ""):
        return True
    filled = [str(v).strip() for v in values if str(v).strip()]
    if not filled:
        return False
    if sum(1 for v in filled if EMAIL.match(v)) >= 0.5 * len(filled):
        return True
    if ctype != "number" and sum(1 for v in filled if PHONE.match(v)) >= 0.8 * len(filled):
        return True
    if ctype == "number" and len(filled) >= 8 and sum(1 for v in filled if PHONE.match(v) and len(re.sub(r"\D", "", v)) >= 7) >= 0.8 * len(filled):
        return True
    return ctype == "text" and len(filled) >= 20 and len(set(filled)) >= 0.95 * len(filled)


def detect(header, rows):
    """(schema, problems): one schema entry per column and the problems the student should see."""
    schema, problems, seen = [], [], {}
    for i, raw in enumerate(header):
        name = raw or f"Column {i + 1}"
        if name.lower() in seen:
            problems.append({"code": "duplicate_column", "column": name,
                             "message": f"Two columns are called “{name}”. The second is shown as “{name} ({i + 1})”."})
            name = f"{name} ({i + 1})"
        seen[name.lower()] = i
        values = [r[i] for r in rows]
        ctype = _type(values)
        if ctype == "category" and TEXT_WORDS.search(name):
            ctype = "text"  # open answers, even when few people wrote anything
        ident = _identifier(name, values, ctype)
        if ident:
            role = "identifier"
        elif ctype in ("empty", "text") or TIME_WORDS.search(name):
            role = "ignore"
        else:
            role = "variable"
        blanks = sum(1 for v in values if not str(v).strip())
        entry = {"index": i, "name": name, "type": ctype, "role": role, "label": name[:200],
                 "question_id": None, "blanks": blanks,
                 "distinct": len({str(v).strip() for v in values if str(v).strip()})}
        if ctype == "number":
            nums = [number(v) for v in values if number(v) is not None]
            entry["likert"] = bool(nums) and all(x.is_integer() for x in nums) and min(nums) >= 0 and max(nums) <= 10 \
                and len(set(nums)) <= 11
            bad = sum(1 for v in values if str(v).strip() and number(v) is None)
            if bad:
                problems.append({"code": "not_numbers", "column": name,
                                 "message": f"“{name}”: {bad} answers are not numbers and will be left out."})
        schema.append(entry)
        if ctype == "empty":
            problems.append({"code": "empty_column", "column": name, "message": f"“{name}” is empty and will be ignored."})
        elif rows and blanks > 0.5 * len(rows):
            problems.append({"code": "mostly_blank", "column": name,
                             "message": f"“{name}” is blank in {blanks} of {len(rows)} rows."})
        if ident:
            problems.append({"code": "identifier", "column": name,
                             "message": f"“{name}” looks like personal information. It is hidden and not analysed."})
    if not rows:
        problems.append({"code": "no_rows", "column": "", "message": "The file has column names but no answers."})
    elif len(rows) < 10:
        problems.append({"code": "few_rows", "column": "",
                         "message": f"Only {len(rows)} responses: most statistical tests need more."})
    return schema, problems


def masked_preview(schema, rows, limit=PREVIEW_ROWS):
    hide = {c["index"] for c in schema if c["role"] == "identifier"}
    return [[MASK if i in hide and str(v).strip() else v for i, v in enumerate(r)] for r in rows[:limit]]
