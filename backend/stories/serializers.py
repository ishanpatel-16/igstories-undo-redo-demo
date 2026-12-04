"""Turn models into Instagram-shaped JSON (field names follow the private API)."""
import hashlib
import hmac
import zlib
from functools import lru_cache
from urllib.parse import urlencode

from django.conf import settings

from .cdn import signed_url

STORY_RENDITIONS = [(1080, 1920), (720, 1280), (480, 854)]
POST_RENDITIONS = [(1080, 1350), (720, 900), (480, 600)]
AVATAR_RENDITIONS = [(320, 320), (150, 150), (88, 88)]


@lru_cache(maxsize=2048)
def _preview_b64(asset: str) -> str:
    p = settings.MEDIA_STORE / "previews" / f"{asset}.b64"
    return p.read_text() if p.exists() else ""


def shim_signature(url: str, media_id: str) -> str:
    return hmac.new(settings.LINK_SHIM_KEY.encode(), f"{url}|{media_id}".encode(), hashlib.sha256).hexdigest()[:32]


def shim_url(url: str, media_id: str) -> str:
    qs = urlencode({"u": url, "m": media_id, "e": shim_signature(url, media_id)})
    return f"{settings.API_PUBLIC_BASE}/l/?{qs}"


def link_metadata_map(items):
    """One query for every link on these stories (metadata is shared per URL, fetched once)."""
    from .linkmeta import url_hash
    from .models import LinkMetadata

    hashes = {url_hash(l["url"]) for it in items for l in (it.link_stickers or [])}
    return {m.url_hash: m for m in LinkMetadata.objects.filter(url_hash__in=hashes)} if hashes else {}


def related_links(item, meta_map=None):
    """
    The link stickers the poster placed on the story.
    """
    from .linkmeta import display_url, url_hash

    meta_map = meta_map if meta_map is not None else link_metadata_map([item])
    out = []
    for link in item.link_stickers or []:
        if not link.get("visible"):
            continue
        m = meta_map.get(url_hash(link["url"]))
        ok = m is not None and m.status == "ok"
        out.append({
            "id": link.get("id", ""),
            "url": link["url"],
            "source": "sticker",
            "visible": bool(link.get("visible")),
            "display_url": (m.display_url if m else "") or display_url(link["url"]),
            "label": link.get("label", ""),
            "label_source": link.get("label_source", "none"),
            "title": m.title if ok else "",
            "description": m.description if ok else "",
            "site_name": m.site_name if ok else "",
            "thumbnail": (
                {"url": signed_url("linkthumb", m.thumb_asset, 160, 160), "width": 160, "height": 160}
                if ok and m.thumb_asset else None
            ),
            "shim_url": shim_url(link["url"], item.media_id),  # links open through the link shim
            "box": link.get("box"),                      # visible sticker placement {x, y, w, h}
        })
    return out


def candidates(kind, asset, renditions):
    return [{"width": w, "height": h, "url": signed_url(kind, asset, w, h)} for (w, h) in renditions]


def user_short(u):
    return {
        "pk": u.pk_id,
        "pk_id": str(u.pk_id),
        "id": str(u.pk_id),
        "username": u.username,
        "full_name": u.full_name,
        "is_private": u.is_private,
        "is_verified": u.is_verified,
        "profile_pic_id": f"{u.pk_id}9_{u.pk_id}",
        "profile_pic_url": signed_url("avatar", u.profile_pic_asset, 150, 150),
        "hd_profile_pic_url_info": {
            "url": signed_url("avatar", u.profile_pic_asset, 320, 320),
            "width": 320,
            "height": 320,
        },
    }


def story_item(item, user_json, meta_map=None):
    data = {
        "id": item.media_id,
        "pk": item.pk_id,
        "strong_id__": item.media_id,
        "code": f"S{item.pk_id:x}",
        "media_type": item.media_type,
        "product_type": "story",
        "taken_at": item.taken_at,
        "expiring_at": item.expiring_at,
        "original_width": item.original_width,
        "original_height": item.original_height,
        "image_versions2": {"candidates": candidates("story", item.asset, STORY_RENDITIONS)},
        "preview": _preview_b64(item.asset),
        "user": user_json,
        "audience": item.audience,
        "story_duration_ms": item.duration_ms,
        "can_reply": True,
        "can_reshare": True,
        "can_send_custom_emojis": True,
        "is_paid_partnership": False,
        "supports_reel_reactions": True,
        "story_locations": [],
        "story_music_stickers": [],
        "reel_mentions": [],
        "related_links": related_links(item, meta_map),
        "story_text_stickers": item.text_stickers or [],
        "story_creator": item.creator or {},
    }
    if item.music_title:
        data["story_music_stickers"].append(
            {
                "x": 0.5, "y": 0.12, "width": 0.6, "height": 0.08, "rotation": 0.0,
                "is_sticker": False,  # header-only attribution, like the screenshot
                "music_asset_info": {
                    "audio_cluster_id": str(zlib.crc32(item.music_title.encode()) % 10**15),
                    "title": item.music_title,
                    "display_artist": item.music_artist,
                    "is_explicit": False,
                },
            }
        )
    if item.location_name:
        data["story_locations"].append(
            {
                "x": item.location_x, "y": item.location_y, "width": 0.36, "height": 0.05,
                "rotation": 0.0, "is_sticker": True,
                "location": {"pk": zlib.crc32(item.location_name.encode()) % 10**12, "name": item.location_name},
            }
        )
    if item.mention_username:
        data["reel_mentions"].append(
            {"x": 0.5, "y": 0.82, "width": 0.4, "height": 0.05, "rotation": 0.0,
             "is_sticker": True, "user": {"username": item.mention_username}}
        )
    return data


def reel_core(owner, items):
    """Viewer-independent part of a reel (cached in L1/L2)."""
    u = user_short(owner)
    meta_map = link_metadata_map(items)
    serialized = [story_item(i, u, meta_map) for i in items]
    latest = max((i.taken_at for i in items), default=0)
    return {
        "id": owner.pk_id,
        "strong_id__": str(owner.pk_id),
        "reel_type": "user_reel",
        "latest_reel_media": latest,
        "expiring_at": max((i.expiring_at for i in items), default=0),
        "media_count": len(items),
        "media_ids": [i.pk_id for i in items],
        "has_besties_media": any(i.audience == "besties" for i in items),
        "can_reply": True,
        "can_reshare": True,
        "prefetch_count": 0,
        "user": u,
        "items": serialized,
    }


def feed_post(post, user_json):
    return {
        "id": f"{post.pk_id}_{post.owner_id}",
        "pk": post.pk_id,
        "code": f"C{post.pk_id:x}",
        "media_type": 1,
        "product_type": "feed",
        "taken_at": post.taken_at,
        "original_width": post.original_width,
        "original_height": post.original_height,
        "image_versions2": {"candidates": candidates("post", post.asset, POST_RENDITIONS)},
        "preview": _preview_b64(post.asset),
        "user": user_json,
        "caption": {"text": post.caption, "user_id": post.owner_id},
        "like_count": post.like_count,
        "comment_count": post.comment_count,
        "reshare_count": post.reshare_count,
        "has_liked": False,
    }
