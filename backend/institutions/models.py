from django.conf import settings
from django.db import models
from django.utils.text import slugify

from accounts.models import TimeStampedModel


class Institution(TimeStampedModel):
    """
    Jaamacad. Is-diiwaangelinta cusub waxay bilaabataa `pending` (Super Admin ayaa dib u eega oo ansixiya
    ama diida), laakiin jaamacaddu way isticmaali kartaa SORES inta tijaabadeeda ama subscription-keedu
    firfircoon yahay. `suspended` = Super Admin ayaa joojiyay akoonka jaamacadda.
    """

    class Status(models.TextChoices):
        PENDING = "pending", "Pending approval"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"
        SUSPENDED = "suspended", "Suspended"

    class Kind(models.TextChoices):
        UNIVERSITY = "university", "University"
        INSTITUTION = "institution", "Institution"

    kind = models.CharField(max_length=16, choices=Kind.choices, default=Kind.UNIVERSITY, db_default="university")
    name = models.CharField(max_length=200)
    slug = models.SlugField(unique=True)
    domain = models.CharField(max_length=120, blank=True, default="")  # tusaale simad.edu.so
    contact_name = models.CharField(max_length=150, blank=True, default="")
    contact_email = models.EmailField(blank=True, default="")
    contact_phone = models.CharField(max_length=40, blank=True, default="")
    country = models.CharField(max_length=80, blank=True, default="")
    city = models.CharField(max_length=80, blank=True, default="")
    message = models.TextField(blank=True, default="")  # qoraalka codsiga
    verified = models.BooleanField(default=False)

    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING, db_index=True)
    rejection_reason = models.TextField(blank=True, default="")
    suspension_reason = models.TextField(blank=True, default="")
    decided_at = models.DateTimeField(null=True, blank=True)
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        db_table = "institutions"
        ordering = ["name"]

    def __str__(self):
        return self.name

    @classmethod
    def unique_slug(cls, name):
        base = slugify(name)[:40] or "university"
        slug, n = base, 2
        while cls.objects.filter(slug=slug).exists():
            slug, n = f"{base}-{n}", n + 1
        return slug


class Membership(TimeStampedModel):
    """Xubin jaamacad: admin, macallin ama arday."""

    class Role(models.TextChoices):
        ADMIN = "admin", "University admin"
        LECTURER = "lecturer", "Lecturer"
        STUDENT = "student", "Student"

    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        INVITED = "invited", "Invited"
        REMOVED = "removed", "Removed"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="memberships")
    institution = models.ForeignKey(Institution, on_delete=models.CASCADE, related_name="memberships")
    department = models.CharField(max_length=120, blank=True, default="", db_default="")
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.STUDENT)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)

    class Meta:
        db_table = "memberships"
        constraints = [models.UniqueConstraint(fields=["user", "institution"], name="uniq_membership_user_institution")]

    def __str__(self):
        return f"{self.user_id} @ {self.institution_id} ({self.role})"
