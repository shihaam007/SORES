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


def avatar_path(instance, filename):
    """avatars/<random>.<ext>: the name is unguessable, so the public image URL reveals nothing."""
    import uuid
    from pathlib import PurePosixPath

    return f"avatars/{uuid.uuid4().hex}{PurePosixPath(filename).suffix.lower()}"


class User(AbstractBaseUser, PermissionsMixin, TimeStampedModel):
    class Role(models.TextChoices):
        STUDENT = "student", "Student"
        RESEARCHER = "researcher", "Independent Researcher"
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
    # Profile details (all optional). db_default keeps older code that doesn't know these columns working.
    phone = models.CharField(max_length=30, blank=True, default="", db_default="")
    # Forms: monthly response limit set by a Super Admin for this person (forms/access.py monthly_limit).
    # unlimited_responses wins; else custom_responses_limit; else (null) the plan's limit.
    custom_responses_limit = models.PositiveIntegerField(null=True, blank=True)
    unlimited_responses = models.BooleanField(default=False, db_default=False)
    organization = models.CharField(max_length=200, blank=True, default="", db_default="")  # university / institution
    research_interests = models.CharField(max_length=500, blank=True, default="", db_default="")
    bio = models.TextField(max_length=1000, blank=True, default="", db_default="")

    class SignupType(models.TextChoices):
        STUDENT = "student", "Student"
        RESEARCHER = "researcher", "Independent researcher"
        LECTURER = "lecturer", "Lecturer / supervisor (requested)"
        INDUSTRY = "industry", "Industry (company / organization)"

    # Nooca akoonka uu qofku doortay markuu is-diiwaangeliyay. "lecturer" waa codsi keliya:
    # doorka lecturer waxaa bixiya jaamacadda ama Super Admin (role-ka ayaa awoodda go'aamiya).
    signup_type = models.CharField(max_length=12, choices=SignupType.choices, blank=True, default="", db_default="")

    class AccountType(models.TextChoices):
        ACADEMIC = "academic", "Academic"
        INDUSTRY = "industry", "Industry"

    # Account type, role and plan are three separate things: academic/industry only decides which plans
    # are offered (billing/catalog.py); it never grants permissions. Chosen on /onboarding.
    account_type = models.CharField(max_length=10, choices=AccountType.choices, blank=True, default="", db_default="")
    # False only for people who signed themselves up and have not finished /onboarding yet. Accounts made
    # any other way (admin, university, invitation, createsuperuser) and older accounts never see it.
    onboarding_completed = models.BooleanField(default=True, db_default=True)
    avatar = models.FileField(upload_to=avatar_path, blank=True, default="", db_default="", max_length=200)
    # AI chats pinned in the sidebar's Recent list (the chats' own ids; the chats live in the browser).
    pinned_chats = models.JSONField(default=list, blank=True)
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

    # Set when a Super Admin deletes the account permanently (accounts/deletion.py): the personal details
    # and sign-in are gone and the email is free again; the row stays so history keeps its owner.
    anonymized_at = models.DateTimeField(null=True, blank=True)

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


class LoginAttempt(TimeStampedModel):
    """Isku-day kasta oo login ah (guul iyo guuldarro) — amniga iyo xannibaadda brute-force."""

    class Result(models.TextChoices):
        SUCCESS = "success", "Success"
        BAD_CREDENTIALS = "bad_credentials", "Wrong email or password"
        INACTIVE = "inactive", "Account not active"
        LOCKED = "locked", "Temporarily locked"
        # Ma aha isku-day: admin ayaa furay xannibaadda (email ama IP). Tirinta guuldarrada halkan ayay ka bilaabataa.
        UNLOCKED = "unlocked", "Unlocked by admin"
        UNLOCKED_IP = "unlocked_ip", "IP unlocked by admin"
        # Super Admin: password right, email code sent (step 2, accounts/otp.py) / email code wrong.
        OTP_SENT = "otp_sent", "Email code sent"
        OTP_FAILED = "otp_failed", "Wrong email code"

    email = models.EmailField(db_index=True)  # sida loo qoray (lowercase), xitaa haddii akoonku jirin
    user = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="login_attempts")
    ip_address = models.GenericIPAddressField(null=True, blank=True, db_index=True)
    user_agent = models.CharField(max_length=300, blank=True, default="")
    result = models.CharField(max_length=20, choices=Result.choices, db_index=True)

    class Meta:
        db_table = "login_attempts"
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["email", "-created_at"]), models.Index(fields=["-created_at"])]

    @property
    def success(self):
        return self.result == self.Result.SUCCESS


class UserSession(TimeStampedModel):
    """
    Hal login = hal session. Token-yada JWT waxay sitaan `sid` (id-ga session-ka);
    session la xiray (revoked) token-yadiisu isla markiiba way shaqayn waayaan.
    """

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="sessions")
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=300, blank=True, default="")
    last_seen_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)
    revoked_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    revoke_reason = models.CharField(max_length=200, blank=True, default="")

    class Meta:
        db_table = "user_sessions"
        ordering = ["-last_seen_at"]
        indexes = [models.Index(fields=["user", "revoked_at"])]

    @property
    def is_active(self):
        return self.revoked_at is None and self.expires_at > timezone.now()

    def revoke(self, *, by=None, reason=""):
        if self.revoked_at is None:
            self.revoked_at, self.revoked_by, self.revoke_reason = timezone.now(), by, reason[:200]
            self.save(update_fields=["revoked_at", "revoked_by", "revoke_reason", "updated_at"])

    @classmethod
    def active(cls):
        return cls.objects.filter(revoked_at__isnull=True, expires_at__gt=timezone.now())

    @classmethod
    def revoke_all_for(cls, user, *, by=None, reason=""):
        return cls.active().filter(user=user).update(
            revoked_at=timezone.now(), revoked_by=by, revoke_reason=reason[:200], updated_at=timezone.now()
        )


class LoginChallenge(TimeStampedModel):
    """Super Admin sign-in, step 2: the one-time email code (accounts/otp.py). Only its HMAC is kept."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="login_challenges")
    code_hash = models.CharField(max_length=64)
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    sends = models.PositiveSmallIntegerField(default=1)
    last_sent_at = models.DateTimeField(default=timezone.now)
    used_at = models.DateTimeField(null=True, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        db_table = "login_challenges"
        ordering = ["-created_at"]
