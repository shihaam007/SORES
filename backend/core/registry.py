"""
Dejinta guud ee platform-ka (System Settings).

Furayaal aan halkan ku qornayn lama kaydin karo. Mid kasta wuxuu leeyahay nooc, qiime asal ah
(default), xad, iyo haddii uu dadweynaha u furan yahay (`public` -> GET public/settings).
Akhrinta: `get_setting("key")` (cache 30s, waa la nadiifiyaa marka la beddelo).
"""

from dataclasses import dataclass, field

from django.core.cache import cache
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import validate_email

CACHE_KEY = "sores:system-settings"
CACHE_SECONDS = 30


@dataclass(frozen=True)
class Spec:
    type: type
    default: object
    public: bool = False
    group: str = "general"
    min: int | None = None
    max: int | None = None
    choices: tuple = field(default_factory=tuple)
    max_length: int = 500
    email: bool = False

    def clean(self, value):
        if self.type is bool:
            if not isinstance(value, bool):
                raise ValueError("Must be true or false.")
            return value
        if self.type is int:
            if isinstance(value, bool) or not isinstance(value, int):
                raise ValueError("Must be a whole number.")
            if self.min is not None and value < self.min:
                raise ValueError(f"Must be at least {self.min}.")
            if self.max is not None and value > self.max:
                raise ValueError(f"Must be at most {self.max}.")
            return value
        if not isinstance(value, str):
            raise ValueError("Must be text.")
        value = value.strip()
        if len(value) > self.max_length:
            raise ValueError(f"At most {self.max_length} characters.")
        if self.choices and value not in self.choices:
            raise ValueError(f"Must be one of: {', '.join(self.choices)}.")
        if self.email and value:
            try:
                validate_email(value)
            except DjangoValidationError:
                raise ValueError("Enter a valid email address.") from None
        return value


SETTINGS: dict[str, Spec] = {
    # Guud
    "platform_name": Spec(str, "SORES", public=True, max_length=80),
    "support_email": Spec(str, "", public=True, email=True, max_length=254),
    "default_locale": Spec(str, "en", public=True, choices=("en", "so", "ar")),
    # Galitaanka
    "allow_registration": Spec(bool, True, public=True, group="access"),
    "allow_institution_requests": Spec(bool, True, public=True, group="access"),
    "maintenance_mode": Spec(bool, False, public=True, group="access"),
    "maintenance_message": Spec(str, "", public=True, group="access", max_length=300),
    # Xadadka
    "default_form_response_quota": Spec(int, 500, group="limits", min=1, max=1_000_000),
    "max_upload_mb": Spec(int, 20, group="limits", min=1, max=500),
    # Lacag-bixinta: sida qofku u bixinayo qorshe lacag leh (lambarka EVC/Zaad, bangiga, iwm.).
    "payment_instructions": Spec(str, "", public=True, group="billing", max_length=600),
    # Checkout methods a Super Admin has switched off, comma-separated (billing/checkout.py METHODS).
    "disabled_payment_methods": Spec(str, "", group="billing", max_length=200),
    # Amniga
    "login_max_failures": Spec(int, 5, group="security", min=3, max=50),
    "login_lockout_minutes": Spec(int, 15, group="security", min=1, max=1440),
    "login_ip_max_failures": Spec(int, 30, group="security", min=5, max=1000),
    # Ogeysiisyada: WhatsApp (notifications/whatsapp.py). Switch-ka waa halkan (dashboard-ka);
    # URL-ka iyo token-ka API-ga waxay ku jiraan .env-ka serverka oo keliya, database-ka lagama kaydiyo.
    "whatsapp_enabled": Spec(bool, False, group="notifications"),
}


def all_settings() -> dict:
    values = cache.get(CACHE_KEY)
    if values is None:
        from .models import SystemSetting

        stored = dict(SystemSetting.objects.filter(key__in=SETTINGS).values_list("key", "value"))
        values = {key: stored.get(key, spec.default) for key, spec in SETTINGS.items()}
        cache.set(CACHE_KEY, values, CACHE_SECONDS)
    return values


def get_setting(key: str):
    if key not in SETTINGS:
        raise KeyError(key)
    return all_settings()[key]


def public_settings() -> dict:
    values = all_settings()
    return {k: values[k] for k, spec in SETTINGS.items() if spec.public}


def clear_cache():
    cache.delete(CACHE_KEY)
