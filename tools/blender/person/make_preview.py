"""Compose the editorial 2x2 preview sheet + publish individual renders into docs/previews.

Run with system Python after `render_previews.py -- final`:
    python tools/blender/person/make_preview.py
"""
from __future__ import annotations

import os
import shutil
from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
SRC = os.path.join(HERE, "_test")
DST = os.path.join(ROOT, "docs", "previews")
os.makedirs(DST, exist_ok=True)

FONTS = "C:/Windows/Fonts"


def font(size, weight="regular"):
    table = {
        "regular": ["segoeui.ttf", "msyh.ttc", "arial.ttf"],
        "bold": ["segoeuib.ttf", "msyhbd.ttc", "arialbd.ttf"],
        "light": ["segoeuil.ttf", "segoeuisl.ttf", "msyhl.ttc", "segoeui.ttf"],
        "semibold": ["seguisb.ttf", "segoeuib.ttf", "msyhbd.ttc"],
    }
    for f in table[weight]:
        p = os.path.join(FONTS, f)
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


BG = (242, 236, 227)
INK = (36, 32, 27)
MUTED = (122, 113, 101)
ACCENT = (125, 111, 82)
HAIR = (212, 202, 188)
WHITE = (250, 247, 242)


def spaced(draw, xy, text, fnt, fill, tracking=3.0, anchor="la"):
    """Draw letter-spaced text. Supports anchor 'la' (left) / 'ra' (right)."""
    widths = [draw.textlength(ch, font=fnt) for ch in text]
    total = sum(widths) + tracking * (len(text) - 1)
    x, y = xy
    if anchor == "ra":
        x -= total
    for ch, w in zip(text, widths):
        draw.text((x, y), ch, font=fnt, fill=fill)
        x += w + tracking
    return total


def rounded(img, radius=20):
    w, h = img.size
    mask = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle([0, 0, w - 1, h - 1], radius=radius, fill=255)
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    out.paste(img.convert("RGBA"), (0, 0), mask)
    return out


def shadow_paste(canvas, img, xy, radius=20, blur=22, offset=(0, 12), alpha=52):
    w, h = img.size
    pad = blur * 2 + 20
    sh = Image.new("RGBA", (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(sh)
    d.rounded_rectangle([pad, pad, pad + w, pad + h], radius=radius, fill=(50, 38, 26, alpha))
    sh = sh.filter(ImageFilter.GaussianBlur(blur))
    canvas.alpha_composite(sh, (xy[0] - pad + offset[0], xy[1] - pad + offset[1]))
    canvas.alpha_composite(rounded(img, radius), xy)


def main():
    # publish individual renders
    mapping = {
        "final_idle.png": "person-idle.png",
        "final_walk.png": "person-walk.png",
        "final_sit.png": "person-sit.png",
        "final_sit_side.png": "person-sit-side.png",
        "final_sitidle.png": "person-sitidle.png",
        "final_walk_side.png": "person-walk-side.png",
        "final_head.png": "person-detail.png",
    }
    for a, b in mapping.items():
        shutil.copyfile(os.path.join(SRC, a), os.path.join(DST, b))

    cols, rows = 2, 2
    cw, ch = 660, 880
    margin, gutter = 52, 30
    header_h = 158
    label_h = 52
    row_gap = 30
    footer_h = 104
    W = margin * 2 + cw * cols + gutter * (cols - 1)
    H = header_h + (ch + label_h) * rows + row_gap + footer_h + 26
    canvas = Image.new("RGBA", (W, H), BG + (255,))
    d = ImageDraw.Draw(canvas)

    # soft warm vignette / paper tone
    grad = Image.new("L", (1, H), 0)
    for y in range(H):
        grad.putpixel((0, y), int(10 * (y / H)))
    grad = grad.resize((W, H))
    warm = Image.new("RGBA", (W, H), (196, 176, 148, 255))
    canvas = Image.composite(warm, canvas, grad.point(lambda v: int(v * 0.9)))
    d = ImageDraw.Draw(canvas)

    # header
    f_eyebrow = font(17, "bold")
    f_title = font(74, "semibold")
    f_sub = font(21, "regular")
    f_meta = font(17, "regular")
    f_meta_b = font(17, "bold")
    f_label = font(25, "bold")
    f_label_s = font(18, "regular")
    f_foot = font(16, "regular")
    f_foot_b = font(16, "bold")

    mx = margin + 2
    # accent tick + eyebrow
    d.rectangle([mx, 52, mx + 26, 55], fill=ACCENT)
    spaced(d, (mx + 38, 42), "AI SUPER BUTLER  ·  G1  /  CHARACTER ASSET", f_eyebrow, ACCENT, tracking=3.2)
    d.text((mx - 3, 72), "Person_Main", font=f_title, fill=INK)
    # right header block
    spaced(d, (W - margin - 2, 48), "ORIGINAL PROCEDURAL AVATAR", f_eyebrow, INK, tracking=3.0, anchor="ra")
    d.text((W - margin - 2, 82), "Contemporary home  ·  soft-stylised", font=f_sub, fill=MUTED, anchor="ra")
    d.text((W - margin - 2, 112), "Oatmeal knit  ·  olive-charcoal trousers  ·  cream runners  ·  low chignon", font=f_meta, fill=MUTED, anchor="ra")
    d.line([(mx, 140), (W - margin, 140)], fill=HAIR, width=1)

    panels = [
        ("final_idle.png", "01", "IDLE", "3.0 s  ·  loop  ·  breathing + weight shift", "Standing at root origin  ·  feet on y = 0"),
        ("final_walk.png", "02", "WALK", "1.0 s  ·  loop  ·  in-place, no root motion", "Ground speed 0.74 m/s  ·  stride 0.37 m / step"),
        ("final_sit.png", "03", "SIT", "1.2 s  ·  once  ·  clamp, hold last frame", "Ends seated  ·  seated height 1.44 m  ·  feet planted"),
        ("final_head.png", "04", "DETAIL", "Idle  ·  preview frame", "Side-swept chignon  ·  knit / twill / suede surfaces"),
    ]
    for i, (fn, idx, title, l1, l2) in enumerate(panels):
        r, c = divmod(i, cols)
        x = margin + c * (cw + gutter)
        y = header_h + r * (ch + label_h + row_gap)
        img = Image.open(os.path.join(SRC, fn)).convert("RGB")
        if img.size != (cw, ch):
            img = img.resize((cw, ch), Image.LANCZOS)
        shadow_paste(canvas, img, (x, y))
        # labels below image
        ly = y + ch + 16
        d = ImageDraw.Draw(canvas)
        d.text((x + 2, ly), idx, font=f_label, fill=ACCENT)
        d.text((x + 48, ly), title, font=f_label, fill=INK)
        d.text((x + cw - 2, ly + 7), l1, font=f_label_s, fill=MUTED, anchor="ra")
        d.text((x + 2, ly + 31), l2, font=f_meta, fill=MUTED)

    # footer
    fy = H - footer_h + 8
    d = ImageDraw.Draw(canvas)
    d.line([(mx, fy), (W - margin, fy)], fill=HAIR, width=1)
    specs = [("1.751 m", "height"), ("22", "joints · 1 skin"), ("53,956", "triangles"), ("5", "clips"), ("3.75 MiB", "GLB")]
    x = mx
    for val, lab in specs:
        d.text((x, fy + 22), val, font=font(26, "semibold"), fill=INK)
        wv = d.textlength(val, font=font(26, "semibold"))
        d.text((x, fy + 56), lab, font=f_foot, fill=MUTED)
        x += max(wv, 96) + 30
    # right footer
    spaced(d, (W - margin - 2, fy + 24), "ORIGINAL WORK  ·  NO THIRD-PARTY ASSETS  ·  PROJECT MIT LICENCE", f_foot_b, INK, tracking=2.2, anchor="ra")
    d.text((W - margin - 2, fy + 52), "Blender 4.5.12 LTS procedural build  ·  Cycles studio preview  ·  Idle / Walk / Sit / StandUp / SitIdle", font=f_foot, fill=MUTED, anchor="ra")

    out = os.path.join(DST, "person-preview.png")
    canvas.convert("RGB").save(out, optimize=True)
    print("wrote", out, canvas.size, os.path.getsize(out), "bytes")


if __name__ == "__main__":
    main()
