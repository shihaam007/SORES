from rest_framework import serializers

from billing.models import Plan
from billing.serializers import PlanBriefSerializer
from .models import Institution, Membership

EDITABLE = ["name", "domain", "contact_name", "contact_email", "contact_phone", "country", "city"]


def clean_domain(value):
    return value.strip().lower().lstrip("@")


class SubscriptionBriefSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    plan = PlanBriefSerializer()
    status = serializers.CharField()
    current_period_end = serializers.DateTimeField()
    status_reason = serializers.CharField()


class InstitutionSerializer(serializers.ModelSerializer):
    students_count = serializers.IntegerField(read_only=True)
    lecturers_count = serializers.IntegerField(read_only=True)
    admins_count = serializers.IntegerField(read_only=True)
    subscription = serializers.SerializerMethodField()
    decided_by = serializers.SerializerMethodField()

    class Meta:
        model = Institution
        fields = [
            "id", "name", "slug", "domain", "contact_name", "contact_email", "contact_phone", "country", "city",
            "message", "verified", "status", "rejection_reason", "decided_at", "decided_by",
            "students_count", "lecturers_count", "admins_count", "subscription", "created_at",
        ]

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


class PublicInstitutionRegisterSerializer(_NameUniqueMixin, serializers.ModelSerializer):
    class Meta:
        model = Institution
        fields = ["name", "domain", "contact_name", "contact_email", "contact_phone", "country", "city", "message"]
        extra_kwargs = {"contact_name": {"required": True}, "contact_email": {"required": True}}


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

    class Meta:
        model = Membership
        fields = ["id", "user", "role", "status", "created_at"]

    def get_user(self, obj):
        u = obj.user
        return {"id": str(u.id), "full_name": u.full_name, "email": u.email}
