"""Studio / preview scene helpers used only for preview renders (never exported)."""
from __future__ import annotations

import bpy
import os
import math
from math import radians, sin, cos, pi
from mathutils import Vector, Matrix


def _mat(name, color, rough=0.8, spec=0.3):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = color
    b.inputs["Roughness"].default_value = rough
    try:
        b.inputs["Specular IOR Level"].default_value = spec
    except Exception:
        pass
    return m


def _srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    c = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return (*c, 1.0)


def build_cyclorama():
    """Warm seamless studio backdrop: floor sweeping up into a curved wall behind the subject."""
    mat = _mat("M_StudioBackdrop", _srgb("#D8CDBC"), rough=0.92, spec=0.22)
    prof = []
    # floor, bending up behind the character (+Y is behind the character)
    for i in range(16):
        prof.append((-5.0 + 6.4 * i / 15, 0.0))
    R = 1.25
    cy, cz = 1.40, R
    for i in range(1, 18):
        a = -pi / 2 + (pi / 2) * i / 17
        prof.append((cy + R * cos(a), cz + R * sin(a)))
    for i in range(1, 8):
        prof.append((cy + R, cz + 2.2 * i / 7))
    xs = [-7.0 + 14.0 * i / 20 for i in range(21)]
    verts = []
    for (y, z) in prof:
        for x in xs:
            verts.append(Vector((x, y, z)))
    faces = []
    n = len(xs)
    for i in range(len(prof) - 1):
        for j in range(n - 1):
            a = i * n + j
            faces.append((a, a + 1, a + n + 1, a + n))
    me = bpy.data.meshes.new("StudioCyc")
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    ob = bpy.data.objects.new("StudioCyc", me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = True
    return ob


def add_area(name, loc, target, energy, size, color=(1, 1, 1), shape="RECTANGLE", size_y=None):
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy = energy
    ld.shape = shape
    ld.size = size
    if size_y:
        ld.size_y = size_y
    ld.color = color
    ob = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = Vector(loc)
    d = Vector(target) - Vector(loc)
    ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    return ob


def setup_studio(world_strength=0.32, quality="preview"):
    scene = bpy.context.scene
    # remove existing cameras/lights/studio objects
    for o in list(scene.objects):
        if o.type in {"CAMERA", "LIGHT"} or o.name.startswith("Studio") or o.name.startswith("Cam_") or o.name.startswith("Key") or o.name.startswith("Fill") or o.name.startswith("Rim") or o.name.startswith("Top"):
            bpy.data.objects.remove(o, do_unlink=True)
    build_cyclorama()

    world = bpy.data.worlds.get("PreviewWorld") or bpy.data.worlds.new("PreviewWorld")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.92, 0.88, 0.83, 1.0)
    bg.inputs["Strength"].default_value = world_strength
    scene.world = world

    # warm key from camera-left, high; soft fill; warm rim from behind-right
    add_area("Key", (-2.5, -3.2, 3.1), (0.0, 0.0, 1.15), 390, 2.4, (1.0, 0.925, 0.84), size_y=2.4)
    add_area("Fill", (2.9, -2.4, 1.5), (0.0, 0.0, 1.0), 52, 2.8, (0.86, 0.92, 1.0), size_y=2.8)
    add_area("Rim", (1.3, 1.55, 2.7), (0.0, -0.05, 1.25), 260, 1.7, (1.0, 0.86, 0.70), size_y=2.0)
    add_area("Top", (-0.3, -0.1, 3.4), (0.0, 0.0, 1.0), 55, 2.2, (1.0, 0.95, 0.9))

    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 72 if quality == "preview" else 128
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 2
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.22
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.compression = 20
    return scene


def make_camera(name="Cam"):
    cd = bpy.data.cameras.new(name)
    cd.sensor_fit = "VERTICAL"
    cd.sensor_height = 24.0
    cd.lens = 68.0
    ob = bpy.data.objects.new(name, cd)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.scene.camera = ob
    return ob


def aim_camera(cam, loc, target, lens=None):
    cam.location = Vector(loc)
    d = Vector(target) - Vector(loc)
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    if lens:
        cam.data.lens = lens


def render_to(path, res=(760, 1000), samples=None):
    scene = bpy.context.scene
    scene.render.resolution_x = res[0]
    scene.render.resolution_y = res[1]
    scene.render.resolution_percentage = 100
    if samples:
        scene.cycles.samples = samples
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("RENDERED", path)
