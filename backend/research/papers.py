"""
Paper search (the Search page): real papers from OpenAlex (https://openalex.org).

GET research/papers/search?q=<words>&page=<n>&from_year=&to_year=&open_access=1&mode=semantic|keyword
    -> {"count", "page", "per_page", "mode", "results": [{id, title, authors, year, venue, doi, url, pdf_url,
        open_access, abstract, citations}]}

The OpenAlex key (OPENALEX_API_KEY in backend/.env) stays on the server: the browser only talks to this
API. Each OpenAlex request costs a little credit, so the same search is answered from the cache for a while.
"""

import json
import logging
import urllib.error
import urllib.parse
import urllib.request

from django.conf import settings
from django.core.cache import cache
from rest_framework import permissions, serializers
from rest_framework.exceptions import APIException
from rest_framework.response import Response
from rest_framework.views import APIView

log = logging.getLogger(__name__)

BASE = "https://api.openalex.org/works"
PER_PAGE = 25
SEMANTIC_MAX = 50  # OpenAlex semantic search returns at most this many
CACHE_SECONDS = 60 * 30
FIELDS = ",".join([
    "id", "doi", "display_name", "publication_year", "authorships", "primary_location",
    "best_oa_location", "open_access", "cited_by_count", "abstract_inverted_index",
])


class SearchUnavailable(APIException):
    status_code = 503
    default_detail = "Paper search is not available right now. Please try again in a moment."
    default_code = "search_unavailable"


class SearchQuery(serializers.Serializer):
    q = serializers.CharField(min_length=2, max_length=300, trim_whitespace=True)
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


def search(q, page=1, from_year=None, to_year=None, open_access=False, mode="semantic"):
    """
    Semantic search first (search.semantic: finds papers by meaning, at most 50); when OpenAlex rations it
    (busy) or it fails, the same question goes to keyword search. Further pages keep the mode the first
    page used.
    """
    key = getattr(settings, "OPENALEX_API_KEY", "")
    if not key:
        raise SearchUnavailable("Paper search is not set up yet (OPENALEX_API_KEY is missing).", "not_configured")
    filters = ["type:article|review|preprint|book-chapter"]
    if from_year or to_year:
        filters.append(f"publication_year:{from_year or 1900}-{to_year or 2100}")
    if open_access:
        filters.append("is_oa:true")
    base = {"page": page, "per-page": PER_PAGE, "select": FIELDS, "filter": ",".join(filters)}
    if mode == "semantic" and page * PER_PAGE > SEMANTIC_MAX:
        return {"count": SEMANTIC_MAX, "page": page, "per_page": PER_PAGE, "mode": mode, "results": []}

    cache_key = "openalex:" + json.dumps({"q": q, "mode": mode, **base}, sort_keys=True)
    hit = cache.get(cache_key)
    if hit is not None:
        return hit
    data = None
    if mode == "semantic":
        try:
            data = _fetch({"search.semantic": q, **base, "api_key": key})
        except (urllib.error.URLError, TimeoutError, ValueError) as exc:
            log.info("OpenAlex semantic search unavailable (%s); using keyword search", exc)
            mode = "keyword"
    if data is None:
        try:
            data = _fetch({"search": q, **base, "api_key": key})
        except urllib.error.HTTPError as exc:
            log.warning("OpenAlex answered %s", exc.code)
            raise SearchUnavailable() from exc
        except (urllib.error.URLError, TimeoutError, ValueError) as exc:
            log.warning("OpenAlex unreachable: %s", exc)
            raise SearchUnavailable() from exc
    out = {
        "count": (data.get("meta") or {}).get("count") or 0,
        "page": page,
        "per_page": PER_PAGE,
        "mode": mode,
        "results": [paper_out(w) for w in data.get("results") or []],
    }
    cache.set(cache_key, out, CACHE_SECONDS)
    return out


class PaperSearchView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        body = SearchQuery(data=request.query_params)
        body.is_valid(raise_exception=True)
        return Response(search(**body.validated_data))
