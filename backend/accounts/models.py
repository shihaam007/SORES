import uuid

from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models
from django.utils import timezone


class TimeStampedModel(models.Model):
    """Dhammaan tables-ka SORES: id (UUID), created_at, updated_at."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class UserManager(BaseUserManager):
    use_in_migrations = True

    def _create_user(self, email, password, **extra):
        if not email:
            raise ValueError("Email is required.")
        email = self.normalize_email(email).lower()
        user = self.model(email=email, **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_user(self, email, password=None, **extra):
        extra.setdefault("is_staff", False)
        extra.setdefault("is_superuser", False)
        return self._create_user(email, password, **extra)

    def create_superuser(self, email, password=None, **extra):
        extra.setdefault("is_staff", True)
        extra.setdefault("is_superuser", True)
        extra.setdefault("role", User.Role.SUPER_ADMIN)
        return self._create_user(email, password, **extra)


class User(AbstractBaseUser, PermissionsMixin, TimeStampedModel):
    class Role(models.TextChoices):
        STUDENT = "student", "Student / Researcher"
        LECTURER = "lecturer", "Lecturer / Supervisor"
        INST_ADMIN = "inst_admin", "University (Admin)"
        SUPER_ADMIN = "super_admin", "Super Admin"

    class Locale(models.TextChoices):
        EN = "en", "English"
        AR = "ar", "العربية"
        SO = "so", "Af-Soomaali"

    email = models.EmailField(unique=True)
    full_name = models.CharField(max_length=150)
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.STUDENT)
    locale = models.CharField(max_length=5, choices=Locale.choices, default=Locale.EN)
    # plan_id waxaa lagu darayaa marka billing app-ka la dhiso (Marxaladda 5)

    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        DEACTIVATED = "deactivated", "Deactivated"
        SUSPENDED = "suspended", "Suspended"
        DELETED = "deleted", "Deleted"

    # is_active waa kan Django/JWT ku hubiyaan galitaanka; had iyo jeer waa la mid status == active.
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    date_joined = models.DateTimeField(default=timezone.now)

    # Maamulka akoonka (admin). db_default: koodhka duug ah ee aan garanayn tiirarkan ma jabo.
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.ACTIVE, db_default="active")
    status_reason = models.TextField(blank=True, default="", db_default="")
    status_changed_at = models.DateTimeField(null=True, blank=True)
    status_changed_by = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    objects = UserManager()

    USERNAME_FIELD = "email"
    EMAIL_FIELD = "email"
    REQUIRED_FIELDS = ["full_name"]

    class Meta:
        db_table = "users"
        ordering = ["-created_at"]

    def __str__(self):
        return self.email

    def set_status(self, status, *, by=None, reason=""):
        """Beddel xaaladda akoonka; is_active si toos ah ayuu ula socdaa."""
        self.status = status
        self.is_active = status == self.Status.ACTIVE
        self.status_reason = reason
        self.status_changed_at = timezone.now()
        self.status_changed_by = by
        self.save(
            update_fields=["status", "is_active", "status_reason", "status_changed_at", "status_changed_by", "updated_at"]
        )


class AuditLog(TimeStampedModel):
    """Diiwaanka falalka (recent activities): cidda, falka, bartilmaameedka."""

    actor = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="audit_logs")
    action = models.CharField(max_length=64, db_index=True)  # tusaale: user.suspended
    target_type = models.CharField(max_length=64, blank=True, default="")
    target_id = models.CharField(max_length=64, blank=True, default="")
    meta = models.JSONField(default=dict, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        db_table = "audit_logs"
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["-created_at"])]

    def __str__(self):
        return f"{self.action} by {self.actor_id or 'system'}"
