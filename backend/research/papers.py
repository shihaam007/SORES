"""
Paper search (the Search page): real papers from OpenAlex (https://openalex.org).

GET research/papers/search?q=<words>&page=<n>&from_year=&to_year=&open_access=1&mode=semantic|keyword
    -> {"count", "page", "per_page", "mode", "results": [{id, title, authors, year, venue, doi, url, pdf_url,
        open_access, abstract, citations}]}

The OpenAlex key (OPENALEX_API_KEY in backend/.env) stays on the server: the browser only talks to this
API. Each search costs credit ($0.001; $1 a day is free, then the prepaid balance is used), so:
  * the same search is answered from the cache for a while, and one semantic request brings all its results;
  * each person has a daily number of new searches (PAPER_SEARCHES_PER_USER_DAY), and the whole site has a
    daily spending limit (OPENALEX_DAILY_LIMIT_USD). Cached answers do not count.

POST research/papers/search takes the same fields as JSON (long text: a file's passage, a paper's abstract).
POST research/papers/from-file (multipart "file") -> {"name", "title", "query", "paper"}: what to search for
(research/documents.py). The file is read in memory and not kept.

GET research/papers/saved -> {"results": [paper + all_authors, saved_at]}: my saved papers, newest first.
POST research/papers/saved {"id": "W123"} saves one; DELETE research/papers/saved/W123 removes it. The browser
sends only the id: the row is read from OpenAlex here (free), so nobody can store made-up data or links.
"""

import hashlib
import json
import logging
import re
import urllib.error
import urllib.parse
import urllib.request

from django.conf import settings
from django.core.cache import cache
from django.utils import timezone
from rest_framework import permissions, serializers
from rest_framework.exceptions import APIException
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from core.analytics import record

from . import documents
from .models import SavedPaper

log = logging.getLogger(__name__)

BASE = "https://api.openalex.org/works"
PER_PAGE = 25
SEMANTIC_MAX = 50  # OpenAlex semantic search returns at most this many
CACHE_SECONDS = 60 * 60 * 6
COST_USD = 0.001  # one search, semantic or keyword
MAX_SAVED = 500  # per person
LONG = 300  # longer than this is a passage, not a question
FIELDS = ",".join([
    "id", "doi", "display_name", "publication_year", "authorships", "primary_location",
    "best_oa_location", "open_access", "cited_by_count", "abstract_inverted_index",
])


class SearchUnavailable(APIException):
    status_code = 503
    default_detail = "Paper search is not available right now. Please try again in a moment."
    default_code = "search_unavailable"


class SearchLimit(APIException):
    status_code = 429
    default_detail = "You have used today's paper searches. They start again tomorrow."
    default_code = "daily_limit"


class SearchQuery(serializers.Serializer):
    q = serializers.CharField(min_length=2, max_length=1500, trim_whitespace=True)
    page = serializers.IntegerField(min_value=1, max_value=40, default=1)
    from_year = serializers.IntegerField(min_value=1900, max_value=2100, required=False)
    to_year = serializers.IntegerField(min_value=1900, max_value=2100, required=False)
    open_access = serializers.BooleanField(required=False, default=False)
    mode = serializers.ChoiceField(choices=["semantic", "keyword"], default="semantic")


def abstract_text(inverted):
    """OpenAlex keeps abstracts as {word: [positions]}; put the words back in order."""
    if not inverted:
        return ""
    words = {}
    for word, positions in inverted.items():
        for pos in positions:
            words[pos] = word
    return " ".join(words[i] for i in sorted(words))


def paper_out(w):
    authors = [a.get("author", {}).get("display_name", "") for a in w.get("authorships") or []]
    authors = [a for a in authors if a]
    loc = w.get("primary_location") or {}
    oa = w.get("best_oa_location") or {}
    doi = (w.get("doi") or "").replace("https://doi.org/", "")
    return {
        "id": (w.get("id") or "").rsplit("/", 1)[-1],
        "title": w.get("display_name") or "",
        "authors": authors[:3] + (["et al."] if len(authors) > 3 else []),
        "year": w.get("publication_year"),
        "venue": ((loc.get("source") or {}).get("display_name")) or "",
        "doi": doi,
        "url": f"https://doi.org/{doi}" if doi else (loc.get("landing_page_url") or w.get("id") or ""),
        "pdf_url": oa.get("pdf_url") or "",
        "open_access": bool((w.get("open_access") or {}).get("is_oa")),
        "abstract": abstract_text(w.get("abstract_inverted_index")),
        "citations": w.get("cited_by_count") or 0,
    }


def _fetch(params):
    req = urllib.request.Request(f"{BASE}?{urllib.parse.urlencode(params)}", headers={"User-Agent": "SORES/1.0"})
    with urllib.request.urlopen(req, timeout=20) as res:
        return json.load(res)


def _count(name, limit, error):
    """One more use of `name` today; raises `error` over the limit."""
    key = f"openalex-use:{timezone.localdate()}:{name}"
    cache.add(key, 0, 60 * 60 * 25)
    try:
        used = cache.incr(key)
    except ValueError:  # no cache (tests)
        return
    if used > limit:
        raise error


def _spend(user):
    if user is not None:
        _count(f"user:{user.pk}", settings.PAPER_SEARCHES_PER_USER_DAY, SearchLimit())
    site_limit = round(settings.OPENALEX_DAILY_LIMIT_USD / COST_USD)
    try:
        _count("site", site_limit, SearchUnavailable())
    except SearchUnavailable:
        log.error("OpenAlex daily spending limit reached ($%s)", settings.OPENALEX_DAILY_LIMIT_USD)
        raise


def _key():
    key = getattr(settings, "OPENALEX_API_KEY", "")
    if not key:
        raise SearchUnavailable("Paper search is not set up yet (OPENALEX_API_KEY is missing).", "not_configured")
    return key


def _cached_fetch(params, user):
    digest = hashlib.sha256(json.dumps(params, sort_keys=True).encode()).hexdigest()
    hit = cache.get(f"openalex:{digest}")
    if hit is not None:
        return hit
    _spend(user)
    data = _fetch({**params, "api_key": _key()})
    out = {"count": (data.get("meta") or {}).get("count") or 0, "results": [paper_out(w) for w in data.get("results") or []]}
    cache.set(f"openalex:{digest}", out, CACHE_SECONDS)
    return out


def search(q, page=1, from_year=None, to_year=None, open_access=False, mode="semantic", user=None):
    """
    Semantic search first (search.semantic: finds papers by meaning, at most 50); when OpenAlex rations it
    (busy) or it fails, the same question goes to keyword search. Further pages keep the mode the first
    page used.
    """
    _key()
    filters = ["type:article|review|preprint|book-chapter"]
    if from_year or to_year:
        filters.append(f"publication_year:{from_year or 1900}-{to_year or 2100}")
    if open_access:
        filters.append("is_oa:true")
    base = {"select": FIELDS, "filter": ",".join(filters)}
    start = (page - 1) * PER_PAGE
    if mode == "semantic" and start >= SEMANTIC_MAX:
        return {"count": SEMANTIC_MAX, "page": page, "per_page": PER_PAGE, "mode": mode, "results": []}

    found = None
    if mode == "semantic":
        try:
            # All of them in one request: the next page then costs nothing.
            found = _cached_fetch({"search.semantic": q, "per-page": SEMANTIC_MAX, "page": 1, **base}, user)
            found = {"count": len(found["results"]), "results": found["results"][start:start + PER_PAGE]}
        except (urllib.error.URLError, TimeoutError, ValueError) as exc:
            log.info("OpenAlex semantic search unavailable (%s); using keyword search", exc)
            mode = "keyword"
    if found is None:
        # Every word must match in a keyword search, so a long passage is cut down to its main terms.
        words = " OR ".join(documents.key_terms(q)) or q[:LONG] if len(q) > LONG else q
        try:
            found = _cached_fetch({"search": words, "per-page": PER_PAGE, "page": page, **base}, user)
        except urllib.error.HTTPError as exc:
            log.warning("OpenAlex answered %s", exc.code)
            raise SearchUnavailable() from exc
        except (urllib.error.URLError, TimeoutError, ValueError) as exc:
            log.warning("OpenAlex unreachable: %s", exc)
            raise SearchUnavailable() from exc
    return {"count": found["count"], "page": page, "per_page": PER_PAGE, "mode": mode, "results": found["results"]}


def _work(ref):
    """One work by its OpenAlex id or "doi:..."; this lookup is free."""
    url = f"{BASE}/{urllib.parse.quote(ref, safe='/:')}?{urllib.parse.urlencode({'select': FIELDS, 'api_key': _key()})}"
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "SORES/1.0"}), timeout=8) as res:
        return json.load(res)


def paper_by_doi(doi, opening):
    """The uploaded paper itself, when OpenAlex knows its DOI. The DOI on a first page
    may belong to a cited work, so the title must also be in the document."""
    try:
        paper = paper_out(_work(f"doi:{doi}"))
    except (urllib.error.URLError, TimeoutError, ValueError):
        return None
    squeeze = lambda text: re.sub(r"[\W_]+", "", text.lower())  # noqa: E731
    title = squeeze(paper["title"])
    return paper if len(title) > 10 and title in squeeze(opening) else None


class PaperSearchView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [JSONParser]

    def get(self, request):
        return self._search(request, request.query_params)

    def post(self, request):
        return self._search(request, request.data)

    def _search(self, request, data):
        body = SearchQuery(data=data)
        body.is_valid(raise_exception=True)
        record(request.user, "search")  # Website analytics: this account searched papers today
        return Response(search(**body.validated_data, user=request.user))


class PaperFileView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "paper_file"

    def post(self, request):
        f = request.FILES.get("file")
        if f is None:
            documents.fail("Choose a file to upload.")
        doc = documents.read_document(f)
        paper = paper_by_doi(doc["doi"], doc["opening"]) if doc["doi"] else None
        query = doc["query"]
        if paper and paper["abstract"]:
            query = documents.build_query(paper["title"], paper["abstract"])
        return Response({"name": doc["name"], "title": paper["title"] if paper else doc["title"], "query": query, "paper": paper})


def saved_out(row):
    return {**row.data, "id": row.openalex_id, "saved_at": row.created_at}


class SavedPapersView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response({"results": [saved_out(row) for row in SavedPaper.objects.filter(user=request.user)]})

    def post(self, request):
        ref = request.data.get("id")
        if not isinstance(ref, str) or not re.fullmatch(r"W[0-9]{1,15}", ref):
            raise serializers.ValidationError({"id": "This is not a paper from the search."})
        mine = SavedPaper.objects.filter(user=request.user)
        row = mine.filter(openalex_id=ref).first()
        if row:
            return Response(saved_out(row))
        if mine.count() >= MAX_SAVED:
            raise serializers.ValidationError({"id": f"You can save up to {MAX_SAVED} papers. Remove some first."})
        try:
            work = _work(ref)
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                raise serializers.ValidationError({"id": "This paper was not found."}) from exc
            raise SearchUnavailable() from exc
        except (urllib.error.URLError, TimeoutError, ValueError) as exc:
            raise SearchUnavailable() from exc
        names = [(a.get("author") or {}).get("display_name") for a in work.get("authorships") or []]
        data = {**paper_out(work), "all_authors": [n for n in names if n][:100]}
        row, created = SavedPaper.objects.get_or_create(user=request.user, openalex_id=ref, defaults={"data": data})
        return Response(saved_out(row), status=201 if created else 200)


class SavedPaperView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def delete(self, request, ref):
        SavedPaper.objects.filter(user=request.user, openalex_id=ref).delete()
        return Response(status=204)
