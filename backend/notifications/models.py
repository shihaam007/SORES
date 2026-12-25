from django.conf import settings
from django.db import models

from accounts.models import TimeStampedModel


class Broadcast(TimeStampedModel):
    """Ogeysiis admin u diray koox (dhammaan, door, jaamacad, ama dad la doortay)."""

    class Audience(models.TextChoices):
        ALL = "all", "Everyone"
        ROLE = "role", "Users with a role"
        INSTITUTION = "institution", "Members of a university"
        USERS = "users", "Selected users"

    title = models.CharField(max_length=150)
    body = models.TextField(max_length=2000)
    link = models.CharField(max_length=300, blank=True, default="")
    audience = models.CharField(max_length=12, choices=Audience.choices)
    role = models.CharField(max_length=20, blank=True, default="")
    institution = models.ForeignKey(
        "institutions.Institution", null=True, blank=True, on_delete=models.SET_NULL, related_name="broadcasts"
    )
    sent_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    recipients_count = models.PositiveIntegerField(default=0)
    retracted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "notification_broadcasts"
        ordering = ["-created_at"]


class Notification(TimeStampedModel):
    class Kind(models.TextChoices):
        ANNOUNCEMENT = "announcement", "Announcement"
        RESEARCH = "research", "Research"
        SUPPORT = "support", "Support"
        ACCOUNT = "account", "Account"
        SYSTEM = "system", "System"

    recipient = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notifications")
    kind = models.CharField(max_length=20, choices=Kind.choices, default=Kind.SYSTEM)
    title = models.CharField(max_length=150)
    body = models.TextField(max_length=2000, blank=True, default="")
    link = models.CharField(max_length=300, blank=True, default="")  # waddo frontend, tusaale /projects/<id>
    broadcast = models.ForeignKey(Broadcast, null=True, blank=True, on_delete=models.CASCADE, related_name="notifications")
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "notifications"
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["recipient", "read_at", "-created_at"])]


class WhatsAppMessage(TimeStampedModel):
    """A message someone sent to the SORES WhatsApp number (received from WAHA's webhook)."""

    wa_id = models.CharField(max_length=200, unique=True)  # WhatsApp's message id: a repeated webhook is stored once
    phone = models.CharField(max_length=30, db_index=True)  # +252612345678
    name = models.CharField(max_length=150, blank=True, default="")  # the sender's WhatsApp display name
    body = models.TextField(max_length=4000, blank=True, default="")
    has_media = models.BooleanField(default=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="whatsapp_messages"
    )  # the SORES account with this phone number, if any
    received_at = models.DateTimeField(db_index=True)

    class Meta:
        db_table = "notification_whatsapp_messages"
        ordering = ["-received_at"]
