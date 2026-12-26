"""
The 9-step literature search as a LangGraph StateGraph (specs/001-ai-research-assistant).

    keywords → search → collect → dedupe_rank → select → read → analyse → references → END
          any step that fails ──▶ fail → END

Each node does one step with the functions in research/literature.py and saves the run's `stage` and
results to its LiteratureReview row, so the browser can show progress while the graph runs.
"""

from concurrent.futures import ThreadPoolExecutor
from typing import Any, TypedDict

from django.utils import timezone
from langgraph.graph import END, START, StateGraph
from rest_framework.exceptions import APIException

from . import literature as L
from .models import LiteratureReview

ORDER = ["keywords", "search", "collect", "dedupe_rank", "select", "read", "analyse", "references"]


class RunState(TypedDict, total=False):
    run: Any  # the LiteratureReview row
    kw: dict
    found: list
    ranked: list
    chosen: list
    analysis: dict
    notes: dict
    error: str


def _save(run, **fields):
    for k, v in fields.items():
        setattr(run, k, v)
    run.save(update_fields=[*fields, "updated_at"])


def keywords(state):
    run = state["run"]
    _save(run, stage=2)
    kw, provider = L.keywords(run.title)
    _save(run, keywords=kw, provider=provider)
    return {"kw": kw}


def search(state):
    """Step 3: both databases at the same time; one that fails is skipped and noted."""
    run, kw = state["run"], state["kw"]
    _save(run, stage=3)
    sources = {}
    with ThreadPoolExecutor(max_workers=2) as pool:
        oa = pool.submit(L.search_openalex, run.title, kw, run.owner)
        gs = pool.submit(L.search_scholar, run.title, kw)
        try:
            found_oa = oa.result()
            sources["openalex"] = len(found_oa)
        except (APIException, L.AIUnavailable) as exc:
            found_oa, sources["openalex"] = [], None
            sources["openalex_error"] = str(getattr(exc, "detail", exc))[:200]
        try:
            found_gs = gs.result()
            sources["google_scholar"] = len(found_gs)
        except (APIException, L.AIUnavailable) as exc:
            found_gs, sources["google_scholar"] = [], None
            sources["google_scholar_error"] = str(exc)[:200]
    _save(run, sources=sources)
    return {"found": found_oa + found_gs}


def collect(state):
    run, found = state["run"], state["found"]
    _save(run, stage=4, collected=len(found))
    if not found:
        raise L.AIUnavailable("no papers were found")
    return {}


def dedupe_rank(state):
    run = state["run"]
    _save(run, stage=5)
    ranked = L.rank(L.dedupe(state["found"]), state["kw"])
    _save(run, unique=len(ranked))
    return {"ranked": ranked}


def select(state):
    _save(state["run"], stage=6)
    return {"chosen": L.choose(state["ranked"])}


def read(state):
    _save(state["run"], stage=7)
    return {"chosen": L.read_papers(state["chosen"])}


def analyse(state):
    run = state["run"]
    _save(run, stage=8)
    analysis, notes, provider = L.analyse(run.title, state["chosen"], run.locale)
    _save(run, provider=provider)
    return {"analysis": analysis, "notes": notes}


def references(state):
    """Step 9: the chosen papers with their notes and APA / IEEE references built from metadata."""
    run, notes = state["run"], state["notes"]
    out = []
    for i, p in enumerate(state["chosen"], start=1):
        out.append({
            "n": i,
            **{k: p.get(k) for k in ("id", "title", "authors", "year", "venue", "doi", "url", "pdf_url", "open_access", "citations", "sources", "score", "read_from")},
            "abstract": (p.get("abstract") or "")[:L.ABSTRACT_CHARS],
            **notes.get(i, {"finding": "", "method": "", "gap": ""}),
            "apa": L.apa(p),
            "ieee": L.ieee(p, i),
        })
    _save(run, stage=9, papers=out, analysis=state["analysis"], status=LiteratureReview.Status.DONE)
    return {}


def fail(state):
    LiteratureReview.objects.filter(pk=state["run"].pk).update(status="failed", error=state["error"][:300], updated_at=timezone.now())
    return {}


def _guard(step):
    """A step that cannot go on (no AI, no papers) sends the run to `fail` instead of raising."""
    def node(state):
        try:
            return step(state)
        except L.AIUnavailable as exc:
            return {"error": str(exc) or "unavailable"}
    node.__name__ = step.__name__
    return node


def build():
    g = StateGraph(RunState)
    for name in ORDER:
        g.add_node(name, _guard(globals()[name]))
    g.add_node("fail", fail)
    g.add_edge(START, ORDER[0])
    for here, nxt in zip(ORDER, ORDER[1:] + [END]):
        g.add_conditional_edges(here, lambda s, nxt=nxt: "fail" if s.get("error") else nxt, {"fail": "fail", nxt: nxt})
    g.add_edge("fail", END)
    return g.compile()


GRAPH = build()


def run(review):
    """Run the whole graph for one LiteratureReview row."""
    return GRAPH.invoke({"run": review}, {"recursion_limit": 30})
