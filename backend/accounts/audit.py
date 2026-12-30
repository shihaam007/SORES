import ipaddress

from .models import AuditLog


def client_ip(request):
    """The caller's IP: the last X-Forwarded-For entry, the one our own proxy (Caddy) adds. Earlier entries
    come from the caller and can be made up, e.g. to get around the sign-in lockout."""
    if request is None:
        return None
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "").split(",")[-1].strip()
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
