from rest_framework import serializers

from accounts.models import User

from .models import Broadcast, Notification


def validate_internal_link(value):
    """Kaliya waddooyin gudaha SORES ah (/projects/...) — ma aha link dibadda ah (phishing)."""
    value = (value or "").strip()
    if value and (not value.startswith("/") or value.startswith("//") or "\\" in value):
        raise serializers.ValidationError("Use a path inside SORES, starting with /.")
    return value


class NotificationSerializer(serializers.ModelSerializer):
    is_read = serializers.SerializerMethodField()

    class Meta:
        model = Notification
        fields = ["id", "kind", "title", "body", "link", "is_read", "read_at", "created_at"]
        read_only_fields = fields

    def get_is_read(self, obj) -> bool:
        return obj.read_at is not None


class BroadcastSerializer(serializers.ModelSerializer):
    sent_by = serializers.SerializerMethodField()
    institution = serializers.SerializerMethodField()
    read_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Broadcast
        fields = [
            "id", "title", "body", "link", "audience", "role", "institution", "sent_by",
            "recipients_count", "read_count", "retracted_at", "created_at",
        ]
        read_only_fields = fields

    def get_sent_by(self, obj) -> dict | None:
        u = obj.sent_by
        return {"id": str(u.id), "full_name": u.full_name} if u else None

    def get_institution(self, obj) -> dict | None:
        i = obj.institution
        return {"id": str(i.id), "name": i.name} if i else None


class BroadcastCreateSerializer(serializers.Serializer):
    """
    Platform (Super Admin): audience all | role | institution | users.
    Jaamacad (Institution Admin): audience institution | users — had iyo jeer jaamacaddiisa oo keliya
    (context["institution_id"]); `users` waa inay xubno ka yihiin.
    """

    title = serializers.CharField(max_length=150)
    body = serializers.CharField(max_length=2000)
    link = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")
    audience = serializers.ChoiceField(choices=Broadcast.Audience.choices)
    role = serializers.CharField(max_length=20, required=False, allow_blank=True, default="")
    institution = serializers.UUIDField(required=False, allow_null=True)
    user_ids = serializers.ListField(child=serializers.UUIDField(), required=False, max_length=500, default=list)

    def validate_link(self, value):
        return validate_internal_link(value)

    def validate(self, attrs):
        from institutions.models import Institution, Membership

        scoped_id = self.context.get("institution_id")
        audience = attrs["audience"]
        role = attrs.get("role", "")

        if scoped_id is not None:
            if audience not in (Broadcast.Audience.INSTITUTION, Broadcast.Audience.USERS):
                raise serializers.ValidationError({"audience": "You can only notify members of your university."})
            if attrs.get("institution") and attrs["institution"] != scoped_id:
                raise serializers.ValidationError({"institution": "You can only notify your own university."})
            attrs["institution"] = Institution.objects.get(pk=scoped_id)
        elif audience == Broadcast.Audience.INSTITUTION:
            inst = Institution.objects.filter(pk=attrs.get("institution"), status=Institution.Status.APPROVED).first()
            if inst is None:
                raise serializers.ValidationError({"institution": "Choose an approved university."})
            attrs["institution"] = inst
        else:
            attrs["institution"] = None

        if audience == Broadcast.Audience.ROLE:
            if role not in User.Role.values:
                raise serializers.ValidationError({"role": "Choose a valid role."})
        elif audience == Broadcast.Audience.INSTITUTION:
            if role and role not in Membership.Role.values:
                raise serializers.ValidationError({"role": "Choose student, lecturer or admin."})
        else:
            attrs["role"] = ""

        if audience == Broadcast.Audience.USERS:
            ids = set(attrs.get("user_ids") or [])
            if not ids:
                raise serializers.ValidationError({"user_ids": "Choose at least one user."})
            allowed = User.objects.filter(pk__in=ids, status=User.Status.ACTIVE)
            if scoped_id is not None:
                allowed = allowed.filter(
                    memberships__institution_id=scoped_id, memberships__status=Membership.Status.ACTIVE
                )
            if allowed.distinct().count() != len(ids):
                raise serializers.ValidationError({"user_ids": "Some of these users cannot be notified."})
            attrs["user_ids"] = list(ids)
        else:
            attrs["user_ids"] = []
        return attrs
