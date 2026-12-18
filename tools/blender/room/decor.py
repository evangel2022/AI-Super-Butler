"""Decor: rug, cushions, throw, books, ceramics, tray, dried branches, fiddle-leaf fig, tabletop styling."""
from __future__ import annotations

import math
import random

import bpy
from mathutils import Matrix, Vector

from roomlib import (beveled_box, create_mesh_obj, create_uv_sphere, uv_box, uv_fit_rect, join_objects,
                     lathe, make_tubes, catmull_rom, add_solidify, _finish_mesh, smoothstep)


def _rng(seed):
    return random.Random(seed)


# ============================================================================
# Rug + fringe
# ============================================================================
def build_rug(M):
    objs = {}
    # centre Three (-0.65, 0.012, -0.15) -> Blender (-0.65, +0.15, 0.012)
    rug = beveled_box("Decor_Rug", (3.90, 3.20, 0.022), (-0.65, 0.15, 0.011), M["rug"],
                      bevel=0.014, seg=3, sharp_angle=math.radians(80))
    uv_fit_rect(rug, "x", "y", -2.60, 1.30, -1.45, 1.75)
    objs["rug"] = rug

    # hand-knotted tassel fringe on the two short ends (x = -2.60 and +1.30)
    rng = random.Random(77)
    splines = []
    for sx, sign in ((-2.60, -1.0), (1.30, 1.0)):
        n = 176
        for i in range(n):
            y = -1.45 + 3.20 * (i + 0.5) / n + rng.uniform(-0.006, 0.006)
            ln = rng.uniform(0.048, 0.068)
            lift = rng.uniform(0.003, 0.010)
            wav = rng.uniform(-0.010, 0.010)
            p0 = (sx + sign * 0.004, y, 0.011)
            p1 = (sx + sign * (ln * 0.45), y + wav * 0.5, lift + 0.004)
            p2 = (sx + sign * ln, y + wav, lift)
            splines.append({"points": [p0, p1, p2], "radii": [0.0032, 0.0027, 0.0012]})
    fringe = make_tubes("Decor_Rug_Fringe", splines, 0.0030, M["fringe"], bevel_res=1, resolution_u=1,
                        sharp_angle=math.radians(80))
    objs["fringe"] = fringe
    return objs


# ============================================================================
# Cushions
# ============================================================================
def _pillow(name, center, w, h, thick, rx, rz, mat, rot_y=0.0, bevel=0.065, crown=0.018):
    obj = beveled_box(name, (w, thick, h), center, mat, bevel=bevel, seg=8, rx=rx, ry=rot_y, rz=rz,
                      cushion=(crown, 0.055), sharp_angle=math.radians(82))
    uv_box(obj, 0.44, (random.Random(hash(name) & 0xFFFF).uniform(0, 0.8), random.Random(len(name) + 3).uniform(0, 0.8)))
    return obj


def build_pillows(M):
    objs = []
    # Clustered at the two arms, leaving the centre seat free for the seated person.
    specs = [
        ("Decor_Pillow_1_Kilim", (-1.70, -0.92, 0.705), 0.48, 0.48, 0.155, 0.23, math.radians(16), M["kilim"]),
        ("Decor_Pillow_2_Olive", (-1.31, -0.94, 0.680), 0.43, 0.43, 0.150, 0.20, math.radians(-12), M["linen_olive"]),
        ("Decor_Pillow_3_Rust", (0.02, -0.94, 0.680), 0.45, 0.45, 0.150, 0.22, math.radians(10), M["linen_rust"]),
        ("Decor_Pillow_4_Cognac", (0.42, -0.92, 0.705), 0.47, 0.47, 0.150, 0.22, math.radians(-18), M["leather"]),
        ("Decor_Pillow_5_Waffle", (0.20, -0.79, 0.645), 0.38, 0.36, 0.135, 0.31, math.radians(-27), M["waffle"]),
    ]
    for name, center, w, h, th, rx, rz, mat in specs:
        objs.append(_pillow(name, center, w, h, th, rx, rz, mat))
    return objs


# ============================================================================
# Draped waffle throw over the backrest (very visible from the default camera)
# ============================================================================
def build_throw(M):
    # control path in YZ from TV-facing side, over the top of the back frame, down the camera side
    ctrl = [(-1.245, 0.846), (-1.32, 0.862), (-1.42, 0.860), (-1.505, 0.838),
            (-1.555, 0.790), (-1.580, 0.705), (-1.598, 0.590), (-1.612, 0.450),
            (-1.618, 0.330), (-1.618, 0.255)]
    path = []
    for i in range(len(ctrl) - 1):
        y0, z0 = ctrl[i]
        y1, z1 = ctrl[i + 1]
        for k in range(12):
            t = k / 12
            t2 = t * t * (3 - 2 * t)
            path.append((y0 + (y1 - y0) * t2, z0 + (z1 - z0) * t2))
    path.append(ctrl[-1])
    nv = len(path) - 1
    nu = 44
    cx = 0.30
    verts, faces, uvs = [], [], []
    for j in range(nu + 1):
        s = -1.0 + 2.0 * j / nu
        for i in range(nv + 1):
            t = i / nv
            y0, z0 = path[i]
            half_w = 0.265 + 0.050 * smoothstep(0.25, 1.0, t)
            # soft vertical folds that grow as the cloth falls; slightly uneven hem
            fold = 0.017 * math.sin(math.tau * (1.55 * s + 0.10 + 0.12 * t)) * (0.25 + 0.75 * t)
            fold += 0.007 * math.sin(math.tau * (3.1 * s + 0.32 * t)) * t
            x = cx + s * half_w + 0.022 * math.sin(math.tau * (0.7 * s + 0.2)) * t
            y = y0 + fold * (0.20 + 0.80 * t)
            z = z0 - 0.020 * (0.5 + 0.5 * math.sin(math.tau * (1.25 * s + 0.17))) * (t ** 2)
            # corner fall: edges hang a touch lower
            z -= 0.012 * (abs(s) ** 3) * t
            verts.append((x, y, z))
            uvs.append(((s * 0.5 + 0.5) * 1.9, t * 3.0))
    for j in range(nu):
        for i in range(nv):
            a = j * (nv + 1) + i
            b = (j + 1) * (nv + 1) + i
            c = (j + 1) * (nv + 1) + i + 1
            d = j * (nv + 1) + i + 1
            faces.append((a, b, c, d))
    obj = create_mesh_obj("Decor_Throw", verts, faces, M["waffle"], uvs=uvs, smooth=True, recalc=False,
                          sharp_angle=math.radians(80))
    add_solidify(obj, thickness=0.008, offset=0.0, apply=True)
    obj.data.materials.clear()
    obj.data.materials.append(M["waffle"])
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


# ============================================================================
# Books
# ============================================================================
def build_book(name, center, w, d, h, rz, cover_mat, cloth_mat, M, pages=True):
    """Book lying flat, cover title reads from the room camera (top of text toward +Y/TV side)."""
    B = Vector(center)
    T = Matrix.Translation(B) @ Matrix.Rotation(rz, 4, "Z")
    parts = []

    def place(o):
        o.data.transform(T)
        o.location = (0, 0, 0)
        return o

    # page block
    pg = beveled_box(name + "_pages", (w - 0.014, d - 0.012, h - 0.012), (0, 0, 0), M["pages"],
                     bevel=0.0025, seg=2, local_space=True, sharp_angle=math.radians(50))
    parts.append(place(pg))
    # cover boards
    for zz in (-h / 2 + 0.0024, h / 2 - 0.0024):
        cb = beveled_box(name + "_cb", (w, d, 0.0048), (0, 0, zz), cloth_mat,
                         bevel=0.0022, seg=2, local_space=True, sharp_angle=math.radians(50))
        parts.append(place(cb))
    # spine
    sp = beveled_box(name + "_spine", (0.007, d, h), (-w / 2 + 0.0035, 0, 0), cloth_mat,
                     bevel=0.0026, seg=2, local_space=True, sharp_angle=math.radians(50))
    parts.append(place(sp))
    # printed cover plane on top (v=0 at camera-side edge, v=1 at +Y/TV side)
    x0, x1 = -w / 2 + 0.006, w / 2 - 0.006
    y0, y1 = -d / 2 + 0.006, d / 2 - 0.006
    z = h / 2 + 0.0006
    # top face normal +Z: +X x +Y = +Z
    lv = [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]
    cover = create_mesh_obj(name + "_cover", lv, [(0, 1, 2, 3)], cover_mat,
                            uvs=[(0, 0), (1, 0), (1, 1), (0, 1)], smooth=True, recalc=False)
    place(cover)
    parts.append(cover)
    obj = join_objects(name, parts)
    return obj


def build_books(M):
    rng = random.Random(12)
    books = []
    # coffee table stack
    books.append(build_book("Decor_Book_Coffee_1", (-0.27, 0.70, 0.35 + 0.018), 0.27, 0.36, 0.036,
                            math.radians(8), M["book_quietform"], M["cloth_charcoal"], M))
    books.append(build_book("Decor_Book_Coffee_2", (-0.288, 0.718, 0.35 + 0.036 + 0.015), 0.235, 0.315, 0.030,
                            math.radians(-9), M["book_terra"], M["cloth_rust"], M))
    # console stack
    books.append(build_book("Decor_Book_Console_1", (-1.82, 3.05, 0.612 + 0.017), 0.27, 0.36, 0.034,
                            math.radians(14), M["book_materia"], M["cloth_olive"], M))
    books.append(build_book("Decor_Book_Console_2", (-1.80, 3.07, 0.612 + 0.034 + 0.015), 0.240, 0.320, 0.030,
                            math.radians(-6), M["book_quietform"], M["cloth_charcoal"], M))
    # side table single book
    books.append(build_book("Decor_Book_SideTable", (3.14, 0.83, 0.561 + 0.016), 0.22, 0.295, 0.031,
                            math.radians(24), M["book_terra"], M["cloth_rust"], M))
    return books


# ============================================================================
# Ceramic / travertine vessels and small tabletop objects
# ============================================================================
def _vase(name, mouth, profile, mat, center_xy, base_z, flutes=None, flute_amp=0.03, segments=64,
          u_repeat=2.0, v_repeat=1.4):
    return lathe(name, profile, mat, center=(center_xy[0], center_xy[1], base_z), segments=segments,
                 flutes=flutes, flute_amp=flute_amp, u_repeat=u_repeat, v_repeat=v_repeat,
                 sharp_angle=math.radians(70))


def build_vases_and_tableware(M):
    objs = {}

    # ---- coffee table: cream bud vase on the tray -------------------------
    vase_bud = _vase("Decor_Vase_CoffeeBud", None, [
        (0.036, 0.0), (0.050, 0.012), (0.065, 0.045), (0.070, 0.085),
        (0.058, 0.125), (0.036, 0.160), (0.032, 0.178), (0.041, 0.186),
        (0.039, 0.190), (0.032, 0.185), (0.028, 0.165), (0.030, 0.13)],
        M["ceramic_cream"], (-1.07, 1.04), 0.368, flutes=16, flute_amp=0.035)
    objs["vase_bud"] = vase_bud

    # ---- tray -------------------------------------------------------------
    tray_parts = []
    base = beveled_box("tmp_tray_base", (0.44, 0.28, 0.016), (-0.98, 1.01, 0.358), M["walnut"],
                       bevel=0.018, seg=4, sharp_angle=math.radians(60))
    uv_box(base, 1.2, (0.25, 0.31))
    tray_parts.append(base)
    for sy in (-1, 1):
        tray_parts.append(beveled_box(f"tmp_tray_rim_y{sy}", (0.44, 0.012, 0.020), (-0.98, 1.01 + sy * 0.134, 0.369),
                                      M["walnut"], bevel=0.005, seg=3, sharp_angle=math.radians(60)))
    for sx in (-1, 1):
        tray_parts.append(beveled_box(f"tmp_tray_rim_x{sx}", (0.012, 0.28, 0.020), (-0.98 + sx * 0.214, 1.01, 0.369),
                                      M["walnut"], bevel=0.005, seg=3, sharp_angle=math.radians(60)))
    # slim brass handles at both ends
    for sx in (-1, 1):
        hx = -0.98 + sx * 0.220
        pts = [(hx, 0.955, 0.378), (hx + sx * 0.018, 0.97, 0.388), (hx + sx * 0.018, 1.05, 0.388), (hx, 1.065, 0.378)]
        if sx == 1:
            pts = [(hx, 1.065, 0.378), (hx + 0.018, 1.05, 0.388), (hx + 0.018, 0.97, 0.388), (hx, 0.955, 0.378)]
        tray_parts.append(make_tubes(f"tmp_tray_handle_{sx}", [{"points": catmull_rom(pts, 8)}], 0.0055, M["brass"],
                                     bevel_res=2, resolution_u=1))
    tray = join_objects("Decor_Tray", tray_parts)
    uv_box(tray, 1.2, (0.25, 0.31))
    objs["tray"] = tray

    # ---- two candles on the tray ------------------------------------------
    candle_parts = []
    for ci, (cx, cy, hh, rr) in enumerate(((-0.885, 1.075, 0.075, 0.031), (-0.835, 0.965, 0.052, 0.026))):
        base_z = 0.368
        dish = lathe(f"tmp_cdish_{ci}", [(rr + 0.012, base_z), (rr + 0.024, base_z + 0.004), (rr + 0.025, base_z + 0.010),
                                         (rr + 0.016, base_z + 0.013), (rr + 0.006, base_z + 0.012), (0.0, base_z + 0.011)],
                     M["brass"], center=(cx, cy, 0.0), segments=40, u_repeat=2, v_repeat=1)
        candle_parts.append(dish)
        wax = lathe(f"tmp_cwax_{ci}", [(rr, base_z + 0.012), (rr + 0.0015, base_z + 0.018),
                                       (rr, base_z + 0.012 + hh * 0.55), (rr * 0.97, base_z + 0.012 + hh * 0.94),
                                       (rr * 0.88, base_z + 0.012 + hh), (rr * 0.55, base_z + 0.012 + hh - 0.005),
                                       (rr * 0.28, base_z + 0.012 + hh - 0.007), (0.0, base_z + 0.012 + hh - 0.007)],
                      M["candle"], center=(cx, cy, 0.0), segments=40, u_repeat=2, v_repeat=1.5)
        candle_parts.append(wax)
        wick = make_tubes(f"tmp_cwick_{ci}", [{"points": [(cx, cy, base_z + 0.012 + hh - 0.006), (cx + 0.002, cy + 0.001, base_z + 0.012 + hh + 0.009)]}],
                          0.0016, M["wick"], bevel_res=1, resolution_u=1)
        candle_parts.append(wick)
    objs["candles"] = join_objects("Decor_Candles", candle_parts)

    # ---- shallow bowl with three small objects on the coffee table -------
    bowl_center = (-0.28, 1.03)
    bowl = lathe("Decor_Bowl_Coffee", [
        (0.045, 0.0), (0.065, 0.008), (0.092, 0.034), (0.104, 0.062), (0.108, 0.075),
        (0.102, 0.077), (0.094, 0.062), (0.078, 0.036), (0.050, 0.018), (0.0, 0.016)],
        M["ceramic_cream"], center=(bowl_center[0], bowl_center[1], 0.35), segments=64, flutes=24, flute_amp=0.018,
        u_repeat=2, v_repeat=1.2)
    objs["bowl_coffee"] = bowl
    balls = []
    for i, (dx, dy, dz, rr, mat) in enumerate(((-0.028, 0.015, 0.025, 0.024, M["brass"]),
                                               (0.025, 0.012, 0.025, 0.022, M["travertine"]),
                                               (0.002, -0.028, 0.028, 0.021, M["brass_brushed"]))):
        balls.append(create_uv_sphere(f"tmp_bowl_orb_{i}", (bowl_center[0] + dx, bowl_center[1] + dy, 0.35 + 0.030 + dz),
                                      rr, mat, seg=24, rings=12))
    objs["bowl_orbs"] = join_objects("Decor_Bowl_Orbs", balls)

    # ---- console: tall rust vase (right of TV) ---------------------------
    tall = lathe("Decor_Vase_ConsoleTall", [
        (0.068, 0.0), (0.080, 0.010), (0.105, 0.055), (0.124, 0.14), (0.125, 0.205),
        (0.112, 0.260), (0.084, 0.305), (0.062, 0.335), (0.064, 0.355), (0.073, 0.368),
        (0.071, 0.378), (0.060, 0.374), (0.051, 0.352), (0.048, 0.31)],
        M["ceramic_rust"], center=(0.83, 3.09, 0.612), segments=80, flutes=20, flute_amp=0.028,
        u_repeat=2.0, v_repeat=1.6, sharp_angle=math.radians(70))
    objs["vase_console_tall"] = tall

    # ---- console: small cream vase ---------------------------------------
    small = lathe("Decor_Vase_ConsoleCream", [
        (0.050, 0.0), (0.065, 0.012), (0.082, 0.055), (0.085, 0.10), (0.072, 0.155),
        (0.048, 0.185), (0.046, 0.206), (0.057, 0.218), (0.055, 0.224), (0.044, 0.220),
        (0.037, 0.195), (0.038, 0.17)],
        M["ceramic_cream"], center=(-1.05, 3.085, 0.612), segments=64, flutes=18, flute_amp=0.035,
        u_repeat=2.0, v_repeat=1.4, sharp_angle=math.radians(70))
    objs["vase_console_small"] = small

    # ---- console: shallow bowl -------------------------------------------
    bowl_c = lathe("Decor_Bowl_Console", [
        (0.050, 0.0), (0.068, 0.008), (0.095, 0.032), (0.112, 0.062), (0.118, 0.078),
        (0.112, 0.080), (0.100, 0.063), (0.080, 0.036), (0.050, 0.020), (0.0, 0.018)],
        M["ceramic_olive"], center=(-0.56, 3.08, 0.612), segments=64, flutes=22, flute_amp=0.015,
        u_repeat=2, v_repeat=1.2)
    objs["bowl_console"] = bowl_c

    # ---- console: travertine stacked sphere sculpture --------------------
    sculp_parts = []
    sculp_parts.append(lathe("tmp_sc_base", [(0.072, 0.0), (0.078, 0.004), (0.078, 0.016), (0.068, 0.024), (0.0, 0.024)],
                             M["travertine"], center=(-1.42, 3.06, 0.612), segments=48,
                             uv_mode="box", uv_scale=0.9, u_repeat=2, v_repeat=1.0))
    sculp_parts.append(create_uv_sphere("tmp_sc_orb1", (-1.42, 3.06, 0.612 + 0.024 + 0.055), 0.058, M["travertine"], seg=48, rings=24))
    sculp_parts.append(lathe("tmp_sc_ring", [(0.064, 0.024), (0.067, 0.028), (0.067, 0.036), (0.064, 0.040)],
                             M["brass"], center=(-1.42, 3.06, 0.612), segments=48, cap=False, u_repeat=2, v_repeat=1))
    sc = join_objects("Decor_Sculpture_Stack", sculp_parts)
    uv_box(sc, 0.9, (0.17, 0.29))
    objs["sculpture"] = sc

    # ---- console: amber diffuser bottle + reeds --------------------------
    diff_parts = []
    diff_parts.append(lathe("tmp_diff_bottle", [
        (0.038, 0.0), (0.045, 0.008), (0.048, 0.025), (0.047, 0.075), (0.038, 0.095),
        (0.023, 0.105), (0.022, 0.118), (0.028, 0.122), (0.027, 0.127), (0.018, 0.125)],
        M["diffuser"], center=(-0.14, 3.09, 0.612), segments=48, u_repeat=2, v_repeat=1))
    diff_parts.append(lathe("tmp_diff_cap", [(0.022, 0.0), (0.027, 0.003), (0.027, 0.018), (0.018, 0.024), (0.0, 0.024)],
                            M["brass"], center=(-0.14, 3.09, 0.612 + 0.124), segments=40, u_repeat=2, v_repeat=1))
    for i in range(6):
        a = math.tau * i / 6 + 0.3
        dx, dy = math.cos(a), math.sin(a)
        ln = 0.17 + 0.025 * (i % 3)
        pts = [(-0.14 + dx * 0.010, 3.09 + dy * 0.010, 0.612 + 0.140),
               (-0.14 + dx * 0.030, 3.09 + dy * 0.030, 0.612 + 0.140 + ln * 0.55),
               (-0.14 + dx * 0.062, 3.09 + dy * 0.062, 0.612 + 0.140 + ln)]
        diff_parts.append(make_tubes(f"tmp_reed_{i}", [{"points": pts}], 0.0018, M["reed"], bevel_res=1, resolution_u=1))
    objs["diffuser"] = join_objects("Decor_Diffuser", diff_parts)

    # ---- console: compact fabric speaker --------------------------------
    spk = lathe("Decor_Speaker", [
        (0.070, 0.0), (0.074, 0.006), (0.074, 0.148), (0.071, 0.160), (0.062, 0.166), (0.0, 0.167)],
        M["speaker"], center=(0.26, 3.09, 0.612), segments=64, u_repeat=4, v_repeat=1.2)
    spk_trim = lathe("tmp_spk_trim", [(0.060, 0.0), (0.066, 0.004), (0.066, 0.012), (0.060, 0.016), (0.0, 0.016)],
                     M["brass_brushed"], center=(0.26, 3.09, 0.612 + 0.160), segments=48, u_repeat=2, v_repeat=1)
    objs["speaker"] = join_objects("Decor_Speaker", [spk, spk_trim])

    # ---- side table: stoneware cup + saucer ------------------------------
    cup = lathe("Decor_Cup_SideTable", [
        (0.032, 0.0), (0.040, 0.006), (0.046, 0.030), (0.048, 0.062), (0.050, 0.072),
        (0.046, 0.075), (0.041, 0.067), (0.038, 0.038), (0.030, 0.014), (0.0, 0.012)],
        M["ceramic_olive"], center=(3.26, 0.965, 0.561), segments=48, flutes=20, flute_amp=0.02,
        u_repeat=2, v_repeat=1.2)
    saucer = lathe("tmp_cup_saucer", [(0.055, 0.561), (0.072, 0.565), (0.075, 0.570), (0.068, 0.573), (0.05, 0.572), (0.0, 0.570)],
                   M["ceramic_cream"], center=(3.26, 0.965, 0.0), segments=48, u_repeat=2, v_repeat=1.0)
    objs["cup"] = join_objects("Decor_Cup_Saucer", [cup, saucer])
    return objs


# ============================================================================
# Dried branches (eucalyptus / olive) for the vases
# ============================================================================
def _small_leaf_arrays(specs, verts, faces, uvs):
    for (center, fwd, side, up, ln, wd, curl) in specs:
        base = len(verts)
        c = Vector(center)
        f = Vector(fwd).normalized()
        s = Vector(side).normalized()
        u = Vector(up).normalized()
        pts = [
            (0.0, 0.0, (-0.5, 0.0), (0.5, 0.0)),
            (0.48, -0.72, (0.0, 0.44), (1.0, 0.48)),
            (0.46, 0.72, (1.0, 0.44), (1.0, 0.48)),
            (0.82, -0.60, (0.0, 0.82), (1.0, 0.84)),
            (0.82, 0.60, (1.0, 0.82), (1.0, 0.84)),
            (1.0, 0.0, (0.5, 1.0), (0.5, 1.0)),
        ]
        # index 0 = base, 1 = left mid, 2 = right mid, 3 = left outer, 4 = right outer, 5 = tip
        local = [
            (0.0, 0.0, 0.0, 0.5, 0.0),
            (0.48, -0.68, curl * 0.5, 0.0, 0.45),
            (0.48, 0.68, curl * 0.5, 1.0, 0.45),
            (0.82, -0.58, curl * 0.8, 0.0, 0.82),
            (0.82, 0.58, curl * 0.8, 1.0, 0.82),
            (1.0, 0.0, curl, 0.5, 1.0),
        ]
        for k, (sl, st, dz, uu, vv) in enumerate(local):
            p = c + f * ((sl - 0.5) * ln) + s * (st * wd * 0.5) + u * dz + Vector((0, 0, -0.06 * ln * sl * sl))
            verts.append(tuple(p))
            uvs.append((uu, vv))
        faces.append((base + 0, base + 1, base + 2))
        faces.append((base + 1, base + 3, base + 4, base + 2))
        faces.append((base + 3, base + 5, base + 4))


def build_dried_arrangement(name, mouth, height, spread, mode, seed, n_stems=5, leaf_mat=None, stem_mat=None,
                            fruit_mat=None, leaves_per_stem=9, leaf_size=None):
    rng = _rng(seed)
    mx, my, mz = mouth
    stems = []
    leaf_specs = []
    fruits = []
    top_points = []
    for si in range(n_stems):
        ang = math.tau * si / n_stems + rng.uniform(-0.4, 0.4)
        bias = 0.55 + 0.35 * rng.random()
        ex = mx + math.cos(ang) * spread * bias
        ey = my + math.sin(ang) * spread * bias
        ez = mz + height * rng.uniform(0.78, 1.0)
        cx = mx + (ex - mx) * 0.20 + rng.uniform(-0.03, 0.03) * spread
        cy = my + (ey - my) * 0.20 + rng.uniform(-0.03, 0.03) * spread
        cz = mz + (ez - mz) * 0.42
        cx2 = mx + (ex - mx) * 0.65 + rng.uniform(-0.04, 0.04) * spread
        cy2 = my + (ey - my) * 0.65 + rng.uniform(-0.04, 0.04) * spread
        cz2 = mz + (ez - mz) * 0.78
        ctrl = [(mx + rng.uniform(-0.015, 0.015), my + rng.uniform(-0.015, 0.015), mz - 0.02),
                (cx, cy, cz), (cx2, cy2, cz2), (ex, ey, ez)]
        pts = catmull_rom(ctrl, samples_per_seg=9)
        radii = [0.0032 - 0.0017 * (i / (len(pts) - 1)) for i in range(len(pts))]
        stems.append({"points": pts, "radii": radii})
        top_points.append(pts[-1])
        # leaves along the upper 65% of the stem
        n_leaves = leaves_per_stem
        for li in range(n_leaves):
            t = 0.30 + 0.70 * (li + 0.5) / n_leaves
            idx = int(t * (len(pts) - 1))
            p = pts[idx]
            tangent = (pts[min(idx + 1, len(pts) - 1)] - pts[max(idx - 1, 0)]).normalized()
            side_ang = ang + (math.pi if li % 2 else 0.0) + rng.uniform(-0.7, 0.7)
            if mode == "eucalyptus":
                ln = (leaf_size or (0.034, 0.026))[0] * rng.uniform(0.85, 1.2)
                wd = (leaf_size or (0.034, 0.026))[1] * rng.uniform(0.85, 1.2)
                out = Vector((math.cos(side_ang), math.sin(side_ang), rng.uniform(-0.15, 0.35))).normalized()
                # leaves hug the stem a little
                fwd = (out * 0.75 + tangent * 0.35).normalized()
                curl = rng.uniform(-0.004, 0.006)
            else:
                ln = (leaf_size or (0.052, 0.014))[0] * rng.uniform(0.8, 1.25)
                wd = (leaf_size or (0.052, 0.014))[1] * rng.uniform(0.8, 1.25)
                out = Vector((math.cos(side_ang), math.sin(side_ang), rng.uniform(0.15, 0.55))).normalized()
                fwd = (out * 0.82 + tangent * 0.25).normalized()
                curl = rng.uniform(-0.008, 0.008)
            side = fwd.cross(Vector((0, 0, 1)))
            if side.length < 1e-4:
                side = Vector((1, 0, 0))
            side.normalize()
            up = side.cross(fwd).normalized()
            center = p + fwd * (ln * 0.35)
            leaf_specs.append((center, fwd, side, up, ln, wd, curl))
        # a couple of terminal leaves
        p = pts[-1]
        for k in range(2):
            out = Vector((math.cos(ang + k * 1.3), math.sin(ang + k * 1.3), 0.55)).normalized()
            side = out.cross(Vector((0, 0, 1)))
            if side.length < 1e-4:
                side = Vector((1, 0, 0))
            side.normalize()
            up = side.cross(out).normalized()
            ln = (leaf_size or (0.034, 0.026))[0] * (0.9 if mode == "eucalyptus" else 0.8)
            wd = (leaf_size or (0.034, 0.026))[1] * (0.9 if mode == "eucalyptus" else 0.8)
            leaf_specs.append((p + out * ln * 0.3, out, side, up, ln, wd, 0.003))
        # olives for the tall olive arrangement
        if mode == "olive" and fruit_mat is not None:
            for k in range(2):
                idx = rng.randrange(int(len(pts) * 0.45), len(pts) - 1)
                pp = pts[idx] + Vector((rng.uniform(-0.02, 0.02), rng.uniform(-0.02, 0.02), -0.015))
                fruits.append((pp, rng.uniform(0.008, 0.012)))

    verts, faces, uvs = [], [], []
    _small_leaf_arrays(leaf_specs, verts, faces, uvs)
    leaves = create_mesh_obj(name + "_Leaves", verts, faces, leaf_mat or M_DEFAULT["eucalyptus"], uvs=uvs,
                             smooth=True, recalc=False, sharp_angle=math.radians(80))
    stem_obj = make_tubes(name + "_Stems", stems, 0.0028, stem_mat or M_DEFAULT["dried_stem"],
                          bevel_res=2, resolution_u=1, sharp_angle=math.radians(80))
    result = [stem_obj, leaves]
    if fruits:
        fverts, ffaces = [], []
        for pp, rr in fruits:
            base = len(fverts)
            # simple 8-sided olive (lathe-like uv sphere would be heavy; use bmesh sphere)
            pass
        fruit_objs = [create_uv_sphere(f"{name}_Olive_{i}", tuple(pp), rr * 1.25, fruit_mat, seg=16, rings=10)
                      for i, (pp, rr) in enumerate(fruits)]
        result.append(join_objects(name + "_Olives", fruit_objs))
    return join_objects(name, result)


M_DEFAULT = {}


def build_branch_arrangements(M):
    global M_DEFAULT
    M_DEFAULT = M
    objs = {}
    # coffee-table eucalyptus (short, airy)
    objs["eucalyptus_coffee"] = build_dried_arrangement(
        "Decor_Eucalyptus_Coffee", (-1.07, 1.04, 0.535), height=0.155, spread=0.135, mode="eucalyptus",
        seed=301, n_stems=6, leaf_mat=M["eucalyptus_leaf"], stem_mat=M["dried_stem"],
        leaves_per_stem=8, leaf_size=(0.034, 0.027))
    # console small cream vase eucalyptus
    objs["eucalyptus_console"] = build_dried_arrangement(
        "Decor_Eucalyptus_Console", (-1.05, 3.085, 0.82), height=0.235, spread=0.175, mode="eucalyptus",
        seed=302, n_stems=6, leaf_mat=M["eucalyptus_leaf"], stem_mat=M["dried_stem"],
        leaves_per_stem=9, leaf_size=(0.036, 0.028))
    # tall olive arrangement in the rust vase right of the TV
    objs["olive_console"] = build_dried_arrangement(
        "Decor_OliveBranches_Console", (0.83, 3.09, 0.975), height=0.44, spread=0.235, mode="olive",
        seed=303, n_stems=7, leaf_mat=M["olive_leaf"], stem_mat=M["dried_stem"],
        fruit_mat=M["olive_fruit"], leaves_per_stem=11, leaf_size=(0.054, 0.016))
    return objs


# ============================================================================
# Fiddle-leaf fig in a fluted stoneware planter
# ============================================================================
def build_fiddle_leaf(M):
    rng = _rng(505)
    px, py = -3.05, 2.55
    objs = {}

    # --- pot: fluted hand-thrown stoneware ---
    pot = lathe("Plant_FiddleLeafFig_Pot", [
        (0.150, 0.0), (0.178, 0.012), (0.205, 0.065), (0.228, 0.170), (0.238, 0.300),
        (0.238, 0.390), (0.226, 0.438), (0.228, 0.462), (0.240, 0.478), (0.238, 0.492),
        (0.216, 0.492), (0.205, 0.470), (0.200, 0.448), (0.196, 0.44)],
        M["ceramic_cream"], center=(px, py, 0.0), segments=88, flutes=26, flute_amp=0.032,
        u_repeat=2.0, v_repeat=1.8, sharp_angle=math.radians(72))
    objs["pot"] = pot

    soil = lathe("Plant_FiddleLeafFig_Soil", [
        (0.198, 0.438), (0.200, 0.446), (0.180, 0.452), (0.110, 0.456), (0.0, 0.457)],
        M["soil"], center=(px, py, 0.0), segments=56, u_repeat=2, v_repeat=1.0)
    # scatter a handful of river pebbles on the soil
    peb = []
    for i in range(11):
        a = rng.uniform(0, math.tau)
        rr = rng.uniform(0.06, 0.175)
        sx, sy = px + rr * math.cos(a), py + rr * math.sin(a)
        peb.append(create_uv_sphere(f"tmp_peb_{i}", (sx, sy, 0.457 + rng.uniform(0.0, 0.006)),
                                    rng.uniform(0.011, 0.021), M["pebble"], seg=16, rings=10))
    objs["soil"] = join_objects("Plant_FiddleLeafFig_Soil", [soil] + peb)

    # --- trunk & branches ---
    trunk_ctrl = [(px, py, 0.43), (px - 0.025, py + 0.025, 0.72), (px + 0.020, py - 0.020, 1.08),
                  (px - 0.025, py - 0.045, 1.45), (px + 0.035, py - 0.070, 1.80),
                  (px + 0.015, py - 0.095, 2.11), (px + 0.030, py - 0.100, 2.32)]
    trunk_pts = catmull_rom(trunk_ctrl, samples_per_seg=10)
    trunk_radii = [0.040 - 0.027 * (i / (len(trunk_pts) - 1)) ** 0.8 for i in range(len(trunk_pts))]
    splines = [{"points": trunk_pts, "radii": trunk_radii}]

    # branch control paths: (attachment z, direction, end xyz)
    branch_defs = [
        (1.02, (-0.17, -0.10, 0.47), [(-3.06, 2.53, 1.02), (-3.18, 2.43, 1.16), (-3.27, 2.31, 1.34), (-3.32, 2.20, 1.52)]),
        (1.23, (0.22, -0.18, 0.44), [(-3.04, 2.52, 1.23), (-2.89, 2.40, 1.36), (-2.76, 2.26, 1.52), (-2.62, 2.12, 1.70)]),
        (1.43, (0.29, -0.09, 0.42), [(-3.02, 2.51, 1.43), (-2.88, 2.48, 1.55), (-2.72, 2.41, 1.73), (-2.56, 2.33, 1.95)]),
        (1.63, (-0.20, -0.15, 0.40), [(-3.00, 2.49, 1.63), (-3.10, 2.39, 1.75), (-3.19, 2.28, 1.92), (-3.27, 2.15, 2.08)]),
        (1.84, (0.20, -0.16, 0.38), [(-2.99, 2.46, 1.84), (-2.88, 2.39, 1.98), (-2.78, 2.31, 2.14), (-2.70, 2.23, 2.30)]),
        (2.05, (-0.08, -0.11, 0.30), [(-2.97, 2.45, 2.05), (-3.02, 2.39, 2.18), (-3.06, 2.32, 2.30), (-3.05, 2.27, 2.38)]),
    ]
    branch_polylines = []
    for bi, (zatt, d, ctrl) in enumerate(branch_defs):
        pts = catmull_rom(ctrl, samples_per_seg=8)
        radii = [0.017 - 0.012 * (i / (len(pts) - 1)) for i in range(len(pts))]
        splines.append({"points": pts, "radii": radii})
        branch_polylines.append(pts)

    # petioles + leaf specs
    lverts, lfaces, luvs = [], [], []
    petiole_splines = []
    leaf_count = 0

    def add_leaf(base_pt, fwd_hint, ln, wd, lift, droop, seed):
        nonlocal leaf_count
        r = _rng(seed)
        fwd = Vector((fwd_hint[0], fwd_hint[1], 0.0))
        if fwd.length < 1e-4:
            fwd = Vector((1, -0.2, 0))
        fwd.normalize()
        # spin around z by a small random angle
        ang = r.uniform(-0.75, 0.75)
        ca, sa = math.cos(ang), math.sin(ang)
        fwd = Vector((fwd.x * ca - fwd.y * sa, fwd.x * sa + fwd.y * ca, 0))
        # keep foliage inside the room / off the curtain
        if base_pt.x + fwd.x * ln < -3.46:
            fwd.x = abs(fwd.x) + 0.35
            fwd.normalize()
        if base_pt.y + fwd.y * ln > 3.18:
            fwd.y = -abs(fwd.y) - 0.2
            fwd.normalize()
        side = fwd.cross(Vector((0, 0, 1)))
        if side.length < 1e-4:
            side = Vector((1, 0, 0))
        side.normalize()
        ns, nt = 11, 9
        for ii in range(ns + 1):
            s = ii / ns
            prof = (math.sin(math.pi * (s ** 0.72)) ** 0.66) * (0.95 + 0.06 * math.sin(6.5 * s + 1.0))
            # wavy margin
            for jj in range(nt + 1):
                t = -1.0 + 2.0 * jj / nt
                wave = 0.010 * math.sin(s * 9.0 + t * 2.2 + seed * 0.7) * abs(t) ** 1.5
                cup = 0.045 * (abs(t) ** 1.6) * math.sin(math.pi * s) + 0.014 * (t * t) * (1 - s)
                zc = lift * (s - 0.2) - droop * s * s
                x = s * ln
                yside = t * prof * wd * 0.5
                z = zc + cup + wave
                p = base_pt + fwd * x + side * yside + Vector((0, 0, z))
                lverts.append(tuple(p))
                luvs.append(((t + 1) * 0.5, s))
        start = leaf_count * (ns + 1) * (nt + 1)
        for ii in range(ns):
            for jj in range(nt):
                a = start + ii * (nt + 1) + jj
                b = a + 1
                c = a + (nt + 1) + 1
                d = a + (nt + 1)
                lfaces.append((a, b, c, d))
        leaf_count += 1
        return fwd

    for bi, pts in enumerate(branch_polylines):
        n_add = 8 if bi < 5 else 5
        for li in range(n_add):
            t = 0.34 + 0.66 * (li + 0.5) / n_add
            idx = int(t * (len(pts) - 1))
            p = pts[idx]
            tangent = (pts[min(idx + 1, len(pts) - 1)] - pts[max(idx - 1, 0)]).normalized()
            # alternate left/right around the branch; fan toward room centre (+X, -Y)
            side = tangent.cross(Vector((0, 0, 1)))
            if side.length < 1e-4:
                side = Vector((1, 0, 0))
            side.normalize()
            sign = 1 if (li + bi) % 2 == 0 else -1
            outward = Vector((0.35, -0.25, 0.0)) + side * (0.95 * sign) + Vector((tangent.x, tangent.y, 0)) * 0.55
            if p.x < -3.20:
                outward.x += 0.55
            outward.normalize()
            # petiole from branch point to leaf base
            pet_len = rng.uniform(0.040, 0.075)
            base_pt = p + outward * pet_len + Vector((0, 0, 0.015))
            petiole_splines.append({"points": [tuple(p), tuple(base_pt)],
                                    "radii": [0.0048, 0.0032]})
            ln = rng.uniform(0.335, 0.435)
            wd = ln * rng.uniform(0.62, 0.72)
            lift = rng.uniform(-0.02, 0.10)
            droop = rng.uniform(0.14, 0.26)
            add_leaf(base_pt, (outward.x, outward.y, 0), ln, wd, lift, droop, 600 + bi * 20 + li)
    # crown leaves near the top
    for k in range(4):
        a = math.tau * k / 4 + 0.4
        base_pt = Vector((px + 0.030 + math.cos(a) * 0.055, py - 0.100 + math.sin(a) * 0.055, 2.245 + 0.015 * k))
        petiole_splines.append({"points": [(px + 0.03, py - 0.10, 2.23), tuple(base_pt)], "radii": [0.004, 0.003]})
        add_leaf(base_pt, (math.cos(a) + 0.3, math.sin(a) - 0.15, 0), rng.uniform(0.31, 0.38),
                 rng.uniform(0.21, 0.25), rng.uniform(0.02, 0.09), rng.uniform(0.12, 0.20), 700 + k)

    leaves = create_mesh_obj("Plant_FiddleLeafFig_Leaves", lverts, lfaces, M["leaf"], uvs=luvs,
                             smooth=True, recalc=False, sharp_angle=math.radians(80))
    for sp in petiole_splines:
        splines.append(sp)
    stems = make_tubes("Plant_FiddleLeafFig_Trunk", splines, 0.020, M["bark"], bevel_res=3, resolution_u=1,
                       uv_scale=0.55, sharp_angle=math.radians(80))
    # scale UVs of trunk / branches on a per-spline basis is handled by box projection
    objs["leaves"] = leaves
    objs["trunk"] = stems
    return objs
