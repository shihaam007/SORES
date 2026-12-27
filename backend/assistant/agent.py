"""
Research-assistant chat agent: a LangGraph loop `agent ⇄ tools → END` on Gemini.

The agent node asks Gemini, which may call `search_papers` (OpenAlex). The tools node runs the search,
numbers every paper it returns ([1], [2], ... across all searches of one question) and hands them back;
the agent answers from them, citing those numbers. At most MAX_SEARCHES searches per question, and a time
budget keeps the whole answer inside the server's request timeout.

After the graph, `finish` keeps only papers the answer really cites (in citation order, renumbered 1..n;
any number that is not a real paper is removed), and `enrich` adds a key takeaway and supporting quotes per
paper. Quotes must appear word for word in the paper's abstract, or they are dropped: nothing is invented.

Any failure raises AgentUnavailable so the view can fall back to the Claude path.
"""

import logging
import re
import time
from typing import TypedDict

from langgraph.graph import END, START, StateGraph

from research import papers
from research.literature import AIUnavailable, gemini_generate, parse_json

log = logging.getLogger(__name__)

MAX_SEARCHES = 3
TOP_PAPERS = 6
SEARCH_BUDGET_S = 45  # after this, no more searches: answer with what was found
ENRICH_BUDGET_S = 65  # after this, takeaways come from the abstract without another AI call

SYSTEM_PROMPT = (
    "You are the SORES research assistant, helping Somali students, lecturers and researchers with their "
    "academic work: finding and framing research questions, explaining methods and statistics, structuring "
    "literature reviews, and improving academic writing. Answer in the language the user writes in (English, "
    "Somali in Latin letters, or Arabic).\n"
    "Every question matters: when the user's message holds several questions or topics (also when earlier "
    "questions in the conversation got no reply), answer each one of them, each in its own section. Never "
    "answer only the first.\n"
    "When a question needs published evidence, call search_papers (short English search terms; one search "
    "per topic). Each paper in the results has a number n. Cite papers only by those numbers in square "
    "brackets, e.g. [1] or [2][3], right after the claim they support. Cite only papers from the results and "
    "never invent authors, titles, DOIs, quotes or statistics.\n"
    "Format (Markdown): first line '## ' plus a short title for the topic (for example: '## Drought and "
    "School Attendance in Somalia'), then a 2-4 sentence synthesis, then 2-4 sections, each starting with "
    "'### ' plus a subheading (for example: '### Economic Pressures on Families'), followed by short "
    "paragraphs or bullet lists. For several questions, give each its own '## ' title. No preamble about "
    "yourself."
)

SEARCH_TOOL = {
    "functionDeclarations": [{
        "name": "search_papers",
        "description": "Search OpenAlex for real academic papers. Returns the most relevant papers, each with "
                       "a number n to cite as [n], plus authors, year, venue, citation count and abstract.",
        "parameters": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Short English search terms."},
                "from_year": {"type": "integer", "description": "Only papers published in or after this year."},
            },
            "required": ["query"],
        },
    }]
}

ENRICH_PROMPT = (
    "For each paper below, using ONLY its abstract: write one sentence stating the paper's main finding or "
    "argument as the abstract states it (never comment on the abstract itself), in {lang}; and copy up to 2 short supporting quotes (5-30 words each) EXACTLY, word "
    "for word, from the abstract (in the abstract's own language). If the abstract is empty, give an empty "
    "takeaway and no quotes. Answer with JSON only: "
    "{{\"papers\": [{{\"n\": 1, \"takeaway\": \"...\", \"quotes\": [\"...\"]}}]}}"
)

STUDY_TYPES = [
    ("Meta-analysis", re.compile(r"\bmeta[- ]?analy", re.I)),
    ("Systematic review", re.compile(r"\bsystematic (literature )?review", re.I)),
    ("Scoping review", re.compile(r"\bscoping review", re.I)),
    ("Literature review", re.compile(r"\b(literature|narrative|integrative) review|\ba review\b|\breview of\b", re.I)),
    ("RCT", re.compile(r"\brandomi[sz]ed (controlled )?trial|\bRCT\b", re.I)),
    ("Case study", re.compile(r"\bcase stud(y|ies)\b", re.I)),
]

CITE = re.compile(r"\[(\d{1,3})\]")


class AgentUnavailable(Exception):
    pass


class ChatState(TypedDict, total=False):
    contents: list  # the Gemini conversation, tool calls and results included
    user: object
    started: float
    searches: int
    calls: list  # functionCall parts from the last model turn
    papers: list  # every paper found for this question, numbered n = 1, 2, ...
    results: int  # how many papers the databases matched (the largest count of one search)
    text: str
    truncated: bool


# ------------------------------------------------------------------ the graph

def _for_model(p):
    return {
        "n": p["n"], "title": p.get("title"), "authors": p.get("authors"), "year": p.get("year"),
        "venue": p.get("venue"), "citations": p.get("citations"), "abstract": (p.get("abstract") or "")[:700],
    }


def search_papers(args, user):
    """(papers, count) for one search, or raises (papers.SearchLimit / SearchUnavailable)."""
    query = str(args.get("query") or "").strip()[:300]
    if not query:
        return [], 0
    try:
        from_year = int(args["from_year"]) if args.get("from_year") else None
    except (TypeError, ValueError):
        from_year = None
    found = papers.search(query, from_year=from_year, user=user)
    return found["results"][:TOP_PAPERS], found.get("count") or 0


def agent_node(state):
    elapsed = time.monotonic() - state.get("started", time.monotonic())
    body = {
        "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": state["contents"],
        "generationConfig": {"maxOutputTokens": 6000},
    }
    if state.get("searches", 0) < MAX_SEARCHES and elapsed < SEARCH_BUDGET_S:
        body["tools"] = [SEARCH_TOOL]
    try:
        data = gemini_generate(body, timeout=60)
        candidate = data["candidates"][0]
        parts = candidate["content"]["parts"]
    except AIUnavailable as exc:
        raise AgentUnavailable(str(exc)) from exc
    except (KeyError, IndexError, TypeError) as exc:
        raise AgentUnavailable("gemini: empty answer") from exc
    calls = [p["functionCall"] for p in parts if p.get("functionCall")]
    if "tools" not in body:
        calls = []  # no tools offered: a stray call is ignored, the text is the answer
    text = "".join(p.get("text", "") for p in parts if not p.get("thought") and not p.get("functionCall"))
    # The model turn goes back unchanged (Gemini needs its thought signatures on the next call).
    return {
        "contents": state["contents"] + [{"role": "model", "parts": parts}],
        "calls": calls,
        "text": text.strip(),
        "truncated": candidate.get("finishReason") == "MAX_TOKENS",
    }


def _same(a, b):
    return (a.get("doi") and a.get("doi") == b.get("doi")) or (a.get("id") and a.get("id") == b.get("id"))


def tools_node(state):
    results, searches = [], state.get("searches", 0)
    found, count = list(state.get("papers") or []), state.get("results", 0)
    for call in state["calls"]:
        name = call.get("name") or "search_papers"
        if name != "search_papers" or searches >= MAX_SEARCHES:
            out = {"error": "No more searches for this question. Answer with what you have."}
        else:
            searches += 1
            try:
                got, total = search_papers(call.get("args") or {}, state.get("user"))
                count = max(count, total)
                listed = []
                for p in got:
                    twin = next((q for q in found if _same(q, p)), None)
                    if twin is None:
                        twin = {**p, "n": len(found) + 1}
                        found.append(twin)
                    listed.append(_for_model(twin))
                out = {"papers": listed}
            except (papers.SearchLimit, papers.SearchUnavailable) as exc:
                out = {"error": str(getattr(exc, "detail", exc))}
        results.append({"functionResponse": {"name": name, "response": out}})
    return {
        "contents": state["contents"] + [{"role": "user", "parts": results}],
        "searches": searches, "calls": [], "papers": found, "results": count,
    }


def route(state):
    return "tools" if state.get("calls") else END


def build():
    g = StateGraph(ChatState)
    g.add_node("agent", agent_node)
    g.add_node("tools", tools_node)
    g.add_edge(START, "agent")
    g.add_conditional_edges("agent", route, {"tools": "tools", END: END})
    g.add_edge("tools", "agent")
    return g.compile()


GRAPH = build()


# ------------------------------------------------------------------ after the graph

HEADING = re.compile(r"^(#{1,4})[ \t]*<[ \t]*(?:a[ \t]+)?(.*?)[ \t]*>?[ \t]*$", re.M)
META = re.compile(r"\babstract (does not|doesn't|is not|isn't)|\bnot (provided|available|mentioned)\b|\bno abstract\b", re.I)
GROUP = re.compile(r"\[(\d{1,3}(?:\s*(?:[,;]|[-\u2013])\s*\d{1,3})+)\]")


def _split_group(m):
    """'[2, 5]' -> '[2][5]', '[2-4]' -> '[2][3][4]'."""
    out = []
    for part in re.split(r"\s*[,;]\s*", m.group(1)):
        ends = [int(x) for x in re.split(r"\s*[-\u2013]\s*", part) if x.isdigit()]
        if len(ends) == 2 and 0 < ends[1] - ends[0] < 10:
            out += range(ends[0], ends[1] + 1)
        else:
            out += ends[:1]
    return "".join(f"[{n}]" for n in out)


def finish(text, found):
    """(text, cited papers): papers in order of first citation, renumbered 1..n; unknown numbers removed."""
    text = HEADING.sub(lambda m: f"{m.group(1)} {m.group(2)}", text)  # '## <a Title>' copied from a template
    text = re.sub(r"^(#{1,4})(?:[ \t]+#{1,4})+[ \t]+", r"\1 ", text, flags=re.M)  # '### ### Title'
    text = GROUP.sub(_split_group, text)
    by_n = {p["n"]: p for p in found}
    order = []
    for m in CITE.finditer(text):
        n = int(m.group(1))
        if n in by_n and n not in order:
            order.append(n)
    new = {old: i + 1 for i, old in enumerate(order)}
    text = CITE.sub(lambda m: f"[{new[int(m.group(1))]}]" if int(m.group(1)) in new else "", text)
    text = re.sub(r"[ \t]+([.,;:])", r"\1", text)
    return text.strip(), [{**by_n[old], "n": new[old]} for old in order]


def study_type(p):
    text = f"{p.get('title') or ''} {(p.get('abstract') or '')[:400]}"
    return next((label for label, rx in STUDY_TYPES if rx.search(text)), "")


def _norm(s):
    return " ".join((s or "").replace("\u201c", '"').replace("\u201d", '"').replace("\u2019", "'").split()).lower()


def _first_sentence(abstract):
    s = re.split(r"(?<=[.!?])\s+", (abstract or "").strip(), maxsplit=1)[0]
    return s if len(s) <= 260 else s[:257].rstrip() + "..."


def enrich(question, cited, lang_hint, deadline_ok=True):
    """Key takeaway and verified supporting quotes per cited paper (falls back to the abstract)."""
    notes = {}
    if cited and deadline_ok:
        listing = "\n\n".join(f"[{p['n']}] {p.get('title')}\nAbstract: {(p.get('abstract') or '')[:1500]}" for p in cited)
        body = {
            "systemInstruction": {"parts": [{"text": ENRICH_PROMPT.format(lang=lang_hint)}]},
            "contents": [{"role": "user", "parts": [{"text": f"Question: {question[:600]}\n\n{listing}"}]}],
            "generationConfig": {"maxOutputTokens": 3000, "responseMimeType": "application/json"},
        }
        try:
            data = gemini_generate(body, timeout=30)
            raw = "".join(p.get("text", "") for p in data["candidates"][0]["content"]["parts"] if not p.get("thought"))
            for row in parse_json(raw).get("papers") or []:
                if isinstance(row, dict) and isinstance(row.get("n"), int):
                    notes[row["n"]] = row
        except (AIUnavailable, KeyError, IndexError, TypeError, ValueError, AttributeError) as exc:
            log.info("chat takeaways unavailable: %s", exc)
    out = []
    for p in cited:
        note, abstract = notes.get(p["n"]) or {}, p.get("abstract") or ""
        quotes = [
            " ".join(q.split()) for q in (note.get("quotes") or [])[:2]
            if isinstance(q, str) and len(q.split()) >= 4 and _norm(q).strip('"') in _norm(abstract)
        ]
        takeaway = note.get("takeaway") if isinstance(note.get("takeaway"), str) and abstract else ""
        if META.search(takeaway or ""):
            takeaway = ""  # a remark about the abstract is no takeaway: use the abstract's own first sentence
        out.append({
            "n": p["n"], "id": p.get("id") or "", "title": p.get("title") or "", "authors": p.get("authors") or [],
            "year": p.get("year"), "venue": p.get("venue") or "", "doi": p.get("doi") or "", "url": p.get("url") or "",
            "pdf_url": p.get("pdf_url") or "", "open_access": bool(p.get("open_access")),
            "citations": p.get("citations") or 0, "abstract": abstract,
            "takeaway": (takeaway or _first_sentence(abstract)).strip()[:400],
            "quotes": quotes, "study_type": study_type(p),
        })
    return out


def _language(text):
    if re.search(r"[\u0600-\u06ff]", text):
        return "Arabic"
    if re.search(r"\b(iyo|waa|ee|ku|maxay|sidee|cilmi|waxbarasho|saameyn)\b", text, re.I):
        return "Somali (Latin letters)"
    return "the language of the question"


def _contents(messages):
    """Gemini turns from {role, content}: same-role neighbours are joined (Gemini needs turns to alternate).
    Several user messages in a row are earlier questions that got no reply: listed so each is answered."""
    turns = []
    for m in messages:
        role = "model" if m["role"] == "assistant" else "user"
        if turns and turns[-1][0] == role:
            if m["content"].strip() not in [c.strip() for c in turns[-1][1]]:
                turns[-1][1].append(m["content"])
        else:
            turns.append((role, [m["content"]]))
    out = []
    for role, texts in turns:
        if role == "user" and len(texts) > 1:
            text = "Please answer each of these questions:\n" + "\n".join(f"{i}. {t}" for i, t in enumerate(texts, 1))
        else:
            text = "\n\n".join(texts)
        out.append({"role": role, "parts": [{"text": text}]})
    return out


def answer(messages, user=None):
    """{"text", "truncated", "papers", "results"} for a chat history of {role, content}. Raises AgentUnavailable."""
    contents = _contents(messages)
    started = time.monotonic()
    try:
        state = GRAPH.invoke(
            {"contents": contents, "user": user, "searches": 0, "papers": [], "results": 0, "started": started},
            {"recursion_limit": 10},
        )
    except AgentUnavailable:
        raise
    except Exception as exc:  # recursion limit, unexpected answers: the Claude path takes over
        log.warning("chat agent failed: %s", exc)
        raise AgentUnavailable(str(exc)) from exc
    if not state.get("text"):
        raise AgentUnavailable("empty answer")
    text, cited = finish(state["text"], state.get("papers") or [])
    question = contents[-1]["parts"][0]["text"] if contents else ""
    cited = enrich(question, cited, _language(question), deadline_ok=time.monotonic() - started < ENRICH_BUDGET_S)
    return {"text": text, "truncated": bool(state.get("truncated")), "papers": cited, "results": state.get("results", 0)}
