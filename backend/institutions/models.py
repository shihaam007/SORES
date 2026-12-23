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
        ORGANIZATION = "organization", "Organization"

    # University (academic sector) or organization (industry sector). Same admin dashboard, members,
    # approval and institutional subscription; only the wording, plans and member roles differ.
    kind = models.CharField(max_length=12, choices=Kind.choices, default=Kind.UNIVERSITY, db_default="university",
                            db_index=True)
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


class Department(TimeStampedModel):
    """A department (faculty, team…) of one institution, managed by its admin."""

    institution = models.ForeignKey(Institution, on_delete=models.CASCADE, related_name="departments")
    name = models.CharField(max_length=150)

    class Meta:
        db_table = "departments"
        ordering = ["name"]
        constraints = [models.UniqueConstraint(fields=["institution", "name"], name="uniq_department_name")]

    def __str__(self):
        return self.name


class Membership(TimeStampedModel):
    """
    Xubin jaamacad (ama organization): admin, macallin, arday ama xubin.

    Affiliation is separate from the user's role and plan. A person who asks to join (after verifying an email
    address of the institution's domain) is `pending` until the institution admin approves it; only then do they
    count as a member (and a lecturer gets the supervisor role). Admins of the institution are never made this way.
    """

    class Role(models.TextChoices):
        ADMIN = "admin", "University admin"
        LECTURER = "lecturer", "Lecturer"
        STUDENT = "student", "Student"
        MEMBER = "member", "Member"  # organizations

    class Status(models.TextChoices):
        PENDING = "pending", "Waiting for approval"
        ACTIVE = "active", "Active"
        REJECTED = "rejected", "Rejected"
        # Invited by the institution admin (institutions/workspaces.py); active once the person accepts.
        INVITED = "invited", "Invited"
        REMOVED = "removed", "Removed"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="memberships")
    institution = models.ForeignKey(Institution, on_delete=models.CASCADE, related_name="memberships")
    department = models.CharField(max_length=120, blank=True, default="", db_default="")
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.STUDENT)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)
    department = models.ForeignKey(Department, null=True, blank=True, on_delete=models.SET_NULL, related_name="members")
    # The institution address the person proved they own (join requests); empty for members added by the admin.
    verified_email = models.EmailField(blank=True, default="", db_default="")
    decided_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                                   related_name="+")
    decided_at = models.DateTimeField(null=True, blank=True)
    note = models.CharField(max_length=500, blank=True, default="", db_default="")  # reason when rejected

    class Meta:
        db_table = "memberships"
        constraints = [models.UniqueConstraint(fields=["user", "institution"], name="uniq_membership_user_institution")]

    def __str__(self):
        return f"{self.user_id} @ {self.institution_id} ({self.role})"
