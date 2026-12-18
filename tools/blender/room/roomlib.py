"""Shared Blender helpers for the G1 living-room build: materials, meshes, UVs, curves."""
from __future__ import annotations

import math
import random
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[3]
TEX = ROOT / "public" / "assets" / "room" / "textures"
COLLECTION_NAME = "ROOM_EXPORT"


# ----------------------------------------------------------------------------
# Colour / material helpers
# ----------------------------------------------------------------------------
def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(value: str, alpha: float = 1.0):
    value = value.lstrip("#")
    r, g, b = (int(value[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), alpha)


def rgb01(r, g, b, a=1.0):
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), a)


_MATS = {}
_IMAGES = {}


def get_image(filename: str, non_color: bool = False):
    key = (filename, non_color)
    if key in _IMAGES:
        return _IMAGES[key]
    path = TEX / filename
    if not path.exists():
        raise FileNotFoundError(f"texture missing: {path}")
    img = bpy.data.images.load(str(path), check_existing=False)
    img.name = filename
    img.colorspace_settings.name = "Non-Color" if non_color else "sRGB"
    _IMAGES[key] = img
    return img


def _setup_alpha(mat, alpha: float, blend: bool):
    mat.use_backface_culling = False
    try:
        mat.blend_method = "BLEND" if blend else "HASHED"
    except Exception:
        pass
    try:
        mat.surface_render_method = "BLENDED" if blend else "DITHERED"
    except Exception:
        pass


def make_material(name: str, color=(0.8, 0.8, 0.8), roughness=0.5, metallic=0.0,
                  emission=None, emission_strength=0.0, alpha=1.0, blend=False,
                  double_sided=False, coat=0.0, coat_roughness=0.1, ior=1.45,
                  transmission=0.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if len(color) == 3:
        color = (*color, 1.0)
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["IOR"].default_value = ior
    if coat > 0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    if transmission and "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = transmission
    if emission is not None:
        if len(emission) == 3:
            emission = (*emission, 1.0)
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    bsdf.inputs["Alpha"].default_value = alpha
    mat.use_backface_culling = not double_sided
    if alpha < 0.999 or blend:
        _setup_alpha(mat, alpha, blend)
    _MATS[name] = mat
    return mat


def make_pbr_material(name: str, diffuse: str, normal: str | None = None, rough: str | None = None,
                      normal_strength: float = 1.0, metallic: float = 0.0,
                      roughness: float = 0.6, alpha: float = 1.0, blend: bool = False,
                      double_sided: bool = False, emission=None, emission_strength: float = 0.0):
    """Principled material wired for glTF: baseColor texture, normal map, roughness map."""
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Alpha"].default_value = alpha

    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = get_image(diffuse, non_color=False)
    tex.interpolation = "Linear"
    tex.location = (-620, 260)
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    if normal:
        ntex = nt.nodes.new("ShaderNodeTexImage")
        ntex.image = get_image(normal, non_color=True)
        ntex.interpolation = "Linear"
        ntex.location = (-760, -280)
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal_strength
        nmap.location = (-360, -260)
        nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if rough:
        rtex = nt.nodes.new("ShaderNodeTexImage")
        rtex.image = get_image(rough, non_color=True)
        rtex.interpolation = "Linear"
        rtex.location = (-760, -20)
        nt.links.new(rtex.outputs["Color"], bsdf.inputs["Roughness"])

    if emission is not None:
        if len(emission) == 3:
            emission = (*emission, 1.0)
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    mat.use_backface_culling = not double_sided
    if alpha < 0.999 or blend:
        _setup_alpha(mat, alpha, blend)
    _MATS[name] = mat
    return mat


# ----------------------------------------------------------------------------
# Collections / scaffolding
# ----------------------------------------------------------------------------
def ensure_collection():
    col = bpy.data.collections.get(COLLECTION_NAME)
    if col is None:
        col = bpy.data.collections.new(COLLECTION_NAME)
        bpy.context.scene.collection.children.link(col)
    return col


def link_obj(obj):
    col = ensure_collection()
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)
    return obj


def deselect_all():
    for o in bpy.context.view_layer.objects:
        o.select_set(False)


def set_active(obj):
    bpy.context.view_layer.objects.active = obj


def empty(name: str, location=(0, 0, 0), parent=None):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "PLAIN_AXES"
    e.empty_display_size = 0.15
    e.location = location
    link_obj(e)
    if parent is not None:
        e.parent = parent
        e.matrix_parent_inverse = Matrix.Identity(4)
    return e


def attach_baked(obj, parent, anchor):
    """Bake mesh data into parent-local coords (anchor = parent's world location)."""
    a = Vector(anchor)
    obj.data.transform(Matrix.Translation(-a))
    obj.location = (0, 0, 0)
    obj.rotation_euler = (0, 0, 0)
    obj.scale = (1, 1, 1)
    obj.parent = parent
    obj.matrix_parent_inverse = Matrix.Identity(4)
    obj.data.update()
    return obj


def apply_matrix(obj, matrix):
    obj.data.transform(matrix)
    obj.data.update()


def join_objects(name: str, objs, materials=None):
    objs = [o for o in objs if o is not None]
    if not objs:
        raise ValueError(f"join_objects({name}): empty list")
    for o in objs:
        ensure_uv(o)
    if len(objs) == 1:
        objs[0].name = name
        objs[0].data.name = name
        return objs[0]
    deselect_all()
    for o in objs:
        o.select_set(True)
    set_active(objs[0])
    bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = name
    joined.data.name = name
    # origin at world origin, transforms already baked in mesh data
    joined.location = (0, 0, 0)
    return joined


def ensure_uv(obj):
    if obj.type != "MESH":
        return
    if not obj.data.uv_layers:
        obj.data.uv_layers.new(name="UVMap")


# ----------------------------------------------------------------------------
# Mesh creation
# ----------------------------------------------------------------------------
def _finish_mesh(name, mesh, mat, smooth=True, sharp_angle=math.radians(55)):
    obj = bpy.data.objects.new(name, mesh)
    link_obj(obj)
    if mat is not None:
        mesh.materials.append(mat)
    for p in mesh.polygons:
        p.use_smooth = smooth
    mesh.update()
    if smooth and hasattr(mesh, "set_sharp_from_angle"):
        try:
            mesh.set_sharp_from_angle(angle=sharp_angle)
        except Exception:
            pass
    return obj


def create_mesh_obj(name, verts, faces, mat=None, uvs=None, smooth=True, recalc=False,
                    sharp_angle=math.radians(55)):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    mesh.validate(verbose=False)
    mesh.update()
    if recalc:
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
    if uvs is not None:
        layer = mesh.uv_layers.new(name="UVMap")
        total_loops = len(mesh.loops)
        # UVs may be supplied per loop or per vertex; disambiguate by length.
        if len(uvs) == len(mesh.vertices) and len(uvs) != total_loops:
            for poly in mesh.polygons:
                for k in range(poly.loop_total):
                    vi = mesh.loops[poly.loop_start + k].vertex_index
                    layer.data[poly.loop_start + k].uv = uvs[vi]
        else:
            li = 0
            for poly in mesh.polygons:
                for k in range(poly.loop_total):
                    layer.data[poly.loop_start + k].uv = uvs[li]
                    li += 1
    obj = _finish_mesh(name, mesh, mat, smooth=smooth, sharp_angle=sharp_angle)
    return obj


def uv_box(obj, scale=1.0, offset=(0.0, 0.0), uv_name="UVMap"):
    """Tri-planar style box projection in mesh/world coords; good for fabrics & wood."""
    mesh = obj.data
    if uv_name in mesh.uv_layers:
        layer = mesh.uv_layers[uv_name]
    else:
        layer = mesh.uv_layers.new(name=uv_name)
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            co = mesh.vertices[mesh.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                u, v = co.x, co.y
            elif ax >= ay:
                u, v = co.y, co.z
            else:
                u, v = co.x, co.z
            layer.data[li].uv = (u / scale + offset[0], v / scale + offset[1])
    return obj


def uv_planar(obj, u_axis, v_axis, u_origin=0.0, v_origin=0.0, u_scale=1.0, v_scale=1.0):
    """Planar UV: coordinate = origin + axis_coordinate / scale. u_axis/v_axis 'x','y','z'."""
    mesh = obj.data
    layer = mesh.uv_layers.get("UVMap") or mesh.uv_layers.new(name="UVMap")
    idx = {"x": 0, "y": 1, "z": 2}
    ui, vi = idx[u_axis], idx[v_axis]
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            co = mesh.vertices[mesh.loops[li].vertex_index].co
            layer.data[li].uv = ((co[ui] - u_origin) / u_scale, (co[vi] - v_origin) / v_scale)
    return obj


def uv_fit_rect(obj, u_axis, v_axis, u_min, u_max, v_min, v_max):
    mesh = obj.data
    layer = mesh.uv_layers.get("UVMap") or mesh.uv_layers.new(name="UVMap")
    idx = {"x": 0, "y": 1, "z": 2}
    ui, vi = idx[u_axis], idx[v_axis]
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            co = mesh.vertices[mesh.loops[li].vertex_index].co
            layer.data[li].uv = ((co[ui] - u_min) / (u_max - u_min), (co[vi] - v_min) / (v_max - v_min))
    return obj


def _euler_matrix(rx=0.0, ry=0.0, rz=0.0):
    return Matrix.Rotation(rz, 4, "Z") @ Matrix.Rotation(ry, 4, "Y") @ Matrix.Rotation(rx, 4, "X")


def beveled_box(name, size, center, mat, bevel=0.02, seg=3, rx=0.0, ry=0.0, rz=0.0,
                cushion=None, uv_scale=None, uv_offset=(0.0, 0.0), uv_fn=None,
                sharp_angle=math.radians(60), bevel_profile=0.5, local_space=False):
    """Bevelled box, optionally with pillow crown/bulge; mesh baked to world coords unless local_space."""
    sx, sy, sz = size
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector((sx, sy, sz)), verts=list(bm.verts))
    # convert hard cube edges into soft fillets
    bevel = min(bevel, min(sx, sy, sz) * 0.49)
    if bevel > 1e-5:
        bmesh.ops.bevel(
            bm, geom=list(bm.edges), offset=bevel, offset_type="OFFSET",
            segments=seg, profile=bevel_profile, affect="EDGES", clamp_overlap=True,
            loop_slide=True,
        )
    if cushion is not None:
        crown, bulge = cushion
        hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
        for v in bm.verts:
            nx = v.co.x / max(hx, 1e-6)
            ny = v.co.y / max(hy, 1e-6)
            nz = v.co.z / max(hz, 1e-6)
            topness = max(0.0, nz) ** 2
            v.co.z += crown * topness * max(0.0, 1.0 - 0.75 * nx * nx) * max(0.0, 1.0 - 0.75 * ny * ny)
            b = 1.0 + bulge * (1.0 - 0.70 * nz * nz)
            v.co.x *= b * (1.0 + bulge * 0.4 * (1.0 - ny * ny))
            v.co.y *= b * (1.0 + bulge * 0.4 * (1.0 - nx * nx))
    if not local_space:
        M = Matrix.Translation(Vector(center)) @ _euler_matrix(rx, ry, rz)
        bmesh.ops.transform(bm, matrix=M, verts=list(bm.verts))
    elif any(abs(v) > 1e-9 for v in (rx, ry, rz)):
        bmesh.ops.transform(bm, matrix=_euler_matrix(rx, ry, rz), verts=list(bm.verts))
    bm.normal_update()
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = _finish_mesh(name, mesh, mat, smooth=True, sharp_angle=sharp_angle)
    if uv_fn is not None:
        uv_fn(obj)
    elif uv_scale is not None:
        uv_box(obj, uv_scale, uv_offset)
    return obj


def create_uv_sphere(name, center, radius, mat, seg=40, rings=24, uv_scale=None, local_space=False):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=radius)
    if not local_space:
        bmesh.ops.translate(bm, vec=Vector(center), verts=list(bm.verts))
    bm.normal_update()
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = _finish_mesh(name, mesh, mat, smooth=True, sharp_angle=math.radians(80))
    if uv_scale:
        uv_box(obj, uv_scale)
    return obj


def lathe(name, profile, mat, center=(0, 0, 0), segments=48, flutes=None, flute_amp=0.05,
          u_repeat=1.0, v_repeat=None, sharp_angle=math.radians(65), cap=True,
          uv_mode="lathe", uv_scale=None, angle_offset=0.0):
    """Surface of revolution around local Z. profile = [(radius, z), ...] bottom->top."""
    cx, cy, cz = center
    n = segments
    verts = []
    rings = []
    us = []
    # cumulative arc length for V
    lengths = [0.0]
    for i in range(1, len(profile)):
        r0, z0 = profile[i - 1]
        r1, z1 = profile[i]
        lengths.append(lengths[-1] + math.hypot(r1 - r0, z1 - z0))
    total_len = lengths[-1] if lengths[-1] > 1e-9 else 1.0
    if v_repeat is None:
        v_repeat = max(1.0, total_len / 0.35)
    for i, (r, z) in enumerate(profile):
        if r <= 1e-5:
            rings.append(("single", len(verts)))
            verts.append((cx, cy, cz + z))
            us.append(0.0)
        else:
            start = len(verts)
            rings.append(("ring", start))
            for j in range(n + 1):
                th = math.tau * j / n + angle_offset
                rr = r
                if flutes:
                    rr = r * (1.0 + flute_amp * math.cos(flutes * th))
                verts.append((cx + rr * math.cos(th), cy + rr * math.sin(th), cz + z))
            us.append(lengths[i] / total_len)
    faces = []
    uvs = []
    # side quads/tris
    for i in range(len(profile) - 1):
        ta, sa = rings[i]
        tb, sb = rings[i + 1]
        if ta == "ring" and tb == "ring":
            for j in range(n):
                a0, a1 = sa + j, sa + j + 1
                b0, b1 = sb + j, sb + j + 1
                faces.append((a0, a1, b1, b0))
                u0 = (j / n) * u_repeat
                u1 = ((j + 1) / n) * u_repeat
                v0, v1 = us[i] * v_repeat, us[i + 1] * v_repeat
                uvs += [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
        elif ta == "single" and tb == "ring":
            for j in range(n):
                b0, b1 = sb + j, sb + j + 1
                faces.append((sa, b1, b0))
                u0 = (j / n) * u_repeat
                u1 = ((j + 1) / n) * u_repeat
                v0, v1 = us[i] * v_repeat, us[i + 1] * v_repeat
                uvs += [((u0 + u1) * 0.5, v0), (u1, v1), (u0, v1)]
        elif ta == "ring" and tb == "single":
            for j in range(n):
                a0, a1 = sa + j, sa + j + 1
                faces.append((a0, a1, sb))
                u0 = (j / n) * u_repeat
                u1 = ((j + 1) / n) * u_repeat
                v0, v1 = us[i] * v_repeat, us[i + 1] * v_repeat
                uvs += [(u0, v0), (u1, v0), ((u0 + u1) * 0.5, v1)]
    # caps for ring ends
    if cap:
        ta, sa = rings[0]
        if ta == "ring":
            faces.append(tuple(sa + j for j in range(n - 1, -1, -1)))
            for j in range(n - 1, -1, -1):
                uvs.append(((j / n) * u_repeat, 0.0))
        tb, sb = rings[-1]
        if tb == "ring":
            faces.append(tuple(sb + j for j in range(n)))
            for j in range(n):
                uvs.append(((j / n) * u_repeat, v_repeat))
    obj = create_mesh_obj(name, verts, faces, mat, uvs=uvs, smooth=True, recalc=False,
                          sharp_angle=sharp_angle)
    if uv_mode == "box" and uv_scale:
        uv_box(obj, uv_scale)
    return obj


def catmull_rom(points, samples_per_seg=12, closed=False):
    """Smooth interpolating polyline through control points."""
    pts = [Vector(p) for p in points]
    if len(pts) < 2:
        return pts
    if closed:
        seq = [pts[-1]] + pts + [pts[0], pts[1]]
        segs = len(pts)
    else:
        seq = [pts[0]] + pts + [pts[-1]]
        segs = len(pts) - 1
    out = []
    for i in range(segs):
        p0, p1, p2, p3 = seq[i], seq[i + 1], seq[i + 2], seq[i + 3]
        for k in range(samples_per_seg):
            t = k / samples_per_seg
            t2, t3 = t * t, t * t * t
            p = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                       + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
            out.append(p)
    out.append(pts[0] if closed else pts[-1])
    return out


def make_tubes(name, splines, radius, mat, bevel_res=2, resolution_u=1, uv_scale=None,
               uv_offset=(0.0, 0.0), sharp_angle=math.radians(80)):
    """One curve object with multiple splines -> mesh. Each spline: dict(points, radii?, cyclic?)."""
    cu = bpy.data.curves.new(name + "_curve", "CURVE")
    cu.dimensions = "3D"
    cu.resolution_u = resolution_u
    cu.bevel_depth = radius
    cu.bevel_resolution = bevel_res
    cu.use_fill_caps = True
    for sp in splines:
        points = sp["points"]
        radii = sp.get("radii")
        spline = cu.splines.new("POLY")
        spline.points.add(len(points) - 1)
        for i, p in enumerate(points):
            spline.points[i].co = (p[0], p[1], p[2], 1.0)
            spline.points[i].radius = radii[i] if radii is not None else 1.0
        spline.use_cyclic_u = bool(sp.get("cyclic", False))
    obj = bpy.data.objects.new(name, cu)
    link_obj(obj)
    deselect_all()
    obj.select_set(True)
    set_active(obj)
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    obj.data.name = name
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    if hasattr(obj.data, "set_sharp_from_angle"):
        try:
            obj.data.set_sharp_from_angle(angle=sharp_angle)
        except Exception:
            pass
    ensure_uv(obj)
    if uv_scale:
        uv_box(obj, uv_scale, uv_offset)
    return obj


def add_solidify(obj, thickness=0.01, offset=0.0, apply=True):
    mod = obj.modifiers.new("Solidify", "SOLIDIFY")
    mod.thickness = thickness
    mod.offset = offset
    mod.use_rim = True
    mod.use_even_offset = True
    if apply:
        deselect_all()
        obj.select_set(True)
        set_active(obj)
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj


def add_bevel(obj, width=0.005, segments=2, angle=math.radians(40), apply=True):
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = angle
    mod.harden_normals = False
    if apply:
        deselect_all()
        obj.select_set(True)
        set_active(obj)
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj


def add_subsurf(obj, levels=1, apply=True):
    mod = obj.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels
    if apply:
        deselect_all()
        obj.select_set(True)
        set_active(obj)
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj


def smoothstep(edge0, edge1, x):
    if edge0 == edge1:
        return 0.0 if x < edge0 else 1.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)
