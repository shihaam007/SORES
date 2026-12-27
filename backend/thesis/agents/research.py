"""
The research agent (research.md R4, spec FR-015, FR-016): finds papers for a thesis only through the
free registries in sources.py, as a LangGraph StateGraph:

    plan → search → rank → store → read → END

* plan   Gemini (OpenAI as fallback) turns the title, the approved Chapter One summary and the
         student's extra keywords into a few search queries. Without AI: the title and its key terms.
* search every query in OpenAlex, Semantic Scholar and Crossref; duplicates merged (same DOI or
         nearly the same title).
* rank   Gemini picks the most relevant candidates by *our* ids ("c12") with a reason. Ids it did not
         get from us (or DOIs, titles it writes) are ignored, so an invented paper cannot be stored.
         Without AI: the keyword ranking from research/literature.py.
* store  new papers become SourcePaper rows with the next citation numbers; metadata is the
         registry's, never the AI's. Papers already stored are kept as they are.
* read   for a few open-access papers without an abstract, the opening of the PDF.
"""

import logging
from concurrent.futures import ThreadPoolExecutor
from typing import Any, TypedDict

from django.db import transaction
from django.db.models import Max
from langgraph.graph import END, START, StateGraph

from research import documents, literature
from thesis.models import Chapter, SourcePaper

from . import llm, sources

log = logging.getLogger(__name__)

MAX_QUERIES = 4
RANK_POOL = 60  # candidates shown to the ranking AI
PICK_MIN, PICK_MAX = 12, 20
READ_PDFS = 4


class NoPapers(Exception):
    """No registry returned anything usable."""


class State(TypedDict, total=False):
    thesis: Any
    extra: str
    report: Any
    usage: dict
    queries: list
    keywords: list
    found: list
    picked: list
    stored: list


def _report(state, step, progress):
    if state.get("report"):
        state["report"](step, progress)


def _ch1_summary(thesis):
    ch = Chapter.objects.filter(thesis=thesis, number=1, approved_version__isnull=False).select_related(
        "approved_version").first()
    return ch.approved_version.summary if ch else ""


# ------------------------------------------------------------------ nodes
PLAN_PROMPT = (
    "You plan literature searches for a thesis in academic databases (OpenAlex, Semantic Scholar, Crossref). "
    f"Write 2 to {MAX_QUERIES} short English search queries (3-10 words each, no boolean operators) that cover "
    "the main variables and the setting of the study, and up to 8 English keywords. Return JSON only: "
    '{"queries": ["..."], "keywords": ["..."]}.'
)


def plan(state):
    thesis = state["thesis"]
    _report(state, "queries", 5)
    fallback_kw = documents.key_terms(f"{thesis.title} {state.get('extra', '')}", 8)
    user = "\n\n".join(filter(None, [
        f"Title: {thesis.title}\nField: {thesis.field or 'not given'}",
        llm.quote("approved_chapter_1_summary", _ch1_summary(thesis), 3000),
        llm.quote("student_extra_keywords", state.get("extra", ""), 500) if state.get("extra") else "",
    ]))
    queries, keywords, usage = [], [], state.get("usage")
    try:
        data, used = llm.research_json(PLAN_PROMPT, user, max_tokens=600)
        usage = llm.add_usage(usage, used)
        if isinstance(data, dict):
            queries = [" ".join(str(q).split())[:200] for q in data.get("queries") or [] if str(q).strip()]
            keywords = [str(k).strip()[:60] for k in data.get("keywords") or [] if str(k).strip()]
    except llm.AIUnavailable as exc:
        usage = llm.add_usage(usage, getattr(exc, "usage", None) or {})
        log.info("thesis research: query planning without AI (%s)", exc)
    if not queries:
        queries = [thesis.title[:200]]
        if fallback_kw:
            queries.append(" ".join(fallback_kw[:5]))
    if state.get("extra"):
        queries.append(" ".join(state["extra"].split())[:200])
    queries = list(dict.fromkeys(queries))[:MAX_QUERIES + 1]
    return {"queries": queries, "keywords": keywords or fallback_kw, "usage": usage}


def search(state):
    _report(state, "search", 20)
    found, order = [], 0
    jobs = [(fn, q) for q in state["queries"]
            for fn in (sources.search_openalex, sources.search_semantic_scholar, sources.search_crossref)]
    with ThreadPoolExecutor(max_workers=3) as pool:
        results = list(pool.map(lambda job: job[0](job[1]), jobs))
    for got in results:
        for c in got:
            c["order"] = order
            order += 1
            found.append(c)
    found = [c for c in found if c.get("title") and (c.get("doi") or c.get("source_id"))]
    if not found:
        raise NoPapers("no registry returned papers")
    return {"found": literature.dedupe(found)}


RANK_PROMPT = (
    "You select papers for the literature review of a thesis. You get candidate papers, each with an id like "
    f"\"c12\". Choose the {PICK_MIN}-{PICK_MAX} most relevant to the title and objectives, best first. Use only "
    "the ids given; never add a paper. Return JSON only: "
    '{"selected": [{"id": "c12", "relevance": 0.0-1.0, "reason": "one short sentence"}]}.'
)


def rank(state):
    thesis = state["thesis"]
    _report(state, "rank", 55)
    pre = literature.rank([dict(c) for c in state["found"]], {"keywords": state.get("keywords") or [],
                                                              "synonyms": []})
    pool = pre[:RANK_POOL]
    by_id = {f"c{i}": c for i, c in enumerate(pool, start=1)}
    listing = "\n".join(f"{cid}: {c['title']} ({c.get('year') or 'n.d.'}). {(c.get('abstract') or '')[:300]}"
                        for cid, c in by_id.items())
    picked, usage = [], state.get("usage")
    try:
        data, used = llm.research_json(
            RANK_PROMPT, f"Title: {thesis.title}\n\n" + llm.quote("approved_chapter_1_summary", _ch1_summary(thesis),
                                                                  2000) + "\n\n" + llm.quote("candidates", listing, 30000),
            max_tokens=2500)
        usage = llm.add_usage(usage, used)
        for item in (data.get("selected") if isinstance(data, dict) else None) or []:
            cid = str(item.get("id", "")).strip() if isinstance(item, dict) else ""
            c = by_id.get(cid)
            if c is None or any(p is c for p in picked):
                continue  # not one of ours: ignored
            try:
                rel = max(0.0, min(1.0, float(item.get("relevance", 0))))
            except (TypeError, ValueError):
                rel = 0.0
            c["relevance"], c["reason"] = rel, str(item.get("reason") or "")[:300]
            picked.append(c)
            if len(picked) >= PICK_MAX:
                break
    except llm.AIUnavailable as exc:
        usage = llm.add_usage(usage, getattr(exc, "usage", None) or {})
        log.info("thesis research: ranking without AI (%s)", exc)
    if len(picked) < PICK_MIN:  # top up (or replace) with the keyword ranking
        for c in pool:
            if len(picked) >= PICK_MIN:
                break
            if not any(p is c for p in picked):
                c.setdefault("relevance", round(float(c.get("score") or 0), 3))
                c.setdefault("reason", "")
                picked.append(c)
    return {"picked": picked, "usage": usage}


def store(state):
    thesis = state["thesis"]
    _report(state, "store", 80)
    stored = []
    with transaction.atomic():
        existing = SourcePaper.objects.select_for_update().filter(thesis=thesis)
        dois = set(existing.exclude(doi__isnull=True).values_list("doi", flat=True))
        ids = set(existing.values_list("source", "source_id"))
        number = existing.aggregate(m=Max("number"))["m"] or 0
        for c in state["picked"]:
            if (c["doi"] and c["doi"] in dois) or (c["source"], c["source_id"]) in ids:
                continue
            number += 1
            stored.append(save(thesis, c, number, SourcePaper.AddedBy.AGENT))
            dois.add(c["doi"])
            ids.add((c["source"], c["source_id"]))
    return {"stored": stored}


def save(thesis, c, number, added_by):
    return SourcePaper.objects.create(
        thesis=thesis, doi=c["doi"] or None, source=c["source"], source_id=c["source_id"], title=c["title"],
        authors=c["authors"], year=c["year"], venue=c["venue"], abstract=c["abstract"], url=c["url"],
        pdf_url=c["pdf_url"], is_open_access=c["is_open_access"], relevance=float(c.get("relevance") or 0),
        relevance_reason=str(c.get("reason") or "")[:300], added_by=added_by, number=number)


def read(state):
    _report(state, "read", 90)
    todo = [p for p in state["stored"] if p.is_open_access and p.pdf_url and not p.abstract][:READ_PDFS]
    for p in todo:
        text = sources.fulltext({"is_open_access": True, "pdf_url": p.pdf_url})
        if text:
            SourcePaper.objects.filter(pk=p.pk).update(fulltext_excerpt=text[:20000])
    return {}


def _graph():
    g = StateGraph(State)
    for name, fn in (("plan", plan), ("search", search), ("rank", rank), ("store", store), ("read", read)):
        g.add_node(name, fn)
    g.add_edge(START, "plan")
    g.add_edge("plan", "search")
    g.add_edge("search", "rank")
    g.add_edge("rank", "store")
    g.add_edge("store", "read")
    g.add_edge("read", END)
    return g.compile()


GRAPH = _graph()


def run(thesis, *, extra="", report=None):
    """Find and store papers. Returns (stored papers, usage). Raises NoPapers."""
    out = GRAPH.invoke({"thesis": thesis, "extra": extra or "", "report": report, "usage": None})
    return out.get("stored", []), out.get("usage") or {"provider": "none", "input_tokens": 0, "output_tokens": 0}
