from django.conf import settings
from django.db import models
from django.db.models import Q

from accounts.models import TimeStampedModel

# Xadadka la ogol yahay ee `Plan.limits` (null = aan xad lahayn).
LIMIT_KEYS = (
    "max_projects",
    "max_forms",
    "max_responses_per_month",
    "max_collaborators",
    "max_responses_per_form",
    "ai_searches_per_month",
    "pdf_chats",
    "storage_gb",
    "seats",
)


class Plan(TimeStampedModel):
    class Audience(models.TextChoices):
        INDIVIDUAL = "individual", "Individual"
        INSTITUTION = "institution", "Institution"

    class Interval(models.TextChoices):
        MONTH = "month", "Monthly"
        YEAR = "year", "Yearly"

    class Segment(models.TextChoices):
        ACADEMIC = "academic", "Academic"
        INDUSTRY = "industry", "Industry"

    name = models.CharField(max_length=80)
    slug = models.SlugField(unique=True)
    description = models.TextField(blank=True, default="")
    audience = models.CharField(max_length=12, choices=Audience.choices, default=Audience.INDIVIDUAL)
    # Bogga qiimayaasha: Academic (arday, cilmi-baare, jaamacad) ama Industry (shirkado, hay'ado). Admin-ka ayaa dooranaya.
    segment = models.CharField(max_length=10, choices=Segment.choices, default=Segment.ACADEMIC, db_default="academic")
    price = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)  # null = qiime gaar ah (custom)
    # Jaamacadaha: `price` = bishii, `yearly_price` = sannadkii (inta badan qiimo dhimis). null = sannadle ma jiro.
    yearly_price = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    # Jaamacadaha: 3 maalmood oo tijaabo bilaash ah ayaa la ogol yahay (mar keliya jaamacad kasta).
    trial_enabled = models.BooleanField(default=False)
    currency = models.CharField(max_length=3, default="USD")
    interval = models.CharField(max_length=5, choices=Interval.choices, default=Interval.MONTH)
    limits = models.JSONField(default=dict, blank=True)  # eeg LIMIT_KEYS
    features = models.JSONField(default=dict, blank=True)  # feature flags: {"ai_report": true}
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "plans"
        ordering = ["audience", "price", "name"]

    def __str__(self):
        return self.name

    @property
    def is_free(self):
        return self.price is not None and self.price == 0


class Subscription(TimeStampedModel):
    class Status(models.TextChoices):
        TRIAL = "trial", "Trial"
        PENDING_PAYMENT = "pending_payment", "Pending payment"
        PENDING_VERIFICATION = "pending_verification", "Pending verification"
        ACTIVE = "active", "Active"
        REJECTED = "rejected", "Rejected"
        SUSPENDED = "suspended", "Suspended"
        EXPIRED = "expired", "Expired"
        CANCELLED = "cancelled", "Cancelled"

    plan = models.ForeignKey(Plan, on_delete=models.PROTECT, related_name="subscriptions")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.CASCADE, related_name="subscriptions"
    )
    institution = models.ForeignKey(
        "institutions.Institution", null=True, blank=True, on_delete=models.CASCADE, related_name="subscriptions"
    )
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE, db_index=True)
    # month | year — muddada lacag-bixinta (jaamacadaha); "" = plan.interval
    billing_period = models.CharField(max_length=5, choices=Plan.Interval.choices, blank=True, default="")
    trial_ends_at = models.DateTimeField(null=True, blank=True)
    started_at = models.DateTimeField()
    current_period_start = models.DateTimeField()
    current_period_end = models.DateTimeField(null=True, blank=True)  # null = aan dhammaan (free)
    status_reason = models.TextField(blank=True, default="")
    # Scale is priced per user: how many users this subscription pays for (1 for every other plan).
    seats = models.PositiveIntegerField(default=1)
    cancelled_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "subscriptions"
        ordering = ["-created_at"]
        constraints = [
            # Hal milkiile (user XOR institution)
            models.CheckConstraint(
                condition=Q(user__isnull=False, institution__isnull=True) | Q(user__isnull=True, institution__isnull=False),
                name="subscription_single_owner",
            ),
            # Hal subscription oo "hadda jira" (aan la joojin) milkiile kasta
            models.UniqueConstraint(
                fields=["user"], condition=~Q(status="cancelled") & Q(user__isnull=False), name="uniq_current_sub_user"
            ),
            models.UniqueConstraint(
                fields=["institution"],
                condition=~Q(status="cancelled") & Q(institution__isnull=False),
                name="uniq_current_sub_institution",
            ),
        ]

    @property
    def owner(self):
        return self.institution or self.user


class TrialRecord(models.Model):
    """
    Raadka tijaabada bilaashka ah (domain, email, magac). Waa la hayaa xitaa haddii jaamacadda la
    tirtiro ama la diido, si aan tijaabo labaad loogu helin akoon cusub oo isla jaamacaddaas ah.
    """

    class Kind(models.TextChoices):
        DOMAIN = "domain", "Domain"
        EMAIL = "email", "Email"
        NAME = "name", "Name"

    kind = models.CharField(max_length=6, choices=Kind.choices)
    value = models.CharField(max_length=254)
    institution = models.ForeignKey(
        "institutions.Institution", null=True, blank=True, on_delete=models.SET_NULL, related_name="trial_records"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "trial_records"
        constraints = [models.UniqueConstraint(fields=["kind", "value"], name="uniq_trial_record")]

    def __str__(self):
        return f"{self.kind}:{self.value}"


class Payment(TimeStampedModel):
    class Provider(models.TextChoices):
        WAAFI_EVC = "waafi_evc", "EVC Plus (Waafi)"
        ZAAD = "zaad", "Zaad"
        SAHAL = "sahal", "Sahal"
        STRIPE = "stripe", "Card (Stripe)"
        CARD = "card", "Card (Visa / Mastercard)"
        CASH = "cash", "Cash / bank transfer"
        MANUAL = "manual", "Manual"

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        PAID = "paid", "Paid"
        FAILED = "failed", "Failed"
        CANCELLED = "cancelled", "Cancelled"
        REFUNDED = "refunded", "Refunded"

    class Product(models.TextChoices):
        PLAN = "plan", "Plan"
        THESIS_AGENT = "thesis_agent", "AI Thesis Agent"

    # What the payment is for. A plan payment always has a subscription; a one-time product (the AI
    # Thesis Agent, thesis/checkout.py) has none and names its buyer in `user` instead.
    product = models.CharField(max_length=20, choices=Product.choices, default=Product.PLAN, db_default="plan",
                               db_index=True)
    subscription = models.ForeignKey(Subscription, on_delete=models.CASCADE, related_name="payments",
                                     null=True, blank=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.CASCADE,
                             related_name="product_payments")
    provider = models.CharField(max_length=12, choices=Provider.choices, default=Provider.MANUAL)
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    currency = models.CharField(max_length=3, default="USD")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING, db_index=True)
    reference = models.CharField(max_length=120, blank=True, default="")
    note = models.TextField(blank=True, default="")
    paid_at = models.DateTimeField(null=True, blank=True)
    recorded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    # Online checkout (billing/checkout.py). Empty for payments an admin records by hand.
    gateway = models.CharField(max_length=20, blank=True, default="")  # "waafipay"
    # Our own unique reference sent to the gateway (its referenceId); never reused.
    merchant_reference = models.CharField(max_length=40, null=True, blank=True, unique=True)
    gateway_transaction_id = models.CharField(max_length=64, blank=True, default="")
    gateway_status = models.CharField(max_length=40, blank=True, default="")
    failure_reason = models.CharField(max_length=300, blank=True, default="")
    payer_account = models.CharField(max_length=32, blank=True, default="")  # masked phone, e.g. 2526****111
    checkout_url = models.URLField(max_length=500, blank=True, default="")
    # When the server last confirmed the status with the gateway (never from the browser).
    verified_at = models.DateTimeField(null=True, blank=True)
    checked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "payments"
        ordering = ["-created_at"]
        constraints = [
            # One gateway transaction can pay for one payment only.
            models.UniqueConstraint(
                fields=["gateway", "gateway_transaction_id"], condition=~Q(gateway_transaction_id=""),
                name="uniq_gateway_transaction",
            ),
            # Plan payments need their subscription; product payments need their buyer.
            models.CheckConstraint(
                condition=(Q(product="plan") & Q(subscription__isnull=False))
                | (~Q(product="plan") & Q(user__isnull=False)),
                name="payment_product_owner",
            ),
        ]

    @property
    def is_product(self):
        return self.product != self.Product.PLAN


class PaymentEvent(models.Model):
    """A verified notification from a payment gateway (webhook). event_id makes retries harmless."""

    gateway = models.CharField(max_length=20)
    event_id = models.CharField(max_length=100)
    event = models.CharField(max_length=40, blank=True, default="")
    payment = models.ForeignKey(Payment, null=True, blank=True, on_delete=models.SET_NULL, related_name="events")
    payload = models.JSONField(default=dict, blank=True)
    outcome = models.CharField(max_length=60, blank=True, default="")
    received_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "payment_events"
        ordering = ["-received_at"]
        constraints = [models.UniqueConstraint(fields=["gateway", "event_id"], name="uniq_payment_event")]


class AcademicVerification(TimeStampedModel):
    """
    Proof that someone may pay academic prices (billing/verification.py). Separate from the subscription
    and the payment: an academic-priced plan opens only when it is paid AND this is verified.
    One per person; a rejected request can be sent again (back to pending).
    """

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        VERIFIED = "verified", "Verified"
        REJECTED = "rejected", "Rejected"

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="academic_verification")
    institutional_email = models.EmailField(max_length=254)
    institution_name = models.CharField(max_length=200)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING, db_index=True)
    # The email's domain matches a university registered on SORES (a hint for the reviewer, not proof).
    domain_match = models.ForeignKey(
        "institutions.Institution", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    review_note = models.CharField(max_length=500, blank=True, default="")
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    submitted_at = models.DateTimeField()

    class Meta:
        db_table = "academic_verifications"
        ordering = ["-submitted_at"]
