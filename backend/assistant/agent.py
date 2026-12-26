"""
Research-assistant chat agent: a LangGraph loop `agent ⇄ tools → END` on Gemini.

The agent node asks Gemini, which may call `search_papers` (OpenAlex). The tools node runs the search and
hands the top papers back, and the agent answers from them. At most MAX_SEARCHES searches per question;
after that Gemini gets no tools and must answer. Any failure raises AgentUnavailable so the view can
fall back to the Claude path.
"""

import logging
from typing import TypedDict

from langgraph.graph import END, START, StateGraph

from research import papers
from research.literature import AIUnavailable, gemini_generate

log = logging.getLogger(__name__)

MAX_SEARCHES = 3
TOP_PAPERS = 5

SYSTEM_PROMPT = (
    "You are the SORES research assistant, helping Somali students, lecturers and researchers with their "
    "academic work: finding and framing research questions, explaining methods and statistics, structuring "
    "literature reviews, and improving academic writing. Answer in the language the user writes in (English, "
    "Somali in Latin letters, or Arabic). Be clear and concise, use short paragraphs or lists, and say plainly "
    "when you are unsure. When the question needs published evidence or sources, call search_papers (English "
    "search terms work best) and cite only papers it returned, as (Author, Year) with the DOI link. Never "
    "invent citations, authors, DOIs or statistics."
)

SEARCH_TOOL = {
    "functionDeclarations": [{
        "name": "search_papers",
        "description": "Search OpenAlex for real academic papers. Returns the most relevant papers with "
                       "authors, year, venue, DOI, citation count and a short abstract.",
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


class AgentUnavailable(Exception):
    pass


class ChatState(TypedDict, total=False):
    contents: list  # the Gemini conversation, tool calls and results included
    user: object
    searches: int
    calls: list  # functionCall parts from the last model turn
    text: str
    truncated: bool


def _paper(p):
    return {
        "title": p.get("title"), "authors": p.get("authors"), "year": p.get("year"), "venue": p.get("venue"),
        "doi": p.get("doi"), "url": p.get("url"), "citations": p.get("citations"),
        "abstract": (p.get("abstract") or "")[:600],
    }


def search_papers(args, user):
    query = str(args.get("query") or "").strip()[:300]
    if not query:
        return {"error": "query is empty"}
    try:
        from_year = int(args["from_year"]) if args.get("from_year") else None
    except (TypeError, ValueError):
        from_year = None
    try:
        found = papers.search(query, from_year=from_year, user=user)
    except (papers.SearchLimit, papers.SearchUnavailable) as exc:
        return {"error": str(getattr(exc, "detail", exc))}
    return {"papers": [_paper(p) for p in found["results"][:TOP_PAPERS]]}


def agent_node(state):
    body = {
        "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": state["contents"],
        "generationConfig": {"maxOutputTokens": 4000},
    }
    if state.get("searches", 0) < MAX_SEARCHES:
        body["tools"] = [SEARCH_TOOL]
    try:
        data = gemini_generate(body, timeout=90)
        candidate = data["candidates"][0]
        parts = candidate["content"]["parts"]
    except AIUnavailable as exc:
        raise AgentUnavailable(str(exc)) from exc
    except (KeyError, IndexError, TypeError) as exc:
        raise AgentUnavailable("gemini: empty answer") from exc
    calls = [p["functionCall"] for p in parts if p.get("functionCall")]
    text = "".join(p.get("text", "") for p in parts if not p.get("thought") and not p.get("functionCall"))
    # The model turn goes back unchanged (Gemini needs its thought signatures on the next call).
    return {
        "contents": state["contents"] + [{"role": "model", "parts": parts}],
        "calls": calls,
        "text": text.strip(),
        "truncated": candidate.get("finishReason") == "MAX_TOKENS",
    }


def tools_node(state):
    results, searches = [], state.get("searches", 0)
    for call in state["calls"]:
        if call.get("name") == "search_papers" and searches < MAX_SEARCHES:
            searches += 1
            out = search_papers(call.get("args") or {}, state.get("user"))
        else:
            out = {"error": "No more searches for this question. Answer with what you have."}
        results.append({"functionResponse": {"name": call.get("name") or "search_papers", "response": out}})
    return {"contents": state["contents"] + [{"role": "user", "parts": results}], "searches": searches, "calls": []}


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


def answer(messages, user=None):
    """(text, truncated) for a chat history of {role, content}. Raises AgentUnavailable."""
    contents = [
        {"role": "model" if m["role"] == "assistant" else "user", "parts": [{"text": m["content"]}]}
        for m in messages
    ]
    try:
        state = GRAPH.invoke({"contents": contents, "user": user, "searches": 0}, {"recursion_limit": 10})
    except AgentUnavailable:
        raise
    except Exception as exc:  # recursion limit, unexpected answers: the Claude path takes over
        log.warning("chat agent failed: %s", exc)
        raise AgentUnavailable(str(exc)) from exc
    if not state.get("text"):
        raise AgentUnavailable("empty answer")
    return state["text"], bool(state.get("truncated"))
