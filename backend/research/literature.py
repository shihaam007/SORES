"""
AI literature search: a research title in, a short literature review with real references out.

POST   research/literature {"title"}  -> 201 the new run (it keeps going in the background)
GET    research/literature            -> my runs, newest first (without the papers)
GET    research/literature/<id>       -> one run; the page asks again until status is done / failed
DELETE research/literature/<id>

The 9 steps (`stage` says which one is running):
  1 title  2 keywords (AI)  3 search databases  4 collect 50-100  5 remove duplicates + rank
  6 choose 10-20  7 read abstracts  8 AI analysis  9 summary, citations and references

* AI: OpenAI first; when it fails (no key, no credit, down) Gemini does the same job.
* Databases: OpenAlex (the key the Search page already uses) and Gemini with Google Search for
  Google Scholar and similar sites. A paper Gemini names is only kept when OpenAlex knows its DOI,
  so nothing made up reaches the list. A database that fails is skipped and noted in `sources`.
* References are written here from the papers' metadata (APA 7 and IEEE), never by the AI; the AI only
  cites papers by their number [n], and numbers that do not exist are removed.
* Cost: the same plan feature as the AI assistant, LITERATURE_RUNS_PER_USER_DAY runs a day, and the
  OpenAlex searches count against the person's daily paper searches.
"""

import difflib
import io
import ipaddress
import json
import logging
import math
import re
import socket
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

from django.conf import settings
from django.db import close_old_connections, connection, transaction
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, serializers, status
from rest_framework.exceptions import APIException
from rest_framework.response import Response
from rest_framework.views import APIView

from billing import entitlements

from . import documents, papers
from .models import LiteratureReview

log = logging.getLogger(__name__)

SELECT_MAX = 20
SELECT_MIN = 10
ABSTRACT_CHARS = 1500
STALE = timedelta(minutes=15)  # a run still "running" after this was cut off (server restart)
LANGS = {"en": "English", "so": "Somali", "ar": "Arabic"}
UA = {"User-Agent": "SORES/1.0 (https://sores.so)"}


class AIUnavailable(Exception):
    pass


class RunLimit(APIException):
    status_code = 429
    default_code = "run_limit"
    default_detail = "You have used today's literature searches. Please try again tomorrow."


# ------------------------------------------------------------------ AI (OpenAI first, then Gemini)

def _post(url, body, headers, timeout=90):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"Content-Type": "application/json", **headers})
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return json.load(res)


def _openai(system, user, max_tokens):
    if not settings.OPENAI_API_KEY:
        raise AIUnavailable("openai: no key")
    body = {
        "model": settings.OPENAI_MODEL,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "response_format": {"type": "json_object"},
        "max_completion_tokens": max_tokens,
    }
    try:
        data = _post("https://api.openai.com/v1/chat/completions", body, {"Authorization": f"Bearer {settings.OPENAI_API_KEY}"})
        return data["choices"][0]["message"]["content"] or ""
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError, IndexError) as exc:
        raise AIUnavailable(f"openai: {getattr(exc, 'code', '') or exc}") from exc


def gemini_generate(body, timeout=150):
    """The raw generateContent answer. A busy model answers 500/503 for a moment: wait and retry once,
    then try the backup model. Raises AIUnavailable."""
    if not settings.GEMINI_API_KEY:
        raise AIUnavailable("gemini: no key")
    models = [settings.GEMINI_MODEL, settings.GEMINI_BACKUP_MODEL]
    attempts = [(m, wait) for m in dict.fromkeys(filter(None, models)) for wait in (0, 2)]
    exc = None
    for model, wait in attempts:
        if wait:
            time.sleep(wait)
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        try:
            return _post(url, body, {"x-goog-api-key": settings.GEMINI_API_KEY}, timeout=timeout)
        except urllib.error.HTTPError as err:
            exc = err
            if err.code not in (500, 502, 503, 504):
                break
        except (urllib.error.URLError, TimeoutError, ValueError) as err:
            exc = err
            break
    raise AIUnavailable(f"gemini: {getattr(exc, 'code', '') or exc}") from exc


def _gemini(system, user, max_tokens, search=False):
    body = {
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": [{"role": "user", "parts": [{"text": user}]}],
        "generationConfig": {"maxOutputTokens": max_tokens},
    }
    if search:
        body["tools"] = [{"google_search": {}}]
    else:
        body["generationConfig"]["responseMimeType"] = "application/json"
    data = gemini_generate(body)
    try:
        parts = data["candidates"][0]["content"]["parts"]
    except (KeyError, IndexError, TypeError) as exc:
        raise AIUnavailable("gemini: empty answer") from exc
    return "".join(p.get("text", "") for p in parts if not p.get("thought"))


def parse_json(text):
    """The first JSON object or array in `text` (models sometimes wrap it in ``` fences)."""
    text = (text or "").strip()
    try:
        return json.loads(text)
    except ValueError:
        pass
    for open_, close in (("{", "}"), ("[", "]")):
        start, end = text.find(open_), text.rfind(close)
        if start != -1 and end > start:
            try:
                return json.loads(text[start:end + 1])
            except ValueError:
                continue
    raise ValueError("no JSON in the answer")


def ask_json(system, user, max_tokens=2000):
    """(parsed JSON, provider). Raises AIUnavailable when neither OpenAI nor Gemini answers."""
    errors = []
    for name, call in (("openai", _openai), ("gemini", _gemini)):
        try:
            return parse_json(call(system, user, max_tokens)), name
        except (AIUnavailable, ValueError) as exc:
            log.info("literature AI %s failed: %s", name, exc)
            errors.append(str(exc))
    raise AIUnavailable("; ".join(errors))


# ------------------------------------------------------------------ step 2: keywords

KEYWORDS_PROMPT = (
    "You turn a research title (English, Somali or Arabic) into an academic database search. "
    "Answer with JSON only: {\"keywords\": [5-8 English key terms], \"synonyms\": [3-8 English synonyms or "
    "related terms], \"boolean_query\": \"an English Boolean query using AND / OR and parentheses, at most "
    "200 characters\", \"search_queries\": [2-3 short English search phrases]}."
)


def _strings(value, limit, size=80):
    return [str(v).strip()[:size] for v in (value if isinstance(value, list) else []) if str(v).strip()][:limit]


def keywords(title):
    data, provider = ask_json(KEYWORDS_PROMPT, title, 800)
    if not isinstance(data, dict):
        raise AIUnavailable("keywords: not an object")
    out = {
        "keywords": _strings(data.get("keywords"), 8),
        "synonyms": _strings(data.get("synonyms"), 8),
        "boolean_query": str(data.get("boolean_query") or "").strip()[:300],
        "search_queries": _strings(data.get("search_queries"), 3, 200),
    }
    if not out["keywords"]:
        out["keywords"] = documents.key_terms(title)[:8]
    if not out["boolean_query"]:
        out["boolean_query"] = " AND ".join(out["keywords"][:3])
    return out, provider


# ------------------------------------------------------------------ step 3-4: databases

def _work_out(w, source):
    """An OpenAlex work with every author (references need them all)."""
    p = papers.paper_out(w)
    p["authors"] = [a.get("author", {}).get("display_name", "") for a in w.get("authorships") or []]
    p["authors"] = [a for a in p["authors"] if a][:25]
    p["sources"] = [source]
    return p


def _openalex(params, user):
    papers._spend(user)
    data = papers._fetch({**params, "select": papers.FIELDS, "filter": "type:article|review|preprint|book-chapter", "api_key": papers._key()})
    return data.get("results") or []


def search_openalex(title, kw, user):
    """Semantic search on the title (up to 50) and the Boolean query (up to 50): 50-100 papers."""
    found, order = [], 0
    jobs = [{"search.semantic": title[:1400], "per-page": 50}]
    query = kw.get("boolean_query") or " ".join(kw.get("keywords", []))
    if query:
        jobs.append({"search": query, "per-page": 50})
    for params in jobs:
        try:
            for w in _openalex(params, user):
                p = _work_out(w, "openalex")
                p["order"] = order
                order += 1
                found.append(p)
        except (urllib.error.URLError, TimeoutError, ValueError) as exc:
            log.info("literature OpenAlex search failed: %s", exc)
    return found


CROSSREF = "https://api.crossref.org/works"
JATS = re.compile(r"<[^>]+>")


def _crossref_out(item, order):
    doi = (item.get("DOI") or "").lower()
    authors = [" ".join(x for x in (a.get("given"), a.get("family")) if x) or a.get("name", "") for a in item.get("author") or []]
    parts = ((item.get("issued") or {}).get("date-parts") or [[None]])[0]
    abstract = " ".join(JATS.sub(" ", item.get("abstract") or "").split())
    abstract = re.sub(r"^(abstract|summary)\s*", "", abstract, flags=re.I)
    return {
        "id": f"crossref:{doi}", "title": " ".join(((item.get("title") or [""])[0]).split()),
        "authors": [a for a in authors if a][:25], "year": parts[0] if parts else None,
        "venue": (item.get("container-title") or [""])[0], "doi": doi,
        "url": f"https://doi.org/{doi}" if doi else item.get("URL", ""), "pdf_url": "", "open_access": False,
        "abstract": abstract, "citations": item.get("is-referenced-by-count") or 0,
        "sources": ["crossref"], "order": order,
    }


def _crossref_fetch(params):
    req = urllib.request.Request(f"{CROSSREF}?{urllib.parse.urlencode(params)}", headers={"User-Agent": "SORES/1.0 (https://sores.so)"})
    with urllib.request.urlopen(req, timeout=25) as res:
        return (json.load(res).get("message") or {}).get("items") or []


def search_crossref(title, kw):
    """Crossref (free, no key): up to 40 journal articles for the title and key terms."""
    query = " ".join([title] + kw.get("keywords", [])[:5])[:500]
    params = {
        "query.bibliographic": query, "rows": 40, "filter": "type:journal-article,has-abstract:true",
        "select": "DOI,title,author,issued,container-title,abstract,is-referenced-by-count,URL",
    }
    try:
        items = _crossref_fetch(params)
    except (urllib.error.URLError, TimeoutError, ValueError) as exc:
        raise AIUnavailable(f"crossref: {getattr(exc, 'code', '') or exc}") from exc
    return [p for p in (_crossref_out(it, i) for i, it in enumerate(items)) if p["title"] and p["doi"]]


SCHOLAR_PROMPT = (
    "Use Google Search (Google Scholar, publisher sites, ResearchGate, university repositories) to find up to "
    "20 real peer-reviewed papers about the research title. Answer with only a JSON array: "
    "[{\"title\": \"...\", \"doi\": \"10.xxxx/...\"}]. Only papers you found in the search results, with their "
    "DOI. Never invent a paper or a DOI."
)

DOI = re.compile(r"10\.\d{4,9}/[^\s\"<>]+", re.I)


def search_scholar(title, kw):
    """Gemini + Google Search; each DOI it names is checked in OpenAlex (free) and filled from there."""
    text = _gemini(SCHOLAR_PROMPT, f"{title}\nKeywords: {', '.join(kw.get('keywords', []))}", 3000, search=True)
    try:
        items = parse_json(text)
    except ValueError:
        items = []
    dois = []
    for it in items if isinstance(items, list) else []:
        m = DOI.search(str((it or {}).get("doi") or "")) if isinstance(it, dict) else None
        if m and m.group(0).rstrip(".,;)").lower() not in dois:
            dois.append(m.group(0).rstrip(".,;)").lower())

    def check(doi):
        try:
            return _work_out(papers._work(f"doi:{doi}"), "google_scholar")
        except (urllib.error.URLError, TimeoutError, ValueError):
            return None  # not a real DOI (or OpenAlex does not know it): dropped

    with ThreadPoolExecutor(max_workers=6) as pool:
        return [p for p in pool.map(check, dois[:20]) if p]


# ------------------------------------------------------------------ step 5-6: duplicates, ranking, choice

_norm = lambda s: re.sub(r"[\W_]+", " ", (s or "").lower()).strip()  # noqa: E731


def dedupe(found):
    """One entry per paper: same DOI, or (when one has no DOI) titles that are nearly the same.
    Two different DOIs are two papers, however alike the titles ("Part 1" / "Part 2"). Sources are merged."""
    out = []
    for p in found:
        doi = (p.get("doi") or "").lower()
        title = _norm(p.get("title"))
        twin = None
        for q in out:
            other = (q.get("doi") or "").lower()
            if (doi and doi == other) or (
                not (doi and other) and len(title) > 15 and difflib.SequenceMatcher(None, title, _norm(q.get("title"))).ratio() >= 0.95
            ):
                twin = q
                break
        if twin is None:
            out.append(dict(p))
            continue
        twin["sources"] = sorted(set(twin["sources"]) | set(p["sources"]))
        if not twin.get("abstract") and p.get("abstract"):
            twin["abstract"] = p["abstract"]
        twin["order"] = min(twin.get("order", 999), p.get("order", 999))
    return out


def rank(found, kw):
    """Relevance (key terms in title/abstract, search order, found by both), citations and recency."""
    terms = {t for k in kw.get("keywords", []) + kw.get("synonyms", []) for t in _norm(k).split() if len(t) > 3}
    year_now = timezone.now().year
    top_cites = max([p.get("citations") or 0 for p in found] + [1])
    for p in found:
        words = set(_norm(f"{p.get('title')} {p.get('abstract')}").split())
        overlap = len(terms & words) / len(terms) if terms else 0
        order = 1 - min(p.get("order", 100), 100) / 100
        relevance = 0.6 * overlap + 0.3 * order + (0.1 if len(p["sources"]) > 1 else 0)
        cites = math.log1p(p.get("citations") or 0) / math.log1p(top_cites)
        age = year_now - (p.get("year") or year_now - 30)
        recency = max(0.0, 1 - age / 20)
        p["score"] = round(0.6 * relevance + 0.25 * cites + 0.15 * recency, 4)
    return sorted(found, key=lambda p: p["score"], reverse=True)


def choose(ranked):
    """The best 10-20: papers with an abstract first (the analysis reads them), others fill up to 10."""
    with_abstract = [p for p in ranked if p.get("abstract")][:SELECT_MAX]
    if len(with_abstract) < SELECT_MIN:
        rest = [p for p in ranked if not p.get("abstract")]
        with_abstract += rest[:SELECT_MIN - len(with_abstract)]
    return sorted(with_abstract, key=lambda p: p["score"], reverse=True)


# ------------------------------------------------------------------ step 7: read (abstract, else open-access PDF)

PDF_MAX = 4  # PDFs read per run
PDF_BYTES = 8 * 1024 * 1024
PDF_PAGES = 3


def public_https(url):
    """Only https links whose host resolves to public addresses (never the server's own network)."""
    try:
        parts = urllib.parse.urlsplit(url)
        if parts.scheme != "https" or not parts.hostname:
            return False
        addrs = {info[4][0] for info in socket.getaddrinfo(parts.hostname, parts.port or 443, proto=socket.IPPROTO_TCP)}
        return bool(addrs) and all(ipaddress.ip_address(a.split("%")[0]).is_global for a in addrs)
    except (ValueError, OSError):
        return False


class _SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not public_https(newurl):
            raise urllib.error.URLError("redirect to a non-public address")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def pdf_text(url):
    """The first pages of an open-access PDF as text ('' when it cannot be read)."""
    if not public_https(url):
        return ""
    try:
        opener = urllib.request.build_opener(_SafeRedirect)
        with opener.open(urllib.request.Request(url, headers=UA), timeout=15) as res:
            data = res.read(PDF_BYTES + 1)
        if len(data) > PDF_BYTES or not data.startswith(b"%PDF"):
            return ""
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            return ""
        text = " ".join((reader.pages[i].extract_text() or "") for i in range(min(PDF_PAGES, len(reader.pages))))
        return re.sub(r"\s+", " ", re.sub(r"(\w)-\n(\w)", r"\1\2", text)).strip()
    except Exception as exc:  # noqa: BLE001 - a broken PDF only means the paper keeps its title
        log.info("literature PDF %s not read: %s", url, exc)
        return ""


def read_papers(chosen):
    """Each chosen paper gets `read_from`: its abstract, else the start of its open-access PDF, else only the title."""
    todo = [p for p in chosen if not p.get("abstract") and p.get("pdf_url")][:PDF_MAX]
    with ThreadPoolExecutor(max_workers=PDF_MAX) as pool:
        texts = dict(zip((id(p) for p in todo), pool.map(lambda p: pdf_text(p["pdf_url"]), todo)))
    for p in chosen:
        if p.get("abstract"):
            p["read_from"] = "abstract"
        elif texts.get(id(p)):
            p["abstract"], p["read_from"] = texts[id(p)][:ABSTRACT_CHARS], "pdf"
        else:
            p["read_from"] = "title"
    return chosen


# ------------------------------------------------------------------ step 8: analysis

ANALYSIS_PROMPT = (
    "You are an academic research assistant writing a short literature review in {lang}. You get a research "
    "title and numbered papers (title, year, abstract). Use only these papers; cite them in the text as [n] "
    "with their number, several as [1][4]. Never invent papers, numbers, statistics or findings. "
    "Answer with JSON only: {{\"overview\": \"...\", \"findings\": \"...\", \"methods\": \"...\", \"gaps\": \"...\", "
    "\"directions\": \"...\", \"papers\": [{{\"n\": 1, \"finding\": \"one sentence\", \"method\": \"a few words\", "
    "\"gap\": \"one sentence or empty\"}}]}}. \"papers\" has one entry for EVERY paper, from 1 to the last. Each "
    "section is 1-3 short paragraphs or a short '- ' list (plain text, no headings). Write every section and every "
    "paper note in {lang} only, in its usual script{script}; keep technical terms in English in brackets when needed."
)

SECTIONS = ("overview", "findings", "methods", "gaps", "directions")


def analyse(title, chosen, locale):
    lang = LANGS.get(locale, "English")
    listing = "\n\n".join(
        f"[{i}] {p['title']} ({p.get('year') or 'n.d.'})\n{(p.get('abstract') or 'No abstract available.')[:ABSTRACT_CHARS]}"
        for i, p in enumerate(chosen, start=1)
    )
    script = " (Latin letters, never Arabic script)" if locale == "so" else ""
    data, provider = ask_json(ANALYSIS_PROMPT.format(lang=lang, script=script), f"Research title: {title}\n\nPapers:\n\n{listing}", 6000)
    if not isinstance(data, dict):
        raise AIUnavailable("analysis: not an object")
    n = len(chosen)
    valid = lambda text: re.sub(r"\[(\d+)\]", lambda m: m.group(0) if 1 <= int(m.group(1)) <= n else "", str(text or ""))  # noqa: E731
    analysis = {k: valid(data.get(k)).strip()[:6000] for k in SECTIONS}
    notes = {}
    for item in data.get("papers") or []:
        if isinstance(item, dict) and str(item.get("n", "")).isdigit() and 1 <= int(item["n"]) <= n:
            notes[int(item["n"])] = {k: str(item.get(k) or "").strip()[:400] for k in ("finding", "method", "gap")}
    return analysis, notes, provider


# ------------------------------------------------------------------ step 9: references (from metadata)

def _split(name):
    parts = name.replace(",", " ").split()
    return (parts[-1], parts[:-1]) if parts else ("", [])


def _initials(given):
    return " ".join(f"{g[0]}." for g in given if g and g[0].isalpha())


def apa(p):
    names = []
    for a in p.get("authors") or []:
        last, given = _split(a)
        names.append(f"{last}, {_initials(given)}".strip().rstrip(","))
    if len(names) > 20:  # APA 7: the first 19, an ellipsis, then the last author
        who = ", ".join(names[:19]) + ", . . . " + names[-1]
    elif len(names) > 1:
        who = ", ".join(names[:-1]) + ", & " + names[-1]
    else:
        who = names[0] if names else ""
    year = p.get("year") or "n.d."
    title = (p.get("title") or "").rstrip(".")
    venue = f" {p['venue']}." if p.get("venue") else ""
    link = f" https://doi.org/{p['doi']}" if p.get("doi") else (f" {p['url']}" if p.get("url") else "")
    return f"{who} ({year}). {title}.{venue}{link}".strip()


def ieee(p, n):
    names = []
    for a in p.get("authors") or []:
        last, given = _split(a)
        names.append(f"{_initials(given)} {last}".strip())
    if len(names) > 6:
        who = f"{names[0]} et al."
    elif len(names) == 2:
        who = f"{names[0]} and {names[1]}"
    elif len(names) > 1:
        who = ", ".join(names[:-1]) + ", and " + names[-1]
    else:
        who = names[0] if names else ""
    title = (p.get("title") or "").rstrip(".")
    venue = f" {p['venue']}," if p.get("venue") else ""
    year = p.get("year") or "n.d."
    doi = f", doi: {p['doi']}" if p.get("doi") else ""
    return f"[{n}] {who}, \"{title},\"{venue} {year}{doi}.".replace(" ,", ",").strip()


# ------------------------------------------------------------------ the run

def run_pipeline(run_id):
    """Run the 9 steps (research/literature_graph.py) for one LiteratureReview, in its own thread."""
    from . import literature_graph

    close_old_connections()
    try:
        literature_graph.run(LiteratureReview.objects.select_related("owner").get(pk=run_id))
    except Exception as exc:  # noqa: BLE001 - a run must never stay "running" forever
        log.exception("literature run %s crashed", run_id)
        LiteratureReview.objects.filter(pk=run_id).update(status="failed", error=f"unexpected: {type(exc).__name__}"[:300], updated_at=timezone.now())
    finally:
        if not settings.LITERATURE_RUN_INLINE:
            connection.close()


# ------------------------------------------------------------------ API

class StartSerializer(serializers.Serializer):
    title = serializers.CharField(min_length=5, max_length=400, trim_whitespace=True)


def _out(run, full=True):
    data = {
        "id": str(run.id),
        "title": run.title,
        "status": run.status,
        "stage": run.stage,
        "collected": run.collected,
        "unique": run.unique,
        "chosen": len(run.papers or []),
        "error": run.error,
        "created_at": run.created_at,
    }
    if full:
        data.update(keywords=run.keywords, sources=run.sources, papers=run.papers, analysis=run.analysis, provider=run.provider, locale=run.locale)
    return data


def _expire(qs):
    """Runs cut off by a restart are shown as failed instead of running forever."""
    qs.filter(status="running", updated_at__lt=timezone.now() - STALE).update(status="failed", error="interrupted")


class LiteratureRunsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses={200: dict})
    def get(self, request):
        mine = LiteratureReview.objects.filter(owner=request.user)
        _expire(mine)
        return Response({"results": [_out(r, full=False) for r in mine[:50]]})

    @extend_schema(request=StartSerializer, responses={201: dict})
    def post(self, request):
        ent = entitlements.for_user(request.user)
        if not ent.has("ai_assistant"):
            return Response({"code": "plan_feature", "detail": f"AI literature search is not included in your {ent.plan_name} plan. "
                             "Upgrade to Pro to use it."}, status=status.HTTP_403_FORBIDDEN)
        s = StartSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        today = timezone.now().replace(hour=0, minute=0, second=0, microsecond=0)
        if LiteratureReview.objects.filter(owner=request.user, created_at__gte=today).count() >= settings.LITERATURE_RUNS_PER_USER_DAY:
            raise RunLimit()
        locale = getattr(request.user, "locale", "en") or "en"
        run = LiteratureReview.objects.create(owner=request.user, title=s.validated_data["title"], locale=locale if locale in LANGS else "en")
        if settings.LITERATURE_RUN_INLINE:
            run_pipeline(run.id)
            run.refresh_from_db()
        else:
            # After the row is committed, so the thread can read it.
            transaction.on_commit(lambda: threading.Thread(target=run_pipeline, args=(run.id,), daemon=True).start())
        return Response(_out(run), status=status.HTTP_201_CREATED)


class LiteratureRunView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def _get(self, request, pk):
        mine = LiteratureReview.objects.filter(owner=request.user, pk=pk)
        _expire(mine)
        return mine.first()

    @extend_schema(responses={200: dict})
    def get(self, request, pk):
        run = self._get(request, pk)
        if run is None:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(_out(run))

    def delete(self, request, pk):
        run = self._get(request, pk)
        if run is None:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        run.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
