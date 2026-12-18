"""Interactive devices, lighting fixtures, TV, AC, curtains, tracks and entry sconce."""
from __future__ import annotations

import math
import random

import bpy
from mathutils import Matrix, Vector

from roomlib import (beveled_box, catmull_rom, create_mesh_obj, create_uv_sphere, empty,
                     attach_baked, join_objects, lathe, make_tubes, add_solidify, uv_box,
                     ensure_uv, smoothstep, _finish_mesh)
from materials import ANCHORS_THREE, t2b


# ============================================================================
# Curtains
# ============================================================================
def _curtain_panel(name, pivot, side, mat, width=2.04, height=3.02, seed=1, waves=7.0):
    """Thick linen curtain. Mesh is in local pivot coordinates, hanging down -Z, extending along local Y.
    side='left': extends local -Y (Three +Z); side='right': extends local +Y (Three -Z).
    Returns object with origin at pivot, transform = pure translation."""
    rng = random.Random(seed)
    n_u, n_v = 144, 28
    verts = []
    faces = []
    uvs = []
    for j in range(n_u + 1):
        s = j / n_u
        edge = 1.0 - 0.35 * (s ** 6 + (1 - s) ** 6)
        # make the pleat spacing a little irregular
        for i in range(n_v + 1):
            t = i / n_v
            amp = (0.058 + 0.026 * (1.0 - t) ** 1.3) * edge
            phase = math.tau * (waves * s + 0.035 * math.sin(math.tau * (1.3 * s + 0.21)) + 0.055 * t)
            fold = math.sin(phase) + 0.22 * math.sin(2.0 * phase + 0.7 + 0.4 * t) + 0.10 * math.sin(3.0 * phase + 1.9)
            x = amp * fold + 0.008 * math.sin(math.tau * (2.0 * s + 0.15)) * t
            x += 0.004 * rng.uniform(-1, 1)
            # slight unevenness of hanging edge at the hem; top stays exactly at local z=0
            hem = 0.008 * (0.5 + 0.5 * math.sin(math.tau * (1.6 * s + 0.13))) * (t ** 3)
            z = -height * t + hem
            y = (-s * width) if side == "left" else (s * width)
            # subtle pull at the sides, like a real pleated linen panel
            y += 0.012 * math.sin(math.tau * (1.0 * s + 0.3)) * (1 - t) * (1 if side == "left" else -1)
            verts.append((x, y, z))
            uvs.append((s * 3.2 + (0.17 if side == "right" else 0.0), t * 4.5))
    for j in range(n_u):
        for i in range(n_v):
            a = j * (n_v + 1) + i
            b = (j + 1) * (n_v + 1) + i
            c = (j + 1) * (n_v + 1) + i + 1
            d = j * (n_v + 1) + i + 1
            if side == "left":
                faces.append((a, d, c, b))
            else:
                faces.append((a, b, c, d))
    obj = create_mesh_obj(name, verts, faces, mat, uvs=uvs, smooth=True, recalc=False,
                          sharp_angle=math.radians(80))
    add_solidify(obj, thickness=0.011, offset=0.0, apply=True)
    # restore the desired UV loop data? solidify preserves the UV layer automatically.
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.location = Vector(pivot)
    return obj


def _sheer_curtain(mat):
    n_u, n_v = 96, 12
    y0, y1 = 3.18, -0.88
    zt, zb = 3.072, 0.035
    x0 = -3.735
    verts, faces, uvs = [], [], []
    for j in range(n_u + 1):
        s = j / n_u
        y = y0 + (y1 - y0) * s
        for i in range(n_v + 1):
            t = i / n_v
            x = x0 + (0.016 + 0.010 * (1 - t)) * math.sin(math.tau * (9.0 * s + 0.12 * math.sin(math.tau * 1.1 * s))) \
                + 0.006 * math.sin(math.tau * (18.0 * s + 0.3 * t))
            z = zt + (zb - zt) * t + 0.004 * (0.5 + 0.5 * math.sin(math.tau * (2.0 * s + 0.1))) * (t ** 2)
            verts.append((x, y, z))
            uvs.append((s * 4.0, t * 4.4))
    for j in range(n_u):
        for i in range(n_v):
            a = j * (n_v + 1) + i
            b = (j + 1) * (n_v + 1) + i
            c = (j + 1) * (n_v + 1) + i + 1
            d = j * (n_v + 1) + i + 1
            faces.append((a, b, c, d))
    obj = create_mesh_obj("Sheer_Curtain", verts, faces, mat, uvs=uvs, smooth=True, recalc=False,
                          sharp_angle=math.radians(80))
    return obj


def build_curtains(M):
    objs = {}
    left_pivot = t2b(ANCHORS_THREE["curtain_left"])   # (-3.60, 3.16, 3.06)
    right_pivot = t2b(ANCHORS_THREE["curtain_right"])  # (-3.60, -0.88, 3.06)
    left = _curtain_panel("Curtain_Left", left_pivot, "left", M["linen"], seed=11)
    right = _curtain_panel("Curtain_Right", right_pivot, "right", M["linen"], seed=23)
    left["pivot_three"] = ANCHORS_THREE["curtain_left"]
    left["extends_three"] = "+Z 2.04 m from pivot"
    right["pivot_three"] = ANCHORS_THREE["curtain_right"]
    right["extends_three"] = "-Z 2.04 m from pivot"
    objs["curtain_left"] = left
    objs["curtain_right"] = right
    objs["sheer"] = _sheer_curtain(M["sheer"])
    return objs


# ============================================================================
# TV and screen
# ============================================================================
def build_tv(M):
    objs = {}
    # screen face (contract: 1.72 x 0.97, centre (-0.55, 1.66, -3.225 Three), faces +Z, UV 0..1)
    x0, x1 = -1.41, 0.31
    z0, z1 = 1.175, 2.145
    y = 3.225
    verts = [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)]
    faces = [(0, 1, 2, 3)]
    uvs = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
    screen = create_mesh_obj("Device_TV_Screen", verts, faces, M["tv_screen"], uvs=uvs,
                             smooth=True, recalc=False)
    screen["anchor_three"] = ANCHORS_THREE["tv"]
    screen["uv_contract"] = "u: 0 left -> 1 right; v: 0 bottom -> 1 top; faces +Z"
    objs["screen"] = screen

    # narrow black bezel surrounding the screen (screen sits 5 mm proud of the bezel)
    bezel = beveled_box("Fixture_TV_Bezel", (1.78, 0.044, 1.03), (-0.55, 3.250, 1.66),
                        M["tv_frame"], bevel=0.012, seg=3, sharp_angle=math.radians(48))
    objs["bezel"] = bezel
    body = beveled_box("Fixture_TV_Body", (1.70, 0.075, 0.945), (-0.55, 3.296, 1.66),
                       M["tv_body"], bevel=0.022, seg=3)
    mount = beveled_box("Fixture_TV_Mount", (0.74, 0.075, 0.46), (-0.55, 3.36, 1.66),
                        M["tv_frame"], bevel=0.010, seg=2)
    objs["body"] = join_objects("Fixture_TV_Body", [body, mount])
    # tiny brand LED under the bezel
    led = beveled_box("Fixture_TV_Standby", (0.018, 0.004, 0.006), (-0.55, 3.223, 1.153),
                      M["ac_led"], bevel=0.001, seg=1)
    objs["led"] = led
    return objs


# ============================================================================
# AC (final layout: on TV feature wall, right of the TV, facing +Z)
# ============================================================================
def build_ac(M):
    anchor = t2b(ANCHORS_THREE["ac"])   # (0.95, 3.34, 2.64)
    root = empty("Device_AC", location=anchor)
    root["anchor_three"] = ANCHORS_THREE["ac"]
    root["layout"] = "TV feature wall right of TV; faces +Z; width 1.05 (X), height 0.30 (Y), depth 0.22 (Z)"
    root["front_z_three"] = -3.225

    body = beveled_box("Fixture_AC_Body", (1.05, 0.22, 0.30), (0.95, 3.34, 2.64),
                       M["ac_body"], bevel=0.048, seg=7, sharp_angle=math.radians(70))
    # shallow, slightly inset front service panel to catch a soft shadow line
    front_panel = beveled_box("Fixture_AC_FrontPanel", (0.985, 0.018, 0.238), (0.95, 3.224, 2.652),
                              M["ac_body"], bevel=0.024, seg=4, sharp_angle=math.radians(70))
    # dark outlet slot + subtle louvre blades along the lower front
    vent = beveled_box("Fixture_AC_Vent", (0.905, 0.016, 0.044), (0.95, 3.217, 2.535),
                       M["ac_vent"], bevel=0.009, seg=3)
    blades = []
    for i in range(4):
        z = 2.522 + i * 0.0090
        blades.append(beveled_box(f"Fixture_AC_Louver_{i}", (0.86, 0.008, 0.0042), (0.95, 3.2085, z),
                                  M["ac_vent"], bevel=0.0014, seg=1))
    # LED display glass + emissive display plane (original 24C AUTO design)
    led_back = beveled_box("Fixture_AC_LEDBezel", (0.165, 0.006, 0.050), (1.34, 3.2185, 2.665),
                           M["ac_vent"], bevel=0.006, seg=2)
    lx0, lx1 = 1.275, 1.405
    lz0, lz1 = 2.649, 2.681
    ly = 3.214
    lv = [(lx0, ly, lz0), (lx1, ly, lz0), (lx1, ly, lz1), (lx0, ly, lz1)]
    led_plane = create_mesh_obj("Fixture_AC_LED", lv, [(0, 1, 2, 3)], M["ac_led"],
                                uvs=[(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)],
                                smooth=True, recalc=False)
    # small brass brand dot
    dot = create_uv_sphere("Fixture_AC_Mark", (1.16, 3.2155, 2.668), 0.008, M["brass_brushed"], seg=16, rings=8)

    parts = [body, front_panel, vent, led_back, led_plane, dot] + blades
    for p in parts:
        attach_baked(p, root, anchor)
    return {"root": root, "parts": parts}


# ============================================================================
# Chandelier
# ============================================================================
def build_chandelier(M):
    anchor = t2b(ANCHORS_THREE["main"])   # (-0.65, 0.85, 2.42)
    root = empty("Device_CeilingLight", location=anchor)
    root["anchor_three"] = ANCHORS_THREE["main"]
    root["globe_material"] = "M_MainLightGlow"
    cx, cy = -0.65, 0.85

    parts = []
    # ceiling canopy
    canopy = lathe("Fixture_Chandelier_Canopy", [(0.092, 3.200), (0.092, 3.186), (0.080, 3.172),
                                                 (0.045, 3.158), (0.018, 3.145), (0.011, 3.115)],
                   M["brass"], center=(cx, cy, 0.0), segments=48, u_repeat=2, v_repeat=1.0)
    parts.append(canopy)
    # slim stem with a decorative knuckle near the canopy and hub
    stem_pts = [(cx, cy, 3.15), (cx, cy, 3.02), (cx, cy, 2.86), (cx, cy, 2.75)]
    parts.append(make_tubes("Fixture_Chandelier_Stem", [{"points": stem_pts}], 0.0095, M["brass"],
                            bevel_res=3, resolution_u=1))
    parts.append(create_uv_sphere("Fixture_Chandelier_KnuckleA", (cx, cy, 3.075), 0.020, M["brass"], seg=24, rings=12))
    parts.append(create_uv_sphere("Fixture_Chandelier_Hub", (cx, cy, 2.745), 0.032, M["brass"], seg=32, rings=16))
    parts.append(create_uv_sphere("Fixture_Chandelier_HubCap", (cx, cy, 2.69), 0.016, M["brass"], seg=24, rings=12))

    # globe positions in Blender coords (Three: [x, y, z] -> [x, -z, y])
    globes = [
        # name, center, radius, arm control points
        ("A", (-0.97, 0.82, 2.31), 0.160, [
            (cx, cy, 2.735), (-0.71, 0.85, 2.725), (-0.81, 0.84, 2.69),
            (-0.92, 0.83, 2.635), (-1.02, 0.82, 2.56), (-1.00, 0.82, 2.50), (-0.97, 0.82, 2.485)]),
        ("B", (-0.60, 1.07, 2.19), 0.150, [
            (cx, cy, 2.735), (-0.64, 0.91, 2.685), (-0.62, 0.99, 2.585),
            (-0.60, 1.045, 2.47), (-0.60, 1.07, 2.375), (-0.60, 1.07, 2.35)]),
        ("C", (-0.30, 0.68, 2.43), 0.145, [
            (cx, cy, 2.735), (-0.61, 0.82, 2.73), (-0.51, 0.77, 2.705),
            (-0.41, 0.72, 2.67), (-0.33, 0.69, 2.62), (-0.30, 0.68, 2.585)]),
    ]
    for label, center, radius, ctrl in globes:
        pts = catmull_rom(ctrl, samples_per_seg=10)
        radii = [0.0115 - 0.0030 * (i / (len(pts) - 1)) for i in range(len(pts))]
        parts.append(make_tubes(f"Fixture_Chandelier_Arm{label}", [{"points": pts, "radii": radii}],
                                0.0115, M["brass"], bevel_res=3, resolution_u=1))
        gx, gy, gz = center
        # brass collar / cap over the globe
        top = gz + radius
        cap = lathe(f"Fixture_Chandelier_Collar{label}", [
            (0.010, top + 0.035), (0.030, top + 0.030), (0.043, top + 0.018),
            (0.044, top + 0.002), (0.036, top - 0.010), (0.026, top - 0.022),
            (0.018, top - 0.026)], M["brass"], center=(gx, gy, 0.0), segments=40, u_repeat=2, v_repeat=1.0)
        parts.append(cap)
        globe = create_uv_sphere(f"Fixture_Chandelier_Globe{label}", center, radius, M["main_glow"],
                                 seg=56, rings=32)
        parts.append(globe)
        # tiny brass finial underneath
        parts.append(create_uv_sphere(f"Fixture_Chandelier_Finial{label}", (gx, gy, gz - radius - 0.004),
                                      0.012, M["brass"], seg=20, rings=10))
        # drop from arm end to collar top (short)
        drop_pts = [(pts[-1][0], pts[-1][1], pts[-1][2]), (gx, gy, top + 0.03)]
        parts.append(make_tubes(f"Fixture_Chandelier_Drop{label}", [{"points": drop_pts}], 0.007, M["brass"],
                                bevel_res=2, resolution_u=1))

    for p in parts:
        attach_baked(p, root, anchor)
    return {"root": root, "parts": parts}


# ============================================================================
# Floor lamp
# ============================================================================
def build_floor_lamp(M):
    anchor = t2b(ANCHORS_THREE["floor"])   # (-2.78, -0.42, 1.58)
    root = empty("Device_FloorLamp", location=anchor)
    root["anchor_three"] = ANCHORS_THREE["floor"]
    root["glow_material"] = "M_FloorLampGlow"
    bx, by = -2.78, -0.42
    parts = []

    base = lathe("Fixture_FloorLamp_Base", [
        (0.155, 0.002), (0.168, 0.008), (0.168, 0.028), (0.156, 0.040),
        (0.080, 0.048), (0.040, 0.062), (0.026, 0.085)], M["bronze"], center=(bx, by, 0.0),
        segments=64, u_repeat=2, v_repeat=1.0)
    parts.append(base)
    ring = lathe("Fixture_FloorLamp_BaseRing", [(0.1695, 0.021), (0.171, 0.026), (0.170, 0.034), (0.168, 0.038)],
                 M["brass"], center=(bx, by, 0.0), segments=64, cap=False, u_repeat=2, v_repeat=1.0)
    parts.append(ring)
    # tapered stem
    stem_pts = [(bx, by, 0.06), (bx, by, 0.30), (bx, by, 0.75), (bx, by, 1.20), (bx, by, 1.43)]
    stem_r = [0.013, 0.0115, 0.0105, 0.0095, 0.0085]
    parts.append(make_tubes("Fixture_FloorLamp_Stem", [{"points": stem_pts, "radii": stem_r}], 0.0115,
                            M["brass"], bevel_res=3, resolution_u=1))
    for z in (0.55, 1.20):
        parts.append(create_uv_sphere(f"Fixture_FloorLamp_Collar_{int(z * 100)}", (bx, by, z), 0.018,
                                      M["brass"], seg=24, rings=12))
    # small dimmer knob
    parts.append(create_uv_sphere("Fixture_FloorLamp_Dimmer", (bx + 0.026, by, 1.06), 0.017, M["brass"],
                                  seg=24, rings=12))
    # linen drum shade (open top & bottom, with inner wall from solidify)
    shade = lathe("Fixture_FloorLamp_Shade", [
        (0.211, 1.425), (0.208, 1.432), (0.196, 1.52), (0.184, 1.62),
        (0.174, 1.70), (0.170, 1.732), (0.168, 1.738)], M["floor_glow"],
        center=(bx, by, 0.0), segments=72, u_repeat=5.0, v_repeat=2.0, cap=False,
        sharp_angle=math.radians(80))
    ensure_uv(shade)
    add_solidify(shade, thickness=0.005, offset=0.0, apply=True)
    shade.data.materials.clear()
    shade.data.materials.append(M["floor_glow"])
    for p in shade.data.polygons:
        p.use_smooth = True
    parts.append(shade)
    # brass rims at top & bottom
    for zc, rr in ((1.427, 0.212), (1.738, 0.170)):
        parts.append(lathe(f"Fixture_FloorLamp_Rim_{int(zc * 1000)}", [
            (rr - 0.004, zc - 0.008), (rr + 0.002, zc - 0.004), (rr + 0.002, zc + 0.004),
            (rr - 0.004, zc + 0.008)], M["brass"], center=(bx, by, 0.0), segments=64,
            cap=False, u_repeat=2, v_repeat=1.0))
    # bulb (warm opal) inside the shade
    parts.append(create_uv_sphere("Fixture_FloorLamp_Bulb", (bx, by, 1.57), 0.048, M["main_glow"],
                                  seg=28, rings=16))
    # finial + short top stem
    parts.append(create_uv_sphere("Fixture_FloorLamp_Finial", (bx, by, 1.765), 0.019, M["brass"], seg=24, rings=12))
    parts.append(make_tubes("Fixture_FloorLamp_TopStem", [{"points": [(bx, by, 1.735), (bx, by, 1.76)]}],
                            0.007, M["brass"], bevel_res=2, resolution_u=1))

    for p in parts:
        attach_baked(p, root, anchor)
    return {"root": root, "parts": parts}


# ============================================================================
# Entry sconce & small art frame (not interaction devices)
# ============================================================================
def build_entry_fixtures(M):
    objs = {}
    # frosted globe sconce on the vestibule back wall (x=-4.95), facing +X
    sx, sy, sz = -4.88, -2.335, 2.04
    backplate = beveled_box("Fixture_EntrySconce_Backplate", (0.024, 0.19, 0.19), (-4.936, sy, sz),
                            M["brass"], bevel=0.055, seg=5, sharp_angle=math.radians(70))
    arm = make_tubes("Fixture_EntrySconce_Arm", [{"points": [(-4.925, sy, sz), (-4.90, sy, sz + 0.02), (sx, sy, sz)]}],
                     0.010, M["brass"], bevel_res=2, resolution_u=1)
    globe = create_uv_sphere("Fixture_EntrySconce_Globe", (sx, sy, sz), 0.072, M["entry_glow"], seg=36, rings=20)
    objs["sconce"] = join_objects("Fixture_EntrySconce", [backplate, arm, globe])

    # entry artwork 'Quiet Arch': frame on x=-4.95 wall, facing +X
    fy0, fy1 = -2.665, -2.005
    fz0, fz1 = 1.02, 1.80
    fx_front = -4.895
    parts = []
    # frame bars (walnut), 0.028 wide, depth 0.040; back sits against the wall at x=-4.95
    parts.append(beveled_box("tmp_ea_b", (0.040, 0.63, 0.028), (-4.930, sy, fz0 + 0.014), M["walnut"], bevel=0.004, seg=2))
    parts.append(beveled_box("tmp_ea_t", (0.040, 0.63, 0.028), (-4.930, sy, fz1 - 0.014), M["walnut"], bevel=0.004, seg=2))
    parts.append(beveled_box("tmp_ea_l", (0.040, 0.028, fz1 - fz0), (-4.930, fy0 + 0.014, (fz0 + fz1) / 2), M["walnut"], bevel=0.004, seg=2))
    parts.append(beveled_box("tmp_ea_r", (0.040, 0.028, fz1 - fz0), (-4.930, fy1 - 0.014, (fz0 + fz1) / 2), M["walnut"], bevel=0.004, seg=2))
    frame = join_objects("Decor_Art_Entry_Frame", parts)
    uv_box(frame, 1.8, (0.13, 0.24))
    objs["entry_frame"] = frame

    ax0, ax1 = fy0 + 0.028, fy1 - 0.028
    az0, az1 = fz0 + 0.028, fz1 - 0.028
    ax = -4.942
    verts = [(ax, ax0, az0), (ax, ax1, az0), (ax, ax1, az1), (ax, ax0, az1)]
    art = create_mesh_obj("Decor_Art_Entry", verts, [(0, 1, 2, 3)], M["art_entry"],
                          uvs=[(0, 0), (1, 0), (1, 1), (0, 1)], smooth=True, recalc=False)
    objs["entry_art"] = art
    return objs
