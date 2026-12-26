"""
AI header image for a form (POST forms/<id>/theme/banner/generate, editor).

Only made when the person clicks "Generate header image"; never automatically. The picture is built
from the form's title and description plus an optional hint, and is saved as the form's banner, exactly
like an uploaded one. OpenAI (images API) is tried first, then Gemini; both keys stay on the server.
"""

import base64
import json
import logging
import urllib.error
import urllib.request

from django.conf import settings

log = logging.getLogger(__name__)

MAX_BYTES = 4 * 1024 * 1024  # generated, so a little more room than an upload (2 MB)
SIGNATURES = {b"\x89PNG": "png", b"\xff\xd8\xff": "jpg", b"RIFF": "webp"}


class ImageUnavailable(Exception):
    pass


def prompt_for(form, hint=""):
    desc = " ".join((form.description or "").split())[:300]
    parts = [
        "A wide decorative header banner for an online survey (landscape, about 4:1, the main subject centred).",
        f"Survey title: {form.title.strip()[:200]}." if form.title.strip() else "",
        f"About: {desc}." if desc else "",
        f"Style wish: {hint.strip()[:300]}." if hint.strip() else "Modern, calm, professional illustration with soft colours.",
        "Absolutely no text, letters, numbers, words, watermarks or logos in the image. Respectful, suitable for all audiences.",
    ]
    return " ".join(p for p in parts if p)


def _post(url, body, headers, timeout=120):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"Content-Type": "application/json", **headers})
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return json.load(res)


def _openai(prompt):
    if not settings.OPENAI_API_KEY:
        raise ImageUnavailable("openai: no key")
    body = {"model": settings.OPENAI_IMAGE_MODEL, "prompt": prompt, "size": "1536x1024", "n": 1, "output_format": "webp"}
    try:
        data = _post("https://api.openai.com/v1/images/generations", body, {"Authorization": f"Bearer {settings.OPENAI_API_KEY}"})
        return base64.b64decode(data["data"][0]["b64_json"])
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError, IndexError) as exc:
        raise ImageUnavailable(f"openai: {getattr(exc, 'code', '') or exc}") from exc


def _gemini(prompt):
    if not settings.GEMINI_API_KEY:
        raise ImageUnavailable("gemini: no key")
    body = {"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {"responseModalities": ["IMAGE"]}}
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.GEMINI_IMAGE_MODEL}:generateContent"
    try:
        data = _post(url, body, {"x-goog-api-key": settings.GEMINI_API_KEY})
        for part in data["candidates"][0]["content"]["parts"]:
            if "inlineData" in part:
                return base64.b64decode(part["inlineData"]["data"])
        raise ImageUnavailable("gemini: no image in the answer")
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError, IndexError) as exc:
        raise ImageUnavailable(f"gemini: {getattr(exc, 'code', '') or exc}") from exc


def kind_of(data):
    """'png' / 'jpg' / 'webp' from the first bytes, or None for anything else."""
    for magic, ext in SIGNATURES.items():
        if data.startswith(magic) and (ext != "webp" or data[8:12] == b"WEBP"):
            return ext
    return None


def generate(form, hint=""):
    """(image bytes, extension). Raises ImageUnavailable when no provider gives a usable picture."""
    prompt = prompt_for(form, hint)
    errors = []
    for name, call in (("openai", _openai), ("gemini", _gemini)):
        try:
            data = call(prompt)
        except ImageUnavailable as exc:
            log.info("header image via %s failed: %s", name, exc)
            errors.append(str(exc))
            continue
        ext = kind_of(data)
        if ext and len(data) <= MAX_BYTES:
            return data, ext
        errors.append(f"{name}: unusable image")
    raise ImageUnavailable("; ".join(errors))


def _counter_key(user):
    from django.utils import timezone
    return f"header-image:{timezone.localdate()}:{user.pk}"


def spend(user):
    """One more image today for `user`; False when the daily images are used up."""
    from django.core.cache import cache
    key = _counter_key(user)
    cache.add(key, 0, 60 * 60 * 25)
    try:
        return cache.incr(key) <= settings.HEADER_IMAGES_PER_USER_DAY
    except ValueError:  # no cache
        return True


def give_back(user):
    """A failed attempt does not use up one of the day's images."""
    from django.core.cache import cache
    try:
        cache.decr(_counter_key(user))
    except ValueError:
        pass
