from django.db import models

from accounts.models import TimeStampedModel


class Institution(TimeStampedModel):
    """Jaamacad. Diiwaangelinta cusub waxay bilaabataa `pending` ilaa Super Admin ansixiyo."""

    class Status(models.TextChoices):
        PENDING = "pending", "Pending approval"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    name = models.CharField(max_length=200)
    slug = models.SlugField(unique=True)
    domain = models.CharField(max_length=120, blank=True, default="")  # tusaale simad.edu.so
    verified = models.BooleanField(default=False)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING, db_index=True)

    class Meta:
        db_table = "institutions"
        ordering = ["name"]

    def __str__(self):
        return self.name
