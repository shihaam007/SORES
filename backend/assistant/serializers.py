from rest_framework import serializers

MAX_MESSAGES = 40
MAX_CHARS = 8000


class ChatMessageSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=["user", "assistant"])
    content = serializers.CharField(max_length=MAX_CHARS, trim_whitespace=True)


class ChatRequestSerializer(serializers.Serializer):
    messages = ChatMessageSerializer(many=True, allow_empty=False)

    def validate_messages(self, value):
        value = value[-MAX_MESSAGES:]
        # The conversation sent to Claude must start and end with a user turn.
        while value and value[0]["role"] != "user":
            value = value[1:]
        if not value or value[-1]["role"] != "user":
            raise serializers.ValidationError("The last message must come from the user.")
        return value
