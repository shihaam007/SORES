from rest_framework import serializers

from accounts.models import User

from .models import SupportTicket, TicketMessage


def _who(u):
    return {"id": str(u.id), "full_name": u.full_name, "email": u.email} if u else None


class MessageSerializer(serializers.ModelSerializer):
    author = serializers.SerializerMethodField()

    class Meta:
        model = TicketMessage
        fields = ["id", "author", "body", "from_staff", "internal", "created_at"]

    def get_author(self, obj) -> dict | None:
        if obj.from_staff and not self.context.get("staff"):
            # Qofka codsaday wuxuu arkaa "SORES Support" — ma aha email-ka shaqaalaha.
            return {"id": None, "full_name": "SORES Support", "email": ""}
        return _who(obj.author)


class TicketSerializer(serializers.ModelSerializer):
    reference = serializers.CharField(read_only=True)
    requester = serializers.SerializerMethodField()
    assigned_to = serializers.SerializerMethodField()
    institution = serializers.SerializerMethodField()
    messages = serializers.SerializerMethodField()

    class Meta:
        model = SupportTicket
        fields = [
            "id", "reference", "subject", "category", "priority", "status", "requester", "institution",
            "assigned_to", "last_activity_at", "resolved_at", "created_at", "messages",
        ]

    def get_requester(self, obj) -> dict | None:
        return _who(obj.requester)

    def get_assigned_to(self, obj) -> dict | None:
        if not self.context.get("staff"):
            return None
        return _who(obj.assigned_to)

    def get_institution(self, obj) -> dict | None:
        i = obj.institution
        return {"id": str(i.id), "name": i.name} if i else None

    def get_messages(self, obj) -> list:
        if not self.context.get("with_messages"):
            return []
        msgs = obj.messages.select_related("author")
        if not self.context.get("staff"):
            msgs = msgs.filter(internal=False)
        return MessageSerializer(msgs, many=True, context=self.context).data


class TicketCreateSerializer(serializers.Serializer):
    subject = serializers.CharField(min_length=3, max_length=200)
    category = serializers.ChoiceField(choices=SupportTicket.Category.choices, default=SupportTicket.Category.TECHNICAL)
    # Qofka caadiga ah "urgent" ma dooran karo.
    priority = serializers.ChoiceField(choices=["low", "normal", "high"], default="normal")
    body = serializers.CharField(min_length=5, max_length=5000)


class ReplySerializer(serializers.Serializer):
    body = serializers.CharField(min_length=1, max_length=5000)


class StaffReplySerializer(ReplySerializer):
    internal = serializers.BooleanField(default=False)
    status = serializers.ChoiceField(choices=SupportTicket.Status.choices, required=False)


class TicketUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=SupportTicket.Status.choices, required=False)
    priority = serializers.ChoiceField(choices=SupportTicket.Priority.choices, required=False)
    category = serializers.ChoiceField(choices=SupportTicket.Category.choices, required=False)


class AssignSerializer(serializers.Serializer):
    assigned_to = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.filter(role=User.Role.SUPER_ADMIN, status=User.Status.ACTIVE), allow_null=True
    )
