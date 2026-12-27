"""
The free academic registries the research agent may use (research.md R5, spec FR-015-FR-017).

Every function returns *candidates* built only from what the registry answered:
    {source, source_id, doi, title, authors, year, venue, abstract, url, pdf_url, is_open_access,
     citations, sources, order}
Nothing here calls an AI, so whatever reaches SourcePaper was confirmed by a registry.

* OpenAlex and Crossref reuse research/literature.py (same key, same daily site limit; the student's
  own paper-search quota is not spent).
* Semantic Scholar: Graph API, optional SEMANTIC_SCHOLAR_API_KEY; at most one request per second
  from this server, one retry after a 429.
* resolve_doi: OpenAlex, then Semantic Scholar, then Crossref. Unknown everywhere -> None.
* fulltext: only open-access PDF links the registry reported, through literature.pdf_text (public
  HTTPS only, size and page limits).
"""

import json
import logging
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

from django.conf import settings

from research import literature, papers

log = logging.getLogger(__name__)

S2_SEARCH = "https://api.semanticscholar.org/graph/v1/paper/search"
S2_PAPER = "https://api.semanticscholar.org/graph/v1/paper/"
S2_FIELDS = "paperId,title,authors,year,venue,abstract,externalIds,openAccessPdf,url,citationCount,isOpenAccess"
CROSSREF_WORK = "https://api.crossref.org/works/"
DOI_RE = re.compile(r"10\.\d{4,9}/[^\s\"<>]+", re.I)
NET_ERRORS = (urllib.error.URLError, TimeoutError, ValueError, OSError)

_s2_lock = threading.Lock()
_s2_last = [0.0]


def normalize_doi(value):
    """'https://doi.org/10.1/ABC.' -> '10.1/abc'; '' when there is no DOI."""
    m = DOI_RE.search(str(value or ""))
    return m.group(0).rstrip(".,;:)]").lower() if m else ""


def _candidate(source, source_id, **fields):
    doi = normalize_doi(fields.pop("doi", ""))
    out = {
        "source": source, "source_id": str(source_id or doi)[:64], "doi": doi,
        "title": " ".join(str(fields.get("title") or "").split())[:1000],
        "authors": [str(a)[:120] for a in (fields.get("authors") or []) if a][:25],
        "year": fields.get("year") if isinstance(fields.get("year"), int) else None,
        "venue": str(fields.get("venue") or "")[:300],
        "abstract": str(fields.get("abstract") or "")[:6000],
        "url": str(fields.get("url") or (f"https://doi.org/{doi}" if doi else ""))[:500],
        "pdf_url": str(fields.get("pdf_url") or "")[:500],
        "is_open_access": bool(fields.get("is_open_access")),
        "citations": int(fields.get("citations") or 0),
        "sources": [source],
        "order": int(fields.get("order") or 0),
    }
    if not out["is_open_access"]:
        out["pdf_url"] = ""  # never fetch a paywalled copy
    return out


# ------------------------------------------------------------------ OpenAlex
def from_openalex(w, order=0):
    p = literature._work_out(w, "openalex")
    return _candidate("openalex", p.get("id"), doi=p.get("doi"), title=p.get("title"), authors=p.get("authors"),
                      year=p.get("year"), venue=p.get("venue"), abstract=p.get("abstract"), url=p.get("url"),
                      pdf_url=p.get("pdf_url"), is_open_access=p.get("open_access"), citations=p.get("citations"),
                      order=order)


def search_openalex(query, per_page=25):
    try:
        works = literature._openalex({"search": query[:300], "per-page": per_page}, None)
    except NET_ERRORS as exc:
        log.info("thesis OpenAlex search failed: %s", exc)
        return []
    except Exception as exc:  # noqa: BLE001 - not configured / site limit: the other registries still run
        log.info("thesis OpenAlex unavailable: %s", exc)
        return []
    return [from_openalex(w, i) for i, w in enumerate(works)]


# ------------------------------------------------------------------ Crossref
def from_crossref(item, order=0):
    p = literature._crossref_out(item, order)
    return _candidate("crossref", p["doi"], doi=p["doi"], title=p["title"], authors=p["authors"], year=p["year"],
                      venue=p["venue"], abstract=p["abstract"], url=p["url"], citations=p["citations"], order=order)


def search_crossref(query, rows=20):
    params = {
        "query.bibliographic": query[:400], "rows": rows, "filter": "type:journal-article",
        "select": "DOI,title,author,issued,container-title,abstract,is-referenced-by-count,URL",
    }
    try:
        items = literature._crossref_fetch(params)
    except NET_ERRORS as exc:
        log.info("thesis Crossref search failed: %s", exc)
        return []
    return [c for c in (from_crossref(it, i) for i, it in enumerate(items)) if c["title"] and c["doi"]]


# ------------------------------------------------------------------ Semantic Scholar
def _s2_get(url):
    headers = dict(literature.UA)
    key = getattr(settings, "SEMANTIC_SCHOLAR_API_KEY", "")
    if key:
        headers["x-api-key"] = key
    for attempt in (0, 1):
        with _s2_lock:  # at most one request per second from this server
            wait = 1.0 - (time.monotonic() - _s2_last[0])
            if wait > 0:
                time.sleep(wait)
            _s2_last[0] = time.monotonic()
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=20) as res:
                return json.load(res)
        except urllib.error.HTTPError as exc:
            if exc.code == 429 and attempt == 0:
                time.sleep(2)
                continue
            raise
    return None


def from_s2(item, order=0):
    ext = item.get("externalIds") or {}
    pdf = (item.get("openAccessPdf") or {}).get("url") or ""
    return _candidate("semantic_scholar", item.get("paperId"), doi=ext.get("DOI") or "", title=item.get("title"),
                      authors=[a.get("name", "") for a in item.get("authors") or []], year=item.get("year"),
                      venue=item.get("venue"), abstract=item.get("abstract"), url=item.get("url"), pdf_url=pdf,
                      is_open_access=bool(pdf),
                      citations=item.get("citationCount"), order=order)


def search_semantic_scholar(query, limit=20):
    url = f"{S2_SEARCH}?{urllib.parse.urlencode({'query': query[:300], 'limit': limit, 'fields': S2_FIELDS})}"
    try:
        data = _s2_get(url) or {}
    except NET_ERRORS as exc:
        log.info("thesis Semantic Scholar search failed: %s", exc)
        return []
    return [c for c in (from_s2(it, i) for i, it in enumerate(data.get("data") or [])) if c["title"] and c["source_id"]]


# ------------------------------------------------------------------ DOI and full text
def resolve_doi(value):
    """A candidate for this DOI from the first registry that knows it, else None (never guessed)."""
    doi = normalize_doi(value)
    if not doi:
        return None
    try:
        return from_openalex(papers._work(f"doi:{doi}"))
    except Exception as exc:  # noqa: BLE001 - unknown, not configured or down: try the next registry
        log.info("thesis DOI %s not in OpenAlex: %s", doi, exc)
    try:
        item = _s2_get(f"{S2_PAPER}DOI:{urllib.parse.quote(doi, safe='/')}?fields={S2_FIELDS}")
        if item and item.get("title"):
            c = from_s2(item)
            c["doi"] = c["doi"] or doi
            return c
    except NET_ERRORS as exc:
        log.info("thesis DOI %s not in Semantic Scholar: %s", doi, exc)
    try:
        req = urllib.request.Request(CROSSREF_WORK + urllib.parse.quote(doi, safe="/"), headers=literature.UA)
        with urllib.request.urlopen(req, timeout=20) as res:
            item = json.load(res).get("message") or {}
        if item.get("title"):
            return from_crossref(item)
    except NET_ERRORS as exc:
        log.info("thesis DOI %s not in Crossref: %s", doi, exc)
    return None


def fulltext(candidate, limit=20000):
    """The opening of an open-access PDF the registry reported; '' otherwise."""
    if not candidate.get("is_open_access") or not candidate.get("pdf_url"):
        return ""
    return literature.pdf_text(candidate["pdf_url"])[:limit]
