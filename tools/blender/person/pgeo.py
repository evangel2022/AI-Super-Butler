"""Low-level procedural modelling helpers + original PBR materials for Person_Main.

All geometry is generated analytically in metres, Blender Z-up, character faces -Y
(which becomes +Z after glTF Y-up export).  Nothing is imported from external assets.
"""
from __future__ import annotations

import bpy
import bmesh
import math
import os
from math import pi, sin, cos, radians, sqrt, exp, atan2, acos, asin
from mathutils import Vector, Matrix, Quaternion

HERE = os.path.dirname(os.path.abspath(__file__))
TEX_DIR = os.path.join(HERE, "textures")


# ------------------------------------------------------------------ math utils
def clamp(x, a=0.0, b=1.0):
    return a if x < a else b if x > b else x


def ss(a, b, x):
    """smoothstep; works with a > b as well (descending)."""
    if a == b:
        return 1.0 if x >= b else 0.0
    t = clamp((x - a) / (b - a))
    return t * t * (3.0 - 2.0 * t)


def sss(a, b, x):
    """smootherstep."""
    if a == b:
        return 1.0 if x >= b else 0.0
    t = clamp((x - a) / (b - a))
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)


def lerp(a, b, t):
    return a + (b - a) * t


def srgb_to_linear(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_lin(h, alpha=1.0):
    h = h.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), alpha)


# ------------------------------------------------------------------ materials
MATS = {}


def make_mat(name, base, rough=0.5, metallic=0.0, tex=None, nrm=None, nrm_strength=1.0,
             subsurface=0.0, spec=0.5, emission=None, sheen=0.0, coat=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = base
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    try:
        bsdf.inputs["Specular IOR Level"].default_value = spec
    except Exception:
        pass
    if subsurface > 0:
        try:
            bsdf.inputs["Subsurface Weight"].default_value = subsurface
            bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.42, 0.26)
            bsdf.inputs["Subsurface Scale"].default_value = 0.018
        except Exception:
            pass
    if "Sheen Weight" in bsdf.inputs and sheen > 0:
        try:
            bsdf.inputs["Sheen Weight"].default_value = sheen
            bsdf.inputs["Sheen Roughness"].default_value = 0.6
            bsdf.inputs["Sheen Tint"].default_value = (1.0, 0.92, 0.82, 1.0)
        except Exception:
            pass
    if coat > 0:
        try:
            bsdf.inputs["Coat Weight"].default_value = coat
            bsdf.inputs["Coat Roughness"].default_value = 0.15
        except Exception:
            pass
    if tex:
        img = bpy.data.images.load(os.path.join(TEX_DIR, tex), check_existing=True)
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = img
        node.location = (-520, 260)
        node.label = tex
        nt.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
    if nrm:
        img = bpy.data.images.load(os.path.join(TEX_DIR, nrm), check_existing=True)
        img.colorspace_settings.name = "Non-Color"
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = img
        node.location = (-560, -160)
        node.label = nrm
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.location = (-260, -160)
        nm.inputs["Strength"].default_value = nrm_strength
        nt.links.new(node.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    if emission:
        bsdf.inputs["Emission Color"].default_value = emission[0]
        bsdf.inputs["Emission Strength"].default_value = emission[1]
    mat.diffuse_color = base
    MATS[name] = mat
    return mat


def build_materials():
    M = {}
    # skin / face
    M["Skin"] = make_mat("M_Person_Skin", hex_lin("#CE987E"), rough=0.50, subsurface=0.12, spec=0.42)
    M["SkinShade"] = make_mat("M_Person_SkinShade", hex_lin("#AC7660"), rough=0.55, spec=0.35)
    M["Lips"] = make_mat("M_Person_Lips", hex_lin("#A95D5A"), rough=0.36, spec=0.55)
    M["MouthLine"] = make_mat("M_Person_MouthLine", hex_lin("#693A36"), rough=0.55)
    M["Hair"] = make_mat("M_Person_Hair", hex_lin("#221714"), rough=0.47, spec=0.45)
    M["HairTie"] = make_mat("M_Person_HairTie", hex_lin("#3B2B23"), rough=0.62)
    M["Brow"] = make_mat("M_Person_Brow", hex_lin("#2E201A"), rough=0.60)
    M["Lash"] = make_mat("M_Person_Lash", hex_lin("#191210"), rough=0.55)
    M["EyeWhite"] = make_mat("M_Person_EyeWhite", hex_lin("#E8E2DA"), rough=0.14, spec=0.6)
    M["Iris"] = make_mat("M_Person_Iris", hex_lin("#5B3A24"), rough=0.20, spec=0.65)
    M["Pupil"] = make_mat("M_Person_Pupil", hex_lin("#0D0A09"), rough=0.14, spec=0.6)
    # clothing
    M["Sweater"] = make_mat("M_Person_Sweater", hex_lin("#CBBCA8"), rough=0.88,
                            tex="knit_albedo.png", nrm="knit_normal.png", nrm_strength=0.70,
                            sheen=0.35, spec=0.32)
    M["Pants"] = make_mat("M_Person_Pants", hex_lin("#383B30"), rough=0.84,
                          tex="pants_albedo.png", nrm="pants_normal.png", nrm_strength=0.42,
                          sheen=0.15, spec=0.32)
    M["ShoeUpper"] = make_mat("M_Person_ShoeUpper", hex_lin("#DAD0BF"), rough=0.60, nrm="suede_normal.png",
                              nrm_strength=0.45, spec=0.42)
    M["ShoeSuede"] = make_mat("M_Person_ShoeSuede", hex_lin("#BEA786"), rough=0.80, nrm="suede_normal.png",
                              nrm_strength=0.7, spec=0.3)
    M["ShoeSole"] = make_mat("M_Person_ShoeSole", hex_lin("#ECE4D5"), rough=0.52, spec=0.45)
    M["ShoeGum"] = make_mat("M_Person_ShoeGum", hex_lin("#A9835B"), rough=0.68, spec=0.35)
    M["Laces"] = make_mat("M_Person_Laces", hex_lin("#F3EEE4"), rough=0.82, spec=0.3)
    M["Gold"] = make_mat("M_Person_Gold", hex_lin("#C9A55E"), rough=0.28, metallic=1.0, spec=0.5)
    return M


# ------------------------------------------------------------------ mesh helpers
def make_obj(name, verts, faces, mat, wfn=None, uvs=None, smooth=True, recalc=True, collection=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    mesh.update()
    if uvs is not None:
        layer = mesh.uv_layers.new(name="UVMap")
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                layer.data[li].uv = uvs[mesh.loops[li].vertex_index]
    obj = bpy.data.objects.new(name, mesh)
    (collection or bpy.context.scene.collection).objects.link(obj)
    obj.data.materials.append(mat)
    if recalc:
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
    for p in mesh.polygons:
        p.use_smooth = smooth
    if wfn is not None:
        assign_weights(obj, wfn)
    return obj


def assign_weights(obj, wfn):
    vgs = {}
    for i, v in enumerate(obj.data.vertices):
        w = wfn(v.co)
        s = sum(w.values())
        if s <= 1e-9:
            w = {"Hips": 1.0}
            s = 1.0
        for k, val in w.items():
            if val <= 1e-5:
                continue
            vg = vgs.get(k)
            if vg is None:
                vg = obj.vertex_groups.get(k) or obj.vertex_groups.new(name=k)
                vgs[k] = vg
            vg.add([i], val / s, "REPLACE")


def loft_rings(rings, cap_start=True, cap_end=True, uv_rows=None):
    """Build verts/faces/uvs from a list of closed rings with equal point counts."""
    n = len(rings[0])
    m = len(rings)
    verts = []
    for r in rings:
        verts.extend(Vector(p) for p in r)
    faces = []
    for i in range(m - 1):
        a = i * n
        b = (i + 1) * n
        for j in range(n):
            j2 = (j + 1) % n
            faces.append((a + j, a + j2, b + j2, b + j))
    uvs = None
    if uv_rows is not None:
        uvs = []
        for row in uv_rows:
            uvs.extend(row)
    if cap_start:
        c = sum((Vector(p) for p in rings[0]), Vector()) / n
        ci = len(verts)
        verts.append(c)
        if uvs is not None:
            uvs.append((0.5, 0.0))
        for j in range(n):
            j2 = (j + 1) % n
            faces.append((ci, j2, j))
    if cap_end:
        c = sum((Vector(p) for p in rings[-1]), Vector()) / n
        ci = len(verts)
        verts.append(c)
        if uvs is not None:
            uvs.append((0.5, 1.0))
        a = (m - 1) * n
        for j in range(n):
            j2 = (j + 1) % n
            faces.append((ci, a + j, a + j2))
    return verts, faces, uvs


def ellipsoid(center, radii, nseg=20, nring=12, rot=None):
    """UV-sphere ellipsoid, poles along local Z."""
    c = Vector(center)
    rx, ry, rz = radii
    verts = [Vector((0, 0, rz))]
    for i in range(1, nring):
        th = pi * i / nring
        for j in range(nseg):
            ph = 2 * pi * j / nseg
            verts.append(Vector((rx * sin(th) * cos(ph), ry * sin(th) * sin(ph), rz * cos(th))))
    verts.append(Vector((0, 0, -rz)))
    if rot is not None:
        verts = [rot @ v for v in verts]
    verts = [v + c for v in verts]
    faces = []
    for j in range(nseg):
        faces.append((0, 1 + j, 1 + (j + 1) % nseg))
    for i in range(nring - 2):
        a = 1 + i * nseg
        b = a + nseg
        for j in range(nseg):
            j2 = (j + 1) % nseg
            faces.append((a + j, b + j, b + j2, a + j2))
    bottom = len(verts) - 1
    a = 1 + (nring - 2) * nseg
    for j in range(nseg):
        faces.append((bottom, a + (j + 1) % nseg, a + j))
    return verts, faces


def add_ellipsoid(verts, faces, center, radii, nseg=20, nring=12, rot=None):
    off = len(verts)
    v, f = ellipsoid(center, radii, nseg, nring, rot)
    verts.extend(v)
    faces.extend([tuple(i + off for i in face) for face in f])


def clamp_ring(pts, n):
    return pts


def ellipse_ring(cx, cy, z, rx, ry, n=32, power=2.0, phase=0.0):
    """Superellipse ring in XY at height z.  angle 0 -> front (-Y)."""
    pts = []
    for j in range(n):
        a = 2 * pi * j / n + phase
        sa, ca = sin(a), cos(a)
        sx = math.copysign(abs(sa) ** (2.0 / power), sa)
        sy = math.copysign(abs(ca) ** (2.0 / power), ca)
        pts.append(Vector((cx + rx * sx, cy - ry * sy, z)))
    return pts


def sweep_tube(points, radii1, radii2, nseg=8, cap=True, ref=(0, 1, 0), taper_ends=True, close_tip=True):
    """Sweep elliptical tube along a polyline. radii1 = along projected `ref`, radii2 = perpendicular."""
    pts = [Vector(p) for p in points]
    m = len(pts)
    refv = Vector(ref).normalized()
    rings = []
    for i, p in enumerate(pts):
        if i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == m - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        e1 = refv - refv.dot(t) * t
        if e1.length < 1e-5:
            e1 = Vector((1, 0, 0)) - t.x * t
        e1.normalize()
        e2 = t.cross(e1).normalized()
        r1 = radii1[i] if hasattr(radii1, "__len__") else radii1
        r2 = radii2[i] if hasattr(radii2, "__len__") else radii2
        if taper_ends:
            s = min(i, m - 1 - i) / max(1.0, min(3.0, (m - 1) / 2.0))
            s = min(1.0, 0.35 + 0.65 * s)
            r1 *= s
            r2 *= s
        ring = []
        for j in range(nseg):
            a = 2 * pi * j / nseg
            ring.append(p + e1 * (r1 * cos(a)) + e2 * (r2 * sin(a)))
        rings.append(ring)
    verts, faces, _ = loft_rings(rings, cap_start=cap, cap_end=cap)
    return verts, faces


def fuse_objects(objs, name, voxel=0.004, smooth_iters=3, smooth_factor=0.5, target_tris=8000,
                 extra_displace=None):
    """Join temporary objects and fuse via voxel remesh -> smooth -> (displace) -> decimate."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    obj.data.name = name + "_mesh"
    rm = obj.modifiers.new("VoxelRemesh", "REMESH")
    rm.mode = "VOXEL"
    rm.voxel_size = voxel
    rm.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier=rm.name)
    if smooth_iters > 0:
        sm = obj.modifiers.new("Smooth", "SMOOTH")
        sm.factor = smooth_factor
        sm.iterations = smooth_iters
        bpy.ops.object.modifier_apply(modifier=sm.name)
    if extra_displace is not None:
        for v in obj.data.vertices:
            v.co = extra_displace(v.co)
        obj.data.update()
    cur_tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if target_tris and cur_tris > target_tris:
        dm = obj.modifiers.new("Decimate", "DECIMATE")
        dm.decimate_type = "COLLAPSE"
        dm.ratio = float(target_tris) / cur_tris
        dm.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=dm.name)
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.data.update()
    return obj


def tri_count(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def set_active(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
