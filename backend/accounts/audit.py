import ipaddress

from .models import AuditLog


def client_ip(request):
    """IP-ga codsiga (best-effort; X-Forwarded-For waa la aamini karaa kaliya ka dib proxy-ga aad leedahay)."""
    if request is None:
        return None
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "").split(",")[0].strip()
    for raw in (forwarded, request.META.get("REMOTE_ADDR", "")):
        try:
            return str(ipaddress.ip_address(raw))
        except ValueError:
            continue
    return None


def diff(before: dict, after: dict) -> dict:
    """{field: [old, new]} oo kaliya kuwa isbeddelay (JSON-safe)."""
    return {k: [str(before.get(k)), str(after[k])] for k in after if before.get(k) != after[k]}


def log_action(actor, action, target=None, *, request=None, **meta):
    """Diiwaangeli fal muhiim ah. `target` waa model instance (ikhtiyaari)."""
    return AuditLog.objects.create(
        actor=actor if getattr(actor, "pk", None) else None,
        action=action,
        target_type=target.__class__.__name__.lower() if target is not None else "",
        target_id=str(target.pk) if target is not None else "",
        meta=meta,
        ip_address=client_ip(request),
    )
