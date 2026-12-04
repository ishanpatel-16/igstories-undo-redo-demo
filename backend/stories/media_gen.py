"""
Procedurally generated sample media (no external downloads).

Each scene function draws an original image at an arbitrary size; the seed
command renders originals and then the CDN renditions + blurred previews.
"""
import base64
import io
import math
import random

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

FONT_AVENIR = "/System/Library/Fonts/Avenir Next.ttc"
FONT_HELV = "/System/Library/Fonts/HelveticaNeue.ttc"
FONT_SCRIPT = "/System/Library/Fonts/Supplemental/SnellRoundhand.ttc"
FONT_SF = "/System/Library/Fonts/SFNS.ttf"  # San Francisco (variable font): story text is SF Bold


def sf_bold(size):
    try:
        f = ImageFont.truetype(FONT_SF, size)
        f.set_variation_by_name("Bold")
        return f
    except (OSError, ValueError):
        return font("bold", size)


def font(kind, size):
    try:
        if kind == "script":
            return ImageFont.truetype(FONT_SCRIPT, size, index=1)
        if kind == "heavy":
            return ImageFont.truetype(FONT_AVENIR, size, index=8)
        if kind == "bold":
            return ImageFont.truetype(FONT_AVENIR, size, index=0)
        return ImageFont.truetype(FONT_HELV, size, index=10)
    except OSError:
        return ImageFont.load_default(size)


def hexrgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i : i + 2], 16) for i in (0, 2, 4))


def vgrad(size, stops):
    """Vertical gradient. stops: list of (pos 0..1, '#hex')."""
    w, h = size
    strip = Image.new("RGB", (1, 256))
    px = strip.load()
    stops = [(p, hexrgb(c)) for p, c in stops]
    for y in range(256):
        t = y / 255
        for (p0, c0), (p1, c1) in zip(stops, stops[1:]):
            if p0 <= t <= p1:
                k = 0 if p1 == p0 else (t - p0) / (p1 - p0)
                px[0, y] = tuple(int(c0[i] + (c1[i] - c0[i]) * k) for i in range(3))
                break
        else:
            px[0, y] = stops[-1][1] if t > stops[-1][0] else stops[0][1]
    return strip.resize((w, h), Image.BILINEAR)


def glow_layer(size, draw_fn, blur):
    layer = Image.new("RGB", size, (0, 0, 0))
    draw_fn(ImageDraw.Draw(layer))
    glow = layer.filter(ImageFilter.GaussianBlur(blur))
    return ImageChops.add(glow, layer)


def screen(base, layer):
    return ImageChops.screen(base, layer)


def noise(img, amount=10, seed=0):
    rnd = random.Random(seed)
    n = Image.effect_noise((img.width // 4, img.height // 4), amount).resize(img.size).convert("RGB")
    return Image.blend(img, ImageChops.overlay(img, n), 0.18 + rnd.random() * 0.02)


# ----------------------------------------------------------------- scenes
def scene_fairy_lights(size, seed):
    w, h = size
    rnd = random.Random(seed)
    img = vgrad(size, [(0, "#1a0e05"), (0.55, "#4a2a10"), (1, "#7a4a1c")])
    d = ImageDraw.Draw(img)
    # tree trunks / branches
    for tx in (0.12, 0.5, 0.86):
        x = int(w * tx)
        d.line([(x, h), (x + rnd.randint(-40, 40), int(h * 0.45))], fill="#120800", width=int(w * 0.06))
        for _ in range(7):
            sx, sy = x + rnd.randint(-30, 30), int(h * rnd.uniform(0.3, 0.65))
            ex, ey = sx + rnd.randint(-int(w * 0.45), int(w * 0.45)), int(sy - h * rnd.uniform(0.12, 0.3))
            d.line([(sx, sy), (ex, ey)], fill="#150a02", width=rnd.randint(10, 26))

    def strands(dr):
        for _ in range(90):
            sx, sy = rnd.uniform(-0.1, 1.1) * w, rnd.uniform(0.05, 0.7) * h
            ang, length = rnd.uniform(0, math.pi * 2), rnd.uniform(0.15, 0.5) * w
            sag = rnd.uniform(20, 120)
            for i in range(60):
                t = i / 59
                x = sx + math.cos(ang) * length * t
                y = sy + math.sin(ang) * length * t + math.sin(t * math.pi) * sag
                r = rnd.uniform(1.5, 4.5) * w / 1080
                c = (255, rnd.randint(200, 235), rnd.randint(120, 170))
                dr.ellipse([x - r, y - r, x + r, y + r], fill=c)

    img = screen(img, glow_layer(size, strands, 6 * w / 1080))
    # christmas tree glow at right
    def tree(dr):
        cx, base = w * 0.78, h * 0.62
        for i in range(500):
            t = rnd.random()
            y = base - t * h * 0.22
            half = (1 - t) * w * 0.12
            x = cx + rnd.uniform(-half, half)
            r = rnd.uniform(1.5, 3.5)
            dr.ellipse([x - r, y - r, x + r, y + r], fill=(255, 235, 170))

    img = screen(img, glow_layer(size, tree, 10))
    # ground + people silhouettes
    d = ImageDraw.Draw(img)
    d.rectangle([0, int(h * 0.66), w, h], fill="#3b2410")
    for _ in range(7):
        px, py = rnd.uniform(0.05, 0.95) * w, h * rnd.uniform(0.6, 0.64)
        s = rnd.uniform(0.7, 1.1) * w / 1080
        d.ellipse([px - 14 * s, py - 120 * s, px + 14 * s, py - 92 * s], fill="#1a0f06")
        d.rounded_rectangle([px - 22 * s, py - 92 * s, px + 22 * s, py], 10, fill="#1a0f06")
    return noise(img, 30, seed)


def scene_city_sunset(size, seed):
    w, h = size
    rnd = random.Random(seed)
    img = vgrad(size, [(0, "#1f2a5c"), (0.35, "#6a4c93"), (0.55, "#f28a72"), (0.68, "#ffcf8b"), (1, "#2c2340")])
    sun = glow_layer(size, lambda dr: dr.ellipse([w * 0.38, h * 0.48, w * 0.62, h * 0.48 + w * 0.24], fill=(255, 210, 140)), 40)
    img = screen(img, sun)
    d = ImageDraw.Draw(img)
    x = 0
    sky_y = h * 0.66
    while x < w:
        bw = rnd.randint(int(w * 0.06), int(w * 0.14))
        bh = rnd.uniform(0.08, 0.32) * h
        top = sky_y - bh
        d.rectangle([x, top, x + bw, h], fill="#181226")
        for wy in range(int(top + 16), int(h * 0.8), 26):
            for wx in range(int(x + 8), int(x + bw - 8), 18):
                if rnd.random() < 0.35:
                    d.rectangle([wx, wy, wx + 8, wy + 12], fill=(255, 214, 140))
        x += bw + rnd.randint(0, 10)
    d.rectangle([0, h * 0.8, w, h], fill="#221a35")
    refl = img.crop((0, int(h * 0.6), w, int(h * 0.8))).transpose(Image.FLIP_TOP_BOTTOM).filter(ImageFilter.GaussianBlur(6))
    img.paste(Image.blend(refl, Image.new("RGB", refl.size, "#221a35"), 0.45), (0, int(h * 0.8)))
    return noise(img, 20, seed)


def scene_beach(size, seed):
    w, h = size
    rnd = random.Random(seed)
    img = vgrad(size, [(0, "#5fb4e8"), (0.45, "#bfe6f7"), (0.5, "#1f8fae"), (0.68, "#5ac8c8"), (0.7, "#f2dcb3"), (1, "#e3c38f")])
    img = screen(img, glow_layer(size, lambda dr: dr.ellipse([w * 0.66, h * 0.08, w * 0.86, h * 0.08 + w * 0.2], fill=(255, 250, 220)), 30))
    d = ImageDraw.Draw(img)
    for i in range(14):
        y = h * (0.52 + i * 0.012)
        for _ in range(6):
            x = rnd.uniform(0, w)
            d.line([(x, y), (x + rnd.uniform(40, 200), y)], fill=(230, 250, 255), width=3)
    d.arc([-w * 0.2, h * 0.64, w * 1.2, h * 0.76], 180, 360, fill=(255, 255, 255), width=10)
    for _ in range(4):  # clouds
        cx, cy = rnd.uniform(0, w), rnd.uniform(0.05, 0.3) * h
        cloud = glow_layer(size, lambda dr: [dr.ellipse([cx + dx - 90, cy - 40, cx + dx + 90, cy + 40], fill=(255, 255, 255)) for dx in (-100, 0, 100)], 25)
        img = screen(img, Image.blend(Image.new("RGB", size), cloud, 0.6))
    # umbrella
    d = ImageDraw.Draw(img)
    ux, uy = w * 0.25, h * 0.78
    d.line([(ux, uy), (ux + 30, h * 0.9)], fill="#5b4632", width=8)
    d.pieslice([ux - 170, uy - 120, ux + 170, uy + 120], 180, 360, fill="#e4572e")
    d.pieslice([ux - 170, uy - 120, ux + 170, uy + 120], 225, 270, fill="#ffd166")
    d.pieslice([ux - 170, uy - 120, ux + 170, uy + 120], 300, 330, fill="#ffd166")
    return noise(img, 15, seed)


def scene_mountains(size, seed, palette=None):
    w, h = size
    rnd = random.Random(seed)
    palette = palette or ["#0b1d3a", "#2f4a7a", "#f6a57a", "#ffd9a8"]
    img = vgrad(size, [(0, palette[0]), (0.4, palette[1]), (0.62, palette[2]), (0.75, palette[3]), (1, palette[3])])
    d = ImageDraw.Draw(img)
    for _ in range(140):
        x, y = rnd.uniform(0, w), rnd.uniform(0, h * 0.35)
        r = rnd.uniform(0.8, 2.4)
        d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 255, 255))
    layers = ["#3d3a63", "#2b2a4a", "#1d1c33", "#121124"]
    for li, col in enumerate(layers):
        base = h * (0.55 + li * 0.1)
        pts = [(0, h)]
        x = 0
        while x <= w + 60:
            pts.append((x, base - rnd.uniform(0.04, 0.2) * h * (1 - li * 0.15)))
            x += rnd.randint(60, 180)
        pts.append((w, h))
        d.polygon(pts, fill=col)
        if li == 0:  # snow caps
            for (px, py) in pts[1:-1]:
                d.polygon([(px - 30, py + 40), (px, py), (px + 30, py + 40)], fill=(235, 235, 250))
    haze = Image.new("RGB", size, hexrgb(palette[2]))
    mask = vgrad(size, [(0, "#000000"), (0.6, "#000000"), (0.75, "#303030"), (1, "#000000")]).convert("L")
    img = Image.composite(haze, img, mask)
    return noise(img, 18, seed)


def scene_candles(size, seed):
    w, h = size
    rnd = random.Random(seed)
    img = vgrad(size, [(0, "#0d0806"), (0.6, "#2a1a10"), (1, "#3c2716")])

    def bokeh(dr):
        for _ in range(55):
            x, y = rnd.uniform(0, w), rnd.uniform(0, h * 0.7)
            r = rnd.uniform(20, 90) * w / 1080
            c = rnd.choice([(255, 170, 80), (255, 200, 120), (240, 120, 60), (255, 230, 180)])
            c = tuple(int(v * rnd.uniform(0.3, 0.7)) for v in c)
            dr.ellipse([x - r, y - r, x + r, y + r], fill=c)

    img = screen(img, glow_layer(size, bokeh, 18))
    d = ImageDraw.Draw(img)
    d.polygon([(0, h * 0.68), (w, h * 0.62), (w, h), (0, h)], fill="#caa27a")
    for i in range(5):  # plates and candles
        cx = w * (0.12 + i * 0.19)
        cy = h * (0.74 + (i % 2) * 0.06)
        d.ellipse([cx - 110, cy - 40, cx + 110, cy + 40], fill="#f4efe8", outline="#d8cfc4", width=4)
        d.rectangle([cx - 14, cy - 170, cx + 14, cy - 60], fill="#f7efe1")
    def flames(dr):
        for i in range(5):
            cx = w * (0.12 + i * 0.19)
            cy = h * (0.74 + (i % 2) * 0.06)
            dr.ellipse([cx - 12, cy - 210, cx + 12, cy - 172], fill=(255, 200, 90))
    img = screen(img, glow_layer(size, flames, 22))
    return noise(img, 25, seed)


def scene_coffee(size, seed):
    w, h = size
    rnd = random.Random(seed)
    img = Image.new("RGB", size, "#8a5a3c")
    d = ImageDraw.Draw(img)
    for y in range(0, h, 9):  # wood grain
        shade = rnd.randint(-18, 18)
        d.line([(0, y), (w, y + rnd.randint(-6, 6))], fill=tuple(max(0, min(255, c + shade)) for c in (138, 90, 60)), width=6)
    img = img.filter(ImageFilter.GaussianBlur(2))
    d = ImageDraw.Draw(img)
    cx, cy, R = w * 0.5, h * 0.48, w * 0.34
    shadow = glow_layer(size, lambda dr: dr.ellipse([cx - R + 30, cy - R + 40, cx + R + 30, cy + R + 40], fill=(60, 40, 30)), 30)
    img = ImageChops.subtract(img, shadow)
    d = ImageDraw.Draw(img)
    d.ellipse([cx + R * 0.7, cy - R * 0.2, cx + R * 1.25, cy + R * 0.2], outline="#f6f1ea", width=int(R * 0.12))
    d.ellipse([cx - R, cy - R, cx + R, cy + R], fill="#f6f1ea")
    d.ellipse([cx - R * 0.82, cy - R * 0.82, cx + R * 0.82, cy + R * 0.82], fill="#6b3b1f")
    d.ellipse([cx - R * 0.74, cy - R * 0.74, cx + R * 0.74, cy + R * 0.74], fill="#a8673b")
    # latte heart
    s = R * 0.35
    d.ellipse([cx - s * 1.0, cy - s * 0.9, cx + s * 0.05, cy + s * 0.1], fill="#f3e3cf")
    d.ellipse([cx - s * 0.05, cy - s * 0.9, cx + s * 1.0, cy + s * 0.1], fill="#f3e3cf")
    d.polygon([(cx - s * 0.98, cy - s * 0.3), (cx + s * 0.98, cy - s * 0.3), (cx, cy + s * 1.0)], fill="#f3e3cf")
    # croissant-ish
    for i in range(5):
        a = i * 0.35
        x, y = w * 0.2 + i * 40, h * 0.82 - math.sin(a) * 30
        d.ellipse([x - 60, y - 45, x + 60, y + 45], fill="#d99a4e", outline="#b0702e", width=4)
    return noise(img, 12, seed)


def scene_aurora(size, seed):
    w, h = size
    rnd = random.Random(seed)
    img = vgrad(size, [(0, "#020814"), (0.6, "#0a1f33"), (1, "#0c1a24")])
    d = ImageDraw.Draw(img)
    for _ in range(260):
        x, y = rnd.uniform(0, w), rnd.uniform(0, h * 0.7)
        r = rnd.uniform(0.6, 2.2)
        d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 255, 255))

    def bands(dr):
        for band, col in enumerate([(40, 255, 160), (90, 200, 255), (190, 90, 255)]):
            phase = rnd.uniform(0, 6)
            for x in range(0, w, 6):
                y = h * (0.25 + band * 0.07) + math.sin(x / w * 6 + phase) * h * 0.06
                dr.line([(x, y), (x, y + h * 0.16)], fill=tuple(int(c * 0.55) for c in col), width=6)

    img = screen(img, glow_layer(size, bands, 40))
    d = ImageDraw.Draw(img)
    for i in range(18):
        tx = i * w / 17 + rnd.uniform(-20, 20)
        th = rnd.uniform(0.12, 0.22) * h
        base = h * 0.86
        d.polygon([(tx - th * 0.22, base), (tx, base - th), (tx + th * 0.22, base)], fill="#02060b")
    d.rectangle([0, h * 0.86, w, h], fill="#02060b")
    return noise(img, 18, seed)


def scene_neon_rain(size, seed):
    w, h = size
    rnd = random.Random(seed)
    img = vgrad(size, [(0, "#070a1a"), (0.7, "#121637"), (1, "#0b0e22")])

    def neon(dr):
        for _ in range(26):
            x, y = rnd.uniform(0, w), rnd.uniform(0.1, 0.65) * h
            c = rnd.choice([(255, 60, 160), (40, 230, 255), (255, 120, 40), (120, 255, 120), (180, 80, 255)])
            r = rnd.uniform(18, 60)
            dr.rounded_rectangle([x - r * 2, y - r * 0.6, x + r * 2, y + r * 0.6], radius=int(r * 0.5), fill=c)

    layer = glow_layer(size, neon, 45)
    img = screen(img, layer)
    refl = layer.crop((0, int(h * 0.3), w, int(h * 0.65))).transpose(Image.FLIP_TOP_BOTTOM).resize((w, int(h * 0.3)))
    refl = refl.filter(ImageFilter.GaussianBlur(14))
    base = img.crop((0, int(h * 0.7), w, h))
    img.paste(screen(base, Image.blend(Image.new("RGB", refl.size), refl, 0.6)), (0, int(h * 0.7)))
    d = ImageDraw.Draw(img)
    for _ in range(420):
        x, y = rnd.uniform(0, w), rnd.uniform(0, h)
        L = rnd.uniform(20, 70)
        d.line([(x, y), (x - 6, y + L)], fill=(170, 190, 230), width=1)
    return noise(img, 25, seed)


def scene_concert(size, seed):
    w, h = size
    rnd = random.Random(seed)
    img = vgrad(size, [(0, "#05030a"), (1, "#140a22")])

    def beams(dr):
        for _ in range(9):
            sx = rnd.uniform(0.1, 0.9) * w
            col = rnd.choice([(255, 40, 120), (40, 120, 255), (160, 60, 255), (255, 200, 60)])
            spread = rnd.uniform(0.08, 0.2) * w
            ex = sx + rnd.uniform(-0.4, 0.4) * w
            dr.polygon([(sx, h * 0.08), (ex - spread, h * 0.75), (ex + spread, h * 0.75)], fill=tuple(int(c * 0.35) for c in col))
            dr.ellipse([sx - 18, h * 0.08 - 18, sx + 18, h * 0.08 + 18], fill=(255, 255, 255))

    img = screen(img, glow_layer(size, beams, 25))
    d = ImageDraw.Draw(img)
    for _ in range(60):  # crowd heads + raised hands
        x = rnd.uniform(-0.05, 1.05) * w
        y = h * rnd.uniform(0.78, 0.9)
        r = rnd.uniform(28, 46)
        d.ellipse([x - r, y - r, x + r, y + r], fill="#030205")
        d.rectangle([x - r * 1.3, y + r * 0.6, x + r * 1.3, h], fill="#030205")
        if rnd.random() < 0.25:
            d.line([(x + r, y), (x + r * 1.8, y - r * 3)], fill="#030205", width=14)
    for _ in range(8):  # phone screens
        x, y = rnd.uniform(0.05, 0.95) * w, h * rnd.uniform(0.7, 0.78)
        d.rounded_rectangle([x - 18, y - 32, x + 18, y + 32], 6, fill=(220, 230, 255))
    return noise(img, 28, seed)


def scene_basketball(size, seed):
    w, h = size
    img = vgrad(size, [(0, "#1a0f08"), (0.45, "#c4652a"), (1, "#8a3f14")])
    d = ImageDraw.Draw(img)
    for y in range(int(h * 0.45), h, 22):  # hardwood
        d.line([(0, y), (w, y)], fill="#a8521e", width=2)
    d.arc([w * 0.1, h * 0.55, w * 0.9, h * 1.05], 180, 360, fill="#f7e7d4", width=8)
    d.rectangle([w * 0.32, h * 0.62, w * 0.68, h], outline="#f7e7d4", width=8)
    d.ellipse([w * 0.38, h * 0.56, w * 0.62, h * 0.68], outline="#f7e7d4", width=8)
    # hoop
    d.rectangle([w * 0.3, h * 0.12, w * 0.7, h * 0.3], outline="#ffffff", width=10)
    d.rectangle([w * 0.44, h * 0.2, w * 0.56, h * 0.28], outline="#ffffff", width=6)
    d.ellipse([w * 0.4, h * 0.285, w * 0.6, h * 0.315], outline="#ff5a1f", width=10)
    for i in range(7):
        x = w * (0.41 + i * 0.03)
        d.line([(x, h * 0.3), (w * 0.5 + (x - w * 0.5) * 0.6, h * 0.38)], fill="#eeeeee", width=3)
    # ball
    bx, by, br = w * 0.66, h * 0.44, w * 0.11
    d.ellipse([bx - br, by - br, bx + br, by + br], fill="#e0661f", outline="#1a0f08", width=6)
    d.line([(bx - br, by), (bx + br, by)], fill="#1a0f08", width=6)
    d.line([(bx, by - br), (bx, by + br)], fill="#1a0f08", width=6)
    d.arc([bx - br * 1.6, by - br, bx - br * 0.2, by + br], -60, 60, fill="#1a0f08", width=6)
    d.arc([bx + br * 0.2, by - br, bx + br * 1.6, by + br], 120, 240, fill="#1a0f08", width=6)
    spot = glow_layer(size, lambda dr: dr.ellipse([w * 0.2, h * 0.05, w * 0.8, h * 0.45], fill=(90, 70, 50)), 80)
    return noise(screen(img, spot), 20, 7)


def scene_snow_forest(size, seed):
    w, h = size
    rnd = random.Random(seed)
    img = vgrad(size, [(0, "#9fb6cc"), (0.6, "#dfe8f0"), (1, "#f7fafc")])
    d = ImageDraw.Draw(img)
    for layer, col in enumerate(["#9aaec0", "#6f8599", "#3e5466", "#20323f"]):
        for _ in range(9 + layer * 3):
            tx = rnd.uniform(0, w)
            th = rnd.uniform(0.15, 0.3) * h * (0.7 + layer * 0.15)
            base = h * (0.55 + layer * 0.12)
            for k in range(4):
                tw = th * 0.32 * (1 - k * 0.18)
                top = base - th * (0.35 + k * 0.22)
                d.polygon([(tx - tw, base - th * k * 0.2), (tx, top), (tx + tw, base - th * k * 0.2)], fill=col)
                d.polygon([(tx - tw * 0.4, top + th * 0.12), (tx, top), (tx + tw * 0.4, top + th * 0.12)], fill="#ffffff")
    d.rectangle([0, h * 0.9, w, h], fill="#f2f6fa")
    for _ in range(500):
        x, y = rnd.uniform(0, w), rnd.uniform(0, h)
        r = rnd.uniform(1.5, 5)
        d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 255, 255))
    return noise(img, 10, seed)


def scene_bowl(size, seed):
    w, h = size
    rnd = random.Random(seed)
    img = Image.new("RGB", size, "#e9e2d6")
    d = ImageDraw.Draw(img)
    for _ in range(40):
        x, y = rnd.uniform(0, w), rnd.uniform(0, h)
        d.line([(x, y), (x + rnd.uniform(-200, 200), y + rnd.uniform(-20, 20))], fill="#ddd4c4", width=3)
    cx, cy, R = w * 0.5, h * 0.45, w * 0.4
    img = ImageChops.subtract(img, glow_layer(size, lambda dr: dr.ellipse([cx - R + 30, cy - R + 50, cx + R + 30, cy + R + 50], fill=(70, 70, 70)), 35))
    d = ImageDraw.Draw(img)
    d.ellipse([cx - R, cy - R, cx + R, cy + R], fill="#2f5d62")
    d.ellipse([cx - R * 0.9, cy - R * 0.9, cx + R * 0.9, cy + R * 0.9], fill="#f4f1ea")
    sectors = [("#7bb661", 0), ("#f28c38", 72), ("#e3c16f", 144), ("#d64545", 216), ("#5c3c92", 288)]
    for col, start in sectors:
        d.pieslice([cx - R * 0.85, cy - R * 0.85, cx + R * 0.85, cy + R * 0.85], start, start + 72, fill=col)
        for _ in range(40):
            a = math.radians(start + rnd.uniform(5, 67))
            rr = rnd.uniform(0.2, 0.8) * R * 0.85
            x, y = cx + math.cos(a) * rr, cy + math.sin(a) * rr
            s = rnd.uniform(6, 16)
            shade = tuple(min(255, c + rnd.randint(-30, 30)) for c in hexrgb(col))
            d.ellipse([x - s, y - s, x + s, y + s], fill=shade)
    d.ellipse([cx - R * 0.22, cy - R * 0.22, cx + R * 0.22, cy + R * 0.22], fill="#fbe8a6")
    d.ellipse([cx - R * 0.1, cy - R * 0.1, cx + R * 0.1, cy + R * 0.1], fill="#f2a900")
    d.line([(w * 0.85, h * 0.62), (w * 0.98, h * 0.9)], fill="#c0c0c0", width=18)
    return noise(img, 10, seed)


def scene_desert_road(size, seed):
    w, h = size
    rnd = random.Random(seed)
    img = vgrad(size, [(0, "#2b5876"), (0.35, "#f6b17a"), (0.5, "#ffe1a8"), (0.52, "#d98e4f"), (1, "#9c5a2c")])
    d = ImageDraw.Draw(img)
    for i in range(3):  # mesas
        bx = rnd.uniform(0, w * 0.8)
        bw, bh = rnd.uniform(0.15, 0.3) * w, rnd.uniform(0.05, 0.1) * h
        d.polygon([(bx, h * 0.5), (bx + bw * 0.15, h * 0.5 - bh), (bx + bw * 0.85, h * 0.5 - bh), (bx + bw, h * 0.5)], fill="#8a4b2a")
    d.polygon([(w * 0.47, h * 0.5), (w * 0.53, h * 0.5), (w * 1.1, h), (-w * 0.1, h)], fill="#2d2d33")
    for i in range(10):
        t0, t1 = (i / 10) ** 2, ((i + 0.5) / 10) ** 2
        y0, y1 = h * 0.5 + t0 * h * 0.5, h * 0.5 + t1 * h * 0.5
        wd0, wd1 = 2 + t0 * 18, 2 + t1 * 18
        d.polygon([(w / 2 - wd0, y0), (w / 2 + wd0, y0), (w / 2 + wd1, y1), (w / 2 - wd1, y1)], fill="#f2c94c")
    for _ in range(6):  # cacti
        x = rnd.choice([rnd.uniform(0, w * 0.3), rnd.uniform(w * 0.7, w)])
        y = h * rnd.uniform(0.6, 0.85)
        s = rnd.uniform(0.6, 1.4)
        d.rounded_rectangle([x - 14 * s, y - 160 * s, x + 14 * s, y], 14, fill="#2f4f2f")
        d.rounded_rectangle([x - 60 * s, y - 110 * s, x - 36 * s, y - 50 * s], 12, fill="#2f4f2f")
        d.rectangle([x - 60 * s, y - 62 * s, x - 10 * s, y - 50 * s], fill="#2f4f2f")
    return noise(img, 18, seed)


SCENES = {
    "fairy_lights": scene_fairy_lights,
    "city_sunset": scene_city_sunset,
    "beach": scene_beach,
    "mountains": scene_mountains,
    "mountains_dawn": lambda s, seed: scene_mountains(s, seed, ["#16324f", "#4f7cac", "#c0e0de", "#f5f5dc"]),
    "candles": scene_candles,
    "coffee": scene_coffee,
    "aurora": scene_aurora,
    "neon_rain": scene_neon_rain,
    "concert": scene_concert,
    "basketball": scene_basketball,
    "snow_forest": scene_snow_forest,
    "bowl": scene_bowl,
    "desert_road": scene_desert_road,
}


# ----------------------------------------------------------------- overlays
def overlay_text(img, text, style="classic", y=0.18, size=None):
    """Burn a story text overlay the way the IG composer does (text baked into media)."""
    w, h = img.size
    d = ImageDraw.Draw(img, "RGBA")
    if style == "script":
        f = sf_bold(size or int(w * 0.06))
        tw = d.textlength(text, font=f)
        x, yy = (w - tw) / 2, h * y
        box = [x - 28, yy - 12, x + tw + 28, yy + f.size * 1.25]
        d.rectangle(box, fill=(40, 40, 40, 170))
        d.text((x, yy), text, font=f, fill=(255, 255, 255))
    elif style == "headline":
        f = sf_bold(size or int(w * 0.1))
        lines = text.split("\n")
        yy = h * y
        for line in lines:
            tw = d.textlength(line, font=f)
            x = (w - tw) / 2
            d.rounded_rectangle([x - 30, yy - 10, x + tw + 30, yy + f.size * 1.15], 22, fill=(255, 255, 255, 245))
            d.text((x, yy - f.size * 0.06), line, font=f, fill=(15, 15, 15) if line == lines[0] else (230, 20, 30))
            yy += f.size * 1.3
    else:  # classic white text with soft shadow
        f = sf_bold(size or int(w * 0.06))
        tw = d.textlength(text, font=f)
        x, yy = (w - tw) / 2, h * y
        d.text((x + 3, yy + 3), text, font=f, fill=(0, 0, 0, 120))
        # thin dark outline keeps white text legible on bright photos (snow, sky)
        d.text((x, yy), text, font=f, fill=(255, 255, 255), stroke_width=max(2, w // 360), stroke_fill=(0, 0, 0, 150))
    return img


# ----------------------------------------------------------------- avatars
SKIN = ["#f1c27d", "#e0ac69", "#c68642", "#8d5524", "#ffdbac"]
HAIR = ["#1c1209", "#3b2314", "#6a4e42", "#0e0e0e", "#b5651d"]


def avatar(seed, bg=("#f9ce34", "#ee2a7b"), long_hair=False, logo_text=None):
    size = (640, 640)
    rnd = random.Random(seed)
    img = vgrad(size, [(0, bg[0]), (1, bg[1])])
    d = ImageDraw.Draw(img)
    if logo_text:
        f = font("heavy", 300)
        tw = d.textlength(logo_text, font=f)
        d.ellipse([60, 60, 580, 580], fill="#111111")
        d.text(((640 - tw) / 2, 140), logo_text, font=f, fill="#ffffff")
        return img
    skin, hair = rnd.choice(SKIN), rnd.choice(HAIR)
    shirt = rnd.choice(["#2d3047", "#e84855", "#3a86ff", "#f4f4f4", "#1b998b", "#111111"])
    d.ellipse([110, 470, 530, 900], fill=shirt)  # shoulders
    d.rectangle([280, 380, 360, 500], fill=skin)  # neck
    if long_hair:
        d.rounded_rectangle([170, 160, 470, 560], 120, fill=hair)
    d.ellipse([195, 150, 445, 430], fill=skin)  # face
    d.chord([185, 120, 455, 360], 180, 360, fill=hair)  # hair top
    for ex in (265, 375):
        d.ellipse([ex - 12, 270, ex + 12, 294], fill="#2a1a10")
    d.arc([270, 300, 370, 370], 20, 160, fill="#7a3b2e", width=8)
    return noise(img, 8, seed)


# ----------------------------------------------------------------- output helpers
def save_jpeg(img, path, quality=86):
    img.convert("RGB").save(path, "JPEG", quality=quality, optimize=True, progressive=False)


def make_preview_b64(img):
    """Tiny blurred thumbnail the client paints while the real rendition loads."""
    small = img.copy()
    small.thumbnail((24, 24))
    buf = io.BytesIO()
    small.convert("RGB").save(buf, "JPEG", quality=40)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


def fit(img, size):
    """Center-crop to aspect, then resize."""
    tw, th = size
    w, h = img.size
    target = tw / th
    if w / h > target:
        nw = int(h * target)
        img = img.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    else:
        nh = int(w / target)
        img = img.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
    return img.resize(size, Image.LANCZOS)
