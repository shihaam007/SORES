"""
SORES API — Django settings.

Qiimayaasha xasaasiga ah (SECRET_KEY, DATABASE_URL) waxay ka yimaadaan .env
Database-ku waa Neon (PostgreSQL). Haddii DATABASE_URL la waayo, SQLite ayaa
loo isticmaalaa horumarinta deg-degga ah.
"""

import os
from datetime import timedelta
from pathlib import Path

import dj_database_url
from corsheaders.defaults import default_headers
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def env_list(name, default=""):
    return [v.strip() for v in os.getenv(name, default).split(",") if v.strip()]


# Furaha default-ka ah waa horumarin keliya. JWT (HS256) wuxuu u baahan yahay ugu yaraan 32 bytes.
_DEV_SECRET_KEY = "dev-only-insecure-key-change-me-0123456789"
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY") or _DEV_SECRET_KEY
DEBUG = os.getenv("DJANGO_DEBUG", "True").lower() == "true"
if not DEBUG and SECRET_KEY == _DEV_SECRET_KEY:
    from django.core.exceptions import ImproperlyConfigured

    raise ImproperlyConfigured("Set DJANGO_SECRET_KEY (50+ random characters) when DJANGO_DEBUG is False.")
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")


INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # third-party
    "rest_framework",
    "rest_framework_simplejwt",
    "corsheaders",
    "django_filters",
    "drf_spectacular",
    # SORES apps
    "accounts",
    "institutions",
    "billing",
    "core",
    "notifications",
    "research",
    "support",
    "repositories",
    "assistant",
    "forms",
    "thesis",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    # A short drop to Neon: retry the connect, else a clear 503 instead of a bare 500.
    "core.middleware.DatabaseUnavailableMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    # Picks the response language from the Accept-Language header sent by the frontend.
    "django.middleware.locale.LocaleMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"


# Database — Neon PostgreSQL
DATABASE_URL = os.getenv("DATABASE_URL")
if DATABASE_URL:
    DATABASES = {
        "default": dj_database_url.parse(
            DATABASE_URL,
            conn_max_age=60,
            conn_health_checks=True,
            # Neon needs SSL; a Postgres on the same server (Docker) can set DATABASE_SSL=disable.
            ssl_require=os.getenv("DATABASE_SSL", "require").lower() != "disable",
        )
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }


AUTH_USER_MODEL = "accounts.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]


LANGUAGE_CODE = "en"
# Languages Django has its own translations for. Somali (a UI language too) has none,
# so Somali requests get Django's messages in English.
LANGUAGES = [("en", "English"), ("ar", "Arabic")]
TIME_ZONE = "Africa/Mogadishu"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

# Uploaded files (research attachments). They are NOT served publicly: downloads go
# through an authenticated API endpoint that checks who may see the research.
MEDIA_ROOT = Path(os.getenv("MEDIA_ROOT", BASE_DIR / "media"))
MEDIA_URL = "/media/"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"


# REST framework + JWT
REST_FRAMEWORK = {
    # JWT + hubinta session-ka (revoked = 401) + maintenance mode — eeg accounts/security.py
    "DEFAULT_AUTHENTICATION_CLASSES": ("accounts.security.SoresJWTAuthentication",),
    "DEFAULT_PERMISSION_CLASSES": ("rest_framework.permissions.IsAuthenticated",),
    "DEFAULT_THROTTLE_RATES": {"institution_register": "10/hour", "support_ticket_create": "20/day", "form_submit": "60/hour", "paper_file": "30/hour",
                               "admin_otp": "30/hour", "register": "30/hour", "google_login": "60/hour", "form_view": "120/hour",
                               "thesis_generate": "60/hour"},
    "DEFAULT_FILTER_BACKENDS": ("django_filters.rest_framework.DjangoFilterBackend",),
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    # One proxy (Caddy) sits in front: only the address it adds counts, so a made-up X-Forwarded-For
    # cannot get around the rate limits. accounts/audit.py: client_ip follows the same rule.
    "NUM_PROXIES": 1,
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=30),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": True,  # auth/refresh (accounts.views.RefreshView) ayaa sameeya
    "UPDATE_LAST_LOGIN": True,
}

SPECTACULAR_SETTINGS = {
    "TITLE": "SORES API",
    "DESCRIPTION": "Somali Researchers — API v1",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
}

# Production (DEBUG off): the site is served over HTTPS only, behind Caddy.
if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_HSTS_SECONDS = 60 * 60 * 24 * 365
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    X_FRAME_OPTIONS = "DENY"
    # Shared by all gunicorn workers: with the default per-process memory every worker counted on its own,
    # so rate limits and the daily OpenAlex budget were really three times higher.
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.filebased.FileBasedCache",
            "LOCATION": os.getenv("CACHE_DIR", "/tmp/sores-cache"),
            "OPTIONS": {"MAX_ENTRIES": 20000},
        }
    }

CORS_ALLOWED_ORIGINS = env_list("CORS_ALLOWED_ORIGINS", "http://localhost:3000")
# Public forms send a per-browser token for the "limit to 1 response" check (forms/public_views.py).
CORS_ALLOW_HEADERS = (*default_headers, "x-respondent-token")


# Payments (billing/gateways.py). Secrets live only here, from the environment (backend/.env):
# never in the database, the frontend or git. Without them the WaafiPay methods show as unavailable.
WAAFIPAY = {
    "ENV": os.getenv("WAAFIPAY_ENV", "sandbox"),  # sandbox | production
    "MERCHANT_UID": os.getenv("WAAFIPAY_MERCHANT_UID", ""),
    "STORE_ID": os.getenv("WAAFIPAY_STORE_ID", ""),
    "HPP_KEY": os.getenv("WAAFIPAY_HPP_KEY", ""),
    # Returned once by WEBHOOK_REGISTER; signs every webhook (HMAC-SHA256).
    "WEBHOOK_SECRET": os.getenv("WAAFIPAY_WEBHOOK_SECRET", ""),
    # The paymentMethod value WaafiPay gives you for card payments on the hosted page (not in its public docs).
    "CARD_METHOD": os.getenv("WAAFIPAY_CARD_METHOD", ""),
}
# Where the gateway sends the browser back (this API) and where we then send people (the web app).
PUBLIC_API_URL = os.getenv("PUBLIC_API_URL", "http://localhost:8000/api/v1").rstrip("/")
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:3000").rstrip("/")
# Academic prices asking for an academic verification (billing/verification.py). Off: choosing a plan goes
# straight to checkout and the plan opens once the payment is confirmed.
# Paper search on the Search page (research/papers.py). Kept only in backend/.env, never in git.
OPENALEX_API_KEY = os.getenv("OPENALEX_API_KEY", "")
# WhatsApp notices (notifications/whatsapp.py): switched on/off by the Super Admin in the dashboard
# (System Settings: whatsapp_enabled). The API URL and token stay here, never in the database.
# Replies people send to the SORES number reach api/v1/whatsapp/webhook?token=<this secret> (from WAHA).
WHATSAPP_WEBHOOK_SECRET = os.getenv("WHATSAPP_WEBHOOK_SECRET", "")
WHATSAPP_API_URL = os.getenv("WHATSAPP_API_URL", "")
WHATSAPP_API_TOKEN = os.getenv("WHATSAPP_API_TOKEN", "")
# A search costs $0.001 and OpenAlex gives $1 free a day; the rest comes from the prepaid balance.
# The default stops the whole site at $2 a day, so at most $1 a day leaves the balance.
OPENALEX_DAILY_LIMIT_USD = float(os.getenv("OPENALEX_DAILY_LIMIT_USD", "2"))
PAPER_SEARCHES_PER_USER_DAY = int(os.getenv("PAPER_SEARCHES_PER_USER_DAY", "60"))

# AI literature search (research/literature.py). OpenAI is tried first, then Gemini; Gemini with
# Google Search also looks for papers (Google Scholar and similar). Keys stay on the server.
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY") or os.getenv("OPEN_API_key", "")
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-5.4-mini")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
GEMINI_BACKUP_MODEL = os.getenv("GEMINI_BACKUP_MODEL", "gemini-flash-lite-latest")
LITERATURE_RUNS_PER_USER_DAY = int(os.getenv("LITERATURE_RUNS_PER_USER_DAY", "10"))
LITERATURE_RUN_INLINE = False  # tests run the pipeline inside the request instead of a thread
# Survey header image ("Generate header image" in the form's Cover image dialog): Gemini first, then OpenAI.
OPENAI_IMAGE_MODEL = os.getenv("OPENAI_IMAGE_MODEL", "gpt-image-2")
GEMINI_IMAGE_MODEL = os.getenv("GEMINI_IMAGE_MODEL", "gemini-3.1-flash-image")
HEADER_IMAGES_PER_USER_DAY = int(os.getenv("HEADER_IMAGES_PER_USER_DAY", "10"))
# The plan every new account starts on (billing/signals.py): "free" (default) or a paid tier such as "pro".
# Admins change single accounts in Admin -> Subscriptions -> Change plan.
NEW_ACCOUNT_PLAN = os.getenv("NEW_ACCOUNT_PLAN", "free")
ACADEMIC_VERIFICATION_REQUIRED = os.getenv("ACADEMIC_VERIFICATION_REQUIRED", "").lower() in ("1", "true", "yes")
# AI Thesis Agent (thesis/, specs/002-ai-thesis-agent): a one-time purchase, separate from plans.
THESIS_AGENT_PRICE = os.getenv("THESIS_AGENT_PRICE", "30.00")
THESIS_AGENT_CURRENCY = os.getenv("THESIS_AGENT_CURRENCY", "USD")
THESIS_MAX_ACTIVE = int(os.getenv("THESIS_MAX_ACTIVE", "3"))  # active theses per person
THESIS_JOBS_PER_DAY = int(os.getenv("THESIS_JOBS_PER_DAY", "30"))  # AI steps per person per day
THESIS_TOKEN_BUDGET = int(os.getenv("THESIS_TOKEN_BUDGET", "2000000"))  # AI tokens per thesis
THESIS_OPENAI_MODEL = os.getenv("THESIS_OPENAI_MODEL", "") or OPENAI_MODEL  # the writer
THESIS_GEMINI_MODEL = os.getenv("THESIS_GEMINI_MODEL", "") or GEMINI_MODEL  # the researcher
# Provider prices in USD per million tokens, for the admin usage page's cost estimate (0 = not set: tokens only).
THESIS_COST = {
    "openai": (float(os.getenv("THESIS_COST_OPENAI_IN", "0") or 0), float(os.getenv("THESIS_COST_OPENAI_OUT", "0") or 0)),
    "gemini": (float(os.getenv("THESIS_COST_GEMINI_IN", "0") or 0), float(os.getenv("THESIS_COST_GEMINI_OUT", "0") or 0)),
}
SEMANTIC_SCHOLAR_API_KEY = os.getenv("SEMANTIC_SCHOLAR_API_KEY", "")  # optional: higher rate limit
THESIS_JOBS_INLINE = False  # tests run AI steps inside the request instead of a thread
# Super Admin sign-in needs a 6-digit code sent to the admin's email with Resend (accounts/otp.py).
# RESEND_API_KEY lives only in backend/.env; RESEND_FROM must be on a domain verified in Resend.
# Without the key: in DEBUG the code is written to the server log; in production the admin cannot sign in
# (set ADMIN_OTP_REQUIRED=false on the server to switch the code off in an emergency).
RESEND_API_KEY = os.getenv("RESEND_API_KEY", "")
RESEND_FROM = os.getenv("RESEND_FROM", "SORES <no-reply@sores.so>")
ADMIN_OTP_REQUIRED = os.getenv("ADMIN_OTP_REQUIRED", "true").lower() in ("1", "true", "yes")
ADMIN_OTP_TTL_MINUTES = int(os.getenv("ADMIN_OTP_TTL_MINUTES", "10"))
# "Continue with Google" (accounts/google.py): the OAuth client ID from Google Cloud Console (public, not a
# secret; the frontend has the same value in NEXT_PUBLIC_GOOGLE_CLIENT_ID). Empty: Google sign-in is off.
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "")


MAILERS = {
    "default": {
        "BACKEND": "django.core.mail.backends.console.EmailBackend",
    },
}


# Tests: hasher degdeg ah iyo SQLite (kaliya marka `manage.py test` la socodsiiyo).
# Tests-ku marnaba ha taabteen database-ka Neon ee la wadaago (waxay abuuri lahaayeen test_neondb).
import sys  # noqa: E402

if "test" in sys.argv:
    PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": BASE_DIR / "test.sqlite3"}}
    # Cache la'aan: dejinta (System Settings) test kasta toos ayay DB-ga uga akhrinaysaa (ma jiro wax ka hadha).
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.dummy.DummyCache"}}
    # Most tests sign the Super Admin in with a password only; accounts/test_admin_otp.py turns the code on.
    ADMIN_OTP_REQUIRED = False
    # Tests expect new accounts on Free; billing/test_new_account_plan.py turns this on.
    NEW_ACCOUNT_PLAN = ""
    # Thesis Agent steps run inside the request, so tests see their result at once.
    THESIS_JOBS_INLINE = True

# Creator Studio keeps provider credentials on the server.
STUDIO_GEMINI_KEY = GEMINI_API_KEY or os.getenv("gemini_api_key", "")
STUDIO_GEMINI_MODEL = os.getenv("STUDIO_GEMINI_MODEL", "gemini-3.1-flash-lite")
STUDIO_GROQ_KEY = os.getenv("GROQ_API_KEY") or os.getenv("groq_api_key", "")
STUDIO_GROQ_MODEL = os.getenv("STUDIO_GROQ_MODEL", "openai/gpt-oss-120b")
