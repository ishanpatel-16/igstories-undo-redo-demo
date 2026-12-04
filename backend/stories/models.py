"""
Data model, shaped after Instagram's public API objects.

Instagram ids are 64-bit "pk"s; media ids are exposed as "<media_pk>_<owner_pk>".
"""
from django.db import models


class IGUser(models.Model):
    pk_id = models.BigIntegerField(primary_key=True)
    username = models.CharField(max_length=30, unique=True)
    full_name = models.CharField(max_length=60, blank=True)
    is_verified = models.BooleanField(default=False)
    is_private = models.BooleanField(default=False)
    biography = models.CharField(max_length=150, blank=True)
    profile_pic_asset = models.CharField(max_length=80)  # key into media_store
    auth_token = models.CharField(max_length=64, blank=True, db_index=True)

    def __str__(self):
        return self.username


class Follow(models.Model):
    follower = models.ForeignKey(IGUser, on_delete=models.CASCADE, related_name="following_edges")
    followee = models.ForeignKey(IGUser, on_delete=models.CASCADE, related_name="follower_edges")
    is_close_friend = models.BooleanField(default=False)

    class Meta:
        unique_together = ("follower", "followee")


class StoryItem(models.Model):
    """One frame of a user's reel (an Instagram story is a 'reel' of items)."""

    MEDIA_IMAGE = 1
    MEDIA_VIDEO = 2

    pk_id = models.BigIntegerField(primary_key=True)
    owner = models.ForeignKey(IGUser, on_delete=models.CASCADE, related_name="story_items")
    media_type = models.SmallIntegerField(default=MEDIA_IMAGE)
    asset = models.CharField(max_length=80)
    original_width = models.IntegerField(default=1080)
    original_height = models.IntegerField(default=1920)
    taken_at = models.BigIntegerField(db_index=True)  # unix seconds
    expiring_at = models.BigIntegerField(db_index=True)
    # "age offset" lets the demo re-anchor timestamps relative to now on each start
    age_seconds = models.IntegerField(default=3600)
    audience = models.CharField(max_length=20, default="default")  # or "besties"
    duration_ms = models.IntegerField(default=5000)
    # interactive stickers (rendered natively by the client, not burned in)
    music_title = models.CharField(max_length=80, blank=True)
    music_artist = models.CharField(max_length=80, blank=True)
    location_name = models.CharField(max_length=80, blank=True)
    location_x = models.FloatField(default=0.72)
    location_y = models.FloatField(default=0.74)
    mention_username = models.CharField(max_length=30, blank=True)
    is_sponsored = models.BooleanField(default=False)
    # Stickers are stored as data on the story itself (like Instagram's story_*_stickers), so they live and
    # expire with it. link_stickers: the link stickers the poster placed. text_stickers:
    # text the poster added in the composer ({text, x, y, w, h} normalised, x/y = centre).
    link_stickers = models.JSONField(default=list, blank=True)
    text_stickers = models.JSONField(default=list, blank=True)
    # story creator document: styled stickers, drawings, music, caption, background (see creator.py)
    creator = models.JSONField(default=dict, blank=True)
    # saved to a highlight -> survives the 24 h expiry purge (no highlight UI in the demo yet)
    highlighted = models.BooleanField(default=False)

    class Meta:
        ordering = ["taken_at"]

    @property
    def media_id(self):
        return f"{self.pk_id}_{self.owner_id}"


class ReelSeen(models.Model):
    """Per viewer/owner high-water mark: the taken_at of the newest item seen."""

    viewer = models.ForeignKey(IGUser, on_delete=models.CASCADE, related_name="+")
    owner = models.ForeignKey(IGUser, on_delete=models.CASCADE, related_name="+")
    seen_taken_at = models.BigIntegerField(default=0)
    seen_at = models.BigIntegerField(default=0)

    class Meta:
        unique_together = ("viewer", "owner")


class StoryItemSeen(models.Model):
    viewer = models.ForeignKey(IGUser, on_delete=models.CASCADE, related_name="+")
    item = models.ForeignKey(StoryItem, on_delete=models.CASCADE, related_name="viewers")
    seen_at = models.BigIntegerField()

    class Meta:
        unique_together = ("viewer", "item")


class StoryLike(models.Model):
    viewer = models.ForeignKey(IGUser, on_delete=models.CASCADE, related_name="+")
    item = models.ForeignKey(StoryItem, on_delete=models.CASCADE, related_name="likes")

    class Meta:
        unique_together = ("viewer", "item")


class DirectMessage(models.Model):
    sender = models.ForeignKey(IGUser, on_delete=models.CASCADE, related_name="+")
    recipient = models.ForeignKey(IGUser, on_delete=models.CASCADE, related_name="+")
    reel_share_item = models.ForeignKey(StoryItem, null=True, on_delete=models.SET_NULL)
    text = models.TextField()
    created_at = models.BigIntegerField()


class FeedPost(models.Model):
    pk_id = models.BigIntegerField(primary_key=True)
    owner = models.ForeignKey(IGUser, on_delete=models.CASCADE, related_name="posts")
    asset = models.CharField(max_length=80)
    original_width = models.IntegerField(default=1080)
    original_height = models.IntegerField(default=1350)
    caption = models.TextField(blank=True)
    like_count = models.IntegerField(default=0)
    comment_count = models.IntegerField(default=0)
    reshare_count = models.IntegerField(default=0)
    age_seconds = models.IntegerField(default=3600)
    taken_at = models.BigIntegerField()

    class Meta:
        ordering = ["-taken_at"]


# --------------------------------------------------------------------------- link stickers
class LinkMetadata(models.Model):
    """One row per normalised URL, shared by every story that links to it (fetched once, refreshed by TTL)."""

    STATUS_OK, STATUS_ERROR, STATUS_BLOCKED = "ok", "error", "blocked"

    url_hash = models.CharField(max_length=40, primary_key=True)  # sha1(normalised url)
    url = models.TextField()
    final_url = models.TextField(blank=True)
    display_url = models.CharField(max_length=120, blank=True)
    title = models.CharField(max_length=200, blank=True)
    description = models.CharField(max_length=300, blank=True)
    site_name = models.CharField(max_length=100, blank=True)
    thumb_asset = models.CharField(max_length=80, blank=True)
    status = models.CharField(max_length=10, default=STATUS_OK)
    error = models.CharField(max_length=200, blank=True)
    fetched_at = models.BigIntegerField(default=0)


class LinkClick(models.Model):
    """One tap on a story link (through the link shim), plus in-app browser time once it's closed."""
    viewer_id = models.BigIntegerField(null=True)
    item_id = models.BigIntegerField(null=True)
    url = models.TextField()
    clicked_at = models.BigIntegerField()
    surface = models.CharField(max_length=20, blank=True)  # link_sticker
    platform = models.CharField(max_length=10, blank=True)  # ios | android | web
    blocked = models.BooleanField(default=False)
    dwell_ms = models.IntegerField(null=True)  # time in the in-app browser (mobile)
