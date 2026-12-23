"""Keeps a short network drop to the database from showing users a bare "500".

When the Neon host can't be reached (DNS failure, Wi-Fi drop), Django raises
OperationalError on the first query. This middleware:
1. Opens the database connection before the view runs, retrying a few times,
   so a drop of a second or two never reaches the user. Only the connect is
   retried, never the view, so no request is applied twice.
2. If the database is still unreachable, answers 503 with a clear JSON message
   (the frontend shows "detail") instead of a 500 with a traceback.
"""

import logging
import time

from django.db import OperationalError, connection
from django.http import JsonResponse
from django.utils.translation import get_language_from_request

log = logging.getLogger(__name__)

RETRY_DELAYS = (0.5, 1.5)  # seconds to wait before each retry of the connect

MESSAGES = {
    "en": "We can't reach the database right now. Check your internet connection and try again in a moment.",
    "so": "Hadda lama gaari karo database-ka. Hubi internet-kaaga, kadibna mar kale isku day.",
    "ar": "لا يمكن الوصول إلى قاعدة البيانات الآن. تحقق من اتصالك بالإنترنت وحاول مرة أخرى بعد قليل.",
}


def _connect_with_retry():
    for delay in (*RETRY_DELAYS, None):
        try:
            connection.ensure_connection()
            return
        except OperationalError:
            if delay is None:
                raise
            log.warning("Database unreachable, retrying in %ss", delay)
            connection.close()
            time.sleep(delay)


class DatabaseUnavailableMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.path.startswith("/api/"):
            try:
                _connect_with_retry()
            except OperationalError as exc:
                return _unavailable(request, exc)
        return self.get_response(request)

    def process_exception(self, request, exc):
        # The connection can still drop after the view started (Django turns a view
        # error into a 500 before __call__ sees it, so this hook is needed).
        if isinstance(exc, OperationalError) and _is_connection_error(exc):
            return _unavailable(request, exc)
        return None


def _unavailable(request, exc):
    log.error("Database unreachable: %s", exc)
    lang = (get_language_from_request(request) or "en")[:2]
    return JsonResponse(
        {"detail": MESSAGES.get(lang, MESSAGES["en"]), "code": "database_unavailable"},
        status=503,
        headers={"Retry-After": "5"},
    )


def _is_connection_error(exc):
    """True for "can't reach the server" errors, not for e.g. a lock timeout mid-query."""
    text = str(exc).lower()
    return any(
        s in text
        for s in (
            "failed to resolve host",
            "getaddrinfo",
            "could not connect",
            "connection refused",
            "connection timed out",
            "timeout expired",
            "server closed the connection",
            "could not translate host name",
            "network is unreachable",
        )
    )
