"""
Prepare final, documented textures for the G1 living room.

Sources are the CC0 Poly Haven maps fetched by fetch_assets.py; this script
re-tints, re-scales and re-maps them for the room's warm palette, and generates
the original artwork, rug, kilim, travertine, leaf, ceramic and book-cover
textures with deterministic seeds.

Run from the repo root with the bundled Python (Pillow + numpy):
    "<bundled python>" tools/blender/room/prepare_textures.py
"""
from __future__ import annotations

import hashlib
import json
import math
import random
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[3]
HERE = Path(__file__).resolve().parent
SRC = HERE / "sources"
OUT = ROOT / "public" / "assets" / "room" / "textures"
PREV = ROOT / "docs" / "previews"
OUT.mkdir(parents=True, exist_ok=True)
PREV.mkdir(parents=True, exist_ok=True)

FONT_DIR = Path("C:/Windows/Fonts")
F_SERIF = FONT_DIR / "georgia.ttf"
F_SERIF_B = FONT_DIR / "georgiab.ttf"
F_SERIF_I = FONT_DIR / "georgiai.ttf"
F_SANS = FONT_DIR / "bahnschrift.ttf"
F_SANS_B = FONT_DIR / "arialbd.ttf"
F_SANS_L = FONT_DIR / "segoeuil.ttf"

rng = np.random.default_rng(20261218)
manifest = {"generated": {}, "processed": {}, "script": "tools/blender/room/prepare_textures.py"}


# ----------------------------------------------------------------------------
# Basic helpers
# ----------------------------------------------------------------------------
def rgb255(v):
    return tuple(int(round(max(0.0, min(1.0, c)) * 255)) for c in v)


def load_rgb(path: Path, size: int | tuple[int, int] | None = None) -> np.ndarray:
    im = Image.open(path).convert("RGB")
    if size:
        if isinstance(size, int):
            size = (size, size)
        im = im.resize(size, Image.Resampling.LANCZOS)
    return np.asarray(im, dtype=np.float32) / 255.0


def load_gray(path: Path, size: int | tuple[int, int] | None = None) -> np.ndarray:
    im = Image.open(path).convert("L")
    if size:
        if isinstance(size, int):
            size = (size, size)
        im = im.resize(size, Image.Resampling.LANCZOS)
    return np.asarray(im, dtype=np.float32) / 255.0


def array_to_pil(arr: np.ndarray) -> Image.Image:
    return Image.fromarray(np.clip(arr * 255.0 + 0.5, 0, 255).astype(np.uint8))


def save_jpg(arr: np.ndarray | Image.Image, name: str, quality: int = 88, subsampling: int = 1,
             note: str = ""):
    if isinstance(arr, np.ndarray):
        im = array_to_pil(arr)
    else:
        im = arr
    path = OUT / name
    im.save(path, format="JPEG", quality=quality, subsampling=subsampling, optimize=True, progressive=True)
    h = hashlib.sha256(path.read_bytes()).hexdigest()[:16]
    manifest["generated" if note.lower().startswith("original") else "processed"][name] = {
        "file": str(path.relative_to(ROOT)).replace("\\", "/"),
        "size": im.size,
        "bytes": path.stat().st_size,
        "sha256_16": h,
        "note": note,
    }
    print(f"  wrote {name} {im.size} {path.stat().st_size / 1e6:.2f} MB  {note}")


def luminance(arr: np.ndarray) -> np.ndarray:
    return 0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]


def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0 + 1e-9), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def recolor(arr: np.ndarray, target, chroma: float = 0.35, contrast: float = 1.0,
            gamma: float = 1.0, detail: float = 1.0) -> np.ndarray:
    """Recolour a photographic map for the room palette while keeping its grain/weave."""
    target = np.asarray(target, dtype=np.float32)
    if target.max() > 1.5:
        target = target / 255.0
    lum = luminance(arr)
    mean_lum = float(lum.mean()) + 1e-6
    l = lum / mean_lum
    l = 1.0 + (l - 1.0) * contrast
    l = np.clip(l, 0.25, 2.2) ** gamma
    base = target[None, None, :] * l[..., None]
    if chroma > 0:
        mean_rgb = arr.mean(axis=(0, 1)) + 1e-6
        rel = arr / mean_rgb
        # keep relative hue variation but damp chroma strongly
        rel_gray = luminance(rel)[..., None]
        rel_mix = (1 - chroma) * rel_gray + chroma * rel
        base *= (1 - chroma) + chroma * rel_mix
    base = 0.5 + (base - 0.5) * detail + (base.mean() * (1 - detail))
    return np.clip(base, 0.0, 1.0)


def resize_arr(arr: np.ndarray, size) -> np.ndarray:
    if isinstance(size, int):
        size = (size, size)
    im = Image.fromarray(np.clip(arr * 255 + 0.5, 0, 255).astype(np.uint8))
    im = im.resize(size, Image.Resampling.LANCZOS)
    return np.asarray(im, dtype=np.float32) / 255.0


def remap_gray(g: np.ndarray, lo: float, hi: float, gamma: float = 1.0) -> np.ndarray:
    out = lo + (hi - lo) * np.clip(g, 0, 1) ** gamma
    return np.clip(out, 0, 1)


def normal_resize(arr: np.ndarray, size: int, strength: float = 1.0) -> np.ndarray:
    """Resize an OpenGL tangent-space normal map and optionally scale its strength."""
    a = resize_arr(arr, size)
    n = (a - 0.5) * 2.0
    n[..., 0] *= strength
    n[..., 1] *= strength
    n[..., 2] = np.maximum(n[..., 2], 0.05)
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-8
    return np.clip(n * 0.5 + 0.5, 0, 1)


def height_to_normal(height: np.ndarray, strength: float = 4.0) -> np.ndarray:
    """Tangent-space OpenGL normal from a height field (row 0 is top / v=1)."""
    h = height.astype(np.float32)
    dx = np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)
    dy = np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)
    nx = -dx * strength
    ny = dy * strength  # image rows go down, V goes up in glTF / Blender UV
    nz = np.ones_like(h)
    n = np.stack([nx, ny, nz], axis=-1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-8
    return np.clip(n * 0.5 + 0.5, 0, 1)


# ----------------------------------------------------------------------------
# Periodic noise helpers (tileable)
# ----------------------------------------------------------------------------
def periodic_noise(h: int, w: int, seed: int, beta: float = 2.0, aniso=(1.0, 1.0),
                   kmin: float = 1.0, kmax: float | None = None) -> np.ndarray:
    r = np.random.default_rng(seed)
    white = r.standard_normal((h, w)).astype(np.float32)
    F = np.fft.fft2(white)
    fy = np.fft.fftfreq(h)[:, None] * h * aniso[1]
    fx = np.fft.fftfreq(w)[None, :] * w * aniso[0]
    f = np.sqrt(fx * fx + fy * fy)
    f[0, 0] = 1.0
    amp = 1.0 / np.power(f, beta)
    amp[0, 0] = 0.0
    if kmin:
        amp[f < kmin] = 0.0
    if kmax is not None:
        amp[f > kmax] = 0.0
    out = np.fft.ifft2(F * amp).real
    out -= out.mean()
    out /= out.std() + 1e-8
    return out.astype(np.float32)


def streak_noise(h: int, w: int, seed: int, along: str = "x", along_scale: float = 3.0,
                 across_scale: float = 55.0) -> np.ndarray:
    """Elongated bristle-like noise. along='x' => long horizontal streaks."""
    r = np.random.default_rng(seed)
    white = r.standard_normal((h, w)).astype(np.float32)
    F = np.fft.fft2(white)
    fy = np.fft.fftfreq(h)[:, None] * h
    fx = np.fft.fftfreq(w)[None, :] * w
    if along == "x":
        amp = np.exp(-(fx / along_scale) ** 2 - (fy / across_scale) ** 2)
    else:
        amp = np.exp(-(fx / across_scale) ** 2 - (fy / along_scale) ** 2)
    amp[0, 0] = 0.0
    out = np.fft.ifft2(F * amp).real
    out -= out.mean()
    out /= out.std() + 1e-8
    return out.astype(np.float32)


# ============================================================================
# 1. CC0 PBR maps: recolour + remap for the room
# ============================================================================
def build_pbr_maps():
    print("Building CC0-derived PBR maps ...")

    # --- Floor: herringbone parquet -> oiled mid-dark oak -------------------
    src = SRC / "herringbone_parquet"
    diff = load_rgb(src / "herringbone_parquet_diffuse_2k.jpg", 2048)
    broad = periodic_noise(2048, 2048, 101, beta=2.4)
    diff = recolor(diff, (0.425, 0.315, 0.225), chroma=0.78, contrast=1.08, detail=1.02)
    diff *= (1.0 + 0.035 * broad[..., None])
    diff = np.clip(diff, 0, 1)
    save_jpg(diff, "wood_floor_diffuse.jpg", 89, 1,
             "Poly Haven herringbone_parquet (CC0) - re-tinted to oiled mid-dark oak, broad oil sheen variation added")
    save_jpg(normal_resize(load_rgb(src / "herringbone_parquet_nor_gl_2k.jpg", 2048), 2048, 1.0),
             "wood_floor_normal.jpg", 92, 0, "Poly Haven herringbone_parquet nor_gl (CC0) - resized")
    rough = load_gray(src / "herringbone_parquet_rough_2k.jpg", 2048)
    rough = remap_gray(rough, 0.36, 0.56)
    save_jpg(rough, "wood_floor_rough.jpg", 87, 0,
             "Poly Haven herringbone_parquet Rough (CC0) - remapped 0.36-0.56 for satin oiled oak")

    # --- Walnut veneer ------------------------------------------------------
    src = SRC / "walnut_veneer"
    diff = load_rgb(src / "walnut_veneer_diffuse_2k.jpg", 2048)
    diff = recolor(diff, (0.375, 0.255, 0.162), chroma=0.72, contrast=1.12, detail=1.02)
    save_jpg(diff, "walnut_diffuse.jpg", 89, 1,
             "Poly Haven walnut_veneer (CC0) - re-tinted to deep warm walnut for slats/cabinetry")
    save_jpg(normal_resize(load_rgb(src / "walnut_veneer_nor_gl_2k.jpg", 2048), 1024, 1.0),
             "walnut_normal.jpg", 91, 0, "Poly Haven walnut_veneer nor_gl (CC0) - resized 1K")
    rough = np.clip(0.22 + 0.50 * load_gray(src / "walnut_veneer_rough_2k.jpg", 1024), 0, 1)
    save_jpg(rough, "walnut_rough.jpg", 88, 0,
             "Poly Haven walnut_veneer Rough (CC0) - remapped to satin lacquered walnut")

    # --- Wall plaster: warm ivory limewash, original mineral wash + CC0 detail
    base = load_rgb(SRC / "beige_wall_001" / "beige_wall_001_diffuse_2k.jpg", 2048)
    H = W = 2048
    n_broad = periodic_noise(H, W, 201, beta=2.7, kmin=1)
    n_med = periodic_noise(H, W, 202, beta=2.0, kmin=3)
    n_fine = periodic_noise(H, W, 203, beta=1.1, kmin=12)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    xn = xx / W
    yn = yy / H
    # soft trowel sweeps, periodic in x and gently drifting in y
    trowel = np.sin(2 * math.pi * (yn * 7.0 + 0.22 * np.sin(2 * math.pi * (xn * 2.0 + 0.1)) + 0.55 * n_broad))
    trowel += 0.45 * np.sin(2 * math.pi * (yn * 13.0 - 0.18 * np.sin(2 * math.pi * xn * 3.0) + 0.8 * n_med))
    field = 0.55 * n_broad + 0.28 * n_med + 0.16 * n_fine + 0.28 * trowel
    field = (field - field.mean()) / (field.std() + 1e-8)
    t = np.clip(0.5 + 0.20 * field, 0, 1)
    lo = np.array([0.795, 0.746, 0.665], np.float32)   # warm greige shadow
    hi = np.array([0.935, 0.902, 0.842], np.float32)   # soft ivory light
    col = lo[None, None, :] + (hi - lo)[None, None, :] * t[..., None]
    # add slight hue drift: cooler in shadow, peach in light
    col[..., 0] += 0.012 * n_broad
    col[..., 2] -= 0.010 * n_broad
    # integrate fine plaster relief from the CC0 photo as a faint high-pass
    src_l = luminance(base)
    src_hi = src_l - np.asarray(Image.fromarray((src_l * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(18)),
                                dtype=np.float32) / 255.0
    col *= (1.0 + 9.0 * src_hi[..., None])
    col = np.clip(col, 0, 1)
    save_jpg(col, "wall_plaster_diffuse.jpg", 90, 1,
             "Original warm ivory limewash built procedurally; micro-relief derived from Poly Haven beige_wall_001 (CC0)")
    save_jpg(normal_resize(load_rgb(SRC / "beige_wall_001" / "beige_wall_001_nor_gl_2k.jpg", 2048), 1024, 0.62),
             "wall_plaster_normal.jpg", 90, 0, "Poly Haven beige_wall_001 nor_gl (CC0) - resized, softened for limewash")
    rough = remap_gray(load_gray(SRC / "beige_wall_001" / "beige_wall_001_rough_2k.jpg", 1024), 0.82, 0.93)
    save_jpg(rough, "wall_plaster_rough.jpg", 87, 0,
             "Poly Haven beige_wall_001 Rough (CC0) - remapped to matte mineral paint 0.82-0.93")

    # --- Boucle (curly teddy) ----------------------------------------------
    src = SRC / "curly_teddy_natural"
    diff = load_rgb(src / "curly_teddy_natural_diffuse_2k.jpg", 2048)
    diff = recolor(diff, (0.881, 0.842, 0.782), chroma=0.40, contrast=1.03, detail=1.0)
    save_jpg(diff, "boucle_diffuse.jpg", 89, 1,
             "Poly Haven curly_teddy_natural (CC0) - re-tinted to warm ivory boucle")
    save_jpg(normal_resize(load_rgb(src / "curly_teddy_natural_nor_gl_2k.jpg", 2048), 1024, 1.0),
             "boucle_normal.jpg", 91, 0, "Poly Haven curly_teddy_natural nor_gl (CC0) - resized 1K")
    rough = np.clip(0.78 + 0.18 * load_gray(src / "curly_teddy_natural_rough_2k.jpg", 1024), 0, 1)
    save_jpg(rough, "boucle_rough.jpg", 88, 0,
             "Poly Haven curly_teddy_natural Rough (CC0) - remapped to matte wool")

    # --- Linen (curtains / lamp shades) ------------------------------------
    src = SRC / "rough_linen"
    linen_src = load_rgb(src / "rough_linen_diffuse_2k.jpg", 2048)
    diff = recolor(linen_src, (0.760, 0.700, 0.615), chroma=0.10, contrast=1.05, detail=1.0)
    save_jpg(diff, "linen_diffuse.jpg", 89, 1,
             "Poly Haven rough_linen (CC0) - re-tinted to warm oatmeal linen")
    save_jpg(normal_resize(load_rgb(src / "rough_linen_nor_gl_2k.jpg", 2048), 1024, 1.0),
             "linen_normal.jpg", 91, 0, "Poly Haven rough_linen nor_gl (CC0) - resized 1K")
    rough = np.clip(0.78 + 0.18 * load_gray(src / "rough_linen_rough_2k.jpg", 1024), 0, 1)
    save_jpg(rough, "linen_rough.jpg", 88, 0, "Poly Haven rough_linen Rough (CC0) - remapped to matte linen")
    # pillow / throw variants from the same linen
    save_jpg(recolor(linen_src, (0.43, 0.44, 0.325), chroma=0.08, contrast=1.10, detail=1.0),
             "linen_olive_diffuse.jpg", 88, 1,
             "Poly Haven rough_linen (CC0) - re-tinted to muted olive for cushions")
    save_jpg(recolor(linen_src, (0.67, 0.38, 0.275), chroma=0.08, contrast=1.10, detail=1.0),
             "linen_rust_diffuse.jpg", 88, 1,
             "Poly Haven rough_linen (CC0) - re-tinted to terracotta for cushions")

    # --- Leather (accent chair) --------------------------------------------
    src = SRC / "fabric_leather_01"
    diff = load_rgb(src / "fabric_leather_01_diffuse_2k.jpg", 2048)
    diff = recolor(diff, (0.590, 0.375, 0.238), chroma=0.75, contrast=1.08, detail=1.025)
    save_jpg(diff, "leather_diffuse.jpg", 89, 1,
             "Poly Haven fabric_leather_01 (CC0) - lifted to caramel cognac leather")
    save_jpg(normal_resize(load_rgb(src / "fabric_leather_01_nor_gl_2k.jpg", 2048), 1024, 1.0),
             "leather_normal.jpg", 91, 0, "Poly Haven fabric_leather_01 nor_gl (CC0) - resized 1K")
    rough = np.clip(0.22 + 0.37 * load_gray(src / "fabric_leather_01_rough_2k.jpg", 1024), 0, 1)
    save_jpg(rough, "leather_rough.jpg", 88, 0,
             "Poly Haven fabric_leather_01 Rough (CC0) - remapped to satin leather")

    # --- Waffle cotton throw ------------------------------------------------
    src = SRC / "waffle_pique_cotton"
    diff = load_rgb(src / "waffle_pique_cotton_diffuse_1k.jpg", 1024)
    diff = recolor(diff, (0.53, 0.31, 0.235), chroma=0.22, contrast=1.06, detail=1.02)
    save_jpg(diff, "waffle_diffuse.jpg", 88, 1,
             "Poly Haven waffle_pique_cotton (CC0) - re-tinted to burnt terracotta for the throw")
    save_jpg(normal_resize(load_rgb(src / "waffle_pique_cotton_nor_gl_1k.jpg", 1024), 1024, 1.0),
             "waffle_normal.jpg", 90, 0, "Poly Haven waffle_pique_cotton nor_gl (CC0) - 1K")
    rough = np.clip(0.80 + 0.15 * load_gray(src / "waffle_pique_cotton_rough_1k.jpg", 1024), 0, 1)
    save_jpg(rough, "waffle_rough.jpg", 88, 0, "Poly Haven waffle_pique_cotton Rough (CC0) - remapped matte cotton")

    # --- Hessian: shared weave normal/rough for rug + kilim ----------------
    src = SRC / "hessian_380"
    save_jpg(normal_resize(load_rgb(src / "hessian_380_nor_gl_2k.jpg", 2048), 1024, 0.95),
             "woven_normal.jpg", 91, 0, "Poly Haven hessian_380 nor_gl (CC0) - resized 1K, used for rug and kilim")
    rough = np.clip(0.86 + 0.13 * load_gray(src / "hessian_380_rough_2k.jpg", 1024), 0, 1)
    save_jpg(rough, "woven_rough.jpg", 88, 0, "Poly Haven hessian_380 Rough (CC0) - remapped to dry wool pile")


# ============================================================================
# 2. Original rug + kilim
# ============================================================================
def _woven_base(seed=0, target=(0.80, 0.745, 0.66), size=(2048, 2048)):
    w, h = size
    src = load_rgb(SRC / "hessian_380" / "hessian_380_diffuse_2k.jpg", (w, h))
    base = recolor(src, target, chroma=0.22, contrast=1.12, detail=1.0)
    return base


def build_rug():
    print("Building original rug (woven BC0 base + original design) ...")
    W = H = 2048
    base = _woven_base(target=(0.80, 0.742, 0.655))
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u = xx / (W - 1)
    v = yy / (H - 1)

    n1 = periodic_noise(H, W, 301, beta=2.5)
    n2 = periodic_noise(H, W, 302, beta=1.6, kmin=4)
    n3 = periodic_noise(H, W, 303, beta=1.0, kmin=24)

    field = base * (1.0 + 0.050 * n1[..., None] + 0.012 * n2[..., None])

    # --- broad painterly washes (original abstract 'dune' field) ----------
    def soft_blob(cx, cy, rx, ry, warp, seed):
        nz = periodic_noise(H, W, seed, beta=2.2)
        dx = u - cx + warp * nz
        dy = v - cy + warp * 0.9 * np.roll(nz, 517, axis=1)
        d = dx * dx / (rx * rx) + dy * dy / (ry * ry)
        return np.exp(-d * 1.9)

    warm = soft_blob(0.26, 0.63, 0.33, 0.37, 0.055, 311)
    olive = soft_blob(0.74, 0.33, 0.34, 0.34, 0.06, 312)
    cream = soft_blob(0.55, 0.55, 0.30, 0.24, 0.05, 313)
    warm_tone = np.array([0.705, 0.545, 0.435], np.float32)
    olive_tone = np.array([0.545, 0.535, 0.435], np.float32)
    cream_tone = np.array([0.885, 0.830, 0.735], np.float32)
    field = field * (1 - 0.34 * warm[..., None]) + warm_tone[None, None, :] * 0.34 * warm[..., None]
    field = field * (1 - 0.28 * olive[..., None]) + olive_tone[None, None, :] * 0.28 * olive[..., None]
    field = field * (1 - 0.30 * cream[..., None]) + cream_tone[None, None, :] * 0.30 * cream[..., None]

    # --- flowing hand-knotted contour lines ---------------------------------
    # distance field of gentle dunes; thin broken lines in warm taupe
    flow = v - (0.50 + 0.215 * np.sin(2 * math.pi * (u * 1.02 + 0.14))
                + 0.055 * np.sin(2 * math.pi * (u * 2.65 + 0.42))
                + 0.020 * n1)
    line_alpha = np.zeros((H, W), np.float32)
    for k, off in enumerate((-0.29, -0.21, -0.135, -0.06, 0.018, 0.10, 0.175, 0.245)):
        wd = 0.0036 + 0.0014 * (k % 3)
        core = np.exp(-((flow - off) / wd) ** 6)
        gate = smoothstep(-0.55, 0.25, periodic_noise(H, W, 320 + k, beta=1.8, kmin=2))
        line_alpha = np.maximum(line_alpha, core * gate * 0.55)
    line_tone = np.array([0.43, 0.365, 0.295], np.float32)
    field = field * (1 - line_alpha[..., None]) + line_tone[None, None, :] * line_alpha[..., None]

    # a few lighter raised tufts following the dunes
    tuft = np.zeros((H, W), np.float32)
    for k, off in enumerate((-0.25, -0.10, 0.07, 0.21)):
        tuft = np.maximum(tuft, np.exp(-((flow - off) / 0.014) ** 2))
    tuft *= smoothstep(0.0, 0.7, periodic_noise(H, W, 340, beta=1.5, kmin=3)) * 0.15
    field = field * (1 - tuft[..., None]) + np.array([0.91, 0.86, 0.77])[None, None, :] * tuft[..., None]

    # --- tailored inset border (double taupe lines + fine outer binding) ---
    xm = u * 3.9
    ym = v * 3.2
    # rounded-rectangle distance in metres
    def rect_dist(inset, radius=0.10):
        cx, cy = 3.9 / 2, 3.2 / 2
        qx = np.abs(xm - cx) - (3.9 / 2 - inset - radius)
        qy = np.abs(ym - cy) - (3.2 / 2 - inset - radius)
        d = np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qy, 0) ** 2) + np.minimum(np.maximum(qx, qy), 0) - radius
        return np.abs(d)

    border = np.zeros((H, W), np.float32)
    for inset, wd, a in ((0.070, 0.008, 0.75), (0.150, 0.015, 0.55), (0.195, 0.006, 0.42)):
        dd = rect_dist(inset)
        border = np.maximum(border, np.exp(-(dd / wd) ** 4) * a)
    # edge binding: slightly darker selvedge strip
    selvedge = np.maximum.reduce([
        smoothstep(0.045, 0.0, xm), smoothstep(3.9 - 0.045, 3.9, xm),
        smoothstep(0.045, 0.0, ym), smoothstep(3.2 - 0.045, 3.2, ym),
    ]) * 0.5
    field = field * (1 - border[..., None]) + np.array([0.40, 0.335, 0.265])[None, None, :] * border[..., None]
    field = field * (1 - selvedge[..., None]) + np.array([0.64, 0.56, 0.46])[None, None, :] * selvedge[..., None]

    # subtle pile grain / warm grade
    field *= (1.0 + 0.025 * n3[..., None] + 0.018 * n2[..., None])
    field = np.clip(field, 0, 1)
    save_jpg(field, "rug_diffuse.jpg", 90, 1,
             "Original design: oatmeal hand-knotted wool rug, 'Dune' tonal contours + tailored taupe double border; woven base derived from Poly Haven hessian_380 (CC0)")

    # normal from hessian weave, slightly strengthened; pile micro variation added
    nrm = load_rgb(SRC / "hessian_380" / "hessian_380_nor_gl_2k.jpg", 1024)
    nrm = normal_resize(nrm, 1024, 1.35)
    save_jpg(nrm, "rug_normal.jpg", 91, 0, "Poly Haven hessian_380 nor_gl (CC0) - 1K, strength 1.35 for wool pile")
    # rug rough from hessian, remapped slightly higher for dry wool
    r = remap_gray(load_gray(SRC / "hessian_380" / "hessian_380_rough_2k.jpg", 1024), 0.88, 0.985)
    save_jpg(r, "rug_rough.jpg", 88, 0, "Poly Haven hessian_380 Rough (CC0) - remapped to dry wool 0.88-0.985")

    # --- tassel fringe texture (original, small) ----------------------------
    tw, th = 512, 256
    f = np.ones((th, tw, 3), np.float32) * np.array([0.82, 0.775, 0.69], np.float32)
    f *= (0.88 + 0.14 * periodic_noise(th, tw, 390, beta=1.2))[..., None]
    # vertical yarn streaks
    st = streak_noise(th, tw, 391, along="y", along_scale=2.5, across_scale=40)
    f *= (0.82 + 0.15 * st[..., None])
    save_jpg(np.clip(f, 0, 1), "fringe_diffuse.jpg", 88, 1,
             "Original tassel yarn streaks; used on the geometric rug fringe")


def build_kilim():
    print("Building original kilim cushion design ...")
    S = 1024
    ss = 2
    W = S * ss
    base = _woven_base(target=(0.82, 0.76, 0.665), size=(W, W))

    # draw pattern in high-res, then blend with woven luma
    img = Image.new("RGB", (W, W), (214, 199, 173))
    d = ImageDraw.Draw(img)

    c_cream = (223, 210, 186)
    c_rust = (168, 90, 62)
    c_rust_d = (132, 66, 46)
    c_olive = (103, 103, 77)
    c_olive_d = (72, 74, 55)
    c_char = (52, 48, 42)
    c_camel = (176, 143, 101)

    def P(pts):
        return [(int(x * W), int(y * W)) for x, y in pts]

    # field
    d.rectangle([0, 0, W, W], fill=c_olive)
    # outer border stripes
    for inset, col, width in ((0.035, c_rust_d, 0.032), (0.078, c_cream, 0.012), (0.10, c_char, 0.010),
                              (0.118, c_cream, 0.008)):
        # frame drawn as 4 rects
        a = int((inset) * W)
        b = int((1 - inset) * W)
        w = int(width * W)
        d.rectangle([a, a, b, b], outline=col, width=w)
    # corner motifs
    for sx, sy in ((0, 0), (1, 0), (0, 1), (1, 1)):
        cx = 0.17 if sx == 0 else 0.83
        cy = 0.17 if sy == 0 else 0.83
        pts = [(cx, cy - 0.065), (cx + 0.065, cy), (cx, cy + 0.065), (cx - 0.065, cy)]
        d.polygon(P(pts), fill=c_camel)
        pts = [(cx, cy - 0.038), (cx + 0.038, cy), (cx, cy + 0.038), (cx - 0.038, cy)]
        d.polygon(P(pts), fill=c_rust)
        pts = [(cx, cy - 0.016), (cx + 0.016, cy), (cx, cy + 0.016), (cx - 0.016, cy)]
        d.polygon(P(pts), fill=c_char)

    # clean concentric lozenge medallion (hand-woven kilim)
    def diamond(cx, cy, rx, ry, fill, outline=None, width=1):
        pts = [(cx, cy - ry), (cx + rx, cy), (cx, cy + ry), (cx - rx, cy)]
        poly = P(pts)
        d.polygon(poly, fill=fill)
        if outline:
            d.line(poly + [poly[0]], fill=outline, width=width, joint="curve")

    diamond(0.5, 0.5, 0.305, 0.35, c_rust_d)
    diamond(0.5, 0.5, 0.272, 0.312, c_cream)
    diamond(0.5, 0.5, 0.246, 0.282, c_rust)
    diamond(0.5, 0.5, 0.205, 0.235, c_cream)
    diamond(0.5, 0.5, 0.170, 0.196, c_olive_d)
    diamond(0.5, 0.5, 0.132, 0.153, c_cream)
    diamond(0.5, 0.5, 0.086, 0.102, c_char)
    diamond(0.5, 0.5, 0.038, 0.046, c_camel)
    # little cross-hooks flanking the lozenge
    for cy in (0.5,):
        for cx in (0.205, 0.795):
            diamond(cx, cy, 0.035, 0.058, c_camel)
            diamond(cx, cy, 0.018, 0.032, c_rust_d)
    # small motifs above / below the central medallion
    for cy in (0.185, 0.815):
        for cx in (0.365, 0.635):
            diamond(cx, cy, 0.040, 0.030, c_camel)
            diamond(cx, cy, 0.022, 0.016, c_rust_d)
    for cx in (0.17, 0.83):
        for cy in (0.27, 0.73):
            diamond(cx, cy, 0.026, 0.020, c_cream)
            diamond(cx, cy, 0.012, 0.009, c_olive_d)
    # thin zig-zag separators
    for yy in (0.255, 0.745):
        pts = []
        for i in range(25):
            x = 0.13 + (0.74) * i / 24
            y = yy + (0.012 if i % 2 else -0.012)
            pts.append((x, y))
        d.line(P(pts), fill=c_cream, width=int(0.008 * W))
    # running stitch dots on the border
    for i in range(36):
        t = 0.14 + 0.72 * i / 35
        for a, b in ((t, 0.062), (t, 0.938), (0.062, t), (0.938, t)):
            r = 0.006
            d.ellipse([int((a - r) * W), int((b - r) * W), int((a + r) * W), int((b + r) * W)], fill=c_cream)

    img = img.resize((S, S), Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(0.35))
    pat = np.asarray(img, dtype=np.float32) / 255.0
    # weave: multiply pattern by normalized hessian luminance, keep contrast
    hsrc = load_rgb(SRC / "hessian_380" / "hessian_380_diffuse_2k.jpg", (S, S))
    hl = luminance(hsrc)
    weave = hl / (hl.mean() + 1e-6)
    out = pat * (0.80 + 0.26 * weave[..., None])
    out *= (1.0 + 0.025 * periodic_noise(S, S, 411, beta=1.6)[..., None])
    save_jpg(np.clip(out, 0, 1), "kilim_diffuse.jpg", 90, 1,
             "Original kilim cushion design (stepped lozenges, terracotta/olive/ivory/camel) blended with Poly Haven hessian_380 weave (CC0)")


# ============================================================================
# 3. Original travertine
# ============================================================================
def build_travertine():
    print("Building original travertine PBR set ...")
    S = 1536
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    u = xx / S
    v = yy / S

    broad = periodic_noise(S, S, 501, beta=2.6, aniso=(0.7, 1.5))
    med = periodic_noise(S, S, 502, beta=2.0, aniso=(0.5, 1.8), kmin=2)
    fine = periodic_noise(S, S, 503, beta=1.2, kmin=10)

    # warped horizontal bedding
    vw = v + 0.045 * broad + 0.018 * med
    strata = (0.55 * np.sin(2 * math.pi * (vw * 6.0 + 0.15 * broad))
              + 0.30 * np.sin(2 * math.pi * (vw * 13.0 + 0.35 * med + 0.3))
              + 0.18 * np.sin(2 * math.pi * (vw * 27.0 + 0.2 * broad + 0.8))
              + 0.10 * np.sin(2 * math.pi * (vw * 51.0 + 1.2)))
    strata = (strata - strata.mean()) / (strata.std() + 1e-8)
    # thin darker mineral seams
    seam_wiggle = 0.018 * broad + 0.007 * med
    seam1 = np.exp(-((v + seam_wiggle - 0.37) / 0.011) ** 2) + 0.7 * np.exp(-((v - seam_wiggle - 0.72) / 0.014) ** 2)
    seam2 = 0.55 * np.exp(-((v - 0.018 * np.roll(broad, 313, axis=1) - 0.55) / 0.007) ** 2)

    # pores: horizontally elongated cavities
    r = np.random.default_rng(777)
    pore_layer = Image.new("L", (S, S), 0)
    pd = ImageDraw.Draw(pore_layer)
    for _ in range(900):
        cx = r.uniform(0, S)
        cy = r.uniform(0, S)
        rx = r.uniform(1.5, 9.0) * (1.0 + 0.8 * r.random())
        ry = r.uniform(0.7, 2.6)
        val = int(r.uniform(60, 185))
        pd.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=val)
    pore_layer = pore_layer.filter(ImageFilter.GaussianBlur(1.3))
    pores = np.asarray(pore_layer, dtype=np.float32) / 255.0

    # colour field
    t = 0.5 + 0.5 * np.clip(0.45 * strata + 0.55 * med * 0.5 + 0.35 * broad, -1.6, 1.6) / 1.6
    lo = np.array([0.775, 0.710, 0.600], np.float32)
    hi = np.array([0.905, 0.858, 0.775], np.float32)
    col = lo[None, None, :] + (hi - lo)[None, None, :] * t[..., None]
    # warm honey & cool grey drift
    col[..., 0] += 0.018 * broad
    col[..., 1] += 0.008 * med
    col[..., 2] -= 0.012 * broad
    # mineral veins tinted umber
    vein = np.clip(seam1 * 0.65 + seam2 * 0.5, 0, 1)
    vein_tone = np.array([0.56, 0.455, 0.345], np.float32)
    col = col * (1 - 0.62 * vein[..., None]) + vein_tone[None, None, :] * 0.62 * vein[..., None]
    # pores darken + fine speckle
    col *= (1.0 - 0.42 * pores[..., None])
    col *= (1.0 + 0.035 * fine[..., None] + 0.02 * med[..., None])
    col = np.clip(col, 0, 1)

    # height for normal/roughness
    height = (0.16 * strata + 0.12 * broad + 0.10 * med + 0.05 * fine
              - 0.55 * pores + 0.10 * vein)
    height = (height - height.mean()) / (height.std() + 1e-8)
    nrm = height_to_normal(height, strength=1.55)
    rough = 0.43 + 0.12 * smoothstep(-1.0, 1.0, broad) + 0.25 * pores + 0.05 * smoothstep(0.0, 1.2, -strata)
    rough = np.clip(rough, 0.32, 0.86)

    save_jpg(col, "travertine_diffuse.jpg", 90, 1,
             "Original procedural honed travertine (cream/umber strata, seams, pores); generated in prepare_textures.py")
    save_jpg(resize_arr(nrm, 1024), "travertine_normal.jpg", 91, 0,
             "Original travertine normal map derived from generated height field")
    save_jpg(resize_arr(rough, 1024), "travertine_rough.jpg", 88, 0,
             "Original travertine roughness map (honed 0.32-0.86 with rougher pores)")


# ============================================================================
# 4. Original abstract artworks + TV preview art
# ============================================================================
def weave_texture(W, H, seed=0, strength=0.030):
    r = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    # canvas thread pattern, slightly irregular
    wx = 0.5 + 0.5 * np.sin(2 * math.pi * (xx / 4.2 + 0.10 * np.sin(yy / 27.0)))
    wy = 0.5 + 0.5 * np.sin(2 * math.pi * (yy / 4.6 + 0.10 * np.sin(xx / 31.0)))
    wv = (wx * 0.55 + wy * 0.55 - 0.55)
    n = periodic_noise(H, W, seed + 99, beta=1.1, kmin=25)
    return 1.0 + strength * wv + strength * 0.6 * n


def art_layer(canvas, height, mask, color, alpha=1.0, streak=None, streak_amt=0.10,
              height_amt=0.55, dry=0.18):
    """Composite a painterly layer; returns updated canvas/height."""
    if streak is None:
        streak = np.zeros_like(mask)
    a = np.clip(mask * alpha, 0, 1)
    dry_mask = 1.0 - dry + dry * smoothstep(-0.9, 0.7, streak)
    a = a * dry_mask
    col = np.asarray(color, np.float32)
    if col.ndim == 1:
        col = col[None, None, :]
    shade = 0.93 + streak_amt * streak[..., None]
    canvas[:] = canvas * (1 - a[..., None]) + np.clip(col * shade, 0, 1) * a[..., None]
    height += a * height_amt * (0.55 + 0.45 * np.clip(streak + 0.4, 0, 1.5))
    return canvas, height


def ellipse_mask_art(X, Y, cx, cy, rx, ry, angle=0.0, feather=0.030, warp=0.045, warp_noise=None,
                     warp_noise2=None, dry_noise=None):
    dx = X - cx
    dy = Y - cy
    ca, sa = math.cos(angle), math.sin(angle)
    xr = (dx * ca + dy * sa) / rx
    yr = (-dx * sa + dy * ca) / ry
    d = 1.0 - (xr * xr + yr * yr)
    if warp_noise is not None:
        d += warp * warp_noise
    if warp_noise2 is not None:
        d += warp * 0.5 * warp_noise2
    return smoothstep(-feather, feather, d)


def rect_mask_art(X, Y, cx, cy, rx, ry, angle=0.0, feather=0.022, warp=0.05, warp_noise=None,
                  rounding=0.0):
    dx = X - cx
    dy = Y - cy
    ca, sa = math.cos(angle), math.sin(angle)
    xr = (dx * ca + dy * sa)
    yr = (-dx * sa + dy * ca)
    qx = np.abs(xr) - (rx - rounding)
    qy = np.abs(yr) - (ry - rounding)
    d = -(np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qy, 0) ** 2) + np.minimum(np.maximum(qx, qy), 0) - rounding)
    d /= max(rx, ry) * 0.5
    if warp_noise is not None:
        d += warp * warp_noise
    return smoothstep(-feather, feather, d)


def polyline_mask(W, H, pts, width=3.0, blur=1.2, closed=False):
    im = Image.new("L", (W, H), 0)
    dr = ImageDraw.Draw(im)
    pp = [(p[0] * W, p[1] * H) for p in pts]
    if closed:
        pp = pp + [pp[0]]
    dr.line(pp, fill=255, width=max(1, int(width)), joint="curve")
    if blur:
        im = im.filter(ImageFilter.GaussianBlur(blur))
    return np.asarray(im, dtype=np.float32) / 255.0


def finish_painting(canvas, height, seed, name, note, normal_size=1024):
    H, W = height.shape
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    # canvas weave & tooth
    wt = weave_texture(W, H, seed)
    canvas *= wt[..., None]
    # impasto relief shading from accumulated height
    gx = np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)
    gy = np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)
    shade = 1.0 + 0.30 * gx - 0.38 * gy
    shade = np.clip(shade, 0.78, 1.20)
    canvas = np.clip(canvas * shade[..., None], 0, 1)
    # soft warm vignette
    vign = 1.0 - 0.055 * (((xx / W - 0.5) ** 2 + (yy / H - 0.5) ** 2) * 2.0)
    canvas = np.clip(canvas * vign[..., None], 0, 1)
    # fine film/paper grain
    grain = periodic_noise(H, W, seed + 7, beta=0.65, kmin=40)
    canvas = np.clip(canvas * (1.0 + 0.018 * grain[..., None]), 0, 1)
    save_jpg(canvas, name, 92, 1, note)
    # subtle impasto normal map
    hs = (height - height.min()) / (height.max() - height.min() + 1e-8)
    nrm = height_to_normal(hs * 1.0, strength=6.0)
    nrm_name = name.replace("_diffuse.jpg", "_normal.jpg") if "_diffuse" in name else name.replace(".jpg", "_normal.jpg")
    save_jpg(normal_resize(nrm, normal_size), nrm_name, 90, 0,
             "Original painting impasto normal map generated from accumulated stroke height")


def build_art_main():
    print("Painting original abstract artwork 'Solstice' ...")
    W, H = 1200, 1488
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    X = xx / W
    Y = yy / H

    # base: warm chalk ground with broad soft washes
    n0 = periodic_noise(H, W, 601, beta=2.6)
    n1 = periodic_noise(H, W, 602, beta=2.0)
    n2 = periodic_noise(H, W, 603, beta=1.2, kmin=8)
    base_lo = np.array([0.855, 0.805, 0.725], np.float32)
    base_hi = np.array([0.945, 0.910, 0.845], np.float32)
    t = np.clip(0.52 + 0.22 * n0 + 0.10 * n1, 0, 1)
    canvas = base_lo[None, None, :] + (base_hi - base_lo)[None, None, :] * t[..., None]
    height = np.zeros((H, W), np.float32)
    canvas = canvas.astype(np.float32)

    def SN(seed, beta=2.0, aniso=(1, 1), kmin=1):
        return periodic_noise(H, W, seed, beta=beta, aniso=aniso, kmin=kmin)

    w_big = SN(611, beta=2.1)
    w_big2 = SN(612, beta=1.8)

    # --- 1. muted olive arch / mass, upper right-center ----------------
    m_olive = ellipse_mask_art(X, Y, 0.675, 0.505, 0.305, 0.385, angle=0.10,
                               feather=0.035, warp=0.09, warp_noise=w_big, warp_noise2=w_big2)
    # cut bottom with irregular edge so it reads as an arch made of strokes
    cut = smoothstep(0.86, 0.80, Y + 0.05 * w_big2)
    m_olive *= cut
    st_v = streak_noise(H, W, 613, along="y", along_scale=3.0, across_scale=32)
    canvas, height = art_layer(canvas, height, m_olive, (0.49, 0.505, 0.37), 0.95, st_v, 0.13, 0.7, dry=0.24)
    # second olive pass, deeper edge on the right
    m_olive2 = ellipse_mask_art(X, Y, 0.74, 0.55, 0.24, 0.33, angle=0.10, feather=0.05, warp=0.12, warp_noise=w_big2)
    m_olive2 *= cut
    canvas, height = art_layer(canvas, height, m_olive2, (0.34, 0.365, 0.255), 0.78, st_v, 0.12, 0.5, dry=0.38)

    # --- 2. large terracotta lobe, lower left-center --------------------
    st_d = streak_noise(H, W, 621, along="y", along_scale=2.8, across_scale=28)
    m_rust = ellipse_mask_art(X, Y, 0.375, 0.665, 0.335, 0.31, angle=-0.20,
                              feather=0.034, warp=0.075, warp_noise=w_big, warp_noise2=w_big2)
    # rough lower cut, leaving some cream at the bottom
    m_rust *= smoothstep(0.955, 0.905, Y + 0.035 * w_big2)
    canvas, height = art_layer(canvas, height, m_rust, (0.695, 0.375, 0.25), 0.97, st_d, 0.15, 0.8, dry=0.22)
    # sunlit vermilion core
    m_rust2 = ellipse_mask_art(X, Y, 0.31, 0.62, 0.23, 0.20, angle=-0.25, feather=0.07,
                               warp=0.11, warp_noise=w_big2)
    m_rust2 *= m_rust
    canvas, height = art_layer(canvas, height, m_rust2, (0.80, 0.46, 0.29), 0.62, st_d, 0.15, 0.55, dry=0.35)
    # deep umber shadow at lower left of the lobe
    m_shadow = ellipse_mask_art(X, Y, 0.285, 0.855, 0.19, 0.105, angle=-0.35, feather=0.08,
                                warp=0.08, warp_noise=w_big)
    m_shadow *= m_rust
    canvas, height = art_layer(canvas, height, m_shadow, (0.42, 0.215, 0.145), 0.72, st_d, 0.10, 0.45, dry=0.4)

    # --- 3. warm ochre sun / disc between the masses --------------------
    st_s = streak_noise(H, W, 631, along="x", along_scale=2.5, across_scale=38)
    m_sun = ellipse_mask_art(X, Y, 0.775, 0.285, 0.105, 0.085, angle=0.15, feather=0.026,
                             warp=0.06, warp_noise=w_big2)
    canvas, height = art_layer(canvas, height, m_sun, (0.84, 0.63, 0.345), 0.96, st_s, 0.20, 1.0, dry=0.25)
    m_sun_in = ellipse_mask_art(X, Y, 0.772, 0.282, 0.075, 0.058, feather=0.045, warp=0.08, warp_noise=w_big)
    canvas, height = art_layer(canvas, height, m_sun_in, (0.93, 0.78, 0.48), 0.72, st_s, 0.16, 0.7, dry=0.35)

    # --- 4. pale impasto 'light shaft' sweeping through center-right ----
    st_shaft = streak_noise(H, W, 641, along="y", along_scale=3.0, across_scale=46)
    # tapered irregular vertical stroke
    shaft = rect_mask_art(X, Y, 0.585 + 0.035 * (Y - 0.5), 0.50, 0.060, 0.43, angle=0.075,
                          feather=0.035, warp=0.13, warp_noise=w_big, rounding=0.02)
    shaft *= smoothstep(0.08, 0.22, Y) * smoothstep(1.0, 0.86, Y)
    canvas, height = art_layer(canvas, height, shaft, (0.905, 0.86, 0.78), 0.72, st_shaft, 0.14, 1.15, dry=0.42)

    # --- 5. charred umber vertical band near right edge -----------------
    st_c = streak_noise(H, W, 651, along="y", along_scale=2.6, across_scale=35)
    band = rect_mask_art(X, Y, 0.865, 0.535, 0.047, 0.33, angle=0.035,
                         feather=0.015, warp=0.10, warp_noise=w_big, rounding=0.012)
    band *= smoothstep(0.13, 0.25, Y + 0.05 * w_big) * smoothstep(0.92, 0.82, Y + 0.03 * w_big2)
    canvas, height = art_layer(canvas, height, band, (0.205, 0.185, 0.155), 0.93, st_c, 0.15, 0.65, dry=0.28)
    # a shorter companion umber mark lower right
    band2 = rect_mask_art(X, Y, 0.795, 0.82, 0.060, 0.13, angle=-0.06, feather=0.025,
                          warp=0.12, warp_noise=w_big2, rounding=0.025)
    canvas, height = art_layer(canvas, height, band2, (0.265, 0.235, 0.195), 0.82, st_c, 0.12, 0.5, dry=0.42)

    # --- 6. cream & chalk calligraphic strokes --------------------------
    # sweeping chalk arc over the terracotta mass
    arc_pts = [(0.175 + 0.40 * tt, 0.735 + 0.105 * math.sin(tt * math.pi * 1.05) - 0.08 * tt)
               for tt in np.linspace(0, 1, 36)]
    arc = polyline_mask(W, H, arc_pts, width=8.5, blur=1.4)
    # break the stroke with dry brush
    arc *= 1.0 - 0.45 * smoothstep(-0.2, 0.9, streak_noise(H, W, 661, "x", 2.0, 34))
    canvas, height = art_layer(canvas, height, arc, (0.935, 0.875, 0.775), 0.82, st_s, 0.12, 1.1, dry=0.15)
    # cream vertical scrape on olive
    scrape = polyline_mask(W, H, [(0.70 + 0.025 * math.sin(tt * 4.0), 0.185 + 0.42 * tt)
                                 for tt in np.linspace(0, 1, 28)], width=7.0, blur=1.2)
    scrape *= 0.65 + 0.35 * streak_noise(H, W, 662, "y", 2.0, 36)
    canvas, height = art_layer(canvas, height, scrape, (0.955, 0.92, 0.84), 0.74, st_v, 0.10, 1.25, dry=0.25)

    # --- 7. fine sgraffito lines and dark ink gestures -------------------
    # incised lines through rust lobe
    for i, (xoff, yoff, ln) in enumerate([(0.16, 0.53, 0.17), (0.19, 0.575, 0.15), (0.155, 0.80, 0.10)]):
        pts = [(xoff + ln * tt, yoff + 0.040 * math.sin(tt * math.pi) + 0.025 * tt) for tt in np.linspace(0, 1, 20)]
        line = polyline_mask(W, H, pts, width=2.3, blur=0.7)
        line *= 0.55 + 0.45 * smoothstep(-0.3, 0.6, streak_noise(H, W, 671 + i, "x", 2.5, 30))
        canvas, height = art_layer(canvas, height, line, (0.28, 0.155, 0.105), 0.70, st_s, 0.05, -0.2, dry=0.25)
    # thin charcoal gesture sweeping lower right
    pts = [(0.54 + 0.34 * tt, 0.86 - 0.065 * math.sin(tt * math.pi * 0.9) - 0.02 * tt) for tt in np.linspace(0, 1, 28)]
    line = polyline_mask(W, H, pts, width=3.2, blur=0.8)
    line *= 0.5 + 0.5 * smoothstep(-0.2, 0.7, streak_noise(H, W, 678, "x", 2.2, 28))
    canvas, height = art_layer(canvas, height, line, (0.16, 0.15, 0.13), 0.80, st_s, 0.06, 0.15, dry=0.35)
    # small ochre/cream flecks
    r = np.random.default_rng(679)
    flecks = np.zeros((H, W), np.float32)
    for _ in range(50):
        cx = r.uniform(0.12, 0.9)
        cy = r.uniform(0.12, 0.9)
        rr = r.uniform(0.0020, 0.0075)
        flecks = np.maximum(flecks, ellipse_mask_art(X, Y, cx, cy, rr * W / H, rr, feather=rr * 0.7))
    canvas, height = art_layer(canvas, height, flecks, (0.92, 0.84, 0.66), 0.55, st_s, 0.1, 0.4, dry=0.4)

    finish_painting(canvas, height, 690, "art_main_diffuse.jpg",
                    "Original abstract painting 'Solstice' (terracotta / olive / ochre / umber on chalk ground); procedural brushwork, sgraffito and impasto generated in prepare_textures.py")


def build_art_entry():
    print("Painting original entry artwork 'Quiet Arch' ...")
    W, H = 800, 1000
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    X = xx / W
    Y = yy / H
    n0 = periodic_noise(H, W, 701, beta=2.4)
    n1 = periodic_noise(H, W, 702, beta=1.8)
    base = np.array([0.905, 0.875, 0.815], np.float32)[None, None, :] * (1 + 0.035 * n0[..., None])
    canvas = base.astype(np.float32)
    height = np.zeros((H, W), np.float32)

    # olive arch
    arch_o = ellipse_mask_art(X, Y, 0.52, 0.49, 0.29, 0.36, feather=0.02, warp=0.045, warp_noise=n0)
    arch_o *= smoothstep(0.795, 0.78, Y + 0.018 * n1)
    st = streak_noise(H, W, 711, "y", 2.5, 36)
    canvas, height = art_layer(canvas, height, arch_o, (0.39, 0.42, 0.31), 0.94, st, 0.14, 0.6, dry=0.22)

    # inner cream arch
    arch_i = ellipse_mask_art(X, Y, 0.52, 0.50, 0.205, 0.27, feather=0.025, warp=0.05, warp_noise=n1)
    arch_i *= smoothstep(0.775, 0.76, Y + 0.015 * n0)
    canvas, height = art_layer(canvas, height, arch_i, (0.88, 0.825, 0.73), 0.92, st, 0.10, 0.45, dry=0.28)

    # terracotta sun disc
    sun = ellipse_mask_art(X, Y, 0.66, 0.40, 0.115, 0.092, feather=0.018, warp=0.035, warp_noise=n0)
    canvas, height = art_layer(canvas, height, sun, (0.78, 0.43, 0.285), 0.95, st, 0.15, 0.85, dry=0.2)
    sun2 = ellipse_mask_art(X, Y, 0.665, 0.395, 0.072, 0.056, feather=0.035, warp=0.05, warp_noise=n1)
    canvas, height = art_layer(canvas, height, sun2, (0.90, 0.62, 0.38), 0.7, st, 0.14, 0.6, dry=0.35)

    # dark horizon line / hand-drawn arc
    pts = [(0.19 + 0.64 * tt, 0.745 + 0.028 * math.sin(tt * math.pi)) for tt in np.linspace(0, 1, 40)]
    ln = polyline_mask(W, H, pts, width=4.5, blur=1.0)
    ln *= 0.62 + 0.38 * streak_noise(H, W, 721, "x", 2.5, 34)
    canvas, height = art_layer(canvas, height, ln, (0.22, 0.20, 0.165), 0.88, st, 0.06, 0.3, dry=0.25)

    # small cream hatch marks on lower left
    for k in range(3):
        p = [(0.215 + 0.035 * k + 0.14 * tt, 0.845 + 0.012 * k + 0.008 * math.sin(tt * 6)) for tt in np.linspace(0, 1, 12)]
        hh = polyline_mask(W, H, p, width=3.0, blur=0.8)
        canvas, height = art_layer(canvas, height, hh, (0.955, 0.92, 0.84), 0.75, st, 0.08, 0.7, dry=0.3)

    finish_painting(canvas, height, 790, "art_entry_diffuse.jpg",
                    "Original entry artwork 'Quiet Arch' (olive arch, terracotta sun, ink horizon); procedural paint generated in prepare_textures.py")


def build_tv_art():
    print("Painting original TV preview artwork 'Afterglow' ...")
    W, H = 1600, 900
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    X = xx / W
    Y = yy / H
    n0 = periodic_noise(H, W, 801, beta=2.4)
    n1 = periodic_noise(H, W, 802, beta=1.8)
    n2 = periodic_noise(H, W, 803, beta=1.2, kmin=8)

    # sky gradient: indigo top -> dusty rose -> amber horizon
    stops = [(0.0, (0.075, 0.085, 0.155)), (0.28, (0.16, 0.145, 0.23)), (0.47, (0.42, 0.255, 0.265)),
             (0.60, (0.80, 0.47, 0.31)), (0.67, (0.94, 0.68, 0.40)), (0.70, (0.98, 0.78, 0.52))]
    sky = np.zeros((H, W, 3), np.float32)
    # warp horizon slightly
    Yw = Y + 0.012 * np.sin(2 * math.pi * (X * 1.3 + 0.1)) + 0.006 * n0
    for i in range(len(stops) - 1):
        y0, c0 = stops[i]
        y1, c1 = stops[i + 1]
        t = np.clip((Yw - y0) / (y1 - y0), 0, 1)
        t = t * t * (3 - 2 * t)
        m = (Yw >= y0) & (Yw <= y1)
        col = np.array(c0)[None, None, :] * (1 - t[..., None]) + np.array(c1)[None, None, :] * t[..., None]
        sky[m] = col[m]
    sky[Yw > 0.70] = np.array(stops[-1][1])
    # sun glow near horizon
    sx, sy = 0.635, 0.655
    dist = np.sqrt((X - sx) ** 2 + ((Y - sy) * H / W * 1.1) ** 2)
    glow = np.exp(-(dist / 0.11) ** 2) * 0.9 + np.exp(-(dist / 0.035) ** 2) * 0.9
    sky += glow[..., None] * np.array([1.0, 0.72, 0.42], np.float32) * 0.8
    # cloud bands
    cloud = smoothstep(0.2, 1.3, 0.55 * n0 + 0.45 * n1)
    cloud *= smoothstep(0.10, 0.34, Y) * smoothstep(0.68, 0.45, Y)
    sky = sky * (1 - 0.32 * cloud[..., None]) + np.array([0.83, 0.57, 0.48])[None, None, :] * 0.32 * cloud[..., None]

    canvas = np.clip(sky, 0, 1)

    # layered mountain ridges, atmospheric perspective
    r = np.random.default_rng(811)
    ridges = [
        # base_y, amp, color, alpha, freq
        (0.665, 0.030, (0.46, 0.32, 0.33), 0.88, 1.7),
        (0.695, 0.045, (0.31, 0.235, 0.265), 0.94, 2.1),
        (0.735, 0.040, (0.19, 0.165, 0.175), 0.97, 2.6),
        (0.790, 0.052, (0.105, 0.10, 0.095), 1.0, 3.0),
        (0.855, 0.038, (0.055, 0.057, 0.050), 1.0, 3.6),
    ]
    for i, (base_y, amp, col, al, freq) in enumerate(ridges):
        ridge = base_y + amp * np.sin(2 * math.pi * (X * freq + 0.13 * i + 0.07)) + 0.45 * amp * np.sin(2 * math.pi * (X * freq * 2.3 + 0.21 + 0.1 * i)) + 0.22 * amp * n1 * 0.4
        mask = smoothstep(-0.0025, 0.0025, Y - ridge)
        # fog at base of far ridges
        fog = smoothstep(0.0, 0.09, Y - ridge) if i < 2 else np.zeros_like(Y)
        c = np.array(col, np.float32)
        layer_col = c[None, None, :] * (1 - 0.3 * fog[..., None]) + np.array([0.74, 0.54, 0.44])[None, None, :] * 0.3 * fog[..., None]
        canvas = canvas * (1 - mask[..., None] * al) + layer_col * mask[..., None] * al

    # water / valley reflection with horizontal light bands
    water_y = 0.84
    wmask = smoothstep(water_y - 0.004, water_y + 0.004, Y)
    water = np.zeros((H, W, 3), np.float32)
    # reflection of sun along center
    refl = np.exp(-((X - sx) / 0.09) ** 2) * smoothstep(0.84, 0.88, Y)
    ripple = 0.55 + 0.45 * np.sin(2 * math.pi * (Y * 110 + 0.2 * n1))
    water[:] = np.array([0.07, 0.07, 0.075])
    water += (refl * (0.4 + 0.6 * ripple))[..., None] * np.array([0.95, 0.56, 0.30]) * 0.55
    # horizontal dark ripples
    streak = streak_noise(H, W, 821, "x", 3.0, 90)
    water *= (0.72 + 0.45 * smoothstep(-0.7, 0.7, streak))[..., None]
    canvas = canvas * (1 - wmask[..., None]) + water * wmask[..., None]

    # atmospheric grain + soft vignette
    canvas *= (1.0 + 0.025 * n2[..., None])
    vig = 1.0 - 0.25 * (((X - 0.5) * 1.25) ** 2 + ((Y - 0.5) * 1.0) ** 2)
    canvas = np.clip(canvas * vig[..., None], 0, 1)
    # subtle warm filmic tone
    canvas = np.clip(canvas, 0, 1) ** np.array([0.96, 0.97, 1.0], np.float32)
    im = array_to_pil(canvas)
    out = PREV / "room-tv-art.jpg"
    im.save(out, quality=91, subsampling=1, optimize=True)
    manifest["generated"]["room-tv-art.jpg"] = {
        "file": str(out.relative_to(ROOT)).replace("\\", "/"), "size": [W, H],
        "bytes": out.stat().st_size, "note": "Original preview-only TV artwork 'Afterglow' (not embedded in GLB; GLB TV screen ships off)"}
    print(f"  wrote docs/previews/room-tv-art.jpg {W}x{H}")


# ============================================================================
# 5. Original leaf, ceramic, bark, book covers
# ============================================================================
def build_leaf_texture():
    print("Building original fiddle-leaf fig texture ...")
    W, H = 512, 1024
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u = xx / (W - 1)
    v = yy / (H - 1)  # 0 top -> 1 base
    # leaf base: deep green with lighter yellow-green midrib zone and darker margins
    n0 = periodic_noise(H, W, 901, beta=2.0)
    n1 = periodic_noise(H, W, 902, beta=1.2, kmin=8)
    edge = np.abs(u - 0.5) * 2.0
    base_dark = np.array([0.060, 0.115, 0.060], np.float32)
    base_mid = np.array([0.125, 0.215, 0.095], np.float32)
    base_light = np.array([0.255, 0.335, 0.135], np.float32)
    # midrib lighter zone
    mid = np.exp(-((u - 0.5) / 0.14) ** 2) * (0.55 + 0.45 * np.sin(math.pi * np.clip(v, 0, 1)) ** 0.6)
    col = base_dark[None, None, :] + (base_mid - base_dark)[None, None, :] * (0.55 + 0.25 * n0)[..., None]
    col = col * (1 - 0.5 * mid[..., None]) + base_light[None, None, :] * 0.5 * mid[..., None]
    # edge darkening and slight yellowing near margin
    col *= (1 - 0.30 * smoothstep(0.72, 1.0, edge))[..., None]
    col += np.array([0.05, 0.055, 0.015])[None, None, :] * smoothstep(0.55, 1.0, edge)[..., None] * smoothstep(0.35, 0.9, v)[..., None] * 0.55
    # mottled chlorophyll variation
    col *= (1.0 + 0.10 * n0[..., None] + 0.05 * n1[..., None])

    # veins
    vein_mask = np.zeros((H, W), np.float32)
    # midrib: gently sinuous vertical line
    mid_x = 0.5 + 0.018 * np.sin(v * math.pi * 1.2 + 0.4) + 0.006 * n0[0]
    midrib = np.exp(-((u - mid_x) / (0.010 + 0.010 * smoothstep(0.0, 0.5, v))) ** 2)
    vein_mask = np.maximum(vein_mask, midrib * 0.95)
    # lateral veins: 9 pairs sweeping upward/outward
    for i in range(9):
        t0 = 0.10 + 0.085 * i
        # right side: from midrib outward, rising toward tip? curve y = t0 - 0.09*sin(pi*s)
        s = np.clip((u - 0.5) / 0.48, 0, 1)
        curve_y = t0 - 0.10 * np.sin(math.pi * s * 0.85) + 0.06 * s * s
        wd = 0.0035 + 0.0045 * (1 - s)
        lat = np.exp(-((v - curve_y) / wd) ** 2) * smoothstep(0.0, 0.06, s) * smoothstep(0.98, 0.82, s)
        vein_mask = np.maximum(vein_mask, lat * 0.62 * (1.0 + 0.2 * np.sin(i * 2.1)))
        # mirror left
        sL = np.clip((0.5 - u) / 0.48, 0, 1)
        curve_yL = t0 - 0.10 * np.sin(math.pi * sL * 0.85) + 0.06 * sL * sL
        latL = np.exp(-((v - curve_yL) / wd) ** 2) * smoothstep(0.0, 0.06, sL) * smoothstep(0.98, 0.82, sL)
        vein_mask = np.maximum(vein_mask, latL * 0.56)
    vein_col = np.array([0.51, 0.56, 0.32], np.float32)
    col = col * (1 - 0.62 * vein_mask[..., None]) + vein_col[None, None, :] * 0.62 * vein_mask[..., None]
    # glossy sheen variation + fine grain
    col *= (1.0 + 0.035 * streak_noise(H, W, 910, "y", 2.0, 50)[..., None])
    col = np.clip(col, 0, 1)
    save_jpg(col, "leaf_diffuse.jpg", 90, 1,
             "Original fiddle-leaf fig texture: deep green blade, yellow-green midrib, paired veins, mottling; generated in prepare_textures.py")


def build_ceramics():
    print("Building original stoneware / ceramic textures ...")
    for name, base, speck, glaze, seed in (
        ("ceramic_cream_diffuse.jpg", (0.84, 0.80, 0.73), (0.32, 0.26, 0.20), 0.0, 1001),
        ("ceramic_rust_diffuse.jpg", (0.58, 0.32, 0.215), (0.20, 0.12, 0.08), 0.5, 1002),
        ("ceramic_olive_diffuse.jpg", (0.34, 0.35, 0.25), (0.12, 0.12, 0.09), 0.3, 1003),
    ):
        S = 1024
        n0 = periodic_noise(S, S, seed, beta=2.2)
        n1 = periodic_noise(S, S, seed + 1, beta=1.4, kmin=6)
        n2 = periodic_noise(S, S, seed + 2, beta=0.8, kmin=30)
        col = np.array(base, np.float32)[None, None, :] * (1.0 + 0.06 * n0[..., None] + 0.035 * n1[..., None])
        # glaze pooling / vertical drips for glazed versions
        yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
        if glaze > 0:
            drip = periodic_noise(S, S, seed + 3, beta=1.8, aniso=(2.4, 0.55), kmin=2)
            col *= (1.0 + glaze * 0.11 * drip[..., None])
            col += glaze * np.array([0.04, 0.025, 0.01])[None, None, :] * smoothstep(0.0, 1.2, n0)[..., None]
        # iron speckles
        r = np.random.default_rng(seed + 5)
        spk = Image.new("L", (S, S), 0)
        d = ImageDraw.Draw(spk)
        for _ in range(850 if glaze == 0 else 480):
            cx = r.uniform(0, S)
            cy = r.uniform(0, S)
            rad = r.uniform(0.5, 2.6)
            d.ellipse([cx - rad, cy - rad * r.uniform(0.6, 1.2), cx + rad, cy + rad * r.uniform(0.6, 1.2)],
                      fill=int(r.uniform(70, 220)))
        spk = spk.filter(ImageFilter.GaussianBlur(0.6))
        spk_a = np.asarray(spk, dtype=np.float32) / 255.0
        spk_a *= smoothstep(-1.0, 0.8, n1) * 0.8
        col = col * (1 - 0.72 * spk_a[..., None]) + np.array(speck, np.float32)[None, None, :] * 0.72 * spk_a[..., None]
        col *= (1.0 + 0.02 * n2[..., None])
        save_jpg(np.clip(col, 0, 1), name, 89, 1,
                 "Original procedural stoneware/glaze texture with iron speckles; generated in prepare_textures.py")


def build_bark():
    print("Building bark map from CC0 walnut grain ...")
    src = load_rgb(SRC / "walnut_veneer" / "walnut_veneer_diffuse_2k.jpg", 512)
    arr = recolor(src, (0.255, 0.19, 0.13), chroma=0.65, contrast=1.7, detail=1.05)
    # vertical grain emphasis
    s = streak_noise(512, 512, 1102, "y", 1.8, 30)
    arr *= (1.0 + 0.22 * s[..., None])
    save_jpg(np.clip(arr, 0, 1), "bark_diffuse.jpg", 88, 1,
             "Poly Haven walnut_veneer (CC0) - darkened and grain-emphasised as fiddle-leaf fig bark")
    save_jpg(normal_resize(load_rgb(SRC / "walnut_veneer" / "walnut_veneer_nor_gl_2k.jpg", 512), 512, 1.4),
             "bark_normal.jpg", 90, 0, "Poly Haven walnut_veneer nor_gl (CC0) - 512px, strengthened for bark")
    save_jpg(np.full((256, 256), 0.82, np.float32), "bark_rough.jpg", 85, 0, "Neutral 0.82 roughness for bark")


def draw_text_centered(draw, box, text, font, fill, spacing=0, anchor="mm"):
    """Draw text centered in box (x0,y0,x1,y1); supports simple multi-line."""
    x0, y0, x1, y1 = box
    if "\n" in text:
        lines = text.split("\n")
        heights = []
        for ln in lines:
            bbox = draw.textbbox((0, 0), ln, font=font, spacing=spacing)
            heights.append(bbox[3] - bbox[1])
        total = sum(heights) + spacing * (len(lines) - 1)
        y = (y0 + y1) / 2 - total / 2
        for ln, hh in zip(lines, heights):
            bbox = draw.textbbox((0, 0), ln, font=font)
            ww = bbox[2] - bbox[0]
            draw.text(((x0 + x1) / 2 - ww / 2 - bbox[0], y - bbox[1]), ln, font=font, fill=fill)
            y += hh + spacing
    else:
        bbox = draw.textbbox((0, 0), text, font=font, spacing=spacing)
        ww, hh = bbox[2] - bbox[0], bbox[3] - bbox[1]
        draw.text(((x0 + x1) / 2 - ww / 2 - bbox[0], (y0 + y1) / 2 - hh / 2 - bbox[1]), text, font=font, fill=fill)


def draw_text_tracked(draw, xy, text, font, fill, tracking=0, anchor="la"):
    """Draw tracked (letter-spaced) text; anchor l/m/r horizontal, a/m/b vertical."""
    widths = [draw.textlength(ch, font=font) for ch in text]
    total = sum(widths) + tracking * (len(text) - 1)
    x, y = xy
    if anchor[0] == "m":
        x -= total / 2
    elif anchor[0] == "r":
        x -= total
    bbox = draw.textbbox((0, 0), "Ag", font=font)
    h = bbox[3] - bbox[1]
    if anchor[1] == "m":
        y -= h / 2 + bbox[1]
    elif anchor[1] == "b":
        y -= h + bbox[1]
    for ch, w in zip(text, widths):
        draw.text((x, y), ch, font=font, fill=fill)
        x += w + tracking


def build_book_covers():
    print("Designing original book covers ...")
    W, H = 720, 960

    def grain(im, seed):
        arr = np.asarray(im, dtype=np.float32) / 255.0
        hh, ww = arr.shape[:2]
        n = periodic_noise(hh, ww, seed, beta=1.3, kmin=10)
        n2 = periodic_noise(hh, ww, seed + 1, beta=0.7, kmin=45)
        arr *= (1.0 + 0.045 * n[..., None] + 0.03 * n2[..., None])
        return Image.fromarray(np.clip(arr * 255, 0, 255).astype(np.uint8))

    # --- MATERIA: ivory / olive / terracotta ---
    im = Image.new("RGB", (W, H), (235, 227, 212))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W, 64], fill=(104, 103, 78))
    # big olive block and terracotta half-disc
    d.rectangle([80, 340, 400, 650], fill=(117, 116, 88))
    d.pieslice([310, 455, 665, 810], start=180, end=360, fill=(177, 94, 63))
    d.rectangle([80, 646, 640, 658], fill=(47, 45, 40))
    f_title = ImageFont.truetype(str(F_SERIF), 104)
    f_sub = ImageFont.truetype(str(F_SERIF_I), 35)
    f_small = ImageFont.truetype(str(F_SANS), 24)
    draw_text_tracked(d, (80, 118), "MATERIA", f_title, (38, 36, 32), 10, "la")
    draw_text_tracked(d, (84, 268), "OBJECTS FOR SLOW LIVING", f_small, (78, 74, 65), 5, "la")
    draw_text_centered(d, (80, 770, 640, 835), "Collected interiors & quiet forms", f_sub, (58, 55, 49))
    draw_text_tracked(d, (80, 898), "VOL. 03   /   STUDIO EDITIONS", f_small, (88, 83, 73), 4, "la")
    grain(im, 1201).save(OUT / "book_materia.jpg", quality=91, subsampling=1, optimize=True)
    manifest["generated"]["book_materia.jpg"] = {"file": "public/assets/room/textures/book_materia.jpg", "size": [W, H], "note": "Original book cover design 'MATERIA'"}

    # --- QUIET FORM: charcoal / cream / terracotta ---
    im = Image.new("RGB", (W, H), (45, 43, 39))
    d = ImageDraw.Draw(im)
    # thin terracotta rule + abstract stacked blocks
    d.rectangle([80, 150, 640, 156], fill=(181, 99, 68))
    d.rectangle([80, 490, 270, 760], fill=(188, 105, 72))
    d.rectangle([300, 555, 640, 760], fill=(224, 214, 196))
    d.ellipse([430, 320, 620, 510], fill=(122, 121, 94))
    f_t = ImageFont.truetype(str(F_SERIF), 88)
    f_sub2 = ImageFont.truetype(str(F_SERIF_I), 36)
    draw_text_tracked(d, (80, 190), "QUIET", f_t, (234, 226, 212), 12, "la")
    draw_text_tracked(d, (80, 296), "FORM", f_t, (234, 226, 212), 12, "la")
    draw_text_tracked(d, (84, 432), "WARM MODERNISM AT HOME", f_small, (190, 181, 165), 5, "la")
    draw_text_centered(d, (80, 800, 640, 870), "Essays on rooms that breathe", f_sub2, (224, 214, 197))
    draw_text_tracked(d, (80, 890), "NO. 07   /   HOUSE SERIES", f_small, (172, 163, 147), 4, "la")
    grain(im, 1202).save(OUT / "book_quietform.jpg", quality=91, subsampling=1, optimize=True)
    manifest["generated"]["book_quietform.jpg"] = {"file": "public/assets/room/textures/book_quietform.jpg", "size": [W, H], "note": "Original book cover design 'QUIET FORM'"}

    # --- TERRA: rust / cream ---
    im = Image.new("RGB", (W, H), (166, 86, 59))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W, 46], fill=(226, 214, 194))
    d.rectangle([0, H - 46, W, H], fill=(226, 214, 194))
    # horizon / sun motif
    d.ellipse([235, 365, 505, 635], fill=(231, 194, 145))
    for i in range(8):
        yy = 700 + i * 13
        d.rectangle([120 + i * 20, yy, W - 120 - i * 20, yy + 5], fill=(226, 214, 194))
    f_t3 = ImageFont.truetype(str(F_SERIF), 142)
    f_sub3 = ImageFont.truetype(str(F_SERIF_I), 38)
    draw_text_tracked(d, (W / 2, 128), "TERRA", f_t3, (241, 232, 216), 16, "ma")
    draw_text_tracked(d, (W / 2, 300), "EARTH  ·  FIRE  ·  HOME", f_small, (237, 211, 181), 7, "ma")
    draw_text_centered(d, (90, 800, 630, 875), "A slower way to dwell", f_sub3, (244, 234, 217))
    draw_text_tracked(d, (W / 2, 908), "EDITION 04", f_small, (237, 211, 181), 6, "ma")
    grain(im, 1203).save(OUT / "book_terra.jpg", quality=91, subsampling=1, optimize=True)
    manifest["generated"]["book_terra.jpg"] = {"file": "public/assets/room/textures/book_terra.jpg", "size": [W, H], "note": "Original book cover design 'TERRA'"}


def build_ac_display():
    """Original cool-white LED display artwork for the wall AC ('24°C  AUTO')."""
    print("Designing original AC LED display ...")
    W, H = 512, 128
    im = Image.new("RGB", (W, H), (4, 5, 7))
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype(str(F_SANS), 78)
    f2 = ImageFont.truetype(str(F_SANS_L), 30)
    d.text((44, 10), "24", font=f, fill=(185, 235, 245))
    d.text((150, 30), "°C", font=f2, fill=(185, 235, 245))
    d.arc([230, 35, 300, 105], 200, 340, fill=(130, 215, 225), width=7)
    d.arc([250, 45, 320, 115], 200, 340, fill=(130, 215, 225), width=7)
    d.ellipse([392, 43, 418, 69], fill=(180, 230, 240))
    d.text((428, 42), "AUTO", font=f2, fill=(140, 175, 185))
    d.rectangle([0, 0, W - 1, 4], fill=(20, 24, 28))
    im.save(OUT / "ac_display.jpg", quality=92, subsampling=0, optimize=True, progressive=True)
    manifest["generated"]["ac_display.jpg"] = {
        "file": "public/assets/room/textures/ac_display.jpg", "size": [W, H], "bytes": (OUT / "ac_display.jpg").stat().st_size,
        "note": "Original AC LED display design (24°C / AUTO, cool-white on black); generated in prepare_textures.py"}


def main():
    t0 = time.time()
    build_pbr_maps()
    build_ac_display()
    build_rug()
    build_kilim()
    build_travertine()
    build_art_main()
    build_art_entry()
    build_tv_art()
    build_leaf_texture()
    build_ceramics()
    build_bark()
    build_book_covers()
    with (HERE / "texture_manifest.json").open("w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
    print(f"Done in {time.time() - t0:.1f}s. Manifest: tools/blender/room/texture_manifest.json")


if __name__ == "__main__":
    main()
