"""
The writer agent (research.md R4): writes a chapter one section at a time, through `llm.write_json`
(OpenAI first, Gemini when OpenAI is not available).

Every call gets the same context: the thesis settings, the university requirements and guideline
(as quoted data), the student's details and decisions, short summaries of the approved earlier
chapters, the numbered verified papers (none before the research step) and the sections of this
chapter written so far. The rules forbid invented numbers, quotations and references; a citation
`[n]` survives only if n is a stored paper of this thesis (clean_citations).

`write_chapter` and `rewrite_section` save a new ChapterVersion (versions are never edited) and
return the usage, which the job runner records.
"""


from django.db import transaction

from thesis.models import Chapter, ChapterVersion, Decision

from . import integrity, llm, methodology, outline

LANGUAGES = {"en": "English", "so": "Somali (af-Soomaali)", "ar": "Arabic"}
STYLES = {"apa7": "APA 7th edition", "harvard": "Harvard", "ieee": "IEEE"}
CITE = integrity.CITE
clean_citations = integrity.clean_citations
SUMMARY_MAX = 3000


class WriterUnavailable(Exception):
    """No AI provider could write the text; carries the tokens already spent."""

    def __init__(self, usage):
        super().__init__("writer unavailable")
        self.usage = usage


# ------------------------------------------------------------------ context
def papers(thesis):
    """[(number, paper)] the writer may cite. SourcePaper arrives with the research step (US3)."""
    rel = getattr(thesis, "papers", None)
    if rel is None:
        return []
    return [(p.number, p) for p in rel.filter(included=True).order_by("number")]


def _settings_block(thesis):
    lines = [
        f"Title: {thesis.title}",
        f"Field: {thesis.field or 'not given'}",
        f"Academic level: {thesis.get_level_display()}",
        f"University: {thesis.university or 'not given'}",
        f"Citation style: {STYLES.get(thesis.citation_style, thesis.citation_style)}",
    ]
    return "\n".join(lines)


def _details_text(details):
    if not isinstance(details, dict):
        return ""
    return "\n".join(f"{k.replace('_', ' ')}: {v}" for k, v in details.items() if str(v or "").strip())


def context(thesis, number, written=None):
    """Everything the writer knows, as one prompt part. Untrusted text is quoted as data."""
    parts = [_settings_block(thesis)]
    if thesis.requirements.strip():
        parts.append(llm.quote("university_requirements", thesis.requirements, 6000))
    guideline = getattr(thesis, "guideline_text", "")
    if guideline.strip():
        parts.append(llm.quote("university_guideline", guideline, 8000))
    details = _details_text(thesis.details)
    if details:
        parts.append(llm.quote("student_details", details, 3000))
    decisions = list(thesis.decisions.order_by("created_at").values_list("stage", "kind", "text"))
    if decisions:
        parts.append(llm.quote("decisions_to_respect",
                               "\n".join(f"- ({stage}, {kind}) {text}" for stage, kind, text in decisions), 4000))
    earlier = (Chapter.objects.filter(thesis=thesis, number__lt=number, approved_version__isnull=False)
               .select_related("approved_version").order_by("number"))
    for ch in earlier:
        parts.append(llm.quote(f"approved_chapter_{ch.number}_summary", ch.approved_version.summary, 3000))
    found = papers(thesis)
    if found:
        listed = []
        for n, p in found:
            authors = ", ".join((p.authors or [])[:3]) if isinstance(p.authors, list) else ""
            text = p.abstract or p.fulltext_excerpt or "No abstract available: cite only for what the title states."
            listed.append(f"[{n}] {p.title} — {authors} ({p.year or 'n.d.'}). {text[:700]}")
        parts.append(llm.quote("verified_papers", "\n".join(listed), 16000))
    if written:
        parts.append(llm.quote("this_chapter_so_far",
                               "\n\n".join(f"## {s['title']}\n{s['body_markdown'][:900]}" for s in written), 8000))
    return "\n\n".join(parts)


def _system(thesis, number, spec, cite_ok):
    lang = LANGUAGES.get(thesis.language, "English")
    rules = [
        f"You are an experienced academic writer helping a {thesis.get_level_display().lower()} student write "
        f"their thesis. Write in {lang}, in a formal academic register. The student is the author: you write a "
        "draft they will review and edit.",
        "Never invent data, statistics, percentages, survey results, quotations, laws, organisations' reports or "
        "references. Use only facts that are common knowledge or given in the data blocks.",
        "Where the text needs a local fact, a number or a source you do not have, write a short marker in square "
        "brackets that tells the student what to add, e.g. [Add: the number of health centres in the district].",
    ]
    if cite_ok:
        rules.append(f"Cite only the numbered verified papers, as [n] after the claim (the reference list is made "
                     f"later in {STYLES.get(thesis.citation_style, 'APA 7')}). Never cite anything else.")
    else:
        rules.append("No verified papers exist yet for this thesis: do not cite any source and do not write a "
                     "reference list. Evidence is added after the literature search.")
    if cite_ok and number == 2:
        rules.append("This is the literature review: build every paragraph on the verified papers and cite them. "
                     "Report only what each paper's abstract says it found; do not add findings, numbers or "
                     "methods that are not in the data block.")
    if number == 3:
        rules.append("This is the methodology. Describe what the study WILL do (future tense for a proposal). Use "
                     "exactly the sample size recorded in the decisions and show its calculation in the sampling "
                     "section; never make up population figures: use those in the student details or an [Add: ...] "
                     "marker. Name the instruments, how validity and reliability will be checked, how each "
                     "objective will be analysed, and the ethical safeguards.")
    rules.append("Follow the university requirements and guideline when they apply to this section, and respect "
                 "every decision listed.")
    rules.append('Return JSON only: {"body_markdown": "..."}. Use paragraphs and, where natural, numbered or '
                 "bulleted lists. Do not repeat the section heading.")
    return "\n".join(rules)


def _section_prompt(thesis, number, spec, ctx, instruction="", previous=""):
    words = outline.target_words(spec, thesis.level)
    lines = [
        ctx,
        f"Write the section \"{outline.title(spec, thesis.language)}\" of Chapter {number} "
        f"({outline.chapter_title(number, thesis.language)}), about {words} words.",
        f"What belongs in it: {spec['guide']}",
    ]
    if previous:
        lines.append(llm.quote("current_text_of_this_section", previous, 6000))
        lines.append("Rewrite this section. Keep what is good and apply the student's request.")
    if instruction:
        lines.append(llm.quote("student_request", instruction, 2000))
    return "\n\n".join(lines)


def _write_section(thesis, number, spec, ctx, total, *, instruction="", previous=""):
    allowed = {n for n, _ in papers(thesis)}
    try:
        data, usage = llm.write_json(_system(thesis, number, spec, bool(allowed)),
                                     _section_prompt(thesis, number, spec, ctx, instruction, previous),
                                     max_tokens=max(1200, outline.target_words(spec, thesis.level) * 3))
    except llm.AIUnavailable as exc:
        raise WriterUnavailable(llm.add_usage(total, getattr(exc, "usage", None) or {})) from exc
    total = llm.add_usage(total, usage)
    body = data.get("body_markdown") if isinstance(data, dict) else None
    if not isinstance(body, str) or not body.strip():
        raise WriterUnavailable(total)
    body = clean_citations(body, allowed)[:30000]
    cited = set(integrity.cited_numbers(body))
    return {
        "key": spec["key"],
        "title": outline.title(spec, thesis.language),
        "body_markdown": body,
        "citations": sorted(cited & allowed),
        "tables": [],
        "figures": [],
    }, total


def summarize(thesis, number, sections, total=None):
    """A short summary of the chapter, used as context for later chapters. Falls back to the openings."""
    text = "\n\n".join(f"## {s['title']}\n{s['body_markdown']}" for s in sections)
    system = ("Summarise a thesis chapter for the writer of the next chapters: the problem, objectives, questions, "
              "and every choice or fact the later chapters must stay consistent with. At most 250 words, in the "
              'chapter\'s language. Return JSON only: {"summary": "..."}.')
    try:
        data, usage = llm.write_json(system, llm.quote(f"chapter_{number}", text, 20000), max_tokens=800)
        total = llm.add_usage(total, usage)
        summary = data.get("summary") if isinstance(data, dict) else ""
    except llm.AIUnavailable as exc:
        total = llm.add_usage(total, getattr(exc, "usage", None) or {})
        summary = ""
    if not isinstance(summary, str) or not summary.strip():
        summary = "\n".join(f"{s['title']}: {s['body_markdown'][:300]}" for s in sections)
    return summary.strip()[:SUMMARY_MAX], total


def _save(chapter, sections, *, origin, instruction, job, summary):
    with transaction.atomic():
        chapter = Chapter.objects.select_for_update().get(pk=chapter.pk)
        last = chapter.versions.order_by("-number").values_list("number", flat=True).first() or 0
        version = ChapterVersion.objects.create(chapter=chapter, number=last + 1, sections=sections, origin=origin,
                                                instruction=(instruction or "")[:2000], job=job, summary=summary)
        chapter.current_version, chapter.status = version, Chapter.Status.DRAFT
        chapter.save(update_fields=["current_version", "status", "updated_at"])
    return version


def write_chapter(thesis, number, *, job=None, instruction="", report=None):
    """Write every section of chapter `number`, then its summary, and save a new version."""
    chapter = Chapter.objects.get(thesis=thesis, number=number)
    if number == 3:
        methodology.record_sample_size(thesis)
    specs = outline.sections(number)
    written, total = [], None
    for i, spec in enumerate(specs):
        if report:
            report(f"section:{spec['key']}", 5 + int(85 * i / len(specs)))
        ctx = context(thesis, number, written)
        if instruction:
            ctx += "\n\n" + llm.quote("student_request_for_the_whole_chapter", instruction, 2000)
        section, total = _write_section(thesis, number, spec, ctx, total)
        written.append(section)
    if report:
        report("summary", 92)
    summary, total = summarize(thesis, number, written, total)
    version = _save(chapter, written, origin=ChapterVersion.Origin.AI, instruction=instruction, job=job,
                    summary=summary)
    if instruction:
        Decision.objects.create(thesis=thesis, stage=thesis.stage, kind=Decision.Kind.INSTRUCTION,
                                text=f"Chapter {number}: {instruction}"[:1000])
    return version, total


def rewrite_section(thesis, number, key, *, job=None, instruction="", report=None):
    """Regenerate one section of the current draft; every other section is copied unchanged."""
    chapter = Chapter.objects.select_related("current_version").get(thesis=thesis, number=number)
    spec = outline.section(number, key)
    base = chapter.current_version
    if spec is None or base is None:
        raise ValueError("unknown section or no draft")
    current = [dict(s) for s in base.sections]
    previous = next((s["body_markdown"] for s in current if s.get("key") == key), "")
    others = [s for s in current if s.get("key") != key]
    if report:
        report(f"section:{key}", 20)
    section, total = _write_section(thesis, number, spec, context(thesis, number, others), None,
                                    instruction=instruction, previous=previous)
    by_key = {s.get("key"): s for s in current}
    by_key[key] = section
    sections = [by_key[k] for k in outline.keys(number) if k in by_key]
    if report:
        report("summary", 85)
    summary, total = summarize(thesis, number, sections, total)
    version = _save(chapter, sections, origin=ChapterVersion.Origin.REGENERATE_SECTION, instruction=instruction,
                    job=job, summary=summary)
    if instruction:
        Decision.objects.create(thesis=thesis, stage=thesis.stage, kind=Decision.Kind.INSTRUCTION,
                                text=f"Chapter {number}, {section['title']}: {instruction}"[:1000])
    return version, total
