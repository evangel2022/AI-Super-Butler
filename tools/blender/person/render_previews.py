"""Render preview pose images from person.blend into _test/ (iteration helper).

Usage: .tools/blender/blender.exe -b -P tools/blender/person/render_previews.py -- [quick|final]
"""
import bpy
import sys
import os

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
MODE = argv[0] if argv else "quick"

bpy.ops.wm.open_mainfile(filepath=os.path.join(HERE, "person.blend"))
import pscene

arm = bpy.data.objects["Person_Main"]
ad = arm.animation_data
scene = pscene.setup_studio(quality="preview" if MODE == "quick" else "final")
cam = pscene.make_camera("Cam_Main")
out = os.path.join(HERE, "_test")
os.makedirs(out, exist_ok=True)


def pose(name, frame):
    for tr in ad.nla_tracks:
        tr.mute = True
    ad.action = bpy.data.actions[name]
    scene.frame_set(frame)
    bpy.context.view_layer.update()


def shot(fname, action, frame, cam_loc, target, lens=62, res=(640, 860), samples=36):
    pose(action, frame)
    pscene.aim_camera(cam, cam_loc, target, lens=lens)
    pscene.render_to(os.path.join(out, fname), res, samples)


if MODE == "quick":
    shot("pose_idle.png", "Idle", 22, (-1.35, -4.55, 1.18), (0.0, -0.02, 0.90), 62, (620, 840), 28)
    shot("pose_idle_front.png", "Idle", 0, (0.0, -4.9, 1.02), (0.0, -0.02, 0.89), 62, (620, 840), 28)
    shot("pose_head.png", "Idle", 22, (-0.33, -1.32, 1.67), (0.0, 0.0, 1.615), 80, (700, 820), 44)
    shot("pose_sit.png", "Sit", 36, (-1.45, -4.55, 1.20), (0.0, -0.30, 0.78), 62, (620, 840), 28)
    shot("pose_sit_side.png", "Sit", 36, (2.9, -2.0, 0.95), (0.0, -0.30, 0.72), 62, (620, 840), 28)
    shot("pose_sit_legs.png", "Sit", 36, (-0.9, -2.4, 0.72), (0.0, -0.42, 0.36), 70, (700, 700), 32)
    shot("pose_shoes.png", "Idle", 0, (-0.55, -1.35, 0.32), (0.0, -0.06, 0.10), 70, (760, 480), 36)
    shot("pose_walk_side.png", "Walk", 8, (4.4, -1.2, 1.0), (0.0, -0.05, 0.90), 62, (620, 840), 28)
else:
    shot("final_idle.png", "Idle", 20, (-1.35, -4.55, 1.18), (0.0, -0.02, 0.90), 62, (660, 880), 96)
    shot("final_walk.png", "Walk", 8, (-1.35, -4.55, 1.18), (0.0, -0.02, 0.90), 62, (660, 880), 96)
    shot("final_sit.png", "Sit", 36, (-1.45, -4.55, 1.20), (0.0, -0.30, 0.78), 62, (660, 880), 96)
    shot("final_head.png", "Idle", 20, (-0.33, -1.32, 1.67), (0.0, 0.0, 1.615), 80, (660, 880), 96)
    shot("final_sit_side.png", "Sit", 36, (2.9, -2.0, 0.95), (0.0, -0.30, 0.72), 62, (660, 880), 96)
    shot("final_sitidle.png", "SitIdle", 48, (-1.45, -4.55, 1.20), (0.0, -0.30, 0.78), 62, (660, 880), 72)
    shot("final_walk_side.png", "Walk", 20, (4.4, -1.2, 1.0), (0.0, -0.05, 0.90), 62, (660, 880), 72)
