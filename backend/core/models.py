from django.conf import settings
from django.db import models

from accounts.models import TimeStampedModel


class SystemSetting(TimeStampedModel):
    """Hal dejin oo platform-ka oo dhan ah (key -> value). Furayaasha la oggol yahay: core/registry.py."""

    key = models.CharField(max_length=64, unique=True)
    value = models.JSONField()
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        db_table = "system_settings"
        ordering = ["key"]

    def __str__(self):
        return self.key


class ServiceActivity(TimeStampedModel):
    """Website analytics: one row per account, service, kind and day (no page content, no IP).

    kind "visit" = the account opened the service's page; "use" = it used a service that keeps no records
    of its own (chat, paper search, library files). Used by admin/analytics only.
    """

    class Kind(models.TextChoices):
        VISIT = "visit", "Visit"
        USE = "use", "Use"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    service = models.CharField(max_length=32)
    kind = models.CharField(max_length=8, choices=Kind.choices)
    day = models.DateField()

    class Meta:
        db_table = "service_activity"
        constraints = [
            models.UniqueConstraint(fields=["user", "service", "kind", "day"], name="service_activity_once_a_day")
        ]
        indexes = [models.Index(fields=["service", "kind", "day"])]

    def __str__(self):
        return f"{self.service} {self.kind} {self.day}"
