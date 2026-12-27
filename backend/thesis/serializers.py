"""
Thesis Agent serializers: the intake form (data-model.md "Thesis") and the read shapes the workspace
and the chapter editor use (contracts/api.md "Theses", "Chapters").
"""

from rest_framework import serializers

from . import jobs, stages
from .agents import integrity, outline
from .models import Chapter, Decision, Thesis

FORMAT_KEYS = {"font": str, "font_size": (int, float), "line_spacing": (int, float), "margins": str,
               "heading_numbering": bool}
DETAIL_KEYS = ("study_area", "population", "population_size", "supervisor", "supervisor_notes", "department", "student_name",
               "student_id", "year")


class ThesisSerializer(serializers.ModelSerializer):
    """Create and edit a thesis. The stage, the form and token counts are never set from the browser."""

    class Meta:
        model = Thesis
        fields = ["id", "title", "field", "level", "language", "university", "requirements", "citation_style",
                  "format", "details", "status", "proposal_status", "stage", "created_at", "updated_at"]
        read_only_fields = ["id", "stage", "created_at", "updated_at"]
        extra_kwargs = {"title": {"min_length": 10, "max_length": 300}}

    def validate_title(self, value):
        value = " ".join(value.split())
        if len(value) < 10:
            raise serializers.ValidationError("Write the full research title (at least 10 characters).")
        return value

    def validate_requirements(self, value):
        if len(value) > 10000:
            raise serializers.ValidationError("Keep the requirements under 10,000 characters.")
        return value

    def validate_format(self, value):
        if not isinstance(value, dict):
            raise serializers.ValidationError("Expected an object.")
        out = {}
        for key, kind in FORMAT_KEYS.items():
            if key in value and value[key] not in (None, ""):
                if not isinstance(value[key], kind) or isinstance(value[key], bool) and kind is not bool:
                    raise serializers.ValidationError({key: "Invalid value."})
                out[key] = value[key] if not isinstance(value[key], str) else value[key][:60]
        return out

    def validate_details(self, value):
        if not isinstance(value, dict):
            raise serializers.ValidationError("Expected an object.")
        out = {}
        for key in DETAIL_KEYS:
            text = value.get(key)
            if text in (None, ""):
                continue
            if not isinstance(text, (str, int)):
                raise serializers.ValidationError({key: "Expected text."})
            text = str(text).strip()
            if len(text) > 2000:
                raise serializers.ValidationError({key: "Keep this under 2,000 characters."})
            out[key] = text
        return out

    def validate_proposal_status(self, value):
        if value != Thesis.ProposalStatus.NOT_SUBMITTED and (self.instance is None
                                                             or not stages.is_approved(self.instance, 3)):
            raise serializers.ValidationError("Approve Chapters 1-3 before recording the proposal's status.")
        return value

    def validate_status(self, value):
        if self.instance is None and value != Thesis.Status.ACTIVE:
            raise serializers.ValidationError("A new thesis is always active.")
        if value == Thesis.Status.COMPLETED and (self.instance is None or self.instance.status != value):
            raise serializers.ValidationError("A thesis is completed by finishing the thesis book.")
        return value


def version_out(version, *, full=True):
    if version is None:
        return None
    data = {"id": str(version.pk), "number": version.number, "origin": version.origin,
            "instruction": version.instruction, "created_at": version.created_at.isoformat()}
    if full:
        data["sections"] = version.sections
        data["summary"] = version.summary
    return data


def chapter_brief(chapter):
    return {
        "number": chapter.number,
        "status": chapter.status,
        "current_version": chapter.current_version.number if chapter.current_version_id else None,
        "approved_version": chapter.approved_version.number if chapter.approved_version_id else None,
        "approved_at": chapter.approved_at.isoformat() if chapter.approved_at else None,
        "versions": chapter.versions.count(),
    }


def paper_out(p):
    return {
        "id": str(p.pk), "number": p.number, "doi": p.doi or "", "source": p.source, "source_id": p.source_id,
        "title": p.title, "authors": p.authors, "year": p.year, "venue": p.venue, "abstract": p.abstract[:1500],
        "url": p.url, "pdf_url": p.pdf_url, "is_open_access": p.is_open_access,
        "has_fulltext": bool(p.fulltext_excerpt), "relevance": p.relevance, "reason": p.relevance_reason,
        "included": p.included, "added_by": p.added_by, "reference": integrity.reference(p, "apa7"),
    }


def papers_summary(thesis):
    return {"total": thesis.papers.count(), "included": stages.included_papers(thesis), "min": stages.MIN_PAPERS}


def _citations(thesis, chapter):
    """The papers cited in the current draft (for links in the editor) and their reference list."""
    sections = chapter.current_version.sections if chapter.current_version_id else []
    nums = integrity.cited_in_sections(sections)
    papers = list(thesis.papers.filter(number__in=nums, included=True))
    cited = {str(p.number): {"title": p.title, "year": p.year, "authors": p.authors[:3], "url": p.url,
                             "doi": p.doi or ""} for p in papers}
    return cited, integrity.reference_list(papers, thesis.citation_style)


def chapter_out(thesis, chapter):
    lang = thesis.language
    cited, references = _citations(thesis, chapter)
    job = jobs.open_job(thesis)
    last = thesis.jobs.filter(kind__in=["chapter", "section"], target__chapter=chapter.number).first()
    return {
        **chapter_brief(chapter),
        "analysis": chapter_analysis(thesis) if chapter.number == 4 else None,
        "title": outline.chapter_title(chapter.number, lang),
        "outline": [{"key": s["key"], "title": outline.title(s, lang)} for s in outline.sections(chapter.number)],
        "current": version_out(chapter.current_version),
        "approved": version_out(chapter.approved_version, full=False),
        "job": jobs.out(job),
        "last_job": jobs.out(last),
        "can_write": _can_write(thesis, chapter.number),
        "cited": cited,
        "references": references,
        "citation_style": thesis.citation_style,
    }


def _can_write(thesis, number):
    try:
        stages.check_can_write(thesis, number)
    except stages.StageLocked as exc:
        return {"ok": False, "needs": exc.detail.get("needs") if isinstance(exc.detail, dict) else None}
    return {"ok": True, "needs": None}


def thesis_out(thesis, *, read_only=False):
    chapters = (Chapter.objects.filter(thesis=thesis).select_related("current_version", "approved_version")
                .order_by("number"))
    return {
        **ThesisSerializer(thesis).data,
        "has_guideline": bool(thesis.guideline_file),
        "guideline_chars": len(thesis.guideline_text or ""),
        "tokens_used": thesis.tokens_used,
        "papers": papers_summary(thesis),
        "chapters": [{**chapter_brief(c), "title": outline.chapter_title(c.number, thesis.language)}
                     for c in chapters],
        "job": jobs.out(jobs.open_job(thesis)),
        "last_job": jobs.out(thesis.jobs.first()),
        "form": form_out(thesis),
        "documents": [document_out(d) for d in thesis.documents.all()[:10]],
        "data": data_summary(thesis),
        "next_actions": [] if read_only or not stages.can_change(thesis) else stages.next_actions(thesis),
        "read_only": read_only,
    }


def dataset_out(d):
    return {"id": str(d.pk), "origin": d.origin, "name": d.name, "rows": d.rows, "columns": d.columns,
            "schema": d.schema, "problems": d.problems,
            "confirmed_at": d.confirmed_at.isoformat() if d.confirmed_at else None,
            "analysed": hasattr(d, "analysis"), "created_at": d.created_at.isoformat()}


def data_summary(thesis):
    latest = thesis.datasets.first()
    return {"datasets": thesis.datasets.count(), "confirmed": stages.has_confirmed_dataset(thesis),
            "latest": dataset_out(latest) if latest else None}


def analysis_out(result):
    from .agents.writer import figure_label, table_label

    return {
        "dataset": str(result.dataset_id), "computed_at": result.computed_at.isoformat(),
        "tables": [{**t, "label": table_label(result, t["id"])} for t in result.tables],
        "figures": [{**f, "label": figure_label(result, f["id"])} for f in result.figures],
        "tests": result.tests,
    }


def chapter_analysis(thesis):
    """Chapter Four's sections list table and figure ids; the editor shows them from here."""
    from .agents.writer import latest_analysis

    result = latest_analysis(thesis)
    if result is None:
        return None
    out = analysis_out(result)
    return {"tables": {t["id"]: t for t in out["tables"]}, "figures": {f["id"]: f for f in out["figures"]}}


class MappingColumnSerializer(serializers.Serializer):
    index = serializers.IntegerField(min_value=0, max_value=199)
    role = serializers.ChoiceField(choices=["variable", "independent", "dependent", "identifier", "ignore"])
    label = serializers.CharField(max_length=200, allow_blank=True, required=False, default="")


class MappingSerializer(serializers.Serializer):
    columns = MappingColumnSerializer(many=True, allow_empty=False, max_length=200)


def form_out(thesis):
    form = thesis.form
    if form is None:
        return None
    return {"id": str(form.pk), "title": form.title, "status": form.status, "responses": form.responses.count()}


def document_out(d):
    return {"id": str(d.pk), "kind": d.kind, "format": d.format, "versions": d.versions,
            "size": d.file.size if d.file and d.file.storage.exists(d.file.name) else 0,
            "created_at": d.created_at.isoformat()}


class DocumentSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=["proposal", "book"])


def thesis_row(thesis):
    return {"id": str(thesis.pk), "title": thesis.title, "stage": thesis.stage, "status": thesis.status,
            "level": thesis.level, "language": thesis.language, "updated_at": thesis.updated_at.isoformat(),
            "approved_chapters": thesis.chapters.filter(approved_version__isnull=False).count()}


class DecisionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Decision
        fields = ["id", "stage", "kind", "text", "source", "code", "args", "created_at"]
        read_only_fields = ["id", "stage", "source", "code", "args", "created_at"]
        extra_kwargs = {"text": {"max_length": 1000}}


class SectionEditSerializer(serializers.Serializer):
    key = serializers.CharField(max_length=40)
    body_markdown = serializers.CharField(max_length=30000, allow_blank=True, trim_whitespace=False)


class ChapterEditSerializer(serializers.Serializer):
    sections = SectionEditSerializer(many=True)
    base_version = serializers.IntegerField(min_value=1)


class InstructionSerializer(serializers.Serializer):
    instruction = serializers.CharField(max_length=2000, required=False, allow_blank=True, default="")


class ApproveSerializer(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)



class ResearchSerializer(serializers.Serializer):
    extra_keywords = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")


class PaperAddSerializer(serializers.Serializer):
    doi = serializers.CharField(max_length=300)


class PaperUpdateSerializer(serializers.Serializer):
    included = serializers.BooleanField()
