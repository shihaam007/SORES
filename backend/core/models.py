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
