"""
Render Cycles previews from the exported GLB (re-imported, so previews validate the deliverable).

Usage:
    & '.tools/blender/blender.exe' -b -P tools/blender/room/render_previews.py -- --mode day --res 1600x1000 --samples 128
    ... --mode night
    ... --mode detail_sofa | detail_tv | detail_art | detail_window | wide
Outputs go to docs/previews/room-*.png (hero: room-day.png / room-night.png).
"""
from __future__ import annotations

import argparse
import math
import os
import sys
import time
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[3]
GLB = ROOT / "public" / "assets" / "room" / "living-room.glb"
HDRI = ROOT / "public" / "assets" / "hdri"
OUT = ROOT / "docs" / "previews"
TV_ART = OUT / "room-tv-art.jpg"
OUT.mkdir(parents=True, exist_ok=True)


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hexlin(h):
    h = h.lstrip("#")
    return tuple(srgb_to_linear(int(h[i:i + 2], 16) / 255.0) for i in (0, 2, 4))


def aim(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def setup_render(res, samples, exposure=0.0, look="AgX - Medium High Contrast"):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = (d.type == "OPTIX")
    sc.cycles.device = "GPU"
    sc.cycles.samples = samples
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.02
    sc.cycles.use_denoising = True
    try:
        sc.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass
    sc.cycles.max_bounces = 10
    sc.cycles.diffuse_bounces = 4
    sc.cycles.glossy_bounces = 5
    sc.cycles.transmission_bounces = 6
    sc.cycles.transparent_max_bounces = 12
    sc.cycles.sample_clamp_indirect = 8.0
    sc.cycles.use_fast_gi = False
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    sc.render.image_settings.color_depth = "8"
    sc.render.image_settings.compression = 20
    sc.view_settings.view_transform = "AgX"
    try:
        sc.view_settings.look = look
    except Exception:
        sc.view_settings.look = "None"
    sc.view_settings.exposure = exposure
    sc.view_settings.gamma = 1.0
    sc.render.threads_mode = "AUTO"


def setup_world(mode, rot_deg, cam_strength, env_strength):
    world = bpy.data.worlds.new("PreviewWorld")
    world.use_nodes = True
    bpy.context.scene.world = world
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    tex = nt.nodes.new("ShaderNodeTexEnvironment")
    tex.image = bpy.data.images.load(str(HDRI / ("day.hdr" if mode == "day" else "night.hdr")))
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(rot_deg))
    nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
    bg_cam = nt.nodes.new("ShaderNodeBackground")
    bg_cam.inputs["Strength"].default_value = cam_strength
    bg_env = nt.nodes.new("ShaderNodeBackground")
    bg_env.inputs["Strength"].default_value = env_strength
    nt.links.new(tex.outputs["Color"], bg_cam.inputs["Color"])
    nt.links.new(tex.outputs["Color"], bg_env.inputs["Color"])
    lp = nt.nodes.new("ShaderNodeLightPath")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs["Fac"])
    nt.links.new(bg_env.outputs["Background"], mix.inputs[1])
    nt.links.new(bg_cam.outputs["Background"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])


def add_camera(preset):
    presets = {
        # matches runtime ROOM_CAMERA ([3.1, 2.0, 3.35] -> [-0.4, 1.05, -0.9], vertical fov 45)
        "hero": {"pos": (3.10, 2.00, 3.35), "target": (-0.40, 1.05, -0.90), "fov": 45.0, "shift": 0.0},
        # alternate wide two-point view from the opposite front corner, still looking toward the TV wall/window
        "wide": {"pos": (2.95, 1.72, 3.82), "target": (-0.55, 1.02, -1.05), "fov": 54.0, "shift": 0.0},
        # close-up of the sofa, cushions, window & curtain from the TV side (validates the front of the sofa)
        "detail_sofa": {"pos": (0.30, 1.62, -2.65), "target": (-0.65, 0.82, 1.00), "fov": 58.0, "shift": 0.0},
        # TV wall, AC, console and objects
        "detail_tv": {"pos": (1.95, 1.62, -0.10), "target": (-0.35, 1.63, -3.35), "fov": 48.0, "shift": 0.0},
        # right-wall artwork, armchair & side table
        "detail_art": {"pos": (0.10, 1.55, 2.55), "target": (3.86, 1.35, 0.30), "fov": 48.0, "shift": 0.0},
        # window wall, curtains, plant and floor lamp
        "detail_window": {"pos": (1.35, 1.55, 0.75), "target": (-3.75, 1.35, -1.05), "fov": 50.0, "shift": 0.0},
        # coffee table / chandelier detail
        "detail_table": {"pos": (0.75, 1.40, 1.65), "target": (-0.68, 1.42, -0.85), "fov": 46.0, "shift": 0.0},
    }
    p = presets[preset]
    cd = bpy.data.cameras.new("PreviewCam")
    cd.sensor_fit = "VERTICAL"
    cd.sensor_height = 24.0
    cd.lens = 24.0 / (2.0 * math.tan(math.radians(p["fov"] / 2.0)))
    cam = bpy.data.objects.new("PreviewCam", cd)
    bpy.context.scene.collection.objects.link(cam)
    # Three -> Blender
    cam.location = (p["pos"][0], -p["pos"][2], p["pos"][1])
    tgt = Vector((p["target"][0], -p["target"][2], p["target"][1]))
    aim(cam, tgt)
    bpy.context.scene.camera = cam
    return cam


def add_area(name, loc, target, size_x, size_y, power, color, shape="RECTANGLE"):
    data = bpy.data.lights.new(name, "AREA")
    data.shape = shape
    data.size = size_x
    if shape == "RECTANGLE":
        data.size_y = size_y
    data.energy = power
    data.color = hexlin(color)
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    aim(obj, target)
    return obj


def add_point(name, loc, power, color, radius=0.10):
    data = bpy.data.lights.new(name, "POINT")
    data.energy = power
    data.color = hexlin(color)
    data.shadow_soft_size = radius
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    return obj


def add_sun(name, loc, target, power, color, angle_deg=2.4):
    data = bpy.data.lights.new(name, "SUN")
    data.energy = power
    data.color = hexlin(color)
    data.angle = math.radians(angle_deg)
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    aim(obj, target)
    return obj


def setup_compositor():
    sc = bpy.context.scene
    sc.use_nodes = True
    nt = sc.node_tree
    nt.nodes.clear()
    rl = nt.nodes.new("CompositorNodeRLayers")
    glare = nt.nodes.new("CompositorNodeGlare")
    glare.glare_type = "FOG_GLOW"
    glare.quality = "HIGH"
    glare.threshold = 1.35
    glare.size = 6
    try:
        glare.mix = -0.88
    except Exception:
        pass
    comp = nt.nodes.new("CompositorNodeComposite")
    nt.links.new(rl.outputs["Image"], glare.inputs["Image"])
    nt.links.new(glare.outputs["Image"], comp.inputs["Image"])


def preview_curtains(mode="day", open_amount=0.65):
    """Preview an open curtain state (the GLB ships the contract's closed geometry, scale=1)."""
    scale_z = 0.18 + 0.82 * (1.0 - open_amount)
    for name in ("Curtain_Left", "Curtain_Right"):
        o = bpy.data.objects.get(name)
        if o:
            o.scale.y = scale_z
    # make the sheer lighter in stills so the HDRI reads clearly through the glass
    m = bpy.data.materials.get("M_Sheer_Linen")
    if m and m.use_nodes:
        b = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if b:
            b.inputs["Alpha"].default_value = 0.19 if mode == "day" else 0.085


def tweak_materials(mode):
    mats = bpy.data.materials
    glow = {
        "M_MainLightGlow": ("#ffd2a1", 11.0 if mode == "day" else 30.0),
        "M_FloorLampGlow": ("#ffc88a", 6.0 if mode == "day" else 18.0),
        "M_CoveGlow_Warm": ("#ffd2a2", 5.0 if mode == "day" else 7.0),
        "M_EntryGlow_Warm": ("#ffd2a2", 6.0 if mode == "day" else 10.0),
        "M_AC_LED": ("#b9edf6", 2.4 if mode == "day" else 3.2),
    }
    for name, (hexc, strength) in glow.items():
        m = mats.get(name)
        if not m or not m.use_nodes:
            continue
        bsdf = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue
        col = hexlin(hexc)
        bsdf.inputs["Emission Color"].default_value = (*col, 1.0)
        bsdf.inputs["Emission Strength"].default_value = strength

    # TV: preview-only artwork emission (the delivered GLB ships with the screen off; runtime swaps the material)
    tv = mats.get("M_TV_Screen")
    if tv and tv.use_nodes:
        nt = tv.node_tree
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf:
            bsdf.inputs["Base Color"].default_value = (0.002, 0.002, 0.003, 1.0)
            bsdf.inputs["Roughness"].default_value = 0.235
            bsdf.inputs["Metallic"].default_value = 0.0
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.22
            img = bpy.data.images.load(str(TV_ART))
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.image = img
            tex.interpolation = "Linear"
            tex.location = (-420, 120)
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = 2.0 if mode == "day" else 3.4


def build_lights(mode, preset):
    # positions in Blender coordinates; Three -> Blender = (x, -z, y)
    if mode == "day":
        setup_world("day", rot_deg=45.0, cam_strength=0.94, env_strength=0.52)
        add_sun("Sun_Window", (-7.4, -2.3, 5.6), (-0.4, 0.6, 0.7), 3.1, "#fff7ea", 2.8)
        add_area("Window_Key", (-3.82, -1.10, 1.88), (-0.3, 0.6, 1.1), 3.0, 2.3, 300, "#fff8ee")
        add_area("Room_Fill", (2.70, -3.55, 2.45), (-0.55, 0.55, 1.10), 3.2, 2.4, 42, "#fffaf4")
        add_area("Ceiling_Bounce", (-0.4, 0.0, 3.08), (-0.4, 0.0, 0.0), 3.6, 3.6, 22, "#fff2e6")
        add_area("TV_Wall_Wash", (-0.55, 2.62, 3.10), (-0.55, 3.38, 1.8), 2.6, 0.22, 11, "#ffeedd")
        add_area("Art_Wash", (2.55, -0.95, 2.95), (3.86, -0.95, 1.72), 0.9, 0.7, 26, "#fff4e6")
        add_area("Console_LED", (-0.55, 2.80, 0.17), (-0.55, 2.55, 0.0), 2.8, 0.22, 10, "#ffd2a2")
        add_area("Cove_Slot", (-0.55, 2.93, 3.12), (-0.55, 2.93, 0.0), 2.8, 0.14, 8, "#ffd2a2")
        add_point("Chandelier_Key", (-0.65, 0.85, 2.18), 30, "#ffd2a1", 0.14)
        add_point("FloorLamp_Key", (-2.72, -0.42, 1.64), 20, "#ffc383", 0.12)
        add_point("TV_Spill", (-0.55, 2.58, 1.55), 9, "#ffb188", 0.3)
        add_point("Hall_Key", (-4.46, -2.35, 1.88), 13, "#ffd6a6", 0.12)
    else:
        _nc = float(os.environ.get("ASB_NIGHT_CAM", "0.82"))
        _nr = float(os.environ.get("ASB_NIGHT_ROT", "18"))
        setup_world("night", rot_deg=_nr, cam_strength=_nc, env_strength=0.028)
        add_sun("Moon_Window", (-7.4, -2.3, 5.6), (-0.3, 0.6, 0.6), 0.025, "#a5b8e8", 3.0)
        # no area light in front of the glass at night: it would wash out the deep-blue HDRI sky visible through the window
        add_area("Room_Fill", (2.70, -3.55, 2.45), (-0.55, 0.55, 1.10), 3.2, 2.4, 1.6, "#ffe4cb")
        add_area("Art_Wash", (2.55, -0.95, 2.95), (3.86, -0.95, 1.72), 0.9, 0.7, 4.5, "#ffe4c8")
        add_area("Console_LED", (-0.55, 2.80, 0.17), (-0.55, 2.55, 0.0), 2.8, 0.22, 11, "#ffd2a2")
        add_area("Cove_Slot", (-0.55, 2.93, 3.12), (-0.55, 2.93, 0.0), 2.8, 0.14, 8, "#ffd2a2")
        add_point("Chandelier_Key", (-0.65, 0.85, 2.18), 52, "#ffd2a1", 0.16)
        add_point("FloorLamp_Key", (-2.72, -0.42, 1.64), 34, "#ffc383", 0.13)
        add_point("TV_Spill", (-0.55, 2.58, 1.55), 14, "#ff9a62", 0.35)
        add_point("Hall_Key", (-4.46, -2.35, 1.88), 17, "#ffd6a6", 0.12)
    if preset in ("detail_sofa", "detail_window"):
        # gentle front fill for the reverse angle
        add_area("Reverse_Fill", (1.7, 2.0, 2.5), (-0.8, -0.8, 1.0), 2.6, 2.0, 30 if mode == "day" else 3.0, "#fff2e2")


PRESET_OUT = {
    "hero": "room-{mode}.png",
    "wide": "room-{mode}-wide.png",
    "detail_sofa": "room-detail-sofa-{mode}.png",
    "detail_tv": "room-detail-tv-{mode}.png",
    "detail_art": "room-detail-art-{mode}.png",
    "detail_window": "room-detail-window-{mode}.png",
    "detail_table": "room-detail-table-{mode}.png",
}


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", default="day", choices=["day", "night"])
    ap.add_argument("--preset", default="hero")
    ap.add_argument("--res", default="1600x1000")
    ap.add_argument("--samples", type=int, default=128)
    ap.add_argument("--out", default="")
    ap.add_argument("--exposure", type=float, default=None)
    ap.add_argument("--suffix", default="")
    args = ap.parse_args(argv)
    preset = args.preset
    if preset not in PRESET_OUT:
        raise SystemExit(f"unknown preset {preset}")
    res = tuple(int(x) for x in args.res.lower().split("x"))
    t0 = time.time()

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(GLB))
    print(f"[preview] imported GLB in {time.time() - t0:.1f}s, objects={len(bpy.data.objects)}", flush=True)

    exposure = args.exposure if args.exposure is not None else (0.0 if args.mode == "day" else 0.12)
    if args.exposure is None and preset in ("detail_sofa", "detail_window"):
        exposure -= 0.30
    setup_render(res, args.samples, exposure=exposure)
    setup_world("day" if args.mode == "day" else "night", 45.0 if args.mode == "day" else 18.0, 0.9, 0.6)
    preview_curtains(args.mode, 0.65)
    # In Cycles the thin sheer scatters interior light much more strongly than in WebGL and washes out
    # the deep-blue night HDRI, so it is hidden only in the night stills (the GLB keeps Sheer_Curtain).
    if args.mode == "night":
        ob = bpy.data.objects.get("Sheer_Curtain")
        if ob:
            ob.hide_render = True
    for nm in [s.strip() for s in os.environ.get("ASB_HIDE", "").split(",") if s.strip()]:
        ob = bpy.data.objects.get(nm)
        if ob:
            ob.hide_render = True
    tweak_materials(args.mode)
    build_lights(args.mode, preset)
    add_camera(preset)
    setup_compositor()

    out = Path(args.out) if args.out else OUT / (PRESET_OUT[preset].format(mode=args.mode).replace(".png", args.suffix + ".png"))
    bpy.context.scene.render.filepath = str(out)
    bpy.ops.render.render(write_still=True)
    print(f"[preview] wrote {out} ({out.stat().st_size / 1e6:.2f} MB) in {time.time() - t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()
