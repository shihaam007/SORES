"""
Assembling the proposal (Chapters 1-3) and later the thesis book from the *approved* chapter
versions (spec FR-024, FR-025). The same assembled structure feeds the Word file (docx.py) and the
print view (Save as PDF in the browser).

* Citations [n] become in-text author-date citations for APA 7 and Harvard; IEEE keeps [n].
  Numbers that are not included papers are dropped (integrity.clean_citations).
* The reference list holds exactly the papers cited in these chapters, from registry metadata.
* [Add: ...] markers stay, highlighted, so the student sees what still needs their facts.
"""

import re

from django.utils import timezone

from thesis.agents import integrity, outline
from thesis.models import Chapter

NUMBERS = {
    "en": ["ONE", "TWO", "THREE", "FOUR", "FIVE"],
    "so": ["KOOWAAD", "LABAAD", "SADDEXAAD", "AFRAAD", "SHANAAD"],
    "ar": ["الأول", "الثاني", "الثالث", "الرابع", "الخامس"],
}
WORDS = {
    "en": {"chapter": "CHAPTER", "refs": "References", "toc": "Table of Contents",
           "proposal": "A research proposal submitted to {u} in partial fulfilment of the requirements for the award "
                       "of the {l} degree",
           "book": "A thesis submitted to {u} in partial fulfilment of the requirements for the award of the {l} degree",
           "by": "By", "supervisor": "Supervisor"},
    "so": {"chapter": "CUTUBKA", "refs": "Tixraacyada", "toc": "Tusmada",
           "proposal": "Proposal cilmi-baaris oo loo gudbiyay {u} si loo buuxiyo shuruudaha shahaadada {l}",
           "book": "Thesis loo gudbiyay {u} si loo buuxiyo shuruudaha shahaadada {l}",
           "by": "Waxaa diyaariyay", "supervisor": "Kormeeraha"},
    "ar": {"chapter": "الفصل", "refs": "المراجع", "toc": "فهرس المحتويات",
           "proposal": "خطة بحث مقدمة إلى {u} استكمالًا لمتطلبات الحصول على درجة {l}",
           "book": "أطروحة مقدمة إلى {u} استكمالًا لمتطلبات الحصول على درجة {l}",
           "by": "إعداد", "supervisor": "المشرف"},
}
CHAPTERS = {"proposal": (1, 2, 3), "book": (1, 2, 3, 4, 5)}

ORDERED = re.compile(r"^\s*(\d{1,3})[.)]\s+(.*)$")
BULLET = re.compile(r"^\s*[-*•]\s+(.*)$")
TABLE_ROW = re.compile(r"^\s*\|.*\|\s*$")
TABLE_RULE = re.compile(r"^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$")
INLINE = re.compile(r"(\*\*[^*]+\*\*|\[Add:[^\]]*\]|\[\d{1,3}\])")


def _inline(text, cite):
    runs = []
    for part in INLINE.split(text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**") and len(part) > 4:
            runs.append((part[2:-2], {"bold": True}))
        elif part.startswith("[Add:"):
            runs.append((part, {"mark": True}))
        elif re.fullmatch(r"\[\d{1,3}\]", part):
            runs.append((cite(int(part[1:-1])), {}))
        else:
            runs.append((part, {}))
    return _merge_citations(runs)


def _merge_citations(runs):
    """'(Smith, 2020)(Ali, 2019)' -> '(Smith, 2020; Ali, 2019)' for author-date styles."""
    out = []
    for text, opts in runs:
        if out and not opts and not out[-1][1] and out[-1][0].endswith(")") and text.startswith("(") \
                and re.search(r"\(\D[^()]*, (?:\d{4}|n\.d\.)\)$", out[-1][0]) and re.match(r"\(\D[^()]*, (?:\d{4}|n\.d\.)\)", text):
            out[-1] = (out[-1][0][:-1] + "; " + text[1:], {})
        else:
            out.append((text, opts))
    return out


def blocks(markdown, cite):
    """Markdown from a chapter section -> paragraph, list and table blocks."""
    out = []
    lines = (markdown or "").replace("\r", "").split("\n")
    para, i = [], 0

    def flush():
        if para:
            out.append({"type": "p", "runs": _inline(" ".join(para).strip(), cite)})
            para.clear()

    while i < len(lines):
        line = lines[i]
        if TABLE_ROW.match(line) and i + 1 < len(lines) and TABLE_RULE.match(lines[i + 1]):
            flush()
            cells = lambda row: [c.strip() for c in row.strip().strip("|").split("|")]  # noqa: E731
            columns, rows, i = cells(line), [], i + 2
            while i < len(lines) and TABLE_ROW.match(lines[i]):
                rows.append(cells(lines[i]))
                i += 1
            out.append({"type": "table", "title": "", "columns": columns, "rows": rows})
            continue
        m_ord, m_bul = ORDERED.match(line), BULLET.match(line)
        if m_ord or m_bul:
            flush()
            text = (m_ord or m_bul).group(2 if m_ord else 1)
            out.append({"type": "li", "ordered": bool(m_ord), "n": int(m_ord.group(1)) if m_ord else 0,
                        "runs": _inline(text.strip(), cite)})
        elif not line.strip():
            flush()
        else:
            para.append(re.sub(r"^#+\s*", "", line.strip()))
        i += 1
    flush()
    return out


def approved_chapters(thesis, numbers):
    chapters = (Chapter.objects.filter(thesis=thesis, number__in=numbers, approved_version__isnull=False)
                .select_related("approved_version").order_by("number"))
    return list(chapters)


def assemble(thesis, kind):
    """The document as data: title page, chapters (approved versions only), references, versions used."""
    lang = thesis.language if thesis.language in WORDS else "en"
    words = WORDS[lang]
    chapters = approved_chapters(thesis, CHAPTERS[kind])
    papers = {p.number: p for p in thesis.papers.filter(included=True)}
    style = thesis.citation_style

    def cite(n):
        p = papers.get(n)
        if p is None:
            return ""
        return integrity.in_text(p, style, n)

    out_chapters, all_sections = [], []
    for ch in chapters:
        sections = []
        allowed = set(papers)
        for i, s in enumerate(ch.approved_version.sections, start=1):
            body = integrity.clean_citations(s.get("body_markdown", ""), allowed)
            sections.append({"number": f"{ch.number}.{i}", "title": s.get("title", ""),
                             "blocks": blocks(body, cite), "markdown": body})
        all_sections.append(ch.approved_version.sections)
        out_chapters.append({"number": ch.number, "label": f"{words['chapter']} {NUMBERS[lang][ch.number - 1]}",
                             "title": outline.chapter_title(ch.number, lang), "sections": sections})
    refs = integrity.references_for(thesis, all_sections)
    details = thesis.details or {}
    level = thesis.get_level_display()
    front = [words[kind].format(u=thesis.university or "the university", l=level)]
    if details.get("student_name"):
        front.append(f"{words['by']}: {details['student_name']}" + (f" ({details['student_id']})"
                                                                    if details.get("student_id") else ""))
    if details.get("supervisor"):
        front.append(f"{words['supervisor']}: {details['supervisor']}")
    front.append(timezone.localdate().strftime("%B %Y") if lang == "en" else str(timezone.localdate().year))
    return {
        "kind": kind, "title": thesis.title, "front": front, "format": thesis.format or {}, "language": lang,
        "toc_title": words["toc"], "citation_style": style, "chapters": out_chapters,
        "references": {"title": words["refs"], "items": [r["text"] for r in refs]},
        "versions": {str(ch.number): str(ch.approved_version_id) for ch in chapters},
    }
