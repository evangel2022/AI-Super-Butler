"""Build Person_Main (original procedural avatar), bake clips, export GLB + save .blend.

Usage:
    .tools/blender/blender.exe -b -P tools/blender/person/build_person.py
"""
import bpy
import sys
import os
import json
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)

t0 = time.time()
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0
scene.render.fps = 30

import person_geo as PG
import person_anim as PA
from mathutils import Vector

ctx = PG.build_character()
arm_obj, body = ctx["arm_obj"], ctx["body"]
print("GEOMETRY BUILD", round(time.time() - t0, 2), "s")
stats = PG.mesh_stats(body, arm_obj)
print("MESH STATS", json.dumps(stats))

rig = PA.Rig(ctx["rest"])
actions = PA.bake_all_clips(arm_obj, rig)
print("ANIMATION BAKED", round(time.time() - t0, 2), "s")

# ---------- validate pose anchors (FK/IK debug, no mesh eval) ----------
state = PA.prepare_rig_state(rig)
diag = {"anchors": {}, "clips": {}}
for name, t in (("Sit", 1.2), ("SitIdle", 0.0), ("StandUp", 0.0), ("StandUp", 0.9), ("Idle", 0.0), ("Walk", 0.0)):
    spec = PA.spec_for(rig, state, name, t)
    basis, loc, dbg = rig.solve(spec)
    diag["anchors"][f"{name}@{t}"] = {
        "hip_joint_L": [round(v, 4) for v in dbg["hip"]["L"]],
        "knee_L": [round(v, 4) for v in dbg["knee"]["L"]],
        "ankle_L": [round(v, 4) for v in dbg["ankle"]["L"]],
        "ankle_R": [round(v, 4) for v in dbg["ankle"]["R"]],
        "shoulder_L": [round(v, 4) for v in dbg["shoulder"]["L"]],
        "wrist_L": [round(v, 4) for v in dbg["wrist"]["L"]],
        "wrist_target_L": [round(v, 4) for v in (spec["arms"]["L"].get("wrist") or Vector((0, 0, 0)))],
    }
print("ANCHOR DIAG", json.dumps(diag["anchors"], indent=1))

# ---------- export GLB ----------
out_dir = os.path.join(ROOT, "public", "assets", "character")
os.makedirs(out_dir, exist_ok=True)
out_glb = os.path.join(out_dir, "person.glb")
bpy.ops.object.select_all(action="DESELECT")
arm_obj.select_set(True)
body.select_set(True)
bpy.context.view_layer.objects.active = arm_obj
scene.frame_set(0)

# make sure rest pose is clean
for pb in arm_obj.pose.bones:
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.location = (0, 0, 0)

bpy.ops.export_scene.gltf(
    filepath=out_glb,
    export_format="GLB",
    use_selection=True,
    export_yup=True,
    export_apply=True,
    export_animations=True,
    export_animation_mode="NLA_TRACKS",
    export_merge_animation="NLA_TRACK",
    export_nla_strips=True,
    export_frame_range=False,
    export_frame_step=1,
    export_force_sampling=True,
    export_anim_slide_to_zero=True,
    export_negative_frame="SLIDE",
    export_optimize_animation_size=False,
    export_anim_single_armature=True,
    export_reset_pose_bones=True,
    export_rest_position_armature=True,
    export_skins=True,
    export_all_influences=False,
    export_influence_nb=4,
    export_def_bones=False,
    export_materials="EXPORT",
    export_image_format="AUTO",
    export_tangents=False,
    export_extras=True,
    export_cameras=False,
    export_lights=False,
    export_morph=False,
    export_texcoords=True,
    export_normals=True,
)
print("EXPORTED", out_glb, os.path.getsize(out_glb), "bytes", "in", round(time.time() - t0, 2), "s")

# save blend for preview rendering
blend_path = os.path.join(HERE, "person.blend")
# store a JSON sidecar inside blend text for build metadata
meta = {"stats": stats, "diag": diag, "clips": PA.CLIP_LENGTHS,
        "sit_anchor_three": PA.SIT_ANCHOR_THREE, "p_front_three": PA.P_FRONT_THREE}
txt = bpy.data.texts.new("PersonBuildMeta")
txt.write(json.dumps(meta, indent=1))
scene.frame_start = 0
scene.frame_end = 90
bpy.ops.wm.save_as_mainfile(filepath=blend_path)
print("SAVED BLEND", blend_path)
print("TOTAL", round(time.time() - t0, 2), "s")
