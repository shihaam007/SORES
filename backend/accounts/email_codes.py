"""
One-time email codes: prove that an address belongs to the person (e.g. a university email).

send(user, email, purpose)   -> a 6-digit code by email (only an HMAC of it is stored)
confirm(user, email, code, purpose) -> the EmailVerification, or ValidationError

Codes last CODE_MINUTES, allow MAX_ATTEMPTS tries, and a person can ask for at most MAX_SENDS_PER_HOUR.
Delivery uses Django's email backend (console in development; SMTP when configured in the environment).
"""

import hashlib
import hmac
import secrets
from datetime import timedelta

from django.conf import settings
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from .models import EmailVerification

CODE_MINUTES = 15
MAX_ATTEMPTS = 5
MAX_SENDS_PER_HOUR = 5


def _digest(verification_id, code):
    key = settings.SECRET_KEY.encode()
    return hmac.new(key, f"{verification_id}:{code}".encode(), hashlib.sha256).hexdigest()


def send(user, email, purpose=EmailVerification.Purpose.AFFILIATION, *, subject, intro):
    email = email.strip().lower()
    hour_ago = timezone.now() - timedelta(hours=1)
    if EmailVerification.objects.filter(user=user, purpose=purpose, created_at__gte=hour_ago).count() >= MAX_SENDS_PER_HOUR:
        raise ValidationError({"email": "Too many codes asked for. Please wait an hour and try again."})
    code = f"{secrets.randbelow(10**6):06d}"
    with transaction.atomic():
        v = EmailVerification.objects.create(user=user, email=email, purpose=purpose, code_hash="-",
                                             expires_at=timezone.now() + timedelta(minutes=CODE_MINUTES))
        v.code_hash = _digest(v.pk, code)
        v.save(update_fields=["code_hash", "updated_at"])
    send_mail(
        subject,
        f"{intro}\n\nYour code: {code}\n\nIt expires in {CODE_MINUTES} minutes. "
        "If you did not ask for it, you can ignore this email.\n\n— SORES",
        settings.DEFAULT_FROM_EMAIL,
        [email],
    )
    return v


def confirm(user, email, code, purpose=EmailVerification.Purpose.AFFILIATION):
    email = email.strip().lower()
    code = "".join(ch for ch in str(code) if ch.isdigit())
    with transaction.atomic():
        v = (
            EmailVerification.objects.select_for_update()
            .filter(user=user, email=email, purpose=purpose, verified_at__isnull=True)
            .order_by("-created_at")
            .first()
        )
        if v is None or v.expires_at <= timezone.now():
            raise ValidationError({"code": "This code has expired. Ask for a new one."})
        if v.attempts >= MAX_ATTEMPTS:
            raise ValidationError({"code": "Too many wrong tries. Ask for a new code."})
        v.attempts += 1
        ok = len(code) == 6 and hmac.compare_digest(v.code_hash, _digest(v.pk, code))
        if ok:
            v.verified_at = timezone.now()
        v.save(update_fields=["attempts", "verified_at", "updated_at"])
    # Raised after the transaction, so a wrong try still counts.
    if not ok:
        raise ValidationError({"code": "That code is not right."})
    return v
