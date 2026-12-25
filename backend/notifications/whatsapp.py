"""
WhatsApp notices (optional): a welcome after registration, and a notice when the monthly
response quota runs out.

Safe by design:
- Off unless the Super Admin switches it on in the dashboard (System Settings: whatsapp_enabled)
  AND the server has WHATSAPP_API_URL + WHATSAPP_API_TOKEN in its environment.
- Sent after the database transaction commits, in a background thread: the request that
  triggered it never waits for WhatsApp and never fails because of it.
- Every error is logged and swallowed.

Two kinds of API, picked from WHATSAPP_API_URL:
- WAHA (default): a self-hosted WhatsApp HTTP API container, e.g. WHATSAPP_API_URL=http://sores-waha:3000,
  WHATSAPP_API_TOKEN = its WAHA_API_KEY (sent as X-Api-Key). A number is linked by scanning a QR code
  from the Super Admin page (/admin/whatsapp), through the session helpers below.
- Meta WhatsApp Cloud API: a URL on graph.facebook.com, e.g.
  https://graph.facebook.com/v21.0/<PHONE_NUMBER_ID>/messages, token sent as a Bearer token.
Only the standard library is used (no new packages).
"""

import json
import logging
import re
import threading
import urllib.error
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


def provider():
    return "meta" if "graph.facebook.com" in getattr(settings, "WHATSAPP_API_URL", "") else "waha"


SESSION = "default"  # WAHA Core (free) has exactly one session, called "default"


def _request(method, path="", body=None, timeout=10):
    """Call the WhatsApp API; returns the parsed JSON (or {}). Raises on HTTP / network errors."""
    url = settings.WHATSAPP_API_URL.rstrip("/") + path
    headers = {"Content-Type": "application/json", "Accept": "application/json", "User-Agent": "SORES/1.0"}
    if provider() == "meta":
        headers["Authorization"] = f"Bearer {settings.WHATSAPP_API_TOKEN}"
    else:
        headers["X-Api-Key"] = settings.WHATSAPP_API_TOKEN
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as res:
        raw = res.read()
    return json.loads(raw) if raw.strip() else {}


def _post(phone, text):
    try:
        if provider() == "meta":
            _request("POST", "", {"messaging_product": "whatsapp", "to": phone.lstrip("+"), "type": "text", "text": {"body": text[:4000]}})
        else:
            _request("POST", "/api/sendText", {"session": SESSION, "chatId": f"{phone.lstrip('+')}@c.us", "text": text[:4000]})
    except Exception as exc:  # noqa: BLE001 - a notice must never break anything
        log.warning("WhatsApp message not sent: %s", exc)


# ---- WAHA session (Super Admin page: start, scan the QR code, see the linked number, log out) ----

def webhook_url():
    """Where WAHA sends incoming messages (None when WHATSAPP_WEBHOOK_SECRET is not set)."""
    secret = getattr(settings, "WHATSAPP_WEBHOOK_SECRET", "")
    return f"{settings.PUBLIC_API_URL}/whatsapp/webhook?token={secret}" if secret else None


def _session_config():
    url = webhook_url()
    return {"webhooks": [{"url": url, "events": ["message"]}]} if url else {}


def _has_webhook(data):
    url = webhook_url()
    return not url or any(h.get("url") == url for h in ((data.get("config") or {}).get("webhooks") or []))


def session_status():
    """{"status": STOPPED | STARTING | SCAN_QR_CODE | WORKING | FAILED | MISSING, "me": {"id", "pushName"} | None}."""
    try:
        data = _request("GET", f"/api/sessions/{SESSION}")
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return {"status": "MISSING", "me": None}
        raise
    if not _has_webhook(data):
        # Session linked before replies were collected: add the webhook (WAHA restarts it, no new QR code).
        try:
            _request("PUT", f"/api/sessions/{SESSION}", {"config": _session_config()})
        except Exception as exc:  # noqa: BLE001
            log.warning("WAHA webhook not set: %s", exc)
    me = data.get("me") or None
    return {"status": data.get("status") or "STOPPED", "me": me and {"id": me.get("id", ""), "pushName": me.get("pushName", "")}}


def session_start():
    """Start the session, creating it first if it does not exist yet. Already started is fine."""
    try:
        _request("POST", f"/api/sessions/{SESSION}/start")
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            _request("POST", "/api/sessions", {"name": SESSION, "start": True, "config": _session_config()})
        elif exc.code != 422:  # 422: already started
            raise
    return session_status()


def session_qr():
    """The QR code to scan, as a data: URL (PNG), or None when there is none (not in SCAN_QR_CODE)."""
    data = _request("GET", f"/api/{SESSION}/auth/qr?format=image")
    if data.get("data"):
        return f"data:{data.get('mimetype') or 'image/png'};base64,{data['data']}"
    return None


def save_incoming(event):
    """Store one WAHA "message" event (a reply someone sent). Returns the WhatsAppMessage, or None if skipped."""
    from datetime import UTC, datetime

    from accounts.models import User

    from .models import WhatsAppMessage

    if (event or {}).get("event") != "message":
        return None
    p = event.get("payload") or {}
    sender = str(p.get("from") or "")
    # Only people writing to us: not our own messages, groups, channels or status updates.
    if p.get("fromMe") or not sender.endswith("@c.us") or not p.get("id"):
        return None
    phone = normalize_phone("+" + sender.split("@")[0]) or ("+" + sender.split("@")[0])[:30]
    try:
        when = datetime.fromtimestamp(int(p.get("timestamp")), tz=UTC)
    except (TypeError, ValueError, OverflowError, OSError):
        when = datetime.now(tz=UTC)
    data = p.get("_data") or {}
    name = str(data.get("notifyName") or (data.get("Info") or {}).get("PushName") or p.get("notifyName") or "")[:150]
    msg, _ = WhatsAppMessage.objects.get_or_create(
        wa_id=str(p["id"])[:200],
        defaults={
            "phone": phone,
            "name": name,
            "body": str(p.get("body") or "")[:4000],
            "has_media": bool(p.get("hasMedia")),
            "user": User.objects.filter(phone=phone).order_by("date_joined").first(),
            "received_at": when,
        },
    )
    return msg


def session_logout():
    """Unlink the number (the next start shows a new QR code)."""
    _request("POST", f"/api/sessions/{SESSION}/logout")
    return session_status()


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


# Welcome message after sign-up, in the language the person chose (WhatsApp *bold* formatting).
WELCOME = {
    "so": (
        "👋 *Ku soo dhawoow SORES, {name}!*\n\n"
        "Akoonkaagu waa diyaar. Waxaad hadda samayn kartaa:\n"
        "🔎 Raadi malaayiin cilmi-baaris ah\n"
        "📝 Samee sahamin (survey) oo ururi jawaabo\n"
        "📊 Falanqee xogtaada (SPSS, PLS-SEM)\n\n"
        "👉 Halkan ka bilow: {url}\n"
        "{help}"
        "\n— Kooxda SORES 🇸🇴"
    ),
    "en": (
        "👋 *Welcome to SORES, {name}!*\n\n"
        "Your account is ready. You can now:\n"
        "🔎 Search millions of research papers\n"
        "📝 Build surveys and collect responses\n"
        "📊 Analyse your data (SPSS tables, PLS-SEM)\n\n"
        "👉 Start here: {url}\n"
        "{help}"
        "\n— The SORES team 🇸🇴"
    ),
    "ar": (
        "👋 *أهلاً بك في SORES يا {name}!*\n\n"
        "حسابك جاهز. يمكنك الآن:\n"
        "🔎 البحث في ملايين الأبحاث العلمية\n"
        "📝 إنشاء استبيانات وجمع الردود\n"
        "📊 تحليل بياناتك (جداول SPSS و PLS-SEM)\n\n"
        "👉 ابدأ من هنا: {url}\n"
        "{help}"
        "\n— فريق SORES 🇸🇴"
    ),
}
HELP = {"so": "💬 Caawimaad: {email}\n", "en": "💬 Need help? {email}\n", "ar": "💬 للمساعدة: {email}\n"}


def notify_registered(user):
    from core.registry import get_setting

    lang = user.locale if user.locale in WELCOME else "en"
    name = (user.full_name or "").split(" ")[0] or user.email.split("@")[0]
    email = get_setting("support_email")
    text = WELCOME[lang].format(
        name=name,
        url=f"{settings.FRONTEND_URL}/dashboard",
        help=HELP[lang].format(email=email) if email else "",
    )
    return send_whatsapp(user.phone, text)


def notify_quota_reached(user, quota):
    return send_whatsapp(
        user.phone,
        f"SORES: you reached this month's limit of {quota} responses. New responses are kept but held "
        f"until next month or until you upgrade: {settings.FRONTEND_URL}/pricing",
    )
