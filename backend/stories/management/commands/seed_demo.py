"""
Seed demo accounts, stories and feed posts, and render CDN renditions.

    python manage.py seed_demo                 # full reseed (renders media if missing)
    python manage.py seed_demo --force-media   # re-render all images
    python manage.py seed_demo --refresh-times # only re-anchor timestamps to "now"

Stories expire after 24h, so the start script runs --refresh-times on every launch.
"""
import time

from django.conf import settings
from PIL import Image, ImageOps
from django.core.management.base import BaseCommand
from django.db import transaction

from stories import cache as igcache
from stories import media_gen as mg
from stories.models import (
    DirectMessage, FeedPost, Follow, IGUser, ReelSeen, StoryItem, StoryItemSeen, StoryLike,
)
from stories.serializers import AVATAR_RENDITIONS, POST_RENDITIONS, STORY_RENDITIONS

VIEWER_TOKEN = "demo-viewer-token"

# (pk, username, full_name, verified, avatar kwargs)
VIEWER = (1780000001, "ishan.p.08", "Ishan Patel", False, {"bg": ("#4facfe", "#00f2fe")})

FOLLOWEES = [
    (1780000101, "maya.chen", "Maya Chen", False, {"bg": ("#f093fb", "#f5576c"), "long_hair": True}),
    (1780000102, "jordan.rivers", "Jordan Rivers", False, {"bg": ("#43e97b", "#38f9d7")}),
    (1780000103, "priya.kapoor", "Priya Kapoor", False, {"bg": ("#fa709a", "#fee140"), "long_hair": True}),
    (1780000104, "leo.martins", "Leo Martins", False, {"bg": ("#30cfd0", "#330867")}),
    (1780000105, "sofia.draws", "Sofia Ramirez", False, {"bg": ("#a18cd1", "#fbc2eb"), "long_hair": True}),
    (1780000106, "noah.trails", "Noah Kim", False, {"bg": ("#f6d365", "#fda085")}),
    (1780000107, "aria.bakes", "Aria Thompson", False, {"bg": ("#ffecd2", "#fcb69f"), "long_hair": True}),
    (1780000108, "courtside.daily", "Courtside Daily", True, {"bg": ("#ff512f", "#dd2476"), "logo_text": "C"}),
]

SUGGESTED = [
    (1780000201, "wheels.atl", "Wheels ATL", False, {"bg": ("#232526", "#414345")}),
    (1780000202, "jarvis.lane", "Jarvis Lane", False, {"bg": ("#4b6cb7", "#182848")}),
    (1780000203, "rishi.sehg", "Rishi Sehgal", False, {"bg": ("#0f2027", "#2c5364")}),
    (1780000204, "tash.paints", "Tasha Pam", False, {"bg": ("#ee9ca7", "#ffdde1"), "long_hair": True}),
    (1780000205, "amrit.keys", "Amrit Nall", False, {"bg": ("#c79081", "#dfa579")}),
]

# owner username -> list of story specs. age is minutes before "now".
# Music titles/artists are fictional.
STORIES = {
    "maya.chen": [
        dict(scene="candles", age=300, text=("love my friends", "script", 0.47)),
        dict(scene="fairy_lights", age=120, music=("Last Light Parade", "The Paper Lanterns"),
             location="Saint Augustine, Florida"),
    ],
    "jordan.rivers": [
        dict(scene="mountains", age=600, location="Rocky Mountain National Park"),
        dict(scene="snow_forest", age=540, text=("first snow of the season", "classic", 0.14)),
        dict(scene="mountains_dawn", age=500),
    ],
    "priya.kapoor": [
        dict(scene="coffee", age=95, text=("monday fuel", "script", 0.12)),
        dict(scene="city_sunset", age=60, music=("Skyline Static", "Juniper Coast"), location="Brooklyn Bridge Park"),
    ],
    "leo.martins": [
        dict(scene="concert", age=45, music=("Afterglow Avenue", "Static Hearts"), mention="maya.chen"),
        dict(scene="neon_rain", age=30, text=("rainy drive home", "classic", 0.16)),
    ],
    "sofia.draws": [
        dict(scene="aurora", age=820, text=("sketching the sky tonight", "script", 0.1)),
        dict(scene="beach", age=760, location="Santa Monica, California"),
    ],
    "noah.trails": [
        dict(scene="desert_road", age=1000, music=("Mile Marker 9", "Low Sun Motel"), location="Route 66"),
        dict(scene="mountains", age=980, seed_offset=99),
    ],
    "aria.bakes": [
        dict(scene="bowl", age=240, text=("sunday reset bowl", "classic", 0.1)),
        dict(scene="coffee", age=200, seed_offset=7, audience="besties", text=("close friends only", "script", 0.12)),
    ],
    "courtside.daily": [
        dict(scene="basketball", age=360, text=("GAME NIGHT\nTIP-OFF 7PM", "headline", 0.62)),
        dict(scene="concert", age=330, seed_offset=21, text=("4th quarter was unreal", "classic", 0.14)),
    ],
}

POSTS = [
    dict(owner="courtside.daily", scene="basketball", age=360, likes=61812, comments=4011, reshares=642,
         text=("BUZZER BEATER\nFROM DEEP", "headline", 0.66),
         caption="Down two with 0.4 left and he pulls from the logo. Unreal finish tonight."),
    dict(owner="priya.kapoor", scene="city_sunset", age=180, likes=412, comments=23, reshares=4,
         caption="golden hour never misses"),
    dict(owner="jordan.rivers", scene="mountains_dawn", age=900, likes=1290, comments=57, reshares=12,
         caption="5am alarm was worth it"),
    dict(owner="maya.chen", scene="fairy_lights", age=1300, likes=884, comments=41, reshares=9,
         caption="the lights this year"),
    dict(owner="aria.bakes", scene="bowl", age=2000, likes=2210, comments=130, reshares=33,
         caption="recipe in bio! took me three tries to get the dressing right"),
]


class Command(BaseCommand):
    help = "Seed demo users, stories and posts; render CDN renditions."

    def add_arguments(self, parser):
        parser.add_argument("--force-media", action="store_true")
        parser.add_argument("--refresh-times", action="store_true")
        parser.add_argument("--rerender", action="store_true",
                            help="re-render seeded story/post images only; keeps the database (and uploads)")

    def handle(self, *args, **opts):
        if opts["rerender"]:
            self.rerender()
            return
        if opts["refresh_times"] and IGUser.objects.exists():
            self.refresh_times()
            return
        self.full_seed(force_media=opts["force_media"])

    # ------------------------------------------------------------------ media
    def _dirs(self):
        root = settings.MEDIA_STORE
        for sub in ("originals", "renditions", "previews"):
            (root / sub).mkdir(parents=True, exist_ok=True)
        return root

    def _publish(self, asset, img, renditions, force):
        root = self._dirs()
        orig = root / "originals" / f"{asset}.jpg"
        if orig.exists() and not force:
            return
        mg.save_jpeg(img, orig, quality=92)
        for w, h in renditions:
            mg.save_jpeg(mg.fit(img, (w, h)), root / "renditions" / f"{asset}_{w}x{h}.jpg")
        (root / "previews" / f"{asset}.b64").write_text(mg.make_preview_b64(img))

    def _base_image(self, asset, size, render_fallback):
        """Licensed photo from media_store/photo_sources (see stories/photo_credits.json), else generated art."""
        src = settings.MEDIA_STORE / "photo_sources" / f"{asset}.jpg"
        if src.exists():
            with Image.open(src) as im:
                return mg.fit(ImageOps.exif_transpose(im).convert("RGB"), size)
        return render_fallback()

    def _asset_exists(self, asset):
        return (settings.MEDIA_STORE / "originals" / f"{asset}.jpg").exists()

    # ------------------------------------------------------------------ seed
    @transaction.atomic
    def full_seed(self, force_media=False):
        for model in (DirectMessage, StoryLike, StoryItemSeen, ReelSeen, StoryItem, FeedPost, Follow, IGUser):
            model.objects.all().delete()

        users = {}
        for idx, (pk, username, full_name, verified, av) in enumerate([VIEWER] + FOLLOWEES + SUGGESTED):
            asset = f"avatar_{username.replace('.', '_')}"
            if force_media or not self._asset_exists(asset):
                self._publish(asset, mg.avatar(pk, **av), AVATAR_RENDITIONS, True)
                self.stdout.write(f"  rendered {asset}")
            users[username] = IGUser.objects.create(
                pk_id=pk, username=username, full_name=full_name, is_verified=verified,
                profile_pic_asset=asset,
                auth_token=VIEWER_TOKEN if pk == VIEWER[0] else f"token-{pk}",
            )

        viewer = users[VIEWER[1]]
        for _, username, *_ in FOLLOWEES:
            Follow.objects.create(follower=viewer, followee=users[username],
                                  is_close_friend=username == "maya.chen")
        # a few edges among others for "Followed by ..." context
        for a, b in [("maya.chen", "wheels.atl"), ("leo.martins", "jarvis.lane"),
                     ("priya.kapoor", "rishi.sehg"), ("sofia.draws", "tash.paints"), ("noah.trails", "amrit.keys")]:
            Follow.objects.create(follower=users[a], followee=users[b])

        now = int(time.time())
        pk_counter = 3560000000000000000
        for username, specs in STORIES.items():
            owner = users[username]
            for i, spec in enumerate(specs):
                pk_counter += 1013
                asset = f"story_{username.replace('.', '_')}_{i}"
                if force_media or not self._asset_exists(asset):
                    seed = owner.pk_id + i + spec.get("seed_offset", 0)
                    img = self._base_image(asset, (1080, 1920), lambda: mg.SCENES[spec["scene"]]((1080, 1920), seed))
                    if "text" in spec:
                        t, style, y = spec["text"]
                        img = mg.overlay_text(img, t, style, y)
                    self._publish(asset, img, STORY_RENDITIONS, True)
                    self.stdout.write(f"  rendered {asset}")
                age = spec["age"] * 60
                music = spec.get("music", ("", ""))
                StoryItem.objects.create(
                    pk_id=pk_counter, owner=owner, asset=asset,
                    taken_at=now - age, expiring_at=now - age + settings.STORY_TTL_SECONDS,
                    age_seconds=age, audience=spec.get("audience", "default"),
                    music_title=music[0], music_artist=music[1],
                    location_name=spec.get("location", ""), mention_username=spec.get("mention", ""),
                )

        post_pk = 3500000000000000000
        for i, spec in enumerate(POSTS):
            post_pk += 7919
            owner = users[spec["owner"]]
            asset = f"post_{spec['owner'].replace('.', '_')}_{i}"
            if force_media or not self._asset_exists(asset):
                img = self._base_image(asset, (1080, 1350), lambda: mg.SCENES[spec["scene"]]((1080, 1350), owner.pk_id + 500 + i))
                if "text" in spec:
                    t, style, y = spec["text"]
                    img = mg.overlay_text(img, t, style, y, size=96)
                self._publish(asset, img, POST_RENDITIONS, True)
                self.stdout.write(f"  rendered {asset}")
            age = spec["age"] * 60
            FeedPost.objects.create(
                pk_id=post_pk, owner=owner, asset=asset, caption=spec["caption"],
                like_count=spec["likes"], comment_count=spec["comments"], reshare_count=spec["reshares"],
                age_seconds=age, taken_at=now - age,
            )

        self._bump_all()
        self.stdout.write(self.style.SUCCESS(
            f"Seeded {IGUser.objects.count()} users, {StoryItem.objects.count()} stories, "
            f"{FeedPost.objects.count()} posts. Viewer token: {VIEWER_TOKEN}"
        ))

    def _render_story(self, username, i, spec, owner_pk):
        asset = f"story_{username.replace('.', '_')}_{i}"
        seed = owner_pk + i + spec.get("seed_offset", 0)
        img = self._base_image(asset, (1080, 1920), lambda: mg.SCENES[spec["scene"]]((1080, 1920), seed))
        if "text" in spec:
            t, style, y = spec["text"]
            img = mg.overlay_text(img, t, style, y)
        self._publish(asset, img, STORY_RENDITIONS, True)
        return asset

    def rerender(self):
        """Re-render seeded media (e.g. after a caption font change) without touching any rows."""
        pks = {u: pk for pk, u, *_ in FOLLOWEES}
        n = 0
        for username, specs in STORIES.items():
            for i, spec in enumerate(specs):
                self._render_story(username, i, spec, pks[username])
                n += 1
        for i, spec in enumerate(POSTS):
            asset = f"post_{spec['owner'].replace('.', '_')}_{i}"
            img = self._base_image(asset, (1080, 1350), lambda: mg.SCENES[spec["scene"]]((1080, 1350), pks[spec["owner"]] + 500 + i))
            if "text" in spec:
                t, style, y = spec["text"]
                img = mg.overlay_text(img, t, style, y, size=96)
            self._publish(asset, img, POST_RENDITIONS, True)
            n += 1
        self._bump_all()  # new mtimes -> new content-versioned URLs; generations -> fresh API caches
        self.stdout.write(self.style.SUCCESS(f"Re-rendered {n} seeded images; database untouched."))

    @transaction.atomic
    def refresh_times(self):
        now = int(time.time())
        for item in StoryItem.objects.all():
            item.taken_at = now - item.age_seconds
            item.expiring_at = item.taken_at + settings.STORY_TTL_SECONDS
            item.save(update_fields=["taken_at", "expiring_at"])
        for post in FeedPost.objects.all():
            post.taken_at = now - post.age_seconds
            post.save(update_fields=["taken_at"])
        # seen high-water marks refer to old timestamps; start each demo fresh
        ReelSeen.objects.all().delete()
        StoryItemSeen.objects.all().delete()
        StoryLike.objects.all().delete()
        self._bump_all()
        self.stdout.write(self.style.SUCCESS("Re-anchored story timestamps to now; cleared seen state."))

    def _bump_all(self):
        for u in IGUser.objects.all():
            for ns in ("reel", "viewer_state", "follows", "timeline"):
                igcache.bump_generation(ns, u.pk_id)
