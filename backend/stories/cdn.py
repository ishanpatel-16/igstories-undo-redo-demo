"""
Media CDN tier (runs as a separate process on :8001).

Mirrors scontent.cdninstagram.com behaviour:
  * URLs are signed: `oh` = HMAC over the path + `oe`, `oe` = hex unix expiry.
    Tampered/expired URLs get 403 "URL signature mismatch" / "URL signature expired".
  * Several renditions per asset (the API returns them as `candidates`), each
    a distinct, immutable URL -> safe to cache aggressively on the client.
  * Responses carry `Cache-Control: max-age=1209600, no-transform`, ETag and
    Last-Modified and answer conditional requests with 304.
  * Expiry is rounded to a time bucket so the same asset maps to the same URL
    across API calls, which keeps client HTTP/image caches hot.
"""
import hashlib
import hmac
import time
import zlib
from email.utils import formatdate
from urllib.parse import urlencode

from django.conf import settings
from django.http import FileResponse, HttpResponse, HttpResponseNotModified

BUCKETS = {
    "story": "t51.2885-15",
    "post": "t51.29350-15",
    "avatar": "t51.2885-19",
    "linkthumb": "t51.75761-15",
}
URL_BUCKET_SECONDS = 6 * 3600


def _sign(path: str, oe: str) -> str:
    mac = hmac.new(settings.CDN_SIGNING_KEY.encode(), f"{path}|{oe}".encode(), hashlib.sha256)
    return "00_" + mac.hexdigest()[:40]


def _content_version(asset: str) -> str:
    original = settings.MEDIA_STORE / "originals" / f"{asset}.jpg"
    try:
        mtime = original.stat().st_mtime_ns
    except FileNotFoundError:
        return "0"
    return format(zlib.crc32(f"{asset}:{mtime}".encode()), "x")


def signed_url(kind: str, asset: str, width: int, height: int) -> str:
    bucket = BUCKETS[kind]
    path = f"/v/{bucket}/{asset}_{width}x{height}.jpg"
    now = int(time.time())
    expiry = (now // URL_BUCKET_SECONDS) * URL_BUCKET_SECONDS + settings.CDN_URL_TTL_SECONDS
    oe = format(expiry, "X")
    qs = urlencode(
        {
            "stp": f"dst-jpg_e35_s{width}x{height}",
            # content version: a re-rendered asset gets a new URL, so immutable client caches never serve stale bytes
            "_nc_ohc": _content_version(asset),
            "_nc_ht": "scontent-local.cdninstagram.demo",
            "_nc_cat": "1",
            "oh": _sign(path, oe),
            "oe": oe,
        }
    )
    return f"{settings.CDN_BASE_URL}{path}?{qs}"


def serve_media(request, bucket, filename):
    oe = request.GET.get("oe", "")
    oh = request.GET.get("oh", "")
    path = request.path
    if not oe or not hmac.compare_digest(_sign(path, oe), oh):
        return HttpResponse("URL signature mismatch", status=403, content_type="text/plain")
    try:
        if int(oe, 16) < time.time():
            return HttpResponse("URL signature expired", status=403, content_type="text/plain")
    except ValueError:
        return HttpResponse("Bad URL timestamp", status=403, content_type="text/plain")

    file_path = settings.MEDIA_STORE / "renditions" / filename
    if not file_path.is_file():
        return HttpResponse("Not found", status=404, content_type="text/plain")

    stat = file_path.stat()
    etag = '"%x-%x"' % (int(stat.st_mtime), stat.st_size)
    last_modified = formatdate(stat.st_mtime, usegmt=True)

    if request.headers.get("If-None-Match") == etag:
        resp = HttpResponseNotModified()
    else:
        resp = FileResponse(open(file_path, "rb"), content_type="image/jpeg")
        resp["Content-Length"] = str(stat.st_size)
    resp["ETag"] = etag
    resp["Last-Modified"] = last_modified
    resp["Cache-Control"] = f"max-age={settings.CDN_MAX_AGE}, no-transform"
    resp["Access-Control-Allow-Origin"] = "*"
    resp["Timing-Allow-Origin"] = "*"
    resp["X-IG-Origin-Region"] = "local"
    resp["Cross-Origin-Resource-Policy"] = "cross-origin"
    return resp
