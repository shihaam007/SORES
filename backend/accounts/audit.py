from .models import AuditLog


def log_action(actor, action, target=None, **meta):
    """Diiwaangeli fal. `target` waa model instance (ikhtiyaari)."""
    return AuditLog.objects.create(
        actor=actor if getattr(actor, "pk", None) else None,
        action=action,
        target_type=target.__class__.__name__.lower() if target is not None else "",
        target_id=str(target.pk) if target is not None else "",
        meta=meta,
    )
