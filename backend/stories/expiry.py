"""
Story expiry. Links are stored on the story (link_stickers), so they disappear with it: no separate
cleanup of link rows. Highlighted stories are kept. Shared per-URL LinkMetadata is dropped once no
live story references it (it is a cache; it would be re-fetched if the URL appears again).
"""
import logging
import threading
import time

from django.conf import settings
from django.db import close_old_connections

log = logging.getLogger("stories.expiry")
INTERVAL_S = 15 * 60


def purge_expired(now=None):
    from . import cache as igcache
    from .linkmeta import url_hash
    from .models import LinkMetadata, StoryItem

    now = int(now or time.time())
    # Built-in demo stories are fixtures, not user content: keep them live by re-anchoring their
    # timestamps (same as `seed_demo --refresh-times`) instead of deleting them.
    for s in StoryItem.objects.filter(expiring_at__lte=now).exclude(asset__startswith="story_up_"):
        s.taken_at = now - s.age_seconds
        s.expiring_at = s.taken_at + settings.STORY_TTL_SECONDS
        s.save(update_fields=["taken_at", "expiring_at"])
    # Only real uploads expire for good.
    expired = list(StoryItem.objects.filter(expiring_at__lte=now, highlighted=False, asset__startswith="story_up_"))
    owners = {s.owner_id for s in expired}
    for s in expired:
        if s.asset.startswith("story_up_"):  # uploaded media files go too; seeded demo media is shared
            root = settings.MEDIA_STORE
            for p in [root / "originals" / f"{s.asset}.jpg", root / "previews" / f"{s.asset}.b64",
                      *(root / "renditions").glob(f"{s.asset}_*.jpg")]:
                p.unlink(missing_ok=True)
    StoryItem.objects.filter(pk_id__in=[s.pk_id for s in expired]).delete()
    live = {url_hash(l["url"]) for links in StoryItem.objects.values_list("link_stickers", flat=True) for l in links or []}
    orphans = LinkMetadata.objects.exclude(url_hash__in=live)
    n_meta = orphans.count()
    orphans.delete()
    for o in owners:
        igcache.bump_generation("reel", o)
    for o in StoryItem.objects.filter(taken_at__gte=now - 5).values_list("owner_id", flat=True):
        owners.add(o)
    if expired or n_meta:
        log.info("expiry: removed %d expired stories, %d unused link-metadata rows", len(expired), n_meta)
    return len(expired), n_meta


def start_background_purge():
    def loop():
        while True:
            time.sleep(INTERVAL_S)
            close_old_connections()
            try:
                purge_expired()
            except Exception:
                log.exception("expiry purge failed")
    threading.Thread(target=loop, name="story-expiry", daemon=True).start()
