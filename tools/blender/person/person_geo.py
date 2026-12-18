"""Assemble the original Person_Main character: parts -> armature -> skinned mesh."""
from __future__ import annotations

import bpy
from math import radians
from mathutils import Vector, Matrix
from pgeo import build_materials, set_active
import pgeo
import pparts
from pparts import SIDES, SHOULDER, ELBOW, WRIST, HAND_DIR, HIP_JOINT, KNEE, ANKLE, TOE


def make_armature():
    arm = bpy.data.armatures.new("Person_Armature")
    arm_obj = bpy.data.objects.new("Person_Main", arm)
    bpy.context.scene.collection.objects.link(arm_obj)
    set_active(arm_obj)
    bpy.ops.object.mode_set(mode="EDIT")

    def add(name, head, tail, parent=None, connected=False):
        b = arm.edit_bones.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        if parent:
            b.parent = arm.edit_bones[parent]
            b.use_connect = connected
        return b

    add("Root", (0, 0, 0), (0, 0, 0.12))
    add("Hips", (0, 0, 0.94), (0, 0, 1.04), "Root")
    add("Spine", (0, 0, 1.04), (0, 0, 1.22), "Hips", True)
    add("Chest", (0, 0, 1.22), (0, 0, 1.415), "Spine", True)
    add("Neck", (0, 0.002, 1.415), (0, 0.002, 1.53), "Chest", True)
    add("Head", (0, 0.002, 1.53), (0, 0.002, 1.72), "Neck", True)
    for nm, s in SIDES:
        S, E, W = SHOULDER[nm], ELBOW[nm], WRIST[nm]
        add(f"Clavicle.{nm}", (s * 0.025, 0.0, 1.395), S, "Chest")
        add(f"UpperArm.{nm}", S, E, f"Clavicle.{nm}", True)
        add(f"Forearm.{nm}", E, W, f"UpperArm.{nm}", True)
        add(f"Hand.{nm}", W, W + HAND_DIR[nm] * 0.09, f"Forearm.{nm}", True)
        add(f"Thigh.{nm}", (s * 0.090, 0.0, 0.920), (s * 0.090, 0.0, 0.490), "Hips")
        add(f"Shin.{nm}", (s * 0.090, 0.0, 0.490), (s * 0.095, 0.0, 0.090), f"Thigh.{nm}", True)
        add(f"Foot.{nm}", (s * 0.095, 0.0, 0.090), (s * 0.095, -0.115, 0.028), f"Shin.{nm}", True)
        add(f"Toe.{nm}", (s * 0.095, -0.115, 0.028), (s * 0.095, -0.185, 0.020), f"Foot.{nm}", True)

    bpy.ops.object.mode_set(mode="OBJECT")
    arm.display_type = "OCTAHEDRAL"
    arm_obj.show_in_front = False
    return arm_obj


def get_rest_data(arm_obj):
    rest = {}
    for b in arm_obj.data.bones:
        rest[b.name] = {
            "head": b.head_local.copy(),
            "tail": b.tail_local.copy(),
            "rot": b.matrix_local.to_3x3().copy(),
            "parent": b.parent.name if b.parent else None,
        }
    return rest


def build_character():
    M = build_materials()
    parts = []
    head_objs, head_info = pparts.build_head(M)
    hair_objs = pparts.build_hair(M)
    # slightly larger head for a friendly, natural avatar proportion (~7.2 heads tall)
    HS = 1.04
    for o in head_objs + hair_objs:
        for v in o.data.vertices:
            v.co.x *= HS
            v.co.y = 0.004 + (v.co.y - 0.004) * HS
            v.co.z = 1.500 + (v.co.z - 1.500) * HS
        o.data.update()
    parts += head_objs
    parts += hair_objs
    parts.append(pparts.build_neck(M))
    parts.append(pparts.build_torso(M))
    parts += pparts.build_sleeves(M)
    parts.append(pparts.build_collar(M))
    parts.append(pparts.build_pants(M))
    parts += pparts.build_shoes(M)
    parts += pparts.build_hands(M)

    # ground the lowest sole vertex exactly at z = 0
    minz = min(v.co.z for o in parts for v in o.data.vertices)
    if abs(minz) > 1e-6:
        for o in parts:
            for v in o.data.vertices:
                v.co.z -= minz
            o.data.update()
    print("Ground shift applied:", round(-minz, 5))

    # join everything into one skinned mesh
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active
    body.name = "Person_Body"
    body.data.name = "Person_Body_mesh"
    for p in body.data.polygons:
        p.use_smooth = True
    body.data.update()

    # make sure every vertex is weighted
    unweighted = 0
    for v in body.data.vertices:
        if sum(g.weight for g in v.groups) < 1e-6:
            unweighted += 1
    if unweighted:
        vg = body.vertex_groups.get("Hips") or body.vertex_groups.new(name="Hips")
        idx = [v.index for v in body.data.vertices if sum(g.weight for g in v.groups) < 1e-6]
        vg.add(idx, 1.0, "REPLACE")
        print("WARN: assigned", len(idx), "unweighted verts to Hips")

    arm_obj = make_armature()
    body.parent = arm_obj
    body.matrix_parent_inverse = Matrix.Identity(4)
    arm_obj.matrix_world = Matrix.Identity(4)
    body.matrix_world = Matrix.Identity(4)
    mod = body.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj
    mod.use_vertex_groups = True
    mod.use_bone_envelopes = False

    bpy.context.view_layer.update()
    rest = get_rest_data(arm_obj)
    return {"arm_obj": arm_obj, "body": body, "mats": M, "rest": rest, "head_info": head_info}


def mesh_stats(body, arm_obj):
    me = body.data
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.y for v in me.vertices]
    zs = [v.co.z for v in me.vertices]
    return {
        "vertices": len(me.vertices),
        "triangles": tris,
        "materials": len([m for m in me.materials if m]),
        "vertex_groups": len(body.vertex_groups),
        "bones": len(arm_obj.data.bones),
        "bbox_blender_min": [min(xs), min(ys), min(zs)],
        "bbox_blender_max": [max(xs), max(ys), max(zs)],
        # Three.js coords: (x, z, -y)
        "bbox_three_min": [min(xs), min(zs), -max(ys)],
        "bbox_three_max": [max(xs), max(zs), -min(ys)],
    }
