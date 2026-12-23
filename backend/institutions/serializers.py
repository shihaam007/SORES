from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from accounts.models import User
from billing.models import Payment, Plan
from billing.serializers import PlanBriefSerializer
from billing.services import SELF_SERVICE_PROVIDERS
from .models import Institution, Membership

EDITABLE = ["name", "domain", "contact_name", "contact_email", "contact_phone", "country", "city"]


def clean_domain(value):
    return value.strip().lower().lstrip("@")


class SubscriptionBriefSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    plan = PlanBriefSerializer()
    status = serializers.CharField()
    billing_period = serializers.CharField()
    started_at = serializers.DateTimeField()
    current_period_start = serializers.DateTimeField()
    current_period_end = serializers.DateTimeField()
    trial_ends_at = serializers.DateTimeField()
    status_reason = serializers.CharField()
    pending_payment = serializers.SerializerMethodField()

    def get_pending_payment(self, obj) -> dict | None:
        p = obj.payments.filter(status=Payment.Status.PENDING).order_by("-created_at").first()
        if p is None:
            return None
        return {"id": str(p.id), "amount": str(p.amount), "currency": p.currency, "provider": p.provider,
                "reference": p.reference, "created_at": p.created_at.isoformat()}


class InstitutionSerializer(serializers.ModelSerializer):
    members_count = serializers.IntegerField(read_only=True, default=0)
    pending_count = serializers.IntegerField(read_only=True, default=0)
    member_limit = serializers.SerializerMethodField()
    students_count = serializers.IntegerField(read_only=True)
    lecturers_count = serializers.IntegerField(read_only=True)
    admins_count = serializers.IntegerField(read_only=True)
    trial_used = serializers.BooleanField(read_only=True, default=False)
    subscription = serializers.SerializerMethodField()
    decided_by = serializers.SerializerMethodField()

    class Meta:
        model = Institution
        fields = [
            "id", "kind", "name", "slug", "domain", "contact_name", "contact_email", "contact_phone", "country", "city",
            "message", "verified", "status", "rejection_reason", "suspension_reason", "decided_at", "decided_by",
            "students_count", "lecturers_count", "admins_count", "members_count", "pending_count", "member_limit",
            "trial_used", "subscription", "created_at",
        ]

    def get_member_limit(self, obj) -> int | None:
        from .affiliation import member_limit

        return member_limit(obj)

    def get_subscription(self, obj):
        sub = next((s for s in obj.subscriptions.all() if s.status != "cancelled"), None)
        return SubscriptionBriefSerializer(sub).data if sub else None

    def get_decided_by(self, obj):
        d = obj.decided_by
        return {"id": str(d.id), "full_name": d.full_name} if d else None


class _NameUniqueMixin:
    def validate_name(self, value):
        value = value.strip()
        qs = Institution.objects.filter(name__iexact=value).exclude(status=Institution.Status.REJECTED)
        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("A university with this name already exists or is pending.")
        return value

    def validate_domain(self, value):
        return clean_domain(value)


class InstitutionCreateSerializer(_NameUniqueMixin, serializers.ModelSerializer):
    plan = serializers.SlugRelatedField(
        slug_field="slug", queryset=Plan.objects.filter(audience="institution", is_active=True),
        required=False, allow_null=True,
    )

    class Meta:
        model = Institution
        fields = EDITABLE + ["plan"]
        extra_kwargs = {"contact_email": {"required": False}}


class InstitutionUpdateSerializer(_NameUniqueMixin, serializers.ModelSerializer):
    class Meta:
        model = Institution
        fields = EDITABLE + ["verified"]


class PublicInstitutionRegisterSerializer(_NameUniqueMixin, serializers.Serializer):
    """Is-diiwaangelinta jaamacadda: macluumaadka jaamacadda + maamulaha + qorshe + muddo + (tijaabo ama lacag)."""

    kind = serializers.ChoiceField(choices=Institution.Kind.choices, default="university")
    name = serializers.CharField(max_length=200)
    domain = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    country = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    city = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    contact_phone = serializers.CharField(max_length=40, required=False, allow_blank=True, default="")
    message = serializers.CharField(max_length=2000, required=False, allow_blank=True, default="")
    admin_full_name = serializers.CharField(max_length=150)
    admin_email = serializers.EmailField()
    admin_password = serializers.CharField(write_only=True, min_length=8, trim_whitespace=False)
    locale = serializers.ChoiceField(choices=["en", "so", "ar"], required=False, default="en")
    plan = serializers.SlugRelatedField(
        slug_field="slug", queryset=Plan.objects.filter(audience="institution", is_active=True)
    )
    billing_period = serializers.ChoiceField(choices=Plan.Interval.choices)
    start_trial = serializers.BooleanField(required=False, default=False)
    provider = serializers.ChoiceField(choices=[p.value for p in SELF_SERVICE_PROVIDERS], required=False,
                                       allow_blank=True, default="")
    reference = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")

    def validate_admin_email(self, value):
        value = value.lower()
        if User.objects.filter(email=value).exists():
            raise serializers.ValidationError("This email is already registered. Use another email for the university admin.")
        return value

    def validate(self, attrs):
        from django.core.exceptions import ValidationError as DjangoValidationError

        try:
            validate_password(attrs["admin_password"], User(email=attrs["admin_email"], full_name=attrs["admin_full_name"]))
        except DjangoValidationError as e:
            raise serializers.ValidationError({"admin_password": list(e.messages)})
        return attrs


class InstitutionPaymentSerializer(serializers.Serializer):
    plan = serializers.SlugRelatedField(
        slug_field="slug", queryset=Plan.objects.filter(audience="institution", is_active=True, price__gt=0),
        required=False, allow_null=True,
    )
    billing_period = serializers.ChoiceField(choices=Plan.Interval.choices)
    provider = serializers.ChoiceField(choices=[p.value for p in SELF_SERVICE_PROVIDERS])
    reference = serializers.CharField(max_length=120)


class ApproveSerializer(serializers.Serializer):
    plan = serializers.SlugRelatedField(
        slug_field="slug", queryset=Plan.objects.filter(audience="institution", is_active=True),
        required=False, allow_null=True,
    )


class UniversityAdminSerializer(serializers.Serializer):
    email = serializers.EmailField()
    full_name = serializers.CharField(max_length=150, required=False, allow_blank=False)


class MemberSerializer(serializers.ModelSerializer):
    user = serializers.SerializerMethodField()
    department = serializers.SerializerMethodField()

    class Meta:
        model = Membership
        fields = ["id", "user", "role", "status", "department", "verified_email", "note", "decided_at", "created_at"]

    def get_department(self, obj) -> dict | None:
        d = obj.department
        return {"id": str(d.id), "name": d.name} if d else None

    def get_user(self, obj):
        u = obj.user
        return {"id": str(u.id), "full_name": u.full_name, "email": u.email}
