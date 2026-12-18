"""Generate original, tileable fabric textures for the original Person_Main avatar.

Run with the system Python (Pillow + numpy):
    python tools/blender/person/make_textures.py

Outputs (tools/blender/person/textures/):
    knit_albedo.png    knit_normal.png    512x512  oat stockinette knit
    pants_albedo.png   pants_normal.png   512x512  olive-charcoal twill
    suede_normal.png                       256x256  fine suede / nubuck grain

These are 100% procedurally generated original images (no external source).
"""
from __future__ import annotations

import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "textures")
os.makedirs(OUT, exist_ok=True)

rng = np.random.default_rng(20261218)


def smooth_noise(shape, scale, seed=0):
    """Tileable value-noise-ish field via low-res random grid + bilinear upsample."""
    r = np.random.default_rng(seed)
    h, w = shape
    gh, gw = max(2, h // scale), max(2, w // scale)
    g = r.random((gh, gw))
    ys = np.linspace(0, gh, h, endpoint=False)
    xs = np.linspace(0, gw, w, endpoint=False)
    y0 = np.floor(ys).astype(int) % gh
    y1 = (y0 + 1) % gh
    x0 = np.floor(xs).astype(int) % gw
    x1 = (x0 + 1) % gw
    fy = (ys - np.floor(ys))[:, None]
    fx = (xs - np.floor(xs))[None, :]
    fy = fy * fy * (3 - 2 * fy)
    fx = fx * fx * (3 - 2 * fx)
    a = g[np.ix_(y0, x0)]
    b = g[np.ix_(y0, x1)]
    c = g[np.ix_(y1, x0)]
    d = g[np.ix_(y1, x1)]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def normal_from_height(height, strength=2.0):
    """Tileable tangent-space normal map (OpenGL, +Y up) from a periodic height field."""
    hx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    hy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    nx = -hx * strength * height.shape[1] / 64.0
    ny = hy * strength * height.shape[0] / 64.0
    nz = np.ones_like(height)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx, ny, nz = nx / ln, ny / ln, nz / ln
    img = np.stack([(nx * 0.5 + 0.5), (ny * 0.5 + 0.5), (nz * 0.5 + 0.5)], axis=-1)
    return (np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)


def save_rgb(arr, name):
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB").save(os.path.join(OUT, name), optimize=True)
    print("wrote", name, arr.shape)


# ---------------------------------------------------------------- knit
def make_knit(size=512, cols=8, rows=10):
    """Stockinette V-stitch knit with melange heathering."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float64) / size
    u = x * cols
    v = y * rows
    # stockinette: each stitch is a "V" (two legs meeting at the bottom of its cell)
    fu = (u % 1.0) - 0.5
    fv = v % 1.0
    leg = np.abs(fu) - 0.31 * (1.0 - fv) ** 0.9
    ridge = np.exp(-(leg / 0.155) ** 2)
    # adjacent stitch legs also leave a soft raised rim on the outside of the V
    rim = np.exp(-((np.abs(fu) - 0.31 * (1.0 - fv) - 0.24) / 0.16) ** 2)
    # loop row bulges / soft shadow between rows
    rows_bulge = 0.5 + 0.5 * np.cos(2 * np.pi * (fv + 0.10))
    height = 0.60 * ridge + 0.20 * rim + 0.20 * rows_bulge
    height = (height - height.min()) / (height.max() - height.min())
    # fine yarn fuzz
    fuzz = smooth_noise((size, size), 2, seed=11) * 0.55 + smooth_noise((size, size), 5, seed=12) * 0.45
    height_f = height * 0.82 + fuzz * 0.18

    # albedo: warm oat melange.  Peaks catch light (lighter), valleys darker.
    base = np.array([190.0, 173.0, 151.0])  # #BEAD97 warm oat
    heather = (smooth_noise((size, size), 2, seed=21) - 0.5) * 17.0 + (smooth_noise((size, size), 7, seed=22) - 0.5) * 10.0
    fine = (rng.random((size, size)) - 0.5) * 5.0
    shade = (height - 0.5) * 26.0
    albedo = base[None, None, :] + (heather + fine + shade)[..., None]
    # gentle warm/cool melange fibres
    albedo[..., 0] += (smooth_noise((size, size), 3, seed=31) - 0.5) * 6.0
    albedo[..., 2] -= (smooth_noise((size, size), 3, seed=32) - 0.5) * 5.0
    save_rgb(albedo, "knit_albedo.png")
    nrm = normal_from_height(height_f, strength=1.15)
    Image.fromarray(nrm, "RGB").save(os.path.join(OUT, "knit_normal.png"), optimize=True)
    print("wrote knit_normal.png")


# ---------------------------------------------------------------- twill trousers
def make_pants(size=512, cols=8, rows=52):
    y, x = np.mgrid[0:size, 0:size].astype(np.float64) / size
    # diagonal twill ribs
    twill = 0.5 + 0.5 * np.cos(2 * np.pi * (x * cols + y * rows))
    twill2 = 0.5 + 0.5 * np.cos(2 * np.pi * (x * (cols * 2) + y * rows + 0.37))
    weave = 0.68 * twill + 0.32 * twill2
    slub = smooth_noise((size, size), 4, seed=41) * 0.55 + smooth_noise((size, size), 11, seed=42) * 0.45
    # vertical yarn slubs
    slub_v = smooth_noise((size // 8, size), 5, seed=43)
    slub_v = np.array(Image.fromarray((slub_v * 255).astype(np.uint8)).resize((size, size), Image.BICUBIC)) / 255.0
    height = weave * 0.42 + slub * 0.32 + slub_v * 0.26
    fuzz = (rng.random((size, size)) - 0.5) * 0.06
    height = np.clip(height + fuzz, 0, 1)

    base = np.array([49.0, 52.0, 42.0])  # #31342A deep olive-charcoal
    heather = (smooth_noise((size, size), 3, seed=51) - 0.5) * 15.0 + (rng.random((size, size)) - 0.5) * 4.0
    shade = (weave - 0.5) * 9.0 + (slub_v - 0.5) * 8.0
    albedo = base[None, None, :] + (heather + shade)[..., None]
    albedo[..., 0] += (slub - 0.5) * 4.0
    albedo[..., 1] += (slub_v - 0.5) * 3.0
    save_rgb(albedo, "pants_albedo.png")
    nrm = normal_from_height(height, strength=0.85)
    Image.fromarray(nrm, "RGB").save(os.path.join(OUT, "pants_normal.png"), optimize=True)
    print("wrote pants_normal.png")


# ---------------------------------------------------------------- suede
def make_suede(size=256):
    y, x = np.mgrid[0:size, 0:size].astype(np.float64) / size
    fine = smooth_noise((size, size), 2, seed=61)
    med = smooth_noise((size, size), 6, seed=62)
    h = fine * 0.7 + med * 0.3
    nrm = normal_from_height(h, strength=0.9)
    Image.fromarray(nrm, "RGB").save(os.path.join(OUT, "suede_normal.png"), optimize=True)
    print("wrote suede_normal.png")


make_knit()
make_pants()
make_suede()
print("textures done ->", OUT)
