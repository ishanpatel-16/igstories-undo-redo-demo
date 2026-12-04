"""
Django settings for the Instagram stories demo backend.

Two processes run from this one project, mirroring how Instagram separates
its API tier (Django, i.instagram.com) from its media CDN (scontent-*.cdninstagram.com):

    IG_ROLE=api  python manage.py runserver 8000   -> JSON API   (igserver.urls_api)
    IG_ROLE=cdn  python manage.py runserver 8001   -> media CDN  (igserver.urls_cdn)
"""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

SECRET_KEY = os.environ.get("IG_SECRET_KEY", "demo-only-insecure-key-change-me")
DEBUG = True
ALLOWED_HOSTS = ["*"]

IG_ROLE = os.environ.get("IG_ROLE", "api")

INSTALLED_APPS = [
    "django.contrib.contenttypes",
    "django.contrib.auth",
    "corsheaders",
    "stories",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.common.CommonMiddleware",
    "stories.middleware.ServerTimingMiddleware",
    "stories.middleware.IGAuthMiddleware",
]

ROOT_URLCONF = "igserver.urls_cdn" if IG_ROLE == "cdn" else "igserver.urls_api"
WSGI_APPLICATION = "igserver.wsgi.application"

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": BASE_DIR / "db.sqlite3",
        # Background workers write concurrently with requests: WAL lets readers proceed during
        # writes, IMMEDIATE takes the write lock up front (no mid-transaction upgrade deadlocks),
        # and the timeout makes a busy writer wait instead of failing with "database is locked".
        "OPTIONS": {
            "timeout": 20,
            "transaction_mode": "IMMEDIATE",
            "init_command": "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;",
        },
    }
}

# --- Caching -----------------------------------------------------------------
# Instagram fronts Postgres/TAO with memcached + Redis and keeps a small
# per-process cache in each Django worker. We model the same two tiers:
#   "local"  -> L1, in-process LocMem (short TTL, per worker)
#   "shared" -> L2, shared across workers/processes. Redis if REDIS_URL is set,
#               otherwise a file-based cache (stands in for memcached).
REDIS_URL = os.environ.get("REDIS_URL")
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "ig-default",
    },
    "local": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "ig-l1",
        "TIMEOUT": 30,
        "OPTIONS": {"MAX_ENTRIES": 5000},
    },
    "shared": (
        {"BACKEND": "django.core.cache.backends.redis.RedisCache", "LOCATION": REDIS_URL, "TIMEOUT": 300}
        if REDIS_URL
        else {
            "BACKEND": "django.core.cache.backends.filebased.FileBasedCache",
            "LOCATION": str(BASE_DIR / ".cache" / "shared"),
            "TIMEOUT": 300,
            "OPTIONS": {"MAX_ENTRIES": 20000},
        }
    ),
}

# --- Media / CDN -------------------------------------------------------------
MEDIA_STORE = BASE_DIR / "media_store"
# Public base URL the API embeds in media URLs. Clients (web, iOS sim, Android
# emulator with `adb reverse`) all reach it on localhost.
CDN_BASE_URL = os.environ.get("IG_CDN_BASE_URL", "http://localhost:8001")
CDN_SIGNING_KEY = os.environ.get("IG_CDN_SIGNING_KEY", "cdn-demo-signing-key")
CDN_URL_TTL_SECONDS = 3 * 24 * 3600  # signed URLs valid ~3 days (like `oe=`)
CDN_MAX_AGE = 1209600  # what scontent sends: max-age=1209600

# Public origin of the API (used to build l.instagram.com-style link shim URLs)
API_PUBLIC_BASE = os.environ.get("IG_API_BASE_URL", "http://localhost:8000")
LINK_SHIM_KEY = os.environ.get("IG_LINK_SHIM_KEY", "link-shim-demo-key")
# Stand-in for Meta's link-safety service / Google Safe Browsing: domains flagged as phishing/malware.
# testsafebrowsing.appspot.com is Google's official Safe Browsing test site.
LINK_BLOCKLIST = ["testsafebrowsing.appspot.com", "malware.testing.google.test", "phish.example"]
DATA_UPLOAD_MAX_MEMORY_SIZE = 16 * 1024 * 1024
FILE_UPLOAD_MAX_MEMORY_SIZE = 16 * 1024 * 1024

# Stories live 24h. The demo re-anchors timestamps on every start (see start script).
STORY_TTL_SECONDS = 24 * 3600
# How many reels the tray response pre-hydrates with full items
TRAY_PRELOAD_COUNT = 3

CORS_ALLOW_ALL_ORIGINS = True
CORS_EXPOSE_HEADERS = ["ETag", "X-IG-Cache", "Server-Timing", "X-IG-Origin-Region"]
CORS_ALLOW_HEADERS = [
    "accept", "authorization", "content-type", "if-none-match",
    "x-ig-app-id", "x-ig-capabilities", "x-ig-connection-type", "x-requested-with",
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = False
USE_TZ = True
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "loggers": {"stories": {"handlers": ["console"], "level": "INFO"}},
}
