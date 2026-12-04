"""
Link safety + metadata ("unfurl") for URLs in story link stickers.

Every URL is user-supplied, so fetching it is a server-side request forgery
risk. Guards:
  * http/https only, <= 2048 chars, no credentials in the URL, only ports 80/443;
  * the host must resolve exclusively to public addresses (no loopback, RFC1918, link-local,
    CGNAT, multicast, reserved...), re-checked on every redirect hop (max 4);
  * 4 s timeout, HTML capped at 512 KB, preview images capped at 3 MB and decoded with a
    pixel limit.
Residual risk (documented): DNS could change between our check and the socket connect
(rebinding). Production would pin the resolved IP or route egress through a proxy.
"""
from __future__ import annotations

import hashlib
import ipaddress
import io
import logging
import socket
import ssl
import time
import urllib.error
import urllib.request
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit, urlunsplit

import certifi
from django.conf import settings
from PIL import Image

log = logging.getLogger("stories.links")

UA = "Mozilla/5.0 (compatible; IGDemoLinkPreview/1.0)"
MAX_HTML = 512 * 1024
MAX_IMAGE = 3 * 1024 * 1024
TIMEOUT = 4
METADATA_TTL = 24 * 3600
_SSL = ssl.create_default_context(cafile=certifi.where())


class UnsafeURL(ValueError):
    pass


def normalise(url: str) -> str:
    """Canonical form used for dedupe/caching: lower-case scheme+host, no default port, no fragment."""
    parts = urlsplit(url.strip())
    scheme = parts.scheme.lower()
    host = (parts.hostname or "").lower().rstrip(".")
    try:
        port = parts.port
    except ValueError:
        port = None
    if ":" in host:
        host = f"[{host}]"  # IPv6 literal
    netloc = host if port in (None, 80 if scheme == "http" else 443) else f"{host}:{port}"
    path = parts.path or "/"
    return urlunsplit((scheme, netloc, path, parts.query, ""))


def url_hash(url: str) -> str:
    return hashlib.sha1(url.encode()).hexdigest()


def display_url(url: str) -> str:
    parts = urlsplit(url)
    host = (parts.hostname or "").removeprefix("www.")
    path = parts.path.rstrip("/")
    text = host + (path if path and len(path) <= 24 else ("/…" if path else ""))
    return text[:60]


def is_flagged(url: str) -> bool:
    """Safe Browsing stand-in: is the host (or a parent domain) on the phishing/malware blocklist?"""
    host = (urlsplit(url).hostname or "").lower().rstrip(".")
    return any(host == d or host.endswith("." + d) for d in settings.LINK_BLOCKLIST)


def check_url(url: str) -> None:
    """Raise UnsafeURL unless the URL is a public http(s) URL."""
    if len(url) > 2048:
        raise UnsafeURL("url too long")
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https"):
        raise UnsafeURL("scheme not allowed")
    if is_flagged(url):
        raise UnsafeURL("flagged by link safety check")
    if parts.username or parts.password:
        raise UnsafeURL("credentials in url")
    if not parts.hostname:
        raise UnsafeURL("no host")
    try:
        port = parts.port
    except ValueError:
        raise UnsafeURL("bad port")
    if port not in (None, 80, 443):
        raise UnsafeURL("port not allowed")
    try:
        infos = socket.getaddrinfo(parts.hostname, port or (443 if parts.scheme == "https" else 80), proto=socket.IPPROTO_TCP)
    except socket.gaierror:
        raise UnsafeURL("host does not resolve")
    for info in infos:
        ip = ipaddress.ip_address(info[4][0].split("%")[0])
        if not ip.is_global or ip.is_multicast:
            raise UnsafeURL(f"non-public address {ip}")


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None  # we follow redirects ourselves so every hop is re-validated


_opener = urllib.request.build_opener(_NoRedirect, urllib.request.HTTPSHandler(context=_SSL))


def safe_get(url: str, limit: int, accept: str) -> tuple[str, str, bytes]:
    """GET with per-hop validation. Returns (final_url, content_type, body<=limit)."""
    for _ in range(5):
        check_url(url)
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": accept})
        try:
            resp = _opener.open(req, timeout=TIMEOUT)
        except urllib.error.HTTPError as e:
            if e.code in (301, 302, 303, 307, 308) and e.headers.get("Location"):
                url = urljoin(url, e.headers["Location"])
                continue
            raise
        with resp:
            ctype = resp.headers.get_content_type()
            body = resp.read(limit + 1)
            if len(body) > limit:
                body = body[:limit]
            return resp.geturl(), ctype, body
    raise UnsafeURL("too many redirects")


class _MetaParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.meta: dict[str, str] = {}
        self.title = ""
        self._in_title = False

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v or "") for k, v in attrs}
        if tag == "meta":
            key = (a.get("property") or a.get("name") or "").lower()
            if key and "content" in a and key not in self.meta:
                self.meta[key] = a["content"].strip()
        elif tag == "title":
            self._in_title = True

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False

    def handle_data(self, data):
        if self._in_title and len(self.title) < 300:
            self.title += data


def _save_thumb(image_url: str) -> str:
    """Download og:image (guarded) and store a 160x160 rendition served by our CDN."""
    _, ctype, body = safe_get(image_url, MAX_IMAGE, "image/*")
    if not ctype.startswith("image/"):
        return ""
    Image.MAX_IMAGE_PIXELS = 40_000_000
    with Image.open(io.BytesIO(body)) as im:
        im = im.convert("RGB")
        side = min(im.size)
        left, top = (im.width - side) // 2, (im.height - side) // 2
        im = im.crop((left, top, left + side, top + side)).resize((160, 160), Image.LANCZOS)
        asset = "link_" + hashlib.sha1(image_url.encode()).hexdigest()[:16]
        out = settings.MEDIA_STORE / "renditions" / f"{asset}_160x160.jpg"
        im.save(out, "JPEG", quality=85)
        (settings.MEDIA_STORE / "originals").mkdir(parents=True, exist_ok=True)
        im.save(settings.MEDIA_STORE / "originals" / f"{asset}.jpg", "JPEG", quality=85)
    return asset


def fetch_metadata(url: str) -> dict:
    """Unfurl a page: Open Graph / <title> / thumbnail. Never raises; returns a status."""
    out = {"url": url, "display_url": display_url(url), "final_url": "", "title": "", "description": "",
           "site_name": "", "thumb_asset": "", "status": "ok", "error": ""}
    try:
        final, ctype, body = safe_get(url, MAX_HTML, "text/html,application/xhtml+xml")
        out["final_url"] = final
        if "html" in ctype:
            p = _MetaParser()
            p.feed(body.decode("utf-8", errors="replace"))
            m = p.meta
            out["title"] = (m.get("og:title") or m.get("twitter:title") or p.title).strip()[:200]
            out["description"] = (m.get("og:description") or m.get("description") or "").strip()[:300]
            out["site_name"] = (m.get("og:site_name") or "").strip()[:100]
            img = m.get("og:image") or m.get("twitter:image")
            if img:
                try:
                    out["thumb_asset"] = _save_thumb(urljoin(final, img))
                except Exception as e:  # preview image is optional
                    log.info("thumb failed for %s: %s", url, e)
    except UnsafeURL as e:
        out.update(status="blocked", error=str(e))
    except Exception as e:
        out.update(status="error", error=f"{type(e).__name__}: {e}"[:200])
    return out


def get_or_fetch(url: str):
    """LinkMetadata row for url, fetched at most once per TTL and shared across stories."""
    from .models import LinkMetadata

    key = url_hash(url)
    row = LinkMetadata.objects.filter(url_hash=key).first()
    if row and row.status == "ok" and time.time() - row.fetched_at < METADATA_TTL:
        return row
    data = fetch_metadata(url)
    row, _ = LinkMetadata.objects.update_or_create(url_hash=key, defaults={**data, "fetched_at": int(time.time())})
    return row
