from django.db.models import Count, Q
from django.utils import timezone
from django.utils.text import slugify
from rest_framework import serializers

from .models import LIMIT_KEYS, Payment, Plan, Subscription


class PlanSerializer(serializers.ModelSerializer):
    is_free = serializers.BooleanField(read_only=True)
    subscribers_count = serializers.SerializerMethodField()
    slug = serializers.SlugField(required=False)

    class Meta:
        model = Plan
        fields = [
            "id", "name", "slug", "description", "audience", "segment", "price", "yearly_price", "trial_enabled", "currency",
            "interval", "limits", "features", "is_active", "is_free", "subscribers_count", "created_at",
        ]
        read_only_fields = ["id", "created_at"]

    def get_subscribers_count(self, obj):
        n = getattr(obj, "subscribers_count", None)
        return n if n is not None else obj.subscriptions.exclude(status="cancelled").count()

    def validate_price(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError("Price cannot be negative.")
        return value

    def validate_yearly_price(self, value):
        if value is not None and value <= 0:
            raise serializers.ValidationError("The yearly price must be more than 0.")
        return value

    def validate_currency(self, value):
        value = value.upper()
        if len(value) != 3 or not value.isalpha():
            raise serializers.ValidationError("Use a 3-letter currency code, e.g. USD.")
        return value

    def validate_limits(self, value):
        if not isinstance(value, dict):
            raise serializers.ValidationError("Limits must be an object.")
        unknown = set(value) - set(LIMIT_KEYS)
        if unknown:
            raise serializers.ValidationError(f"Unknown limit(s): {', '.join(sorted(unknown))}. Allowed: {', '.join(LIMIT_KEYS)}.")
        for k, v in value.items():
            if v is not None and (isinstance(v, bool) or not isinstance(v, int) or v < 0):
                raise serializers.ValidationError(f"'{k}' must be a whole number >= 0, or null for unlimited.")
        return value

    def validate_features(self, value):
        if not isinstance(value, dict) or any(not isinstance(v, bool) for v in value.values()):
            raise serializers.ValidationError("Features must be an object of true/false flags.")
        return value

    def validate(self, attrs):
        if self.instance is None:
            slug = attrs.get("slug") or slugify(attrs.get("name", ""))
            if not slug:
                raise serializers.ValidationError({"name": "A name is required."})
            attrs["slug"] = slug
        if "slug" in attrs and Plan.objects.exclude(pk=getattr(self.instance, "pk", None)).filter(slug=attrs["slug"]).exists():
            raise serializers.ValidationError({"slug": "This slug is already used."})
        audience = attrs.get("audience", getattr(self.instance, "audience", Plan.Audience.INDIVIDUAL))
        if audience == Plan.Audience.INSTITUTION:
            # Jaamacadaha: ma jiro qorshe bilaash ah oo joogto ah (tijaabada 3 maalmood ayaa ka beddel ah).
            if "price" in attrs and attrs["price"] is not None and attrs["price"] == 0:
                raise serializers.ValidationError({"price": "University plans cannot be free. Use the free trial instead."})
        else:
            if attrs.get("trial_enabled"):
                raise serializers.ValidationError({"trial_enabled": "The free trial is only for university plans."})
        if self.instance and "audience" in attrs and attrs["audience"] != self.instance.audience:
            if self.instance.subscriptions.exists():
                raise serializers.ValidationError({"audience": "Cannot change audience of a plan that has subscriptions."})
        return attrs


def _owner(sub):
    if sub.institution_id:
        return {"type": "institution", "id": str(sub.institution_id), "name": sub.institution.name, "email": sub.institution.contact_email}
    return {"type": "user", "id": str(sub.user_id), "name": sub.user.full_name, "email": sub.user.email}


class PlanBriefSerializer(serializers.ModelSerializer):
    class Meta:
        model = Plan
        fields = ["id", "name", "slug", "price", "yearly_price", "currency", "interval", "is_free"]


class SubscriptionSerializer(serializers.ModelSerializer):
    owner = serializers.SerializerMethodField()
    plan = PlanBriefSerializer(read_only=True)
    period_expired = serializers.SerializerMethodField()
    latest_payment_status = serializers.SerializerMethodField()
    pending_payment = serializers.SerializerMethodField()
    billing_period = serializers.SerializerMethodField()

    class Meta:
        model = Subscription
        fields = [
            "id", "owner", "plan", "status", "billing_period", "started_at", "current_period_start",
            "current_period_end", "trial_ends_at", "period_expired", "status_reason", "cancelled_at",
            "latest_payment_status", "pending_payment", "created_at",
        ]

    def get_billing_period(self, obj) -> str:
        return obj.billing_period or obj.plan.interval

    def get_pending_payment(self, obj) -> dict | None:
        p = next((p for p in obj.payments.all() if p.status == "pending"), None)
        if p is None:
            return None
        return {"id": str(p.id), "amount": str(p.amount), "currency": p.currency, "provider": p.provider,
                "reference": p.reference, "created_at": p.created_at.isoformat()}

    def get_owner(self, obj):
        return _owner(obj)

    def get_period_expired(self, obj):
        return bool(obj.current_period_end and obj.current_period_end < timezone.now() and obj.status == "active")

    def get_latest_payment_status(self, obj):
        payments = list(obj.payments.all())  # prefetched, ordered newest first
        return payments[0].status if payments else None


class SubscriptionCreateSerializer(serializers.Serializer):
    owner_type = serializers.ChoiceField(choices=["user", "institution"])
    owner_id = serializers.UUIDField()
    plan = serializers.PrimaryKeyRelatedField(queryset=Plan.objects.all())
    period_end = serializers.DateTimeField(required=False, allow_null=True)


class ChangePlanSerializer(serializers.Serializer):
    plan = serializers.PrimaryKeyRelatedField(queryset=Plan.objects.all())


class PaymentSerializer(serializers.ModelSerializer):
    subscription_label = serializers.SerializerMethodField()
    recorded_by = serializers.SerializerMethodField()
    amount = serializers.DecimalField(max_digits=10, decimal_places=2, required=False, min_value=0)

    class Meta:
        model = Payment
        fields = [
            "id", "product", "subscription", "subscription_label", "provider", "amount", "currency", "status",
            "reference", "note", "paid_at", "recorded_by", "created_at",
            "gateway", "merchant_reference", "gateway_transaction_id", "gateway_status", "failure_reason",
            "payer_account", "verified_at",
        ]
        read_only_fields = [
            "id", "product", "paid_at", "created_at", "gateway", "merchant_reference", "gateway_transaction_id",
            "gateway_status", "failure_reason", "payer_account", "verified_at",
        ]
        # Payments an admin records by hand are always for a plan (product payments come from checkout).
        extra_kwargs = {"currency": {"required": False}, "subscription": {"required": True, "allow_null": False}}

    def get_subscription_label(self, obj):
        sub = obj.subscription
        if sub is None:  # one-time product payment (billing/products.py): buyer + product name
            from .products import label

            return {"owner": obj.user.full_name if obj.user else "", "plan": label(obj)}
        return {"owner": _owner(sub)["name"], "plan": sub.plan.name}

    def get_recorded_by(self, obj):
        r = obj.recorded_by
        return {"id": str(r.id), "full_name": r.full_name} if r else None

    def validate(self, attrs):
        sub = attrs["subscription"]
        if "amount" not in attrs:
            if sub.plan.price is None:
                raise serializers.ValidationError({"amount": "Amount is required for custom-priced plans."})
            attrs["amount"] = sub.plan.price
        attrs.setdefault("currency", sub.plan.currency)
        attrs["currency"] = attrs["currency"].upper()
        return attrs


class PaymentStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Payment.Status.choices)
    note = serializers.CharField(required=False, allow_blank=True, max_length=500, default="")


def plans_queryset():
    return Plan.objects.annotate(subscribers_count=Count("subscriptions", filter=~Q(subscriptions__status="cancelled")))


class PublicPlanSerializer(serializers.ModelSerializer):
    """Qorshe sida isticmaalaha loo tuso (subscribers_count iyo is_active lama muujiyo)."""

    is_free = serializers.BooleanField(read_only=True)

    class Meta:
        model = Plan
        fields = ["id", "name", "slug", "description", "price", "currency", "interval", "limits", "features", "is_free"]
        read_only_fields = fields


class ChoosePlanSerializer(serializers.Serializer):
    plan = serializers.SlugRelatedField(
        slug_field="slug", queryset=Plan.objects.filter(audience=Plan.Audience.INDIVIDUAL, is_active=True)
    )
    billing_period = serializers.ChoiceField(choices=Plan.Interval.choices, required=False, default="")
    provider = serializers.CharField(max_length=12, required=False, allow_blank=True, default="")
    reference = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
