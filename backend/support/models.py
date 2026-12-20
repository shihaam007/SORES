from django.conf import settings
from django.db import models
from django.utils import timezone

from accounts.models import TimeStampedModel


class SupportTicket(TimeStampedModel):
    class Category(models.TextChoices):
        TECHNICAL = "technical", "Technical issue"
        ACCOUNT = "account", "Account / sign-in"
        BILLING = "billing", "Billing / payment"
        RESEARCH = "research", "Research / publication"
        COMPLAINT = "complaint", "Complaint"
        OTHER = "other", "Other"

    class Priority(models.TextChoices):
        LOW = "low", "Low"
        NORMAL = "normal", "Normal"
        HIGH = "high", "High"
        URGENT = "urgent", "Urgent"  # admin oo keliya ayaa dejin kara

    class Status(models.TextChoices):
        OPEN = "open", "Open"
        IN_PROGRESS = "in_progress", "In progress"
        WAITING_USER = "waiting_user", "Waiting for the user"
        RESOLVED = "resolved", "Resolved"
        CLOSED = "closed", "Closed"

    number = models.PositiveIntegerField(unique=True, editable=False)  # SR-1001 (dadka loo muujiyo)
    requester = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="support_tickets")
    institution = models.ForeignKey(
        "institutions.Institution", null=True, blank=True, on_delete=models.SET_NULL, related_name="support_tickets"
    )
    subject = models.CharField(max_length=200)
    category = models.CharField(max_length=12, choices=Category.choices, default=Category.TECHNICAL, db_index=True)
    priority = models.CharField(max_length=8, choices=Priority.choices, default=Priority.NORMAL, db_index=True)
    status = models.CharField(max_length=14, choices=Status.choices, default=Status.OPEN, db_index=True)
    assigned_to = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="assigned_tickets"
    )
    last_activity_at = models.DateTimeField(default=timezone.now)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "support_tickets"
        ordering = ["-last_activity_at"]

    def __str__(self):
        return self.reference

    @property
    def reference(self):
        return f"SR-{self.number}"

    @property
    def is_closed(self):
        return self.status == self.Status.CLOSED


class TicketMessage(TimeStampedModel):
    ticket = models.ForeignKey(SupportTicket, on_delete=models.CASCADE, related_name="messages")
    author = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    body = models.TextField(max_length=5000)
    from_staff = models.BooleanField(default=False)
    internal = models.BooleanField(default=False)  # qoraal gudaha ah: qofka codsaday ma arko

    class Meta:
        db_table = "support_ticket_messages"
        ordering = ["created_at"]
