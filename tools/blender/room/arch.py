"""Architecture: floor, walls, window, door/vestibule, TV slat feature wall, ceiling details."""
from __future__ import annotations

import math
import random

from roomlib import (beveled_box, create_mesh_obj, join_objects, uv_box, uv_planar,
                     create_uv_sphere)


def _box(name, bounds, mat, bevel=0.0, seg=2, uv_scale=None, uv_offset=(0.0, 0.0)):
    x0, x1, y0, y1, z0, z1 = bounds
    o = beveled_box(name, (x1 - x0, y1 - y0, z1 - z0), ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2),
                    mat, bevel=bevel, seg=seg)
    if uv_scale is not None:
        uv_box(o, uv_scale, uv_offset)
    return o


def build_architecture(M):
    objs = {}

    # ------------------------------------------------------------------ floor
    floor = beveled_box("Architecture_Floor", (8.14, 7.40, 0.06), (-0.01, -0.30, -0.03),
                        M["floor"], bevel=0.004, seg=2)
    uv_box(floor, 3.4, (0.13, 0.37))
    objs["floor"] = floor

    efloor = beveled_box("Architecture_EntryFloor", (0.92, 0.97, 0.06), (-4.505, -2.335, -0.03),
                         M["floor"], bevel=0.0)
    uv_box(efloor, 3.4, (2.15, 0.83))
    objs["entry_floor"] = efloor

    # ---------------------------------------------------------------- ceiling
    ceil = beveled_box("Architecture_Ceiling", (8.14, 7.40, 0.14), (-0.01, -0.30, 3.27),
                       M["wall"], bevel=0.0)
    uv_box(ceil, 3.6, (0.42, 0.18))
    objs["ceiling"] = ceil

    # recessed linear slot with warm diffuser above the TV wall
    slot = beveled_box("Architecture_Ceiling_CoveSlot", (3.10, 0.060, 0.016), (-0.55, 2.93, 3.198),
                       M["black_metal"], bevel=0.006, seg=2)
    glow = beveled_box("Architecture_Ceiling_CoveGlow", (2.94, 0.022, 0.008), (-0.55, 2.93, 3.190),
                       M["cove_glow"], bevel=0.002, seg=1)
    objs["ceiling_slot"] = slot
    objs["ceiling_glow"] = glow

    # ------------------------------------------------------------------ walls
    tv_wall = _box("Architecture_Wall_TV", (-3.90, 3.90, 3.40, 3.58, 0.0, 3.20), M["wall"],
                   bevel=0.008, uv_scale=3.6, uv_offset=(0.21, 0.11))
    right_wall = _box("Architecture_Wall_Right", (3.90, 4.06, -4.00, 3.40, 0.0, 3.20), M["wall"],
                      bevel=0.008, uv_scale=3.6, uv_offset=(0.52, 0.73))
    objs["wall_tv"] = tv_wall
    objs["wall_right"] = right_wall

    # window wall: pieces cut around the large 3-pane window (and entry door)
    left_pieces = []
    left_segments = [
        # x0, x1, y0, y1, z0, z1
        (-4.08, -3.90, -4.00, -2.82, 0.00, 3.20),   # front pier beside entry door
        (-4.08, -3.90, -2.82, -1.85, 2.40, 3.20),   # above entry door
        (-4.08, -3.90, -1.85, -0.75, 0.00, 3.20),   # pier between door and window
        (-4.08, -3.90, -0.75, 3.05, 0.00, 0.10),    # under window
        (-4.08, -3.90, -0.75, 3.05, 2.95, 3.20),    # above window
        (-4.08, -3.90, 3.05, 3.40, 0.00, 3.20),     # rear pier
    ]
    for i, b in enumerate(left_segments):
        o = _box(f"tmp_left_{i}", b, M["wall"], bevel=0.0)
        uv_box(o, 3.6, (0.68 + 0.037 * i, 0.31 + 0.021 * i))
        left_pieces.append(o)
    objs["wall_window"] = join_objects("Architecture_Wall_Window", left_pieces)

    # --------------------------------------------------------------- skirting
    skirt = []
    # TV wall
    skirt.append(_box("tmp_skirt_tv", (-3.90, 3.90, 3.382, 3.400, 0.0, 0.095), M["skirting"], bevel=0.006))
    # right wall
    skirt.append(_box("tmp_skirt_right", (3.882, 3.90, -4.00, 3.40, 0.0, 0.095), M["skirting"], bevel=0.006))
    # window wall pieces (leave the door opening clear)
    skirt.append(_box("tmp_skirt_l1", (-3.90, -3.882, -4.00, -2.87, 0.0, 0.095), M["skirting"], bevel=0.006))
    skirt.append(_box("tmp_skirt_l2", (-3.90, -3.882, -1.80, 3.40, 0.0, 0.095), M["skirting"], bevel=0.006))
    objs["skirting"] = join_objects("Architecture_Skirting", skirt)

    # ---------------------------------------------------------------- window
    # opening in Blender coordinates: y in [-0.75, 3.05], z in [0.10, 2.95]
    fx0, fx1 = -4.025, -3.925
    fy0, fy1 = -0.76, 3.06
    fz0, fz1 = 0.10, 2.96
    bar = 0.048
    frame_parts = []
    # outer frame
    frame_parts.append(_box("tmp_wf_bot", (fx0, fx1, fy0, fy1, fz0, fz0 + bar), M["black_metal"], bevel=0.003))
    frame_parts.append(_box("tmp_wf_top", (fx0, fx1, fy0, fy1, fz1 - bar, fz1), M["black_metal"], bevel=0.003))
    frame_parts.append(_box("tmp_wf_l", (fx0, fx1, fy0, fy0 + bar, fz0, fz1), M["black_metal"], bevel=0.003))
    frame_parts.append(_box("tmp_wf_r", (fx0, fx1, fy1 - bar, fy1, fz0, fz1), M["black_metal"], bevel=0.003))
    # two vertical mullions at Three z=-1.78 and -0.52 => Blender y=1.78 and 0.52
    for my in (0.52, 1.78):
        frame_parts.append(_box("tmp_wf_m", (fx0 + 0.008, fx1 - 0.008, my - 0.017, my + 0.017,
                                              fz0 + bar, fz1 - bar), M["black_metal"], bevel=0.002))
    # horizontal transom at Three y=2.38 => Blender z=2.38
    frame_parts.append(_box("tmp_wf_t", (fx0 + 0.008, fx1 - 0.008, fy0 + bar, fy1 - bar,
                                          2.38 - 0.016, 2.38 + 0.016), M["black_metal"], bevel=0.002))
    objs["window_frame"] = join_objects("Architecture_Window_Frame", frame_parts)

    # glass panes at x = -3.975, normal +X (room side)
    gx = -3.975
    y_edges = [fy0 + bar, 0.52 - 0.017, 0.52 + 0.017, 1.78 - 0.017, 1.78 + 0.017, fy1 - bar]
    z_edges = [fz0 + bar, 2.38 - 0.016, 2.38 + 0.016, fz1 - bar]
    verts, faces, uvs = [], [], []
    for iy in range(3):
        ya, yb = y_edges[2 * iy], y_edges[2 * iy + 1]
        for iz in range(2):
            za, zb = z_edges[2 * iz], z_edges[2 * iz + 1]
            base = len(verts)
            verts += [(gx, ya, za), (gx, yb, za), (gx, yb, zb), (gx, ya, zb)]
            faces.append((base, base + 1, base + 2, base + 3))
            uvs += [(0, 0), (1, 0), (1, 1), (0, 1)]
    glass = create_mesh_obj("Window_Glass", verts, faces, M["glass"], uvs=uvs, smooth=True, recalc=False)
    objs["window_glass"] = glass

    # stone window sill, extends 20 cm into the room
    sill = _box("Architecture_Window_Sill", (-4.08, -3.70, -0.80, 3.10, 0.085, 0.135),
                M["travertine"], bevel=0.012, seg=3)
    uv_box(sill, 1.7, (0.21, 0.31))
    objs["window_sill"] = sill

    # slim tracks for thick and sheer curtains
    track_parts = []
    track_parts.append(_box("tmp_trk1", (-3.635, -3.565, -0.92, 3.18, 3.056, 3.096), M["bronze"], bevel=0.004))
    track_parts.append(_box("tmp_trk2", (-3.765, -3.725, -0.92, 3.18, 3.066, 3.096), M["bronze"], bevel=0.004))
    for by in (3.02, 1.10, -0.82):
        track_parts.append(_box(f"tmp_trk_br{by}", (-3.625, -3.575, by - 0.012, by + 0.012, 3.09, 3.20),
                                M["bronze"], bevel=0.002))
    objs["curtain_track"] = join_objects("Fixture_Curtain_Track", track_parts)

    # -------------------------------------------------------------- entry door
    # oak/walnut reveal lining through the 18 cm wall + chunky casing on room side
    casing = []
    # reveal liners
    casing.append(_box("tmp_dc_l1", (-4.10, -3.88, -2.82, -2.775, 0.0, 2.40), M["walnut"], bevel=0.004))
    casing.append(_box("tmp_dc_l2", (-4.10, -3.88, -1.895, -1.85, 0.0, 2.40), M["walnut"], bevel=0.004))
    casing.append(_box("tmp_dc_top", (-4.10, -3.88, -2.82, -1.85, 2.36, 2.40), M["walnut"], bevel=0.004))
    # room-side architrave
    casing.append(_box("tmp_dc_j1", (-3.90, -3.855, -2.885, -2.79, 0.0, 2.40), M["walnut"], bevel=0.007))
    casing.append(_box("tmp_dc_j2", (-3.90, -3.855, -1.88, -1.785, 0.0, 2.40), M["walnut"], bevel=0.007))
    casing.append(_box("tmp_dc_h", (-3.90, -3.855, -2.885, -1.785, 2.37, 2.465), M["walnut"], bevel=0.007))
    door_trim = join_objects("Architecture_Door_Casing", casing)
    uv_box(door_trim, 1.8, (0.27, 0.15))
    objs["door_casing"] = door_trim

    # bronze threshold plate (flush, 3 mm)
    th = _box("Architecture_Door_Threshold", (-4.09, -3.86, -2.815, -1.855, 0.0, 0.004),
              M["bronze"], bevel=0.002)
    objs["door_threshold"] = th

    # -------------------------------------------------------- vestibule shell
    vest = []
    vest.append(_box("tmp_v_back", (-4.99, -4.95, -2.84, -1.83, 0.0, 2.40), M["wall"], bevel=0.0))
    vest.append(_box("tmp_v_s1", (-4.95, -4.08, -2.84, -2.82, 0.0, 2.40), M["wall"], bevel=0.0))
    vest.append(_box("tmp_v_s2", (-4.95, -4.08, -1.85, -1.83, 0.0, 2.40), M["wall"], bevel=0.0))
    vest_obj = join_objects("Architecture_Entry_Walls", vest)
    uv_box(vest_obj, 3.2, (0.11, 0.47))
    objs["entry_walls"] = vest_obj

    eceil = _box("Architecture_Entry_Ceiling", (-4.95, -4.08, -2.84, -1.83, 2.40, 2.46), M["wall"], bevel=0.0)
    uv_box(eceil, 3.2, (0.4, 0.2))
    objs["entry_ceiling"] = eceil

    # slim walnut skirting in vestibule
    vs = []
    vs.append(_box("tmp_vsk1", (-4.95, -4.08, -2.82, -2.804, 0.0, 0.09), M["walnut"], bevel=0.004))
    vs.append(_box("tmp_vsk2", (-4.95, -4.08, -1.866, -1.85, 0.0, 0.09), M["walnut"], bevel=0.004))
    vs.append(_box("tmp_vsk3", (-4.95, -4.934, -2.82, -1.85, 0.0, 0.09), M["walnut"], bevel=0.004))
    objs["entry_skirting"] = join_objects("Architecture_Entry_Skirting", vs)

    # ----------------------------------------------------- TV slat feature wall
    px0, px1 = -2.60, 1.50
    pz0, pz1 = 0.04, 3.12
    # dark acoustic felt backing
    backing = _box("Architecture_TV_SlatBacking", (px0, px1, 3.384, 3.400, pz0, pz1), M["felt"], bevel=0.0)
    objs["slat_backing"] = backing

    # 43 vertical walnut battens, each with its own grain offset
    slats = []
    n_slats = 43
    pitch = (px1 - px0) / n_slats
    sw = 0.052
    for i in range(n_slats):
        cx = px0 + pitch * (i + 0.5)
        o = beveled_box(f"tmp_slat_{i}", (sw, 0.072, 3.07), (cx, 3.351, (pz0 + pz1) / 2),
                        M["walnut"], bevel=0.0065, seg=2, sharp_angle=math.radians(42))
        uv_box(o, 1.8, ((i * 0.173 + 0.12) % 0.9, (i * 0.091 + 0.07) % 0.9))
        slats.append(o)
    objs["slat_wall"] = join_objects("Architecture_TV_SlatWall", slats)

    # slim brass perimeter trim framing the slat panel
    trims = []
    ty0, ty1 = 3.302, 3.322
    trims.append(_box("tmp_trim_l", (px0 - 0.016, px0 + 0.002, ty0, ty1, pz0 - 0.006, pz1 + 0.004), M["brass"], bevel=0.003))
    trims.append(_box("tmp_trim_r", (px1 - 0.002, px1 + 0.016, ty0, ty1, pz0 - 0.006, pz1 + 0.004), M["brass"], bevel=0.003))
    trims.append(_box("tmp_trim_t", (px0 - 0.016, px1 + 0.016, ty0, ty1, pz1 - 0.002, pz1 + 0.014), M["brass"], bevel=0.003))
    trims.append(_box("tmp_trim_b", (px0 - 0.016, px1 + 0.016, ty0, ty1, pz0 - 0.016, pz0 - 0.002), M["brass"], bevel=0.003))
    objs["slat_trim"] = join_objects("Architecture_TV_BrassTrim", trims)

    # small wooden return / shadow strip on the right of the panel for depth
    return_strip = _box("Architecture_TV_PanelReturn", (1.505, 1.535, 3.36, 3.40, pz0, pz1), M["walnut"], bevel=0.004)
    uv_box(return_strip, 1.8, (0.42, 0.2))
    objs["slat_return"] = return_strip

    return objs
