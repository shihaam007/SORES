"""
Citation and number integrity (spec FR-018, FR-020, FR-023).

* Chapters cite papers only as [n], where n is the stable number of an included SourcePaper of the
  thesis. `clean_citations` removes every other number before a version is saved.
* Reference lists are written here from the stored registry metadata, never by an AI:
  APA 7 (research.literature.apa), Harvard (Cite Them Right) and IEEE.
* `in_text` gives the author-date form used when documents are built (APA / Harvard); IEEE keeps [n].
* `guard_numbers` keeps Chapter Four honest: a number in the narrative that is not in the computed
  tables is replaced with an [Add: ...] marker.
"""

import re

from research import literature

CITE = re.compile(r"\[(\d{1,3}(?:\s*[,–-]\s*\d{1,3})*)\]")


def clean_citations(text, allowed):
    """Drop citation numbers that are not allowed papers; a bracket left empty disappears. [1, 2-3] -> [1][2][3]."""

    def keep(match):
        nums = []
        for part in re.split(r"\s*,\s*", match.group(1)):
            bounds = re.split(r"\s*[–-]\s*", part)
            if len(bounds) == 2 and all(b.isdigit() for b in bounds):
                lo, hi = int(bounds[0]), int(bounds[1])
                rng = range(lo, hi + 1) if 0 < hi - lo < 20 else [lo, hi]
                nums += [n for n in rng if n in allowed]
            elif part.isdigit() and int(part) in allowed:
                nums.append(int(part))
        nums = list(dict.fromkeys(nums))
        return "".join(f"[{n}]" for n in nums)  # [1][4]: each number its own link in the editor

    text = CITE.sub(keep, text or "")
    return re.sub(r"[ \t]+([.,;:])", r"\1", re.sub(r"[ \t]{2,}", " ", text)).strip()


def cited_numbers(text):
    """Numbers cited in a text, ranges expanded ([2-4] -> 2, 3, 4)."""
    out = []
    for group in CITE.findall(text or ""):
        for part in re.split(r"\s*,\s*", group):
            bounds = re.split(r"\s*[–-]\s*", part)
            if len(bounds) == 2 and all(b.isdigit() for b in bounds) and 0 < int(bounds[1]) - int(bounds[0]) < 20:
                out += list(range(int(bounds[0]), int(bounds[1]) + 1))
            elif part.isdigit():
                out.append(int(part))
    return list(dict.fromkeys(out))


def cited_in_sections(sections):
    nums = []
    for s in sections or []:
        nums += cited_numbers(s.get("body_markdown", ""))
    return list(dict.fromkeys(nums))


# ------------------------------------------------------------------ formatting
def _meta(p):
    """A SourcePaper (or dict) as the plain dict research.literature's formatters expect."""
    get = (lambda k: p.get(k)) if isinstance(p, dict) else (lambda k: getattr(p, k, None))
    return {"authors": get("authors") or [], "year": get("year"), "title": get("title") or "",
            "venue": get("venue") or "", "doi": get("doi") or "", "url": get("url") or ""}


def _surname(name):
    return literature._split(name)[0]


def harvard(p):
    m = _meta(p)
    names = []
    for a in m["authors"]:
        last, given = literature._split(a)
        names.append(f"{last}, {literature._initials(given)}".strip().rstrip(","))
    if len(names) > 3:
        who = f"{names[0]} et al."
    elif len(names) > 1:
        who = ", ".join(names[:-1]) + " and " + names[-1]
    else:
        who = names[0] if names else ""
    title = m["title"].rstrip(".")
    venue = f", {m['venue']}" if m["venue"] else ""
    link = f". Available at: https://doi.org/{m['doi']}" if m["doi"] else (f". Available at: {m['url']}" if m["url"] else "")
    return f"{who} ({m['year'] or 'n.d.'}) '{title}'{venue}{link}.".strip()


def reference(p, style, number=None):
    if style == "ieee":
        return literature.ieee(_meta(p), number if number is not None else getattr(p, "number", 0))
    if style == "harvard":
        return harvard(p)
    return literature.apa(_meta(p))


def in_text(p, style, number=None):
    """(Smith, 2020) / (Smith & Jones, 2020) / (Smith et al., 2020); Harvard uses 'and'; IEEE [n]."""
    m = _meta(p)
    if style == "ieee":
        return f"[{number if number is not None else getattr(p, 'number', '')}]"
    surnames = [_surname(a) for a in m["authors"] if a] or [m["title"][:40]]
    joiner = " & " if style == "apa7" else " and "
    if len(surnames) == 1:
        who = surnames[0]
    elif len(surnames) == 2:
        who = surnames[0] + joiner + surnames[1]
    else:
        who = f"{surnames[0]} et al."
    return f"({who}, {m['year'] or 'n.d.'})"


def reference_list(papers, style):
    """Formatted references for these papers: author-date styles alphabetically, IEEE by number."""
    papers = list(papers)
    if style == "ieee":
        papers.sort(key=lambda p: p.number)
    else:
        papers.sort(key=lambda p: (_surname((p.authors or [p.title])[0]).lower(), p.year or 0))
    return [{"number": p.number, "text": reference(p, style, p.number)} for p in papers]


def references_for(thesis, sections_lists):
    """The reference list of the papers actually cited in these chapters (included papers only)."""
    nums = []
    for sections in sections_lists:
        nums += cited_in_sections(sections)
    papers = thesis.papers.filter(included=True, number__in=set(nums))
    return reference_list(papers, thesis.citation_style)


# ------------------------------------------------------------------ number guard (Chapter Four, FR-023)
NUMBER_TOKEN = re.compile(r"(?<![\w.])<?\s?\d[\d,]*(?:\.\d+)?\s?%?|(?<![\w\d.])\.\d+")
REFERENCE_WORDS = re.compile(
    r"(table|tables|figure|figures|fig\.|chapter|section|objective|objectives|hypothesis|question|questions|"
    r"appendix|step|item|items|level|scale of|cutubka|cutub|shaxda|jaantuska|ujeeddada|qaybta|su'aasha|"
    r"الجدول|جدول|الشكل|شكل|الفصل|الهدف|السؤال)\s*$", re.I)
REMOVED = "[Add: number from the tables]"


def _as_float(token):
    text = token.replace(",", "").replace("%", "").replace("<", "").strip()
    try:
        return round(float(text), 6)
    except ValueError:
        return None


def allowed_numbers(tables, extra=()):
    """Every number that appears in the computed tables (cells, titles, notes), as rounded floats."""
    found = set()
    for t in tables:
        texts = [t.get("title", ""), t.get("note", "")] + [str(c) for c in t.get("columns", [])]
        texts += [str(cell) for row in t.get("rows", []) for cell in row]
        for text in texts:
            for m in NUMBER_TOKEN.finditer(text):
                value = _as_float(m.group(0))
                if value is not None:
                    found.add(value)
    for v in extra:
        found.add(round(float(v), 6))
    return found


def _outside_brackets(text):
    """(start, end) spans of text that are not inside [...] (citations, [Add: ...] markers)."""
    spans, depth, start = [], 0, 0
    for i, ch in enumerate(text):
        if ch == "[":
            if depth == 0:
                spans.append((start, i))
            depth += 1
        elif ch == "]" and depth:
            depth -= 1
            if depth == 0:
                start = i + 1
    if depth == 0:
        spans.append((start, len(text)))
    return spans


def guard_numbers(text, allowed):
    """Replace every number in `text` that is not in `allowed` (computed results) with a marker.

    Kept: numbers from the results; table/figure/chapter/objective references ("Table 4.2");
    years 1900-2099; whole numbers 0-10 without a percent sign (counts of objectives, scale points).
    Returns (text, [removed tokens]).
    """
    removed, out, last = [], [], 0
    for s, e in _outside_brackets(text or ""):
        segment = text[s:e]
        for m in NUMBER_TOKEN.finditer(segment):
            token = m.group(0).strip()
            value = _as_float(token)
            before = segment[max(0, m.start() - 25):m.start()]
            keep = (
                value is None
                or value in allowed
                or REFERENCE_WORDS.search(before)
                or ("%" not in token and "." not in token and value.is_integer() and (0 <= value <= 10 or 1900 <= value <= 2099))
            )
            if not keep:
                removed.append(token)
                out.append(text[last:s + m.start()] + REMOVED)
                last = s + m.end()
    out.append(text[last:])
    return "".join(out), removed
