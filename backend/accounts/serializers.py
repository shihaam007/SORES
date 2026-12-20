from django.contrib.auth.password_validation import validate_password
from django.utils.translation import gettext_lazy as _
from rest_framework import serializers

from .models import AuditLog, User


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "email", "full_name", "role", "locale", "date_joined"]
        read_only_fields = ["id", "email", "role", "date_joined"]


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8)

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
        # Is-diiwaangelintu had iyo jeer waa "student"; doorarka kale waxaa bixiya admin.
        return User.objects.create_user(**validated_data)


class AdminUserSerializer(serializers.ModelSerializer):
    status_changed_by = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id", "email", "full_name", "role", "locale",
            "is_active", "status", "status_reason", "status_changed_at", "status_changed_by",
            "date_joined", "last_login",
        ]
        read_only_fields = fields

    def get_status_changed_by(self, obj):
        by = obj.status_changed_by
        return {"id": str(by.id), "full_name": by.full_name, "email": by.email} if by else None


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
