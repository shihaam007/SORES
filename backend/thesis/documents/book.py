"""
Assembling the proposal (Chapters 1-3) and later the thesis book from the *approved* chapter
versions (spec FR-024, FR-025). The same assembled structure feeds the Word file (docx.py) and the
print view (Save as PDF in the browser).

* Citations [n] become in-text author-date citations for APA 7 and Harvard; IEEE keeps [n].
  Numbers that are not included papers are dropped (integrity.clean_citations).
* The reference list holds exactly the papers cited in these chapters, from registry metadata.
* [Add: ...] markers stay, highlighted, so the student sees what still needs their facts.
* The book (US6) adds a declaration and approval page (placeholders), the abstract (Thesis.abstract,
  written by the book job), lists of tables and figures, Chapter Four's computed tables and charts
  (from the latest analysis, placed where the chapter put them) and the questionnaire as an appendix.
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
           "by": "By", "supervisor": "Supervisor",
           "declaration": "Declaration",
           "declaration_text": "I, {s}, declare that this thesis is my own work, that it has not been submitted for a "
                               "degree at {u} or any other university, and that all sources used are acknowledged in "
                               "the references. [Add: check this wording against your university's template]",
           "approval": "Approval", "approval_text": "This thesis has been submitted for examination at {u} with my "
                                                    "approval as the supervisor.",
           "signature": "Signature: ____________________", "date": "Date: ____________________",
           "abstract": "Abstract", "abstract_missing": "[Add: abstract. Build the book again to have it written.]",
           "list_tables": "List of Tables", "list_figures": "List of Figures", "appendices": "Appendices",
           "appendix": "Appendix", "questionnaire": "Questionnaire",
           "no_questions": "[Add: the questionnaire has no questions yet]"},
    "so": {"chapter": "CUTUBKA", "refs": "Tixraacyada", "toc": "Tusmada",
           "proposal": "Proposal cilmi-baaris oo loo gudbiyay {u} si loo buuxiyo shuruudaha shahaadada {l}",
           "book": "Thesis loo gudbiyay {u} si loo buuxiyo shuruudaha shahaadada {l}",
           "by": "Waxaa diyaariyay", "supervisor": "Kormeeraha",
           "declaration": "Caddeyn",
           "declaration_text": "Aniga, {s}, waxaan caddeynayaa in thesis-kan uu yahay shaqadayda, aan loo gudbin "
                               "shahaado {u} ama jaamacad kale, iyo in ilaha la isticmaalay oo dhan lagu xusay "
                               "tixraacyada. [Add: hubi qoraalkan iyo template-ka jaamacaddaada]",
           "approval": "Ansixin", "approval_text": "Thesis-kan waxaa loo gudbiyay imtixaan {u} anigoo ah kormeeraha "
                                                   "oo ansixiyay.",
           "signature": "Saxiixa: ____________________", "date": "Taariikhda: ____________________",
           "abstract": "Soo koobid", "abstract_missing": "[Add: soo koobid. Dib u dhis buugga si loo qoro.]",
           "list_tables": "Liiska Shaxdaha", "list_figures": "Liiska Jaantusyada", "appendices": "Lifaaqyada",
           "appendix": "Lifaaqa", "questionnaire": "Waraaqda su'aalaha",
           "no_questions": "[Add: waraaqda su'aalaha weli su'aalo kuma jiraan]"},
    "ar": {"chapter": "الفصل", "refs": "المراجع", "toc": "فهرس المحتويات",
           "proposal": "خطة بحث مقدمة إلى {u} استكمالًا لمتطلبات الحصول على درجة {l}",
           "book": "أطروحة مقدمة إلى {u} استكمالًا لمتطلبات الحصول على درجة {l}",
           "by": "إعداد", "supervisor": "المشرف",
           "declaration": "إقرار",
           "declaration_text": "أقر أنا، {s}، بأن هذه الأطروحة من عملي الخاص، وأنها لم تُقدَّم لنيل درجة في {u} أو "
                               "أي جامعة أخرى، وأن جميع المصادر المستخدمة موثقة في المراجع. "
                               "[Add: طابق هذه الصيغة مع نموذج جامعتك]",
           "approval": "إجازة المشرف", "approval_text": "قُدِّمت هذه الأطروحة للمناقشة في {u} بموافقتي بصفتي المشرف.",
           "signature": "التوقيع: ____________________", "date": "التاريخ: ____________________",
           "abstract": "الملخص", "abstract_missing": "[Add: الملخص. أعد بناء الكتاب لكتابته.]",
           "list_tables": "قائمة الجداول", "list_figures": "قائمة الأشكال", "appendices": "الملاحق",
           "appendix": "الملحق", "questionnaire": "الاستبانة",
           "no_questions": "[Add: لا توجد أسئلة في الاستبانة بعد]"},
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


# ------------------------------------------------------------------ the book's extra parts (US6)
LETTERS = "ABCDEFGHIJ"


def _results(result, label_words):
    """Computed tables and figures by id, as document blocks with their 'Table 4.n' / 'Figure 4.n' labels."""
    if result is None:
        return {}, {}
    tables = {t["id"]: {"type": "table", "label": f"{label_words['table']} 4.{i}", "title": t["title"],
                        "columns": t["columns"], "rows": t["rows"], "note": t.get("note", "")}
              for i, t in enumerate(result.tables, start=1)}
    figures = {f["id"]: {"type": "figure", "id": f["id"], "label": f"{label_words['figure']} 4.{i}",
                         "title": f["title"], "chart": f}
               for i, f in enumerate(result.figures, start=1)}
    return tables, figures


def _questionnaire(form, words):
    """The questionnaire (SORES form) as appendix blocks: sections, numbered questions, their choices."""
    from forms.models import FormQuestion, FormSection

    out, n = [], 0
    if form.description:
        out.append({"type": "p", "runs": [(form.description, {})]})
    for sec in FormSection.objects.filter(form=form).order_by("order_index"):
        if sec.title:
            out.append({"type": "p", "runs": [(sec.title, {"bold": True})]})
        if sec.description:
            out.append({"type": "p", "runs": [(sec.description, {"italic": True})]})
        for q in FormQuestion.objects.filter(section=sec).order_by("order_index"):
            n += 1
            label = q.label or "…"
            out.append({"type": "li", "ordered": True, "n": n, "runs": [(label, {})]})
            opts = q.options_json or {}
            if q.type in ("multiple_choice", "checkboxes", "dropdown"):
                for c in opts.get("choices") or []:
                    out.append({"type": "li", "ordered": False, "n": 0, "level": 1,
                                "runs": [("☐ " + str(c.get("label", "")), {})]})
            elif q.type == "linear_scale":
                lo, hi = opts.get("min", 1), opts.get("max", 5)
                scale = "   ".join(f"☐ {i}" for i in range(int(lo), int(hi) + 1))
                ends = " – ".join(x for x in (opts.get("min_label", ""), opts.get("max_label", "")) if x)
                out.append({"type": "li", "ordered": False, "n": 0, "level": 1,
                            "runs": [(scale + (f"   ({ends})" if ends else ""), {})]})
            elif q.type == "grid":
                cols = " / ".join(str(c.get("label", "")) for c in opts.get("columns") or [])
                for r in opts.get("rows") or []:
                    out.append({"type": "li", "ordered": False, "n": 0, "level": 1,
                                "runs": [(f"{r.get('label', '')}: {cols}", {})]})
            else:
                out.append({"type": "li", "ordered": False, "n": 0, "level": 1,
                            "runs": [("_" * 40, {})]})
    if n == 0:
        out.append({"type": "p", "runs": [(words["no_questions"], {"mark": True})]})
    return out


def assemble(thesis, kind):
    """The document as data: front matter, chapters (approved versions only), references, appendices
    (the book), versions used. Every table and figure carries its caption label ("Table 4.2")."""
    from thesis.agents import writer
    from thesis.analysis.words import w

    lang = thesis.language if thesis.language in WORDS else "en"
    words = WORDS[lang]
    label_words = {"table": w(lang, "table"), "figure": w(lang, "figure")}
    chapters = approved_chapters(thesis, CHAPTERS[kind])
    papers = {p.number: p for p in thesis.papers.filter(included=True)}
    style = thesis.citation_style
    result = writer.latest_analysis(thesis) if any(ch.number == 4 for ch in chapters) else None
    computed_tables, computed_figures = _results(result, label_words)

    def cite(n):
        p = papers.get(n)
        if p is None:
            return ""
        return integrity.in_text(p, style, n)

    out_chapters, all_sections = [], []
    list_tables, list_figures = [], []
    for ch in chapters:
        sections = []
        allowed = set(papers)
        own = len(computed_tables) if ch.number == 4 else 0  # tables written in the text come after Table 4.n
        for i, s in enumerate(ch.approved_version.sections, start=1):
            body = integrity.clean_citations(s.get("body_markdown", ""), allowed)
            items = blocks(body, cite)
            if ch.number == 4:
                items += [computed_tables[t] for t in s.get("tables") or [] if t in computed_tables]
                items += [computed_figures[f] for f in s.get("figures") or [] if f in computed_figures]
            for b in items:
                if b["type"] == "table" and not b.get("label"):
                    own += 1
                    b["label"] = f"{label_words['table']} {ch.number}.{own}"
                if b["type"] == "table":
                    list_tables.append({"label": b["label"], "title": b.get("title", "")})
                elif b["type"] == "figure":
                    list_figures.append({"label": b["label"], "title": b.get("title", "")})
            sections.append({"number": f"{ch.number}.{i}", "title": s.get("title", ""),
                             "blocks": items, "markdown": body})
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
    doc = {
        "kind": kind, "title": thesis.title, "front": front, "format": thesis.format or {}, "language": lang,
        "toc_title": words["toc"], "citation_style": style, "chapters": out_chapters,
        "references": {"title": words["refs"], "items": [r["text"] for r in refs]},
        "versions": {str(ch.number): str(ch.approved_version_id) for ch in chapters},
    }
    if kind != "book":
        return doc

    def order(item):  # "Table 4.10" after "Table 4.9": the list reads in number order
        nums = re.findall(r"\d+", item["label"])
        return [int(n) for n in nums]

    list_tables.sort(key=order)
    student = details.get("student_name") or "[Add: your name]"
    abstract = (thesis.abstract or "").strip()
    doc.update({
        "declaration": {"title": words["declaration"],
                        "runs": _inline(words["declaration_text"].format(s=student, u=thesis.university or "—"), cite),
                        "lines": [words["signature"], words["date"]]},
        "approval": {"title": words["approval"],
                     "runs": _inline(words["approval_text"].format(u=thesis.university or "—"), cite),
                     "lines": [f"{words['supervisor']}: {details.get('supervisor') or ''}", words["signature"],
                               words["date"]]},
        "abstract": {"title": words["abstract"],
                     "runs": _inline(abstract, lambda n: "") if abstract else [(words["abstract_missing"],
                                                                                {"mark": True})]},
        "lists": {"tables": {"title": words["list_tables"], "items": list_tables},
                  "figures": {"title": words["list_figures"], "items": list_figures}},
        "appendices": [],
    })
    if thesis.form_id:
        doc["appendices"].append({"label": f"{words['appendix']} {LETTERS[0]}", "title": words["questionnaire"],
                                  "blocks": _questionnaire(thesis.form, words)})
    return doc
