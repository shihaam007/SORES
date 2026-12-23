"""
First-time onboarding (/onboarding): after signing themselves up, people give their name (and an optional
photo) and pick a plan (academic or standard pricing; academic prices need verification). Until then the API answers 403 onboarding_required
(see security.SoresJWTAuthentication), except for the endpoints marked `onboarding_exempt`.

POST onboarding/complete     {full_name, account_kind?, plan, pricing?, billing_period, avatar?,
                              institutional_email?, institution_name?,
                              institution_plan?, institution: {name, domain, country, city, contact_phone, message}?}

account_kind (sector -> type):
    academic: university | student | lecturer      industry: organization | researcher
    student / lecturer  -> personal account on Free; they then join their university (institutions/affiliation.py)
    researcher          -> personal account, the plan chosen here (industry prices)
    university / organization -> the person becomes the admin of a new institution waiting for SORES review
                                 (billing/university.register_for_user); institution_plan = a Plan slug
     The last two send the academic verification request in the same step (academic prices, paid plan);
     a refused request (e.g. a personal email) leaves nothing saved.
GET  public/avatars/<name>   a profile photo (random file name; images only, never served as HTML)
"""

import re

from django.conf import settings
from django.db import transaction
from django.http import FileResponse, Http404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, serializers
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from billing import catalog, verification
from billing.services import start_onboarding_plan
from forms.files import IMAGE_EXT, check_theme_image, extension

from .audit import log_action
from .models import User
from .serializers import UserSerializer

AVATAR_NAME = re.compile(r"^[0-9a-f]{32}\.(png|jpe?g|gif|webp)$")


# account kind -> (sector / account_type, signup_type)
KINDS = {
    "university": ("academic", User.SignupType.UNIVERSITY),
    "student": ("academic", User.SignupType.STUDENT),
    "lecturer": ("academic", User.SignupType.LECTURER),
    "organization": ("industry", User.SignupType.ORGANIZATION),
    "researcher": ("industry", User.SignupType.RESEARCHER),
}
INSTITUTION_KINDS = ("university", "organization")


class InstitutionInfoSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=2, max_length=200)
    domain = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    country = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    city = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    contact_phone = serializers.CharField(max_length=40, required=False, allow_blank=True, default="")
    message = serializers.CharField(max_length=2000, required=False, allow_blank=True, default="")


class OnboardingSerializer(serializers.Serializer):
    full_name = serializers.CharField(min_length=2, max_length=150, trim_whitespace=True)
    # Plan pricing: academic (needs academic verification before it opens) or standard. Sign-up no longer
    # asks "Academic or Industry"; account_type is still accepted from older clients.
    pricing = serializers.ChoiceField(choices=["academic", "standard"], required=False)
    account_type = serializers.ChoiceField(choices=User.AccountType.choices, required=False)
    # "free" = Skip. Prices are never accepted from the browser: they come from billing/catalog.py.
    plan = serializers.ChoiceField(choices=[catalog.FREE_SLUG, *catalog.PLANS], required=False, default=catalog.FREE_SLUG)
    billing_period = serializers.ChoiceField(choices=catalog.PERIODS, default="month")
    avatar = serializers.FileField(required=False, allow_empty_file=False)
    # Academic verification asked in the same step (see billing/verification.py); optional.
    institutional_email = serializers.CharField(max_length=254, required=False, allow_blank=True, default="")
    institution_name = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")
    account_kind = serializers.ChoiceField(choices=list(KINDS), required=False)
    institution_plan = serializers.SlugField(required=False)
    institution = InstitutionInfoSerializer(required=False)

    def validate_avatar(self, f):
        check_theme_image(f)
        return f

    def validate(self, attrs):
        kind = attrs.get("account_kind")
        if kind in ("student", "lecturer"):
            # Personal academic account: starts on Free (upgrades later from the dashboard).
            attrs["plan"], attrs["pricing"] = catalog.FREE_SLUG, "academic"
        elif kind == "researcher":
            attrs["pricing"] = "standard"
        elif kind in INSTITUTION_KINDS:
            if not attrs.get("institution_plan"):
                raise ValidationError({"institution_plan": "Choose a plan."})
            if not attrs.get("institution"):
                raise ValidationError({"institution": {"name": "Enter the name."}})
            attrs["plan"] = catalog.FREE_SLUG
            attrs["pricing"] = "academic" if kind == "university" else "standard"
        if "pricing" in attrs:
            attrs["account_type"] = "academic" if attrs["pricing"] == "academic" else "industry"
        plan = attrs["plan"]
        account_type = attrs.setdefault("account_type", "" if plan == catalog.FREE_SLUG else "academic")
        if plan != catalog.FREE_SLUG and not catalog.is_available(plan, account_type):
            pricing = "academic" if account_type == "academic" else "standard"
            raise ValidationError({"plan": f"{catalog.PLANS[plan]['name']} is not offered with {pricing} pricing."})
        return attrs


class OnboardingCompleteView(APIView):
    onboarding_exempt = True
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    @extend_schema(request=OnboardingSerializer, responses=UserSerializer)
    def post(self, request):
        user = request.user
        if user.onboarding_completed:
            raise ValidationError({"detail": "Your account is already set up."})
        body = OnboardingSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        data = body.validated_data

        kind = data.get("account_kind")
        if kind in INSTITUTION_KINDS:
            return self._institution(request, user, data, kind)

        with transaction.atomic():
            user.full_name = data["full_name"]
            if kind:
                user.signup_type = KINDS[kind][1]
                # Lecturer is a request: the supervisor role comes only when the university approves.
                user.role = User.Role.STUDENT if kind == "student" else User.Role.RESEARCHER
            if data["account_type"]:
                user.account_type = data["account_type"]
            # signup_type "industry" keeps the admin Clients page (Academic / Industry) in step.
            if data["account_type"] == User.AccountType.INDUSTRY:
                user.signup_type = User.SignupType.INDUSTRY
            if "avatar" in data:
                user.avatar = data["avatar"]
            user.onboarding_completed = True
            user.save()
            sub = start_onboarding_plan(user, data["plan"], data["account_type"] or "academic", data["billing_period"],
                                        request=request)
            if verification.required_for(sub) and (data["institutional_email"] or data["institution_name"]):
                # Raises ValidationError (rolling all of this back) for a personal email or a missing name.
                verification.submit(user, institutional_email=data["institutional_email"],
                                    institution_name=data["institution_name"], request=request)
            log_action(user, "user.onboarded", user, request=request, account_type=user.account_type,
                       plan=sub.plan.slug, billing_period=data["billing_period"], subscription_status=sub.status)
        return Response(UserSerializer(user, context={"request": request}).data)

    def _institution(self, request, user, data, kind):
        from billing.models import Plan
        from billing.university import ensure_institution_plans, register_for_user

        ensure_institution_plans()
        plan = Plan.objects.filter(slug=data["institution_plan"]).first()
        if plan is None:
            raise ValidationError({"institution_plan": "Unknown plan."})
        info = data["institution"]
        with transaction.atomic():
            user.full_name = data["full_name"]
            user.account_type = KINDS[kind][0]
            if kind == "organization":
                user.signup_type = User.SignupType.ORGANIZATION
            if "avatar" in data:
                user.avatar = data["avatar"]
            user.onboarding_completed = True
            user.save()
            register_for_user(user, kind=kind, plan=plan, billing_period=data["billing_period"], request=request, **info)
            log_action(user, "user.onboarded", user, request=request, account_type=user.account_type, kind=kind,
                       plan=plan.slug, billing_period=data["billing_period"])
        user.refresh_from_db()
        return Response(UserSerializer(user, context={"request": request}).data)


class AvatarView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes: list = []

    @extend_schema(responses={(200, "image/*"): OpenApiTypes.BINARY})
    def get(self, request, name):
        if not AVATAR_NAME.match(name) or not User.objects.filter(avatar=f"avatars/{name}").exists():
            raise Http404
        path = settings.MEDIA_ROOT / "avatars" / name
        if not path.is_file():
            raise Http404
        res = FileResponse(path.open("rb"), content_type=IMAGE_EXT[extension(name)])
        res["X-Content-Type-Options"] = "nosniff"
        res["Cache-Control"] = "private, max-age=86400"
        return res
