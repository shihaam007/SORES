import re

from django.contrib.auth.password_validation import validate_password
from django.utils.translation import gettext_lazy as _
from rest_framework import serializers

from .models import AuditLog, LoginAttempt, User, UserSession
from .rbac import active_membership, billing_membership, permissions_for


class UserSerializer(serializers.ModelSerializer):
    # Frontend-ku wuxuu u isticmaalaa UI qarin oo keliya; backend-ka ayaa go'aamiya.
    permissions = serializers.SerializerMethodField()
    institution = serializers.SerializerMethodField()
    subscription = serializers.SerializerMethodField()
    university = serializers.SerializerMethodField()
    affiliation = serializers.SerializerMethodField()
    avatar_url = serializers.SerializerMethodField()
    plan_usage = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id", "email", "full_name", "role", "locale", "date_joined", "permissions", "institution",
            "phone", "organization", "research_interests", "bio", "signup_type", "subscription", "university", "affiliation",
            "account_type", "onboarding_completed", "avatar_url", "plan_usage",
        ]
        read_only_fields = [
            "id", "email", "role", "date_joined", "signup_type", "account_type", "onboarding_completed",
        ]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["role"] = getattr(instance, "workspace_role", instance.role)
        return data

    def get_plan_usage(self, obj) -> dict:
        """What the person's plan allows now and what they use (billing/entitlements.py)."""
        from billing.entitlements import usage

        return usage(obj)

    def get_avatar_url(self, obj) -> str | None:
        """Path under the API root (public/avatars/<random name>), or None without a photo."""
        return avatar_url(obj)

    def get_permissions(self, obj) -> list[str]:
        return sorted(permissions_for(obj))

    def get_institution(self, obj) -> dict | None:
        m = active_membership(obj)
        if m is None:
            return None
        return {"id": str(m.institution_id), "name": m.institution.name, "role": m.role, "kind": m.institution.kind}

    def get_affiliation(self, obj) -> dict | None:
        """Students / lecturers: their join request or membership (any status), for the dashboard."""
        from institutions.affiliation import current, out

        return out(current(obj))

    def get_subscription(self, obj) -> dict | None:
        """Qorshaha qofka (individual) — onboarding-ka iyo banner-ka 'dooro qorshe'."""
        from billing.services import my_subscription_summary

        return my_subscription_summary(obj)

    def get_university(self, obj) -> dict | None:
        """Maamulaha jaamacadda: xaaladda jaamacadda iyo subscription-ka (banner-ka iyo bogga lacag-bixinta)."""
        m = billing_membership(obj)
        if m is None:
            return None
        from billing.university import current_for, is_entitled

        inst, sub = m.institution, current_for(m.institution)
        return {
            "id": str(inst.id), "name": inst.name, "status": inst.status, "kind": inst.kind,
            "plan": {"slug": sub.plan.slug, "name": sub.plan.name, "is_free": sub.plan.is_free} if sub else None,
            "subscription_status": sub.status if sub else None,
            "billing_period": (sub.billing_period or sub.plan.interval) if sub else None,
            "trial_ends_at": sub.trial_ends_at.isoformat() if sub and sub.trial_ends_at else None,
            "current_period_end": sub.current_period_end.isoformat() if sub and sub.current_period_end else None,
            "entitled": inst.status in ("approved", "pending") and (
                is_entitled(sub) if sub else inst.status == "approved"
            ),
        }


PHONE_RE = re.compile(r"^\+?[0-9][0-9\s\-()]{5,28}$")
SELF_SERVICE_ROLES = (User.Role.STUDENT, User.Role.RESEARCHER)


class ProfileUpdateSerializer(serializers.ModelSerializer):
    """
    PATCH /me. Users may switch only between the self-service roles (student <-> researcher,
    which have the same permissions); other roles are given by admins. Changing the email
    (the login) requires the current password.
    """

    role = serializers.ChoiceField(choices=SELF_SERVICE_ROLES, required=False)
    current_password = serializers.CharField(write_only=True, required=False, allow_blank=True, trim_whitespace=False)

    class Meta:
        model = User
        fields = [
            "full_name", "email", "role", "locale", "phone", "organization", "research_interests", "bio",
            "current_password",
        ]
        extra_kwargs = {"email": {"validators": []}}

    def validate_full_name(self, value):
        value = " ".join(value.split())
        if len(value) < 2:
            raise serializers.ValidationError(_("Enter your full name."))
        return value

    def validate_email(self, value):
        value = value.strip().lower()
        if User.objects.filter(email=value).exclude(pk=self.instance.pk).exists():
            raise serializers.ValidationError(_("This email is already registered."))
        return value

    def validate_phone(self, value):
        value = value.strip()
        if value and not PHONE_RE.match(value):
            raise serializers.ValidationError(_("Enter a valid phone number."))
        return value

    def validate_role(self, value):
        if value != self.instance.role and self.instance.role not in SELF_SERVICE_ROLES:
            raise serializers.ValidationError(_("Your role is managed by an administrator."))
        return value

    def validate(self, attrs):
        for field in ("organization", "research_interests", "bio"):
            if field in attrs:
                attrs[field] = attrs[field].strip()
        new_email = attrs.get("email")
        if new_email is not None and new_email != self.instance.email:
            if not self.instance.check_password(attrs.get("current_password") or ""):
                raise serializers.ValidationError(
                    {"current_password": _("Enter your current password to change your email.")}
                )
        attrs.pop("current_password", None)
        return attrs


def avatar_url(user):
    return f"public/avatars/{user.avatar.name.rsplit('/', 1)[-1]}" if user.avatar else None


class RegisterSerializer(serializers.ModelSerializer):
    """
    Is-diiwaangelinta dadweynaha: email + password oo keliya (magaca waa ikhtiyaar).
    Academic / Industry, magaca iyo qorshaha waxaa la doortaa /onboarding (onboarding/complete).
    Doorku waa "researcher" (Independent Researcher); lecturer / student waxaa bixiya jaamacadda ama admin-ka.
    Super Admin iyo maamulaha jaamacadda weligood halkan lagama diiwaangeliyo.
    """

    password = serializers.CharField(write_only=True, min_length=8)
    full_name = serializers.CharField(required=False, allow_blank=True, max_length=150, default="")

    class Meta:
        model = User
        fields = ["email", "full_name", "password", "locale"]
        # Drop the automatic unique check so validate_email's clearer message is used
        # (the database constraint still guarantees uniqueness).
        extra_kwargs = {"email": {"validators": []}}

    def validate_email(self, value):
        value = value.lower()
        if User.objects.filter(email=value).exists():
            raise serializers.ValidationError(_("This email is already registered."))
        return value

    def validate(self, attrs):
        validate_password(attrs["password"], User(email=attrs["email"], full_name=attrs["full_name"]))
        return attrs

    def create(self, validated_data):
        # `role` / account type lama aqbalo halkan; onboarding-ka ayaa dhammeystira akoonka.
        return User.objects.create_user(**validated_data, role=User.Role.RESEARCHER, onboarding_completed=False)


class AdminUserSerializer(serializers.ModelSerializer):
    status_changed_by = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id", "email", "full_name", "phone", "organization", "role", "signup_type", "account_type",
            "onboarding_completed", "locale", "is_active", "anonymized_at", "status", "status_reason", "status_changed_at", "status_changed_by",
            "date_joined", "last_login",
        ]
        read_only_fields = fields

    def get_status_changed_by(self, obj):
        by = obj.status_changed_by
        return {"id": str(by.id), "full_name": by.full_name, "email": by.email} if by else None


class AdminProfileUpdateSerializer(serializers.Serializer):
    """Super Admin wuxuu wax ka beddeli karaa xogta xiriirka iyo nooca macmiilka (Academic / Industry)."""

    full_name = serializers.CharField(required=False, min_length=2, max_length=150, trim_whitespace=True)
    email = serializers.EmailField(required=False)
    phone = serializers.CharField(required=False, allow_blank=True, max_length=30, trim_whitespace=True)
    organization = serializers.CharField(required=False, allow_blank=True, max_length=200, trim_whitespace=True)
    signup_type = serializers.ChoiceField(required=False, choices=User.SignupType.choices)

    def validate_email(self, value):
        value = value.strip().lower()
        target = self.context["target"]
        if User.objects.filter(email__iexact=value).exclude(pk=target.pk).exists():
            raise serializers.ValidationError("Another account already uses this email.")
        return value


class ReasonSerializer(serializers.Serializer):
    reason = serializers.CharField(min_length=3, max_length=500, trim_whitespace=True)


class OptionalReasonSerializer(serializers.Serializer):
    reason = serializers.CharField(required=False, allow_blank=True, max_length=500, default="")


class RoleChangeSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=User.Role.choices)
    reason = serializers.CharField(required=False, allow_blank=True, max_length=500, default="")


class AuditLogSerializer(serializers.ModelSerializer):
    actor = serializers.SerializerMethodField()

    class Meta:
        model = AuditLog
        fields = ["id", "actor", "action", "target_type", "target_id", "meta", "ip_address", "created_at"]

    def get_actor(self, obj):
        a = obj.actor
        return {"id": str(a.id), "full_name": a.full_name, "email": a.email} if a else None


def _who(u):
    return {"id": str(u.id), "full_name": u.full_name, "email": u.email} if u else None


class SessionSerializer(serializers.ModelSerializer):
    current = serializers.SerializerMethodField()

    class Meta:
        model = UserSession
        fields = ["id", "ip_address", "user_agent", "created_at", "last_seen_at", "expires_at", "current"]

    def get_current(self, obj) -> bool:
        return obj.pk == self.context.get("current_sid")


class AdminSessionSerializer(serializers.ModelSerializer):
    user = serializers.SerializerMethodField()
    revoked_by = serializers.SerializerMethodField()
    is_active = serializers.BooleanField(read_only=True)

    class Meta:
        model = UserSession
        fields = [
            "id", "user", "ip_address", "user_agent", "created_at", "last_seen_at", "expires_at",
            "is_active", "revoked_at", "revoked_by", "revoke_reason",
        ]

    def get_user(self, obj) -> dict | None:
        return {**_who(obj.user), "role": obj.user.role}

    def get_revoked_by(self, obj) -> dict | None:
        return _who(obj.revoked_by)


class LoginAttemptSerializer(serializers.ModelSerializer):
    user = serializers.SerializerMethodField()

    class Meta:
        model = LoginAttempt
        fields = ["id", "email", "user", "ip_address", "user_agent", "result", "created_at"]

    def get_user(self, obj) -> dict | None:
        return _who(obj.user)
