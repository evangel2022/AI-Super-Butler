"""Evaluate deformed meshes in Blender and write pose/contact/continuity metrics.

Usage: .tools/blender/blender.exe -b -P tools/blender/person/measure_poses.py
Output: tools/blender/person/pose_metrics.json
"""
import bpy
import sys
import os
import json
import math

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
bpy.ops.wm.open_mainfile(filepath=os.path.join(HERE, "person.blend"))
scene = bpy.context.scene
arm = bpy.data.objects["Person_Main"]
body = bpy.data.objects["Person_Body"]
ad = arm.animation_data
FPS = 30
CLIPS = {"Idle": 3.0, "Walk": 1.0, "Sit": 1.2, "StandUp": 0.9, "SitIdle": 3.2}
THREE = lambda v: [round(v.x, 4), round(v.z, 4), round(-v.y, 4)]  # Blender -> Three.js

# rest-space categories
vg_names = {g.index: g.name for g in body.vertex_groups}
rest_co = [v.co.copy() for v in body.data.vertices]
hip_dom = []
foot_idx = {"L": [], "R": []}
shoe_idx = {"L": [], "R": []}
pant_idx = {"L": [], "R": []}
for i, v in enumerate(body.data.vertices):
    gs = sorted([(g.weight, vg_names[g.group]) for g in v.groups], reverse=True)
    if gs and gs[0][1] == "Hips" and len(gs) > 1 and gs[0][0] > 0.35 and 0.80 < v.co.z < 1.00:
        hip_dom.append(i)
    if v.co.z < 0.20:
        side = "L" if v.co.x >= 0 else "R"
        dom = gs[0][1] if gs else ""
        foot_idx[side].append(i)
        if dom.startswith("Foot") or dom.startswith("Toe"):
            shoe_idx[side].append(i)
        else:
            pant_idx[side].append(i)


def set_clip(name, frame):
    for tr in ad.nla_tracks:
        tr.mute = True
    ad.action = bpy.data.actions[name]
    # force a depsgraph refresh even when the frame number does not change
    scene.frame_set(frame + 1 if frame == 0 else 0)
    scene.frame_set(frame)
    bpy.context.view_layer.update()
    try:
        arm.update_tag()
    except Exception:
        pass
    bpy.context.view_layer.update()


def eval_mesh():
    dg = bpy.context.evaluated_depsgraph_get()
    ev = body.evaluated_get(dg)
    me = ev.to_mesh()
    co = [ev.matrix_world @ v.co for v in me.vertices]
    ev.to_mesh_clear()
    return co


def bone_heads():
    dg = bpy.context.evaluated_depsgraph_get()
    ev = arm.evaluated_get(dg)
    out = {}
    for pb in ev.pose.bones:
        out[pb.name] = (ev.matrix_world @ pb.head).copy()
    return out


result = {"clips": {}, "anchors": {}}
prev = None
for name, dur in CLIPS.items():
    n = int(round(dur * FPS))
    frames = []
    first_co = None
    last_co = None
    for f in range(n + 1):
        set_clip(name, f)
        co = eval_mesh()
        if f == 0:
            first_co = co
        last_co = co
        zs = [p.z for p in co]
        xs = [p.x for p in co]
        ys = [p.y for p in co]
        feet = {}
        shoes = {}
        pants = {}
        for side, idx in foot_idx.items():
            feet[side] = round(min(co[i].z for i in idx), 4)
            shoes[side] = round(min(co[i].z for i in shoe_idx[side]), 4)
            pants[side] = round(min(co[i].z for i in pant_idx[side]), 4)
        hips = bone_heads()
        frames.append({
            "frame": f, "t": round(f / FPS, 3),
            "min_z": round(min(zs), 4), "max_z": round(max(zs), 4),
            "shoe_min_z": shoes, "pants_min_z": pants,
            "x": [round(min(xs), 3), round(max(xs), 3)],
            "z_three": [round(-max(ys), 3), round(-min(ys), 3)],
            "foot_min_z": feet,
            "hips": THREE(hips["Hips"]),
            "head": THREE(hips["Head"]),
            "hand_L": THREE(hips["Hand.L"]),
            "hand_R": THREE(hips["Hand.R"]),
            "knee_L": THREE(hips["Shin.L"]),
            "knee_R": THREE(hips["Shin.R"]),
            "ankle_L": THREE(hips["Foot.L"]),
            "ankle_R": THREE(hips["Foot.R"]),
            "toe_L": THREE(hips["Toe.L"]),
        })
    first_bones = None
    set_clip(name, 0)
    first_bones = {k: v.copy() for k, v in bone_heads().items()}
    set_clip(name, n)
    last_bones = {k: v.copy() for k, v in bone_heads().items()}
    if name in ("Idle", "Walk", "SitIdle"):
        loop_err = max((a - b).length for a, b in zip(first_co, last_co))
    else:
        loop_err = None
    result["clips"][name] = {
        "frames": n + 1, "duration": dur,
        "min_z": round(min(fr["min_z"] for fr in frames), 4),
        "max_z": round(max(fr["max_z"] for fr in frames), 4),
        "foot_min_z_range": {
            "L": [round(min(fr["foot_min_z"]["L"] for fr in frames), 4), round(max(fr["foot_min_z"]["L"] for fr in frames), 4)],
            "R": [round(min(fr["foot_min_z"]["R"] for fr in frames), 4), round(max(fr["foot_min_z"]["R"] for fr in frames), 4)],
        },
        "shoe_min_z_range": {
            "L": [round(min(fr["shoe_min_z"]["L"] for fr in frames), 4), round(max(fr["shoe_min_z"]["L"] for fr in frames), 4)],
            "R": [round(min(fr["shoe_min_z"]["R"] for fr in frames), 4), round(max(fr["shoe_min_z"]["R"] for fr in frames), 4)],
        },
        "pants_min_z_range": {
            "L": [round(min(fr["pants_min_z"]["L"] for fr in frames), 4), round(max(fr["pants_min_z"]["L"] for fr in frames), 4)],
            "R": [round(min(fr["pants_min_z"]["R"] for fr in frames), 4), round(max(fr["pants_min_z"]["R"] for fr in frames), 4)],
        },
        "loop_vertex_error_m": round(loop_err, 6) if loop_err is not None else None,
        "frames_data": frames,
        "end_bones": {k: THREE(v) for k, v in last_bones.items() if k in ("Hips", "Head", "Hand.L", "Hand.R", "Foot.L", "Foot.R")},
    }
    print(name, "min_z", result["clips"][name]["min_z"], "loop_err", loop_err, "foot_z", result["clips"][name]["foot_min_z_range"])

# ---- specific anchors -------------------------------------------------------
def summary_at(name, f):
    set_clip(name, f)
    co = eval_mesh()
    hips = bone_heads()
    butt = [co[i] for i in hip_dom]
    footL = [co[i] for i in foot_idx["L"]]
    footR = [co[i] for i in foot_idx["R"]]
    return {
        "hip_joint": THREE(hips["Hips"]),
        "thigh_joint_L": THREE(hips["Thigh.L"]),
        "knee_L": THREE(hips["Shin.L"]),
        "ankle_L": THREE(hips["Foot.L"]),
        "toe_L": THREE(hips["Toe.L"]),
        "butt_pelvis_region_three": {
            "x": [round(min(p.x for p in butt), 3), round(max(p.x for p in butt), 3)],
            "y": [round(min(p.z for p in butt), 3), round(max(p.z for p in butt), 3)],
            "z": [round(-max(p.y for p in butt), 3), round(-min(p.y for p in butt), 3)],
        },
        "foot_L_three": {"x": [round(min(p.x for p in footL), 3), round(max(p.x for p in footL), 3)],
                         "y": [round(min(p.z for p in footL), 4), round(max(p.z for p in footL), 3)],
                         "z": [round(-max(p.y for p in footL), 3), round(-min(p.y for p in footL), 3)]},
        "foot_R_three": {"x": [round(min(p.x for p in footR), 3), round(max(p.x for p in footR), 3)],
                         "y": [round(min(p.z for p in footR), 4), round(max(p.z for p in footR), 3)],
                         "z": [round(-max(p.y for p in footR), 3), round(-min(p.y for p in footR), 3)]},
        "body_y": [round(min(p.z for p in co), 4), round(max(p.z for p in co), 4)],
        "body_z_three": [round(-max(p.y for p in co), 3), round(-min(p.y for p in co), 3)],
    }


result["anchors"]["Idle@0"] = summary_at("Idle", 0)
result["anchors"]["Sit@0"] = summary_at("Sit", 0)
result["anchors"]["Sit@end"] = summary_at("Sit", 36)
result["anchors"]["SitIdle@0"] = summary_at("SitIdle", 0)
result["anchors"]["SitIdle@end"] = summary_at("SitIdle", 96)
result["anchors"]["StandUp@0"] = summary_at("StandUp", 0)
result["anchors"]["StandUp@end"] = summary_at("StandUp", 27)
result["anchors"]["Walk@0"] = summary_at("Walk", 0)

# ---- continuity between clips (bone head positions, Three.js coords) --------
def pose_bones_at(name, f):
    set_clip(name, f)
    dg = bpy.context.evaluated_depsgraph_get()
    ev = arm.evaluated_get(dg)
    return {pb.name: (ev.matrix_world @ pb.head).copy() for pb in ev.pose.bones}


def compare(a, b, shift_blender_y=0.0):
    pa, pb_ = pose_bones_at(*a), pose_bones_at(*b)
    m = 0.0
    for k in pa:
        d = (pa[k] - pb_[k]).length
        m = max(m, d)
    return round(m, 5)


def compare_shift(a, b):
    """Compare a's pose (root at P_front) with b's pose shifted forward 0.58 m (Blender y -0.58)."""
    pa, pb_ = pose_bones_at(*a), pose_bones_at(*b)
    m = 0.0
    for k in pa:
        d = (pa[k] - (pb_[k] + Vector((0, -0.58, 0)) if False else pb_[k])).length
    return m


from mathutils import Vector

# shift comparison: root-level difference. idle root at P_front=-0.30 Three z, Sit first frame body at local +0.58 => world z -0.28.
# compare Sit@0 bone positions with Idle@0 shifted by 0.58 m in Blender -Y
p_idle = pose_bones_at("Idle", 0)
p_sit0 = pose_bones_at("Sit", 0)
err_sit0 = max((p_sit0[k] - (p_idle[k] + Vector((0, -0.58, 0)))).length for k in p_idle if k != "Root")
p_sit_end = pose_bones_at("Sit", 36)
p_sitidle0 = pose_bones_at("SitIdle", 0)
p_sitidle_end = pose_bones_at("SitIdle", 96)
p_stand0 = pose_bones_at("StandUp", 0)
p_stand_end = pose_bones_at("StandUp", 27)
p_idle0 = pose_bones_at("Idle", 0)
err_sit_end_vs_idle = max((p_sit_end[k] - p_sitidle0[k]).length for k in p_sit_end if k != "Root")
err_sit_vs_stand0 = max((p_sit_end[k] - p_stand0[k]).length for k in p_sit_end if k != "Root")
err_stand_end = max((p_stand_end[k] - (p_idle0[k] + Vector((0, -0.58, 0)))).length for k in p_idle0 if k != "Root")
result["continuity_bone_head_max_err_m"] = {
    "Sit_start_vs_Idle0_shifted_0.58m": round(err_sit0, 5),
    "Sit_end_vs_SitIdle_start": round(err_sit_end_vs_idle, 5),
    "Sit_end_vs_StandUp_start": round(err_sit_vs_stand0, 5),
    "StandUp_end_vs_Idle0_shifted_0.58m": round(err_stand_end, 5),
}

with open(os.path.join(HERE, "pose_metrics.json"), "w", encoding="utf-8") as f:
    json.dump(result, f, ensure_ascii=False, indent=1)
print("CONTINUITY", json.dumps(result["continuity_bone_head_max_err_m"], indent=1))
print("SIT END", json.dumps(result["anchors"]["Sit@end"], indent=1))
print("WROTE pose_metrics.json")
