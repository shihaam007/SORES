"""
Read an uploaded document just enough to find papers about the same subject (POST research/papers/from-file).

The file itself is never stored or sent anywhere. From it we take a title and a short passage (the abstract
when there is one), at most QUERY_CHARS characters, and only that text goes to OpenAlex. For spreadsheets
only the sheet names and the header row are used: the rows may hold people's data.
"""

import csv
import io
import re
from collections import Counter

from rest_framework import serializers

from forms import importer
from forms.files import content_matches, display_name, extension

MAX_BYTES = 15 * 1024 * 1024
MAX_PAGES = 6  # the title and abstract are at the start
QUERY_CHARS = 1400  # OpenAlex refuses searches over 1,500 characters
TEXT_EXT = (".txt", ".md", ".csv", ".tsv")
FORMATS = (".pdf", ".docx", ".pptx", ".odt", ".rtf", ".xlsx", ".xls", *TEXT_EXT)
OLD_OFFICE = {".doc": ".docx", ".ppt": ".pptx"}

DOI = re.compile(r"\b10\.\d{4,9}/[^\s\"<>{}|\\^`]+", re.I)
ABSTRACT = re.compile(r"^\W*(?:\d+\.?\s*)?(abstract|summary|executive summary|soo koobid|الملخص|ملخص)\b\s*[:.\-—–]?\s*", re.I | re.M)
AFTER_ABSTRACT = re.compile(r"^\W*(?:[\dIVX]+\.?\s*)?(key\s?words?|introduction|background of the study|hordhac|المقدمة|مقدمة|الكلمات المفتاحية)\b", re.I | re.M)
STOP = set("""about above after again against also although among and another any are because been before being below
between both but can could did does doing down during each few for from further had has have having here how however into
its itself just more most much not now off once only other our out over own paper same should since some such study than
that the their them then there these they this those through thus too under until upon using used very was were what when
where which while who whom why will with within without would you your research results result chapter university
ayaa iyo waa oo ka ku la uu ay in waxaa waxay kuwa sida""".split())


def fail(message):
    raise serializers.ValidationError({"file": message})


def read_document(f):
    """-> {"name", "title", "query", "doi", "opening"}; raises ValidationError with a clear reason."""
    name, ext = display_name(f.name), extension(f.name)
    if ext in OLD_OFFICE:
        fail(f"Old {ext} files cannot be read. Save it as {OLD_OFFICE[ext]} or PDF and upload it again.")
    if ext not in FORMATS:
        fail("Upload a PDF, Word, PowerPoint, Excel, ODT, RTF or text file.")
    if f.size > MAX_BYTES:
        fail(f"The file is larger than {MAX_BYTES // (1024 * 1024)} MB.")
    if ext not in TEXT_EXT and not content_matches(f, ext):
        fail("The file's contents do not match its type.")
    f.seek(0)
    data = f.read()
    try:
        title, text = _extract(data, ext)
    except serializers.ValidationError:
        raise
    except Exception:  # damaged files fail in many ways inside the parsers
        fail("This file could not be read. It may be damaged; save it again and retry.")
    lines = [re.sub(r"\s+", " ", line).strip() for line in text.replace("\x00", "").splitlines()]
    text = "\n".join(line for line in lines if line)
    if len(re.findall(r"[^\W\d_]", text)) < 20:
        fail("No readable text was found. If this is a scan, run text recognition (OCR) on it first.")
    title = _clean_title(title, text) or name.rsplit(".", 1)[0].replace("_", " ")
    doi = DOI.search(text[:4000])
    return {
        "name": name,
        "title": title,
        "query": build_query(title, passage(text)),
        "doi": doi.group(0).rstrip(".,;:)]") if doi else "",
        "opening": text[:4000],
    }


def build_query(title, body):
    return f"{title}\n{body}"[:QUERY_CHARS].strip()


def passage(text):
    start = ABSTRACT.search(text)
    if start:
        body = text[start.end():]
        end = AFTER_ABSTRACT.search(body, 80)
        body = body[: end.start()] if end else body
        if len(body) >= 80:
            return body.replace("\n", " ")
    return text.replace("\n", " ")


def key_terms(text, n=5):
    """The most used meaningful words; the first line (the title) counts more."""
    first, _, rest = text.partition("\n")
    words = Counter()
    for part, weight in ((first, 3), (rest, 1)):
        for w in re.findall(r"[^\W\d_]{4,}", part.lower()):
            if w not in STOP:
                words[w] += weight
    return [w for w, _ in words.most_common(n)]


def _clean_title(title, text):
    title = re.sub(r"\s+", " ", title or "").strip()
    junk = re.search(r"\.(docx?|pdf|tex|indd|pptx?)$|^(untitled|microsoft word|document\d*|presentation\d*$)", title, re.I)
    if 12 <= len(title) <= 300 and " " in title and not junk:
        return title
    for line in text.splitlines()[:25]:
        if 15 <= len(line) <= 250 and line.count(" ") >= 2 and not re.search(
            r"https?://|www\.|doi|issn|©|copyright|\bvol\b|@|journal of|university|jaamacad", line, re.I
        ):
            return line
    return ""


# ------------------------------------------------------------------------------- formats


def _extract(data, ext):
    if ext == ".pdf":
        return _pdf(data)
    if ext == ".docx":
        z = importer.safe_zip(data, "Word")
        return _core_title(z), "\n".join(line for _, line in importer.docx_lines(data))
    if ext == ".pptx":
        z = importer.safe_zip(data, "PowerPoint")
        slides = [n for n in z.namelist() if re.fullmatch(r"ppt/slides/slide\d+\.xml", n)]
        slides.sort(key=lambda n: int(re.search(r"\d+", n).group()))
        return _core_title(z), "\n".join(_paragraphs(importer.xml(z, n), "p", "t") for n in slides[:12])
    if ext == ".odt":
        z = importer.safe_zip(data, "OpenDocument")
        root = importer.xml(z, "content.xml")
        return "", "\n".join("".join(p.itertext()) for p in root.iter() if importer.local(p.tag) in ("h", "p"))
    if ext == ".rtf":
        return "", _rtf(data[:3_000_000].decode("latin-1"))
    if ext in (".xlsx", ".xls"):
        sheets = importer.xlsx_sheets(data) if ext == ".xlsx" else importer.xls_sheets(data)
        return "", "\n".join(f"{name}\n{_header(rows)}" for name, rows in list(sheets.items())[:5])
    if b"\x00" in data[:65536] and not data.startswith((b"\xff\xfe", b"\xfe\xff")):
        fail("The file's contents do not match its type.")
    text = importer.decode(data[:3_000_000], [])
    if ext in (".csv", ".tsv"):
        rows = csv.reader(io.StringIO(text), delimiter="\t" if ext == ".tsv" else ("," if "," in text.partition("\n")[0] else ";"))
        return "", _header(rows)
    return "", re.sub(r"(?m)^#+\s*", "", text)


def _header(rows):
    for row in rows:
        cells = [str(c).strip() for c in row if c is not None and str(c).strip()]
        if len(cells) > 1:
            return ", ".join(cells[:60]).replace("_", " ")
    return ""


def _pdf(data):
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    if reader.is_encrypted and not reader.decrypt(""):
        fail("This PDF is password-protected. Remove the password and upload it again.")
    text = "\n".join((reader.pages[i].extract_text() or "") for i in range(min(MAX_PAGES, len(reader.pages))))
    try:
        title = str((reader.metadata or {}).get("/Title") or "")
    except Exception:
        title = ""
    if not _clean_title(title, ""):
        title = _largest_text(reader.pages[0])
    return title, re.sub(r"(\w)-\n(\w)", r"\1\2", text)


def _largest_text(page):
    """The text in the biggest letters on the first page: nearly always the title."""
    sizes = {}

    def visit(text, cm, tm, font, size):
        upright = abs(tm[1]) < 0.01 and abs(cm[1]) < 0.01  # not a stamp along the margin
        if text.strip() and upright:
            sizes.setdefault(round(abs(size * tm[3] * cm[3]), 1), []).append(text)

    try:
        page.extract_text(visitor_text=visit)
    except Exception:
        return ""
    for size in sorted(sizes, reverse=True)[:3]:
        text = re.sub(r"\s+", " ", "".join(sizes[size])).strip()
        if 12 <= len(text) <= 300 and " " in text:
            return text
    return ""


def _core_title(z):
    if "docProps/core.xml" not in z.namelist():
        return ""
    return next((e.text or "" for e in importer.xml(z, "docProps/core.xml") if importer.local(e.tag) == "title"), "")


def _paragraphs(root, para, run):
    return "\n".join(
        "".join(t.text or "" for t in p.iter() if importer.local(t.tag) == run)
        for p in root.iter() if importer.local(p.tag) == para
    )


def _rtf(raw):
    raw = re.sub(r"\{\\(?:fonttbl|colortbl|stylesheet|info|pict|\*)[^{}]*(?:\{[^{}]*\}[^{}]*)*\}", "", raw)
    raw = re.sub(r"\\u(-?\d+)\??", lambda m: chr(int(m.group(1)) % 65536), raw)
    raw = re.sub(r"\\'([0-9a-fA-F]{2})", lambda m: bytes.fromhex(m.group(1)).decode("cp1252", "replace"), raw)
    raw = re.sub(r"\\(?:par|line|pard|sect)\b ?", "\n", raw)
    raw = re.sub(r"\\[a-zA-Z]+-?\d* ?|\\[^a-zA-Z]|[{}]", "", raw)
    return raw.encode("utf-16", "surrogatepass").decode("utf-16", "replace")
