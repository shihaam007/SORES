"""
WhatsApp notices (optional): a welcome after registration, and a notice when the monthly
response quota runs out.

Safe by design:
- Off unless the Super Admin switches it on in the dashboard (System Settings: whatsapp_enabled)
  AND the server has WHATSAPP_API_URL + WHATSAPP_API_TOKEN in its environment.
- Sent after the database transaction commits, in a background thread: the request that
  triggered it never waits for WhatsApp and never fails because of it.
- Every error is logged and swallowed.

The request body follows the WhatsApp Cloud API (Meta):
  POST WHATSAPP_API_URL   e.g. https://graph.facebook.com/v21.0/<PHONE_NUMBER_ID>/messages
  Authorization: Bearer WHATSAPP_API_TOKEN
Only the standard library is used (no new packages).
"""

import json
import logging
import re
import threading
import urllib.request

from django.conf import settings
from django.db import transaction

log = logging.getLogger(__name__)

_E164 = re.compile(r"^\+[1-9][0-9]{7,14}$")


def normalize_phone(raw):
    """International format (+<country code><number>, E.164) or None when it isn't a valid number.

    Accepts spaces, dashes, dots and brackets, and 00 in place of +: "00252 61 234 5678" -> "+252612345678".
    A number without a country code ("061 234 5678") is refused: we cannot guess the country.
    """
    if not raw:
        return None
    s = re.sub(r"[\s\-().]", "", str(raw).strip())
    if s.startswith("00"):
        s = "+" + s[2:]
    return s if _E164.match(s) else None


def configured():
    """The server has the API URL and token (set in .env, not in the dashboard)."""
    return bool(getattr(settings, "WHATSAPP_API_URL", "") and getattr(settings, "WHATSAPP_API_TOKEN", ""))


def enabled():
    from core.registry import get_setting

    return configured() and bool(get_setting("whatsapp_enabled"))


def _post(phone, text):
    body = json.dumps({
        "messaging_product": "whatsapp",
        "to": phone.lstrip("+"),
        "type": "text",
        "text": {"body": text[:4000]},
    }).encode()
    req = urllib.request.Request(
        settings.WHATSAPP_API_URL,
        data=body,
        method="POST",
        headers={
            "Authorization": f"Bearer {settings.WHATSAPP_API_TOKEN}",
            "Content-Type": "application/json",
            "User-Agent": "SORES/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as res:
            res.read()
    except Exception as exc:  # noqa: BLE001 - a notice must never break anything
        log.warning("WhatsApp message not sent: %s", exc)


def send_whatsapp(phone, text):
    """Queue one message. Returns True if it was queued, False if WhatsApp is off or the number is unusable."""
    try:
        to = normalize_phone(phone)
        if not to or not text or not enabled():
            return False
        transaction.on_commit(lambda: threading.Thread(target=_post, args=(to, text), daemon=True).start())
        return True
    except Exception as exc:  # noqa: BLE001
        log.warning("WhatsApp message not queued: %s", exc)
        return False


def notify_registered(user):
    name = (user.full_name or "").split(" ")[0] or user.email
    return send_whatsapp(user.phone, f"Welcome to SORES, {name}! Your account is ready: {settings.FRONTEND_URL}")


def notify_quota_reached(user, quota):
    return send_whatsapp(
        user.phone,
        f"SORES: you reached this month's limit of {quota} responses. New responses are kept but held "
        f"until next month or until you upgrade: {settings.FRONTEND_URL}/pricing",
    )
