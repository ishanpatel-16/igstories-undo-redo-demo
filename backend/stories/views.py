"""
Instagram-style private API endpoints for the home screen + stories.

Content delivery flow (same shape the real apps use):
  1. GET  feed/reels_tray/   -> ranked tray; the first few reels arrive pre-hydrated
                               with items so the first story opens instantly.
  2. GET  feed/reels_media/  -> batch-hydrate further reels (clients prefetch ahead).
  3. CDN  /v/t51.../*.jpg    -> signed, immutable rendition URLs from `candidates`.
  4. POST media/seen/        -> batched seen receipts; flips the tray ring to grey.
"""
import hashlib
from html import escape as html_escape
import hmac
import json
import time

from django.conf import settings
from django.db.models import Count, Max
from django.http import HttpResponse, HttpResponseNotModified, JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST

from . import cache as igcache
from . import creator as creator_mod
from .models import DirectMessage, FeedPost, Follow, IGUser, ReelSeen, StoryItem, StoryItemSeen, StoryLike
from .serializers import feed_post, reel_core, user_short


# --------------------------------------------------------------------------- helpers
def _now():
    return int(time.time())


def _json(request, payload, tiers=(), status=200):
    """JSON response with ETag + conditional GET, plus cache diagnostics headers."""
    body = json.dumps(payload, separators=(",", ":")).encode()
    etag = '"' + hashlib.md5(body).hexdigest() + '"'
    if request.method == "GET" and request.headers.get("If-None-Match") == etag:
        resp = HttpResponseNotModified()
    else:
        resp = HttpResponse(body, status=status, content_type="application/json; charset=utf-8")
    resp["ETag"] = etag
    resp["Cache-Control"] = "private, no-cache, no-store" if request.method != "GET" else "private, no-cache"
    resp["Vary"] = "Authorization"
    resp["X-IG-Cache"] = igcache.worst_tier(list(tiers))
    resp["X-IG-Origin-Region"] = "local"
    return resp


def _body(request):
    if request.content_type == "application/json":
        try:
            return json.loads(request.body or b"{}")
        except json.JSONDecodeError:
            return {}
    data = request.POST.dict()
    if "signed_body" in data:  # mobile apps send `signed_body=SIGNATURE.<json>`
        try:
            return json.loads(data["signed_body"].split(".", 1)[1])
        except (IndexError, json.JSONDecodeError):
            return {}
    return data


def _followee_ids(viewer):
    gen = igcache.get_generation("follows", viewer.pk_id)
    value, tier = igcache.get_or_compute(
        f"followees:{viewer.pk_id}:g{gen}",
        lambda: list(Follow.objects.filter(follower=viewer).values_list("followee_id", flat=True)),
        l1_ttl=60,
        l2_ttl=3600,
    )
    return value, tier


def _active_owner_index(owner_ids):
    """owner_id -> {latest, count}. Short TTL because stories expire continuously."""
    key = "active_owners:" + hashlib.md5(",".join(map(str, sorted(owner_ids))).encode()).hexdigest()
    gens = [igcache.get_generation("reel", oid) for oid in sorted(owner_ids)]
    key += ":" + hashlib.md5(",".join(map(str, gens)).encode()).hexdigest()[:12]

    def produce():
        rows = (
            StoryItem.objects.filter(owner_id__in=owner_ids, expiring_at__gt=_now())
            .values("owner_id")
            .annotate(latest=Max("taken_at"), count=Count("pk_id"))
        )
        return {r["owner_id"]: {"latest": r["latest"], "count": r["count"]} for r in rows}

    return igcache.get_or_compute(key, produce, l1_ttl=10, l2_ttl=60)


def _reel_core(owner_id):
    gen = igcache.get_generation("reel", owner_id)

    def produce():
        owner = IGUser.objects.get(pk_id=owner_id)
        items = list(
            StoryItem.objects.filter(owner_id=owner_id, expiring_at__gt=_now())
            .order_by("taken_at")
        )
        return reel_core(owner, items)

    return igcache.get_or_compute(f"reel_core:{owner_id}:g{gen}", produce, l1_ttl=30, l2_ttl=300)


def _viewer_state(viewer):
    """Viewer-specific overlay: seen high-water marks + liked story ids."""
    gen = igcache.get_generation("viewer_state", viewer.pk_id)

    def produce():
        seen = dict(ReelSeen.objects.filter(viewer=viewer).values_list("owner_id", "seen_taken_at"))
        seen_items = list(StoryItemSeen.objects.filter(viewer=viewer).values_list("item_id", flat=True))
        liked = list(StoryLike.objects.filter(viewer=viewer).values_list("item_id", flat=True))
        return {"seen": seen, "seen_items": seen_items, "liked": liked}

    return igcache.get_or_compute(f"viewer_state:{viewer.pk_id}:g{gen}", produce, l1_ttl=30, l2_ttl=600)


def _personalize(core, state, include_items=True):
    reel = dict(core)
    reel["seen"] = state["seen"].get(core["id"], 0)
    if include_items:
        liked = set(state["liked"])
        seen_items = set(state["seen_items"])
        reel["items"] = [
            {**it, "has_liked": it["pk"] in liked, "viewer_has_seen": it["pk"] in seen_items}
            for it in core["items"]
        ]
    else:
        reel.pop("items", None)
    return reel


# --------------------------------------------------------------------------- endpoints
@require_GET
def current_user(request):
    return _json(request, {"user": user_short(request.ig_user), "status": "ok"})


@require_GET
def reels_tray(request):
    viewer = request.ig_user
    tiers = []
    followees, t = _followee_ids(viewer)
    tiers.append(t)
    owner_ids = [viewer.pk_id] + list(followees)
    active, t = _active_owner_index(owner_ids)
    tiers.append(t)
    state, t = _viewer_state(viewer)
    tiers.append(t)

    entries = []
    for oid, meta in active.items():
        core, t = _reel_core(oid)
        tiers.append(t)
        if not core["items"]:
            continue
        seen = state["seen"].get(oid, 0)
        entries.append((oid, core, seen >= core["latest_reel_media"]))

    # Ranking: own reel first, then unseen (newest first), then seen (newest first).
    def rank(e):
        oid, core, is_seen = e
        return (0 if oid == viewer.pk_id else 1, 1 if is_seen else 0, -core["latest_reel_media"])

    entries.sort(key=rank)

    tray = []
    preloaded = 0
    for position, (oid, core, is_seen) in enumerate(entries):
        preload = (not is_seen) and preloaded < settings.TRAY_PRELOAD_COUNT and oid != viewer.pk_id
        if preload:
            preloaded += 1
        reel = _personalize(core, state, include_items=preload)
        reel["ranked_position"] = position
        reel["seen_ranked_position"] = position
        reel["muted"] = False
        tray.append(reel)

    payload = {
        "tray": tray,
        "story_ranking_token": hashlib.md5(",".join(str(e[0]) for e in entries).encode()).hexdigest(),
        "has_new_nux_story": False,
        "sticker_version": 1,
        "client_gap_enforcer_matrix": [],
        "status": "ok",
    }
    return _json(request, payload, tiers)


@require_GET
def reels_media(request):
    viewer = request.ig_user
    raw = request.GET.getlist("reel_ids") or request.GET.get("reel_ids", "").split(",")
    reel_ids = [int(r) for r in raw if str(r).strip().isdigit()][:20]
    state, t = _viewer_state(viewer)
    tiers = [t]
    reels = {}
    for rid in reel_ids:
        core, t = _reel_core(rid)
        tiers.append(t)
        if core["items"]:
            reels[str(rid)] = _personalize(core, state)
    return _json(
        request,
        {"reels": reels, "reels_media": list(reels.values()), "status": "ok"},
        tiers,
    )


@csrf_exempt
@require_POST
def media_seen(request):
    """Body: {"reels": {"<media_pk>_<owner_pk>_<owner_pk>": ["<taken_at>_<seen_at>"]}}"""
    viewer = request.ig_user
    data = _body(request)
    reels = data.get("reels") or {}
    if isinstance(reels, str):
        reels = json.loads(reels)
    now = _now()
    touched = 0
    for key, values in reels.items():
        parts = key.split("_")
        if len(parts) < 2 or not parts[0].isdigit() or not parts[1].isdigit():
            continue
        media_pk, owner_pk = int(parts[0]), int(parts[1])
        taken_at = 0
        for v in values or []:
            try:
                taken_at = max(taken_at, int(str(v).split("_")[0]))
            except ValueError:
                pass
        if not StoryItem.objects.filter(pk_id=media_pk, owner_id=owner_pk).exists():
            continue
        StoryItemSeen.objects.get_or_create(viewer=viewer, item_id=media_pk, defaults={"seen_at": now})
        rs, _ = ReelSeen.objects.get_or_create(viewer=viewer, owner_id=owner_pk)
        if taken_at > rs.seen_taken_at:
            rs.seen_taken_at = taken_at
            rs.seen_at = now
            rs.save()
        touched += 1
    if touched:
        igcache.bump_generation("viewer_state", viewer.pk_id)
    return _json(request, {"status": "ok", "marked": touched})


def _story_like(request, liked):
    viewer = request.ig_user
    data = _body(request)
    media_id = str(data.get("media_id", ""))
    pk = media_id.split("_")[0]
    if not pk.isdigit() or not StoryItem.objects.filter(pk_id=int(pk)).exists():
        return _json(request, {"status": "fail", "message": "media_not_found"}, status=404)
    if liked:
        StoryLike.objects.get_or_create(viewer=viewer, item_id=int(pk))
    else:
        StoryLike.objects.filter(viewer=viewer, item_id=int(pk)).delete()
    igcache.bump_generation("viewer_state", viewer.pk_id)
    return _json(request, {"status": "ok", "has_liked": liked})


@csrf_exempt
@require_POST
def send_story_like(request):
    return _story_like(request, True)


@csrf_exempt
@require_POST
def unsend_story_like(request):
    return _story_like(request, False)


@csrf_exempt
@require_POST
def reel_share(request):
    viewer = request.ig_user
    data = _body(request)
    text = (data.get("text") or "").strip()[:2200]
    pk = str(data.get("media_id", "")).split("_")[0]
    item = StoryItem.objects.filter(pk_id=int(pk)).select_related("owner").first() if pk.isdigit() else None
    if not item or not text:
        return _json(request, {"status": "fail", "message": "invalid_request"}, status=400)
    msg = DirectMessage.objects.create(
        sender=viewer, recipient=item.owner, reel_share_item=item, text=text, created_at=_now()
    )
    return _json(
        request,
        {"status": "ok", "payload": {"thread_id": f"thread_{item.owner_id}", "item_id": str(msg.pk)}},
    )


@require_GET
def timeline(request):
    viewer = request.ig_user
    followees, t1 = _followee_ids(viewer)
    gen = igcache.get_generation("timeline", viewer.pk_id)

    def produce():
        posts = FeedPost.objects.filter(owner_id__in=followees).select_related("owner")[:20]
        return [{"media_or_ad": feed_post(p, user_short(p.owner))} for p in posts]

    items, t2 = igcache.get_or_compute(f"timeline:{viewer.pk_id}:g{gen}", produce, l1_ttl=30, l2_ttl=300)
    return _json(
        request,
        {"feed_items": items, "num_results": len(items), "more_available": False, "status": "ok"},
        [t1, t2],
    )


@require_GET
def suggested_users(request):
    viewer = request.ig_user
    followees, _ = _followee_ids(viewer)

    def produce():
        out = []
        for u in IGUser.objects.exclude(pk_id__in=list(followees) + [viewer.pk_id])[:6]:
            mutual = list(
                IGUser.objects.filter(pk_id__in=followees, follower_edges__followee=u)
                .values_list("username", flat=True)[:1]
            ) or list(IGUser.objects.filter(pk_id__in=followees).values_list("username", flat=True)[:1])
            out.append({"user": user_short(u), "social_context": f"Followed by {mutual[0]} + 2 more" if mutual else "Suggested for you"})
        return out

    items, t = igcache.get_or_compute(f"ayml:{viewer.pk_id}", produce, l1_ttl=60, l2_ttl=600)
    return _json(request, {"suggested_users": items, "status": "ok"}, [t])


@csrf_exempt
@require_POST
def reset_seen(request):
    viewer = request.ig_user
    ReelSeen.objects.filter(viewer=viewer).delete()
    StoryItemSeen.objects.filter(viewer=viewer).delete()
    StoryLike.objects.filter(viewer=viewer).delete()
    igcache.bump_generation("viewer_state", viewer.pk_id)
    return _json(request, {"status": "ok"})


# --------------------------------------------------------------------------- story upload
import io
import random
import re
import re as _re


from django.http import HttpResponseRedirect
from PIL import Image, ImageOps

from . import linkmeta
from . import media_gen as mg
from .models import LinkClick
from .serializers import STORY_RENDITIONS, shim_signature, story_item, user_short as _user_short

_UPLOAD_ID = _re.compile(r"^[A-Za-z0-9_-]{8,40}$")
MAX_UPLOAD = 15 * 1024 * 1024


def _uploads_dir():
    d = settings.MEDIA_STORE / "uploads"
    d.mkdir(parents=True, exist_ok=True)
    return d


@csrf_exempt
@require_POST
def rupload_igphoto(request, upload_id):
    """Step 1 (like i.instagram.com/rupload_igphoto/<name>): receive bytes, validate, normalise to JPEG."""
    if not _UPLOAD_ID.match(upload_id):
        return _json(request, {"status": "fail", "message": "bad upload_id"}, status=400)
    f = request.FILES.get("photo")
    data = f.read(MAX_UPLOAD + 1) if f else request.body
    if not data or len(data) > MAX_UPLOAD:
        return _json(request, {"status": "fail", "message": "missing or too large"}, status=400)
    try:
        Image.MAX_IMAGE_PIXELS = 60_000_000
        with Image.open(io.BytesIO(data)) as im:
            if im.format not in ("JPEG", "PNG", "WEBP", "MPO"):
                raise ValueError(f"unsupported format {im.format}")
            im = ImageOps.exif_transpose(im).convert("RGB")
            im.save(_uploads_dir() / f"{upload_id}.jpg", "JPEG", quality=92)
    except Exception as e:
        return _json(request, {"status": "fail", "message": f"invalid image: {e}"[:200]}, status=400)
    return _json(request, {"upload_id": upload_id, "status": "ok"})


def _num(v, lo=0.0, hi=1.0):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if lo <= f <= hi else None


def _clean_text_stickers(raw):
    """Composer text stickers: [{text, x, y, w, h}] normalised to the 9:16 story frame (x/y = centre)."""
    out = []
    for st in (raw if isinstance(raw, list) else [])[:10]:
        if not isinstance(st, dict):
            continue
        text = str(st.get("text", "")).strip()[:120]
        box = [_num(st.get(k)) for k in ("x", "y", "w", "h")]
        if text and None not in box:
            out.append({"text": text, "x": box[0], "y": box[1], "w": box[2], "h": box[3]})
    return out


def _clean_visible_link_stickers(raw):
    """Visible link stickers placed by the poster: [{url, text?, x, y, w, h}]."""
    out = []
    for st in (raw if isinstance(raw, list) else [])[:5]:
        if not isinstance(st, dict):
            continue
        url = str(st.get("url", "")).strip()
        if not re.match(r"^https?://", url, re.I):
            url = "https://" + url
        url = linkmeta.normalise(url)
        try:
            linkmeta.check_url(url)
        except linkmeta.UnsafeURL:
            continue
        box = [_num(st.get(k)) for k in ("x", "y", "w", "h")]
        if None in box:
            continue
        text = str(st.get("text") or "").strip()[:40]
        out.append({"url": url, "source": "sticker", "visible": True, "label": text, "auto_label": text,
                    "label_source": "custom" if text else "none",
                    "box": {"x": box[0], "y": box[1], "w": box[2], "h": box[3]}})
    return out



@csrf_exempt
@require_POST
def configure_to_story(request):
    """Step 2: turn an upload into a story item and render its CDN renditions."""
    viewer = request.ig_user
    body = _body(request)
    upload_id = str(body.get("upload_id", ""))
    creator_raw = body.get("creator") if isinstance(body.get("creator"), dict) else {}
    source = body.get("source")
    if source in ("create", "layout"):
        # no single photo: the server renders the story image (Create-mode gradient / Layout grid)
        upload_id = f"{int(time.time() * 1000)}{random.randint(0, 999999)}"
        if source == "create":
            img = creator_mod.gradient_image(creator_mod._hex_list(creator_raw.get("background")))
        else:
            cells = [str(c) if c else "" for c in (body.get("layout_cells") or [])][:6]
            paths = [(_uploads_dir() / f"{c}.jpg") if _UPLOAD_ID.match(c) and (_uploads_dir() / f"{c}.jpg").exists()
                     else None for c in cells]
            if not any(paths):
                return _json(request, {"status": "fail", "message": "layout needs at least one photo"}, status=400)
            img = creator_mod.layout_image(str(body.get("layout", "2x2")), paths)
        img.save(_uploads_dir() / f"{upload_id}.jpg", "JPEG", quality=92)
    src = _uploads_dir() / f"{upload_id}.jpg"
    if not _UPLOAD_ID.match(upload_id) or not src.exists():
        return _json(request, {"status": "fail", "message": "unknown upload_id"}, status=400)
    text_stickers = _clean_text_stickers(body.get("text_stickers"))
    visible_links = _clean_visible_link_stickers(body.get("link_stickers"))
    creator = creator_mod.clean_creator(creator_raw, _uploads_dir())
    if source == "create":
        creator["create_mode"] = True

    asset = f"story_up_{viewer.pk_id}_{upload_id}"
    with Image.open(src) as im:
        img = im.convert("RGB")
    if creator.get("effect"):
        img = creator_mod.apply_effect(img, creator["effect"])
    root = settings.MEDIA_STORE
    (root / "originals").mkdir(parents=True, exist_ok=True)
    mg.save_jpeg(img, root / "originals" / f"{asset}.jpg", quality=92)
    for w, h in STORY_RENDITIONS:
        mg.save_jpeg(mg.fit(img, (w, h)), root / "renditions" / f"{asset}_{w}x{h}.jpg")
    (root / "previews" / f"{asset}.b64").write_text(mg.make_preview_b64(mg.fit(img, (270, 480))))
    (_uploads_dir() / f"{upload_id}_story.jpg").unlink(missing_ok=True)

    now = _now()
    pk = (int(time.time() * 1000) << 20) | random.getrandbits(20)
    item = StoryItem.objects.create(
        pk_id=pk, owner=viewer, asset=asset, taken_at=now, expiring_at=now + settings.STORY_TTL_SECONDS,
        age_seconds=0, text_stickers=text_stickers, creator=creator,
        audience="besties" if body.get("close_friends") is True else "default",
        music_title=(creator.get("music") or {}).get("title", ""),
        music_artist=(creator.get("music") or {}).get("artist", ""),
        link_stickers=[{**l, "id": f"ls_{i}"} for i, l in enumerate(visible_links, 1)],
    )
    igcache.bump_generation("reel", viewer.pk_id)
    return _json(request, {"media": story_item(item, _user_short(viewer)), "status": "ok"})


@csrf_exempt
@require_POST
def delete_media(request, media_id):
    """Owner-only delete (other users' media can't be deleted). Uploads also lose their files."""
    viewer = request.ig_user
    pk = str(media_id).split("_")[0]
    item = StoryItem.objects.filter(pk_id=int(pk) if pk.isdigit() else -1, owner=viewer).first()
    if item is None:
        return _json(request, {"did_delete": False, "status": "fail", "message": "not_found"}, status=404)
    asset = item.asset
    item.delete()  # cascades to related links, seen receipts, likes
    if asset.startswith("story_up_"):  # seeded demo media is shared and stays
        root = settings.MEDIA_STORE
        for path in [root / "originals" / f"{asset}.jpg", root / "previews" / f"{asset}.b64",
                     *[root / "renditions" / f"{asset}_{w}x{h}.jpg" for w, h in STORY_RENDITIONS],
                     _uploads_dir() / f"{asset.rsplit('_', 1)[-1]}.jpg"]:
            path.unlink(missing_ok=True)
    igcache.bump_generation("reel", viewer.pk_id)
    return _json(request, {"did_delete": True, "status": "ok"})


_WARNING_PAGE = """<!doctype html><html><head><meta name=viewport content="width=device-width,initial-scale=1">
<title>Link may be unsafe</title><style>body{{margin:0;background:#0c1014;color:#f5f5f5;font:15px -apple-system,Helvetica,Arial,sans-serif;
display:grid;place-items:center;min-height:100vh;text-align:center}}main{{max-width:340px;padding:24px}}
.i{{font-size:44px}}h1{{font-size:20px;margin:12px 0 8px}}p{{color:#a8a8a8;line-height:1.45}}code{{color:#f5f5f5;word-break:break-all}}
a{{display:block;margin-top:18px;padding:11px;border-radius:10px;background:#0095f6;color:#fff;text-decoration:none;font-weight:600}}</style></head>
<body><main><div class=i>&#9888;&#65039;</div><h1>This link may be unsafe</h1>
<p>Instagram's link safety check flagged <code>{host}</code> as possible phishing or malware, so it wasn't opened.</p>
<a href="javascript:history.back()">Go back</a></main></body></html>"""


def _item_pk(media_id):
    pk = str(media_id).split("_")[0]
    return int(pk) if pk.isdigit() else None


@require_GET
def link_shim(request):
    """
    l.instagram.com equivalent: signed (not an open redirect), safety re-checked on every tap, logged.
    Optional query params from the client: s=surface (link_sticker), p=platform.
    """
    url, media_id, sig = request.GET.get("u", ""), request.GET.get("m", ""), request.GET.get("e", "")
    if not url or not hmac.compare_digest(shim_signature(url, media_id), sig):
        return HttpResponse("Invalid link", status=400, content_type="text/plain")
    surface = request.GET.get("s", "")[:20]
    platform = request.GET.get("p", "")[:10]
    try:
        linkmeta.check_url(url)
    except linkmeta.UnsafeURL:
        click = LinkClick.objects.create(url=url, item_id=_item_pk(media_id), clicked_at=_now(), surface=surface,
                                         platform=platform, blocked=True)
        host = html_escape(linkmeta.urlsplit(url).hostname or url)
        resp = HttpResponse(_WARNING_PAGE.format(host=host), status=403, content_type="text/html; charset=utf-8")
        resp["X-IG-Click-Id"] = str(click.pk)
        return resp
    click = LinkClick.objects.create(url=url, item_id=_item_pk(media_id), clicked_at=_now(), surface=surface,
                                     platform=platform)
    resp = HttpResponseRedirect(url)
    resp["Referrer-Policy"] = "no-referrer"
    resp["Cache-Control"] = "no-store"
    resp["X-IG-Click-Id"] = str(click.pk)
    return resp


@csrf_exempt
@require_POST
def link_session(request):
    """In-app browser closed: record how long the viewer stayed (session telemetry Meta keeps in-app)."""
    body = _body(request)
    url = str(body.get("url", ""))[:2048]
    try:
        dwell = max(0, min(int(body.get("dwell_ms", 0)), 6 * 3600 * 1000))
    except (TypeError, ValueError):
        return _json(request, {"status": "fail"}, status=400)
    click = (LinkClick.objects.filter(url=url, item_id=_item_pk(body.get("media_id", "")), dwell_ms__isnull=True)
             .order_by("-clicked_at").first())
    if click:
        click.dwell_ms = dwell
        click.viewer_id = request.ig_user.pk_id
        click.save(update_fields=["dwell_ms", "viewer_id"])
    return _json(request, {"status": "ok", "matched": bool(click)})
