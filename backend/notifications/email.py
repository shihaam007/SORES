"""
Email through Resend (https://resend.com): the Super Admin sign-in code (accounts/otp.py) and the
welcome email (notifications/welcome.py).

- RESEND_API_KEY lives only in backend/.env; RESEND_FROM must be on a domain verified in Resend (sores.so).
- send_email() waits for Resend and raises EmailNotSent: for mail the request depends on (sign-in codes).
- send_email_later() sends after the database transaction commits, in a background thread, and only logs
  errors: for mail nobody waits for (welcome).
Only the standard library is used (no new packages).
"""

import json
import logging
import threading
import urllib.error
import urllib.request

from django.conf import settings
from django.db import transaction

log = logging.getLogger(__name__)

RESEND_URL = "https://api.resend.com/emails"


class EmailNotSent(Exception):
    pass


def configured():
    return bool(settings.RESEND_API_KEY)


def send_email(to, subject, text, html):
    if not configured():
        raise EmailNotSent("RESEND_API_KEY is not set")
    body = json.dumps({"from": settings.RESEND_FROM, "to": [to], "subject": subject, "text": text, "html": html})
    req = urllib.request.Request(
        RESEND_URL,
        data=body.encode(),
        method="POST",
        headers={
            "Authorization": f"Bearer {settings.RESEND_API_KEY}",
            "Content-Type": "application/json",
            "User-Agent": "SORES/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as res:
            res.read()
    except urllib.error.HTTPError as exc:
        detail = exc.read()[:300].decode("utf-8", "replace")
        raise EmailNotSent(f"Resend refused the email (HTTP {exc.code}): {detail}") from None
    except Exception as exc:  # noqa: BLE001 - network errors, timeouts
        raise EmailNotSent(f"Resend not reachable: {exc}") from None


def _send_quietly(to, subject, text, html):
    try:
        send_email(to, subject, text, html)
    except EmailNotSent as exc:
        log.warning("Email to %s not sent: %s", to, exc)


def send_email_later(to, subject, text, html):
    """Queue one email after commit. Returns False (and sends nothing) when Resend is not configured."""
    if not configured() or not to:
        return False
    transaction.on_commit(
        lambda: threading.Thread(target=_send_quietly, args=(to, subject, text, html), daemon=True).start()
    )
    return True
