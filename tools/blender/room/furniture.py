"""Large furniture: curved boucle sofa, barrel leather chair, travertine tables, fluted TV console."""
from __future__ import annotations

import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

from roomlib import (beveled_box, create_mesh_obj, uv_box, join_objects, lathe, make_tubes,
                     catmull_rom, create_uv_sphere, add_bevel, ensure_uv, _finish_mesh,
                     apply_matrix, add_solidify)


# ============================================================================
# Sofa (faces Blender +Y = Three -Z; back is at Blender -Y, facing the camera)
# ============================================================================
def build_sofa(M):
    rng = random.Random(41)
    boucle = M["boucle"]
    parts = []

    def fabric(o, off=None):
        uv_box(o, 0.56, off if off else (rng.uniform(0, 0.8), rng.uniform(0, 0.8)))
        return o

    # recessed upholstered platform base
    parts.append(fabric(beveled_box("tmp_sofa_base", (3.08, 1.00, 0.16), (-0.65, -1.00, 0.16),
                                    boucle, bevel=0.05, seg=5)))
    # plush rounded arms
    for x in (-2.12, 0.82):
        parts.append(fabric(beveled_box(f"tmp_sofa_arm_{x}", (0.26, 1.05, 0.59), (x, -1.00, 0.385),
                                        boucle, bevel=0.118, seg=8, cushion=(0.020, 0.020),
                                        sharp_angle=math.radians(80))))
    # low, softly rounded back frame
    parts.append(fabric(beveled_box("tmp_sofa_back", (3.10, 0.24, 0.74), (-0.65, -1.42, 0.47),
                                    boucle, bevel=0.105, seg=8, cushion=(0.006, 0.012),
                                    sharp_angle=math.radians(80))))
    # three deep seat cushions (top ~0.45 edge / 0.47 crowned)
    for i, cx in enumerate((-1.575, -0.68, 0.215)):
        parts.append(fabric(beveled_box(f"tmp_sofa_seat_{i}", (0.855, 0.84, 0.23), (cx, -0.88, 0.335),
                                        boucle, bevel=0.082, seg=8, cushion=(0.018, 0.022),
                                        sharp_angle=math.radians(82))))
    # three loose back cushions leaning back, their crowns rising above the frame
    for i, cx in enumerate((-1.575, -0.68, 0.215)):
        parts.append(fabric(beveled_box(f"tmp_sofa_backcush_{i}", (0.855, 0.225, 0.43), (cx, -1.185, 0.645),
                                        boucle, bevel=0.080, seg=8, rx=0.19, cushion=(0.012, 0.026),
                                        sharp_angle=math.radians(82))))
    sofa = join_objects("Furniture_Sofa", parts)

    # six turned walnut legs with slim brass ferrules
    leg_wood, leg_brass = [], []
    for lx in (-1.96, -0.65, 0.66):
        for ly in (-0.60, -1.40):
            leg_wood.append(lathe(f"tmp_legw_{lx}_{ly}", [(0.029, 0.016), (0.033, 0.06), (0.036, 0.105)],
                                  M["walnut"], center=(lx, ly, 0.0), segments=24, u_repeat=1.0, v_repeat=1.0,
                                  sharp_angle=math.radians(70)))
            leg_brass.append(lathe(f"tmp_legb_{lx}_{ly}", [(0.026, 0.0), (0.031, 0.005), (0.033, 0.016), (0.030, 0.020)],
                                   M["brass"], center=(lx, ly, 0.0), segments=24, u_repeat=1.0, v_repeat=1.0))
    legs_w = join_objects("Furniture_Sofa_Legs_Walnut", leg_wood)
    uv_box(legs_w, 0.5, (0.2, 0.4))
    legs_b = join_objects("Furniture_Sofa_Legs_Brass", leg_brass)

    return {"sofa": sofa, "legs_wood": legs_w, "legs_brass": legs_b}


# ============================================================================
# Coffee table: thick travertine top on two fluted travertine columns
# ============================================================================
def build_coffee_table(M):
    # top: 1.50 x 0.85, top at z=0.35 (rug top ~0.022)
    top = beveled_box("Furniture_CoffeeTable_Top", (1.50, 0.85, 0.055), (-0.65, 0.85, 0.3225),
                      M["travertine"], bevel=0.028, seg=5, sharp_angle=math.radians(62))
    uv_box(top, 1.55, (0.21, 0.19))
    cols = []
    for cx in (-1.07, -0.23):
        c = lathe(f"tmp_ct_col_{cx}", [
            (0.180, 0.024), (0.194, 0.034), (0.194, 0.056), (0.176, 0.066),
            (0.168, 0.10), (0.156, 0.17), (0.160, 0.24), (0.178, 0.296)],
            M["travertine"], center=(cx, 0.85, 0.0), segments=96, flutes=22, flute_amp=0.045,
            u_repeat=2.0, v_repeat=1.2, sharp_angle=math.radians(70))
        uv_box(c, 1.55, (cx * 0.31 + 0.35, 0.28))
        cols.append(c)
    base = join_objects("Furniture_CoffeeTable_Base", cols)
    return {"top": top, "base": base}


# ============================================================================
# Accent chair: caramel leather barrel shell on a bronze/brass swivel base
# ============================================================================
def _barrel_shell(M):
    phimax = math.radians(120.0)
    nphi = 72
    z0 = 0.245
    rout_x, rout_y = 0.505, 0.475
    rin_x, rin_y = 0.418, 0.390
    verts = []
    rings = []

    def h_of(k):
        # k in 0..1 distance from centre-back to arm end
        return 0.620 + 0.228 * (1.0 - (k * k * (3.0 - 2.0 * k)))

    for j in range(nphi + 1):
        u = j / nphi
        phi = -phimax + 2.0 * phimax * u
        k = abs(phi) / phimax
        h = h_of(k)
        sx, cx = math.sin(phi), math.cos(phi)
        ob = (rout_x * sx, rout_y * cx, z0)
        ot = (rout_x * sx, rout_y * cx, h)
        it = (rin_x * sx, rin_y * cx, h)
        ib = (rin_x * sx, rin_y * cx, z0)
        start = len(verts)
        verts += [ob, ot, it, ib]
        rings.append(start)
    faces = []
    for j in range(nphi):
        a = rings[j]
        b = rings[j + 1]
        # 0=outer bottom, 1=outer top, 2=inner top, 3=inner bottom
        faces.append((a + 0, a + 1, b + 1, b + 0))        # outer wall
        faces.append((a + 1, a + 2, b + 2, b + 1))        # top
        faces.append((a + 2, a + 3, b + 3, b + 2))        # inner wall
        faces.append((a + 3, a + 0, b + 0, b + 3))        # bottom
    # end caps
    a = rings[0]
    faces.append((a + 0, a + 3, a + 2, a + 1))
    b = rings[-1]
    faces.append((b + 0, b + 1, b + 2, b + 3))
    obj = create_mesh_obj("tmp_armchair_shell", verts, faces, M["leather"], smooth=True, recalc=True,
                          sharp_angle=math.radians(75))
    add_bevel(obj, width=0.020, segments=3, angle=math.radians(38), apply=True)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def build_armchair(M):
    """Built in local coords facing local -Y, then rotated -82.4 deg to face the coffee table."""
    angle = math.radians(-82.4)
    T = Matrix.Translation(Vector((2.35, 1.25, 0.0))) @ Matrix.Rotation(angle, 4, "Z")

    leather_parts = []
    leather_parts.append(_barrel_shell(M))
    # seat cushion
    seat = beveled_box("tmp_arm_seat", (0.68, 0.68, 0.17), (0.0, -0.05, 0.375), M["leather"],
                       bevel=0.072, seg=8, cushion=(0.014, 0.026), sharp_angle=math.radians(82))
    leather_parts.append(seat)
    # loose lumbar cushion leaning against the inside back
    lumbar = beveled_box("tmp_arm_lumbar", (0.50, 0.15, 0.31), (0.0, 0.265, 0.655), M["leather"],
                         bevel=0.062, seg=8, rx=-0.18, cushion=(0.012, 0.035),
                         sharp_angle=math.radians(82))
    leather_parts.append(lumbar)
    for o in leather_parts:
        apply_matrix(o, T)
        uv_box(o, 0.52, (random.Random(5).uniform(0, 0.7), random.Random(9).uniform(0, 0.7)))
    leather = join_objects("Furniture_Armchair_Leather", leather_parts)

    # four splayed turned walnut legs with brass ferrules (visible and stable, matching the sofa)
    wood_legs, brass_parts = [], []
    for deg in (45, 135, 225, 315):
        a = math.radians(deg)
        dx, dy = math.cos(a), math.sin(a)
        bx, by = 0.458 * dx, 0.458 * dy
        tx, ty = 0.335 * dx, 0.335 * dy
        # brass ferrule at the floor
        brass_parts.append(make_tubes(f"tmp_aleg_brass_{deg}", [{
            "points": [(bx, by, 0.0), (bx - 0.004 * dx, by - 0.004 * dy, 0.022),
                       (bx - 0.009 * dx, by - 0.009 * dy, 0.042)],
            "radii": [0.88, 0.98, 0.92]}], 0.024, M["brass"], bevel_res=3, resolution_u=1))
        # tapered walnut leg, splayed out towards the floor
        ctrl = [(bx - 0.010 * dx, by - 0.010 * dy, 0.038),
                ((bx + tx) * 0.5, (by + ty) * 0.5, 0.14),
                (tx, ty, 0.264)]
        pts = catmull_rom(ctrl, samples_per_seg=8)
        radii = [1.06 - 0.24 * (i / (len(pts) - 1)) for i in range(len(pts))]
        wood_legs.append({"points": pts, "radii": radii})
    legs_w = make_tubes("tmp_aleg_wood", wood_legs, 0.024, M["walnut"], bevel_res=3, resolution_u=1,
                        uv_scale=0.5)
    base_parts = [legs_w] + brass_parts
    for o in base_parts:
        apply_matrix(o, T)
    base = join_objects("Furniture_Armchair_Legs", base_parts)
    return {"leather": leather, "base": base}


# ============================================================================
# Floating TV console (walnut reeded fronts, travertine top, under-cabinet glow)
# ============================================================================
def build_tv_console(M):
    x0, x1 = -2.15, 1.05
    y0, y1 = 2.82, 3.30
    z0, z1 = 0.20, 0.61
    parts = []
    # main carcass
    body = beveled_box("tmp_console_body", (3.16, 0.45, 0.345), (-0.55, 3.055, 0.405), M["walnut"],
                       bevel=0.012, seg=3, sharp_angle=math.radians(50))
    uv_box(body, 1.8, (0.35, 0.12))
    parts.append(body)
    # dark recessed floating plinth + warm LED strip
    plinth = beveled_box("Fixture_TVConsole_Plinth", (3.04, 0.40, 0.06), (-0.55, 3.075, 0.215), M["felt"],
                         bevel=0.006, seg=2)
    parts.append(plinth)
    body = join_objects("Furniture_TVConsole_Body", parts)

    # travertine top slab with a slight overhang
    top = beveled_box("Furniture_TVConsole_Top", (3.22, 0.49, 0.042), (-0.55, 3.055, 0.591), M["travertine"],
                      bevel=0.012, seg=4, sharp_angle=math.radians(60))
    uv_box(top, 1.8, (0.12, 0.24))

    # 4 reeded walnut doors: panel + vertical rounded reeds
    reed_parts = []
    door_centers = [-1.702, -0.926, -0.150, 0.626]  # width 0.748 + 0.028 gap = 0.776 pitch
    for di, cx in enumerate(door_centers):
        door = beveled_box(f"tmp_door_{di}", (0.748, 0.022, 0.292), (cx, 2.840, 0.415), M["walnut"],
                           bevel=0.006, seg=2, sharp_angle=math.radians(48))
        uv_box(door, 1.8, (di * 0.23, di * 0.17))
        reed_parts.append(door)
        # reeds across each door: 25 half-round battens
        n_reeds = 25
        pitch = 0.748 / n_reeds
        for ri in range(n_reeds):
            rx = cx - 0.748 / 2 + pitch * (ri + 0.5)
            reed = beveled_box(f"tmp_reed_{di}_{ri}", (pitch * 0.78, 0.020, 0.258), (rx, 2.817, 0.415),
                               M["walnut"], bevel=pitch * 0.39, seg=3, sharp_angle=math.radians(70))
            reed_parts.append(reed)
    reeds = join_objects("Furniture_TVConsole_Reeded", reed_parts)
    uv_box(reeds, 1.8, (0.44, 0.31))

    # thin bronze finger-pull shadow lines between doors (decorative)
    pulls = []
    for gx in (-1.314, -0.538, 0.238):
        pulls.append(beveled_box(f"tmp_pull_{gx}", (0.010, 0.014, 0.222), (gx, 2.802, 0.425), M["bronze"],
                                 bevel=0.003, seg=2))

    # warm LED strip under the front edge
    led = beveled_box("Fixture_TVConsole_LED", (2.86, 0.018, 0.010), (-0.55, 2.862, 0.204),
                      M["cove_glow"], bevel=0.003, seg=2)
    pulls_obj = join_objects("Furniture_TVConsole_Pulls", pulls)
    return {"body": body, "top": top, "reeds": reeds, "pulls": pulls_obj, "led": led}


# ============================================================================
# Round side table beside the armchair
# ============================================================================
def build_side_table(M):
    cx, cy = 3.18, 0.86
    top = lathe("Furniture_SideTable_Top", [
        (0.242, 0.520), (0.252, 0.524), (0.254, 0.530), (0.254, 0.549),
        (0.248, 0.557), (0.235, 0.561), (0.0, 0.561)],
        M["travertine"], center=(cx, cy, 0.0), segments=80, u_repeat=2.0, v_repeat=1.0,
        uv_mode="box", uv_scale=1.35, sharp_angle=math.radians(65))
    uv_box(top, 1.35, (0.31, 0.23))
    base = lathe("Furniture_SideTable_Base", [
        (0.155, 0.0), (0.170, 0.007), (0.170, 0.028), (0.155, 0.040), (0.070, 0.048), (0.032, 0.060)],
        M["bronze"], center=(cx, cy, 0.0), segments=64, u_repeat=2, v_repeat=1)
    column = lathe("tmp_st_column", [
        (0.030, 0.05), (0.028, 0.09), (0.026, 0.30), (0.030, 0.48), (0.070, 0.50),
        (0.085, 0.512), (0.085, 0.523)], M["brass"], center=(cx, cy, 0.0), segments=48,
        u_repeat=2, v_repeat=1)
    base = join_objects("Furniture_SideTable_Base", [base, column])
    return {"top": top, "base": base}


# ============================================================================
# Main abstract artwork on the right wall (x=3.90), facing -X
# ============================================================================
def build_main_art(M):
    # centre at Three (3.90, 1.72, 0.95) -> Blender (3.90, -0.95, 1.72)
    cy, cz = -0.95, 1.72
    half_w, half_h = 0.64, 0.78   # outer frame 1.28 x 1.56
    bar = 0.038
    depth = 0.062
    front_x = 3.90 - depth
    back_x = 3.90
    parts = []
    # bars: x front..back; y width; z height
    parts.append(beveled_box("tmp_art_top", (depth, 2 * half_w, bar), (front_x + depth / 2, cy, cz + half_h - bar / 2),
                             M["walnut"], bevel=0.010, seg=3, sharp_angle=math.radians(48)))
    parts.append(beveled_box("tmp_art_bot", (depth, 2 * half_w, bar), (front_x + depth / 2, cy, cz - half_h + bar / 2),
                             M["walnut"], bevel=0.010, seg=3, sharp_angle=math.radians(48)))
    parts.append(beveled_box("tmp_art_l", (depth, bar, 2 * half_h), (front_x + depth / 2, cy + half_w - bar / 2, cz),
                             M["walnut"], bevel=0.010, seg=3, sharp_angle=math.radians(48)))
    parts.append(beveled_box("tmp_art_r", (depth, bar, 2 * half_h), (front_x + depth / 2, cy - half_w + bar / 2, cz),
                             M["walnut"], bevel=0.010, seg=3, sharp_angle=math.radians(48)))
    frame = join_objects("Decor_Art_Main_Frame", parts)
    uv_box(frame, 1.8, (0.42, 0.61))

    # thin brass inner slip
    slip_x = front_x - 0.004
    slip_d = 0.014
    slips = []
    # inner art opening: 1.20 wide x 1.50 high
    iw, ih = 0.60, 0.75
    slips.append(beveled_box("tmp_aslip_t", (slip_d, iw * 2 + 0.016, 0.008), (slip_x + slip_d / 2, cy, cz + ih + 0.004), M["brass"], bevel=0.002, seg=1))
    slips.append(beveled_box("tmp_aslip_b", (slip_d, iw * 2 + 0.016, 0.008), (slip_x + slip_d / 2, cy, cz - ih - 0.004), M["brass"], bevel=0.002, seg=1))
    slips.append(beveled_box("tmp_aslip_l", (slip_d, 0.008, ih * 2 + 0.016), (slip_x + slip_d / 2, cy + iw + 0.004, cz), M["brass"], bevel=0.002, seg=1))
    slips.append(beveled_box("tmp_aslip_r", (slip_d, 0.008, ih * 2 + 0.016), (slip_x + slip_d / 2, cy - iw - 0.004, cz), M["brass"], bevel=0.002, seg=1))
    slip = join_objects("Decor_Art_Main_BrassSlip", slips)

    # canvas plane, x=3.846 (facing -X), u=0 at +Y (left from viewer), v=0 at bottom
    ax = front_x + 0.010
    ay0, ay1 = cy + iw, cy - iw
    az0, az1 = cz - ih, cz + ih
    verts = [(ax, ay0, az0), (ax, ay1, az0), (ax, ay1, az1), (ax, ay0, az1)]
    canvas = create_mesh_obj("Decor_Art_Main", verts, [(0, 1, 2, 3)], M["art_main"],
                             uvs=[(0, 0), (1, 0), (1, 1), (0, 1)], smooth=True, recalc=False)
    return {"frame": frame, "slip": slip, "canvas": canvas}
