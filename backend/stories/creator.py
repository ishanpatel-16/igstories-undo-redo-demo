"""
Story creator (the "Add to story" editor): what the poster built on top of the photo.

The clients keep stickers, drawings, text styles, music, caption etc. as one JSON document
(`story_creator`) that is stored on the story and rendered natively by the viewer, like Instagram's
story_*_stickers. The server only does the pixel work the clients can't share across platforms:

  * Create mode (no photo): renders the gradient background as the story image.
  * Layout mode: composes the grid cells (each its own rupload) into one image.
  * Effects: applies the camera effect (colour treatment) to the story image.
  * Photo-type stickers (Photo, Cutouts, Frames, Photostrip): each picked photo is its own rupload;
    it is shrunk and inlined into the sticker as a small data URL so the story stays self-contained.
"""
import base64
import io
import json
import re

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageOps

from . import media_gen as mg

STORY_SIZE = (1080, 1920)
MAX_CREATOR_BYTES = 400_000
_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
_UPLOAD_ID = re.compile(r"^[0-9]{6,40}$")

STICKER_KINDS = {
    "text", "poll", "questions", "slider", "countdown", "add_yours", "location", "mention", "hashtag",
    "emoji", "gif", "music", "photo", "cutout", "frame", "photostrip", "avatar", "highlight", "donation", "time",
}
PHOTO_KINDS = {"photo", "cutout", "frame", "photostrip"}

# grid layouts: normalised [x, y, w, h] cells (same table in both clients)
LAYOUTS = {
    "2x2": [[0, 0, .5, .5], [.5, 0, .5, .5], [0, .5, .5, .5], [.5, .5, .5, .5]],
    "2rows": [[0, 0, 1, .5], [0, .5, 1, .5]],
    "3rows": [[0, 0, 1, 1 / 3], [0, 1 / 3, 1, 1 / 3], [0, 2 / 3, 1, 1 / 3]],
    "1+2": [[0, 0, 1, .5], [0, .5, .5, .5], [.5, .5, .5, .5]],
    "3x2": [[0, 0, .5, 1 / 3], [.5, 0, .5, 1 / 3], [0, 1 / 3, .5, 1 / 3], [.5, 1 / 3, .5, 1 / 3],
            [0, 2 / 3, .5, 1 / 3], [.5, 2 / 3, .5, 1 / 3]],
    "2cols": [[0, 0, .5, 1], [.5, 0, .5, 1]],
    "2+1": [[0, 0, .5, .5], [.5, 0, .5, .5], [0, .5, 1, .5]],
}


def _hex_list(raw, default=("#e1306c", "#f77737")):
    cols = [c for c in (raw if isinstance(raw, list) else []) if isinstance(c, str) and _HEX.match(c)][:3]
    return cols if len(cols) >= 2 else list(default)


def gradient_image(colors):
    """Diagonal-ish gradient like the Create-mode backgrounds."""
    stops = [(i / (len(colors) - 1), c) for i, c in enumerate(colors)]
    img = mg.vgrad(STORY_SIZE, stops)
    # soften with a radial light from the lower right, like the in-app gradients
    # full-size mask so the blur never hits a box edge (no visible seam)
    spot = Image.new("L", STORY_SIZE, 0)
    ImageDraw.Draw(spot).ellipse((680, 960, 1100, 1380), fill=110)
    glow = Image.new("RGB", STORY_SIZE, (0, 0, 0))
    glow.paste((255, 214, 120), (0, 0), spot.filter(ImageFilter.GaussianBlur(110)))
    return ImageChops.screen(img, glow)


def layout_image(layout_id, cell_paths):
    cells = LAYOUTS.get(layout_id) or LAYOUTS["2x2"]
    W, H = STORY_SIZE
    out = Image.new("RGB", STORY_SIZE, (18, 18, 18))
    for rect, path in zip(cells, cell_paths):
        x, y, w, h = rect
        box = (round(x * W), round(y * H), round((x + w) * W), round((y + h) * H))
        if path is None:
            continue
        with Image.open(path) as im:
            tile = mg.fit(ImageOps.exif_transpose(im).convert("RGB"), (box[2] - box[0], box[3] - box[1]))
        out.paste(tile, box[:2])
    return out


def apply_effect(img, effect):
    """Colour treatments behind the Effects gallery (ids shared with the clients)."""
    img = img.convert("RGB")
    if effect == "golden":
        img = ImageEnhance.Color(img).enhance(1.25)
        return Image.blend(img, Image.new("RGB", img.size, (255, 170, 60)), 0.16)
    if effect == "noir":
        g = ImageOps.grayscale(img)
        return ImageOps.autocontrast(g, cutoff=2).convert("RGB")
    if effect == "film":
        img = ImageEnhance.Contrast(img).enhance(0.9)
        img = Image.blend(img, Image.new("RGB", img.size, (40, 60, 50)), 0.12)
        return mg.noise(img, 18, 7)
    if effect == "dreamy":
        soft = img.filter(ImageFilter.GaussianBlur(10))
        img = ImageChops.screen(img, soft)
        return Image.blend(img, Image.new("RGB", img.size, (255, 190, 230)), 0.1)
    if effect == "vivid":
        img = ImageEnhance.Color(img).enhance(1.6)
        return ImageEnhance.Contrast(img).enhance(1.15)
    if effect == "cool":
        return Image.blend(img, Image.new("RGB", img.size, (60, 140, 255)), 0.16)
    if effect == "retro":
        img = ImageEnhance.Color(img).enhance(0.7)
        return Image.blend(img, Image.new("RGB", img.size, (230, 180, 110)), 0.22)
    if effect == "fade":
        img = ImageEnhance.Contrast(img).enhance(0.75)
        return ImageEnhance.Brightness(img).enhance(1.08)
    if effect == "neon":
        img = ImageEnhance.Contrast(img).enhance(1.3)
        return Image.blend(img, Image.new("RGB", img.size, (180, 40, 255)), 0.18)
    return img


def _inline_photo(path, max_side=420):
    with Image.open(path) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
        im.thumbnail((max_side, max_side))
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=80)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


def _num(v, lo, hi, default):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return default
    return min(hi, max(lo, f))


def clean_creator(raw, uploads_dir):
    """Validate the poster's creator document; inline photo stickers. Returns {} when absent/invalid."""
    if not isinstance(raw, dict):
        return {}
    out = {"v": 1}
    if isinstance(raw.get("background"), list):
        out["background"] = _hex_list(raw["background"])
    if raw.get("media_fit") in ("cover", "contain"):
        out["media_fit"] = raw["media_fit"]
    for key in ("caption",):
        if isinstance(raw.get(key), str) and raw[key].strip():
            out[key] = raw[key].strip()[:220]
    for key in ("comments_off", "ai_label", "boomerang", "create_mode"):
        if raw.get(key) is True:
            out[key] = True
    if isinstance(raw.get("effect"), str):
        out["effect"] = raw["effect"][:20]
    if isinstance(raw.get("mentions_hidden"), list):
        out["mentions_hidden"] = [str(u)[:30] for u in raw["mentions_hidden"][:20]]
    music = raw.get("music")
    if isinstance(music, dict) and music.get("title"):
        out["music"] = {
            "id": str(music.get("id", ""))[:40], "title": str(music["title"])[:80],
            "artist": str(music.get("artist", ""))[:80], "art": str(music.get("art", ""))[:20],
            "style": music.get("style") if music.get("style") in ("none", "card", "compact", "vinyl", "wave") else "card",
            "clip_start": _num(music.get("clip_start"), 0, 600, 0), "clip_len": 15 if music.get("clip_len") == 15 else 30,
        }
    strokes = []
    for s in (raw.get("drawings") if isinstance(raw.get("drawings"), list) else [])[:200]:
        if not isinstance(s, dict) or not isinstance(s.get("points"), list):
            continue
        pts = [[round(_num(p[0], -0.2, 1.2, 0), 4), round(_num(p[1], -0.2, 1.2, 0), 4)]
               for p in s["points"][:600] if isinstance(p, list) and len(p) == 2]
        if len(pts) < 1:
            continue
        strokes.append({
            "tool": s.get("tool") if s.get("tool") in ("pen", "marker", "neon", "arrow") else "pen",
            "color": s.get("color") if isinstance(s.get("color"), str) and _HEX.match(s["color"]) else "#ffffff",
            "size": round(_num(s.get("size"), 0.002, 0.08, 0.012), 4), "points": pts,
        })
    if strokes:
        out["drawings"] = strokes
    stickers = []
    for st in (raw.get("stickers") if isinstance(raw.get("stickers"), list) else [])[:30]:
        if not isinstance(st, dict) or st.get("kind") not in STICKER_KINDS:
            continue
        st = {k: v for k, v in st.items() if k != "src" and isinstance(k, str)}
        st["x"] = round(_num(st.get("x"), 0, 1, .5), 4)
        st["y"] = round(_num(st.get("y"), 0, 1, .5), 4)
        st["scale"] = round(_num(st.get("scale"), .3, 4, 1), 3)
        st["rot"] = round(_num(st.get("rot"), -180, 180, 0), 2)
        if st["kind"] in PHOTO_KINDS:
            uid = str(st.pop("upload_id", ""))
            path = uploads_dir / f"{uid}.jpg"
            if not _UPLOAD_ID.match(uid) or not path.exists():
                continue
            st["src"] = _inline_photo(path)
        stickers.append(st)
    if stickers:
        out["stickers"] = stickers
    if len(json.dumps(out)) > MAX_CREATOR_BYTES:
        out.pop("stickers", None)  # too big: keep the rest
    return out
