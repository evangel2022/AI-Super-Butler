"""
Build the G1 living room in Blender 4.5 LTS and export public/assets/room/living-room.glb.

Run from the repository root:
    & '.tools/blender/blender.exe' -b -P tools/blender/room/build_living_room.py

Prerequisites: fetch_assets.py and prepare_textures.py have been run.
"""
from __future__ import annotations

import json
import math
import os
import sys
import time
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))
ROOT = HERE.parents[2]

import roomlib
from roomlib import ensure_collection, deselect_all, set_active, COLLECTION_NAME
from materials import build_materials, ANCHORS_THREE, t2b
from arch import build_architecture
from fixtures import build_curtains, build_tv, build_ac, build_chandelier, build_floor_lamp, build_entry_fixtures
from furniture import build_sofa, build_coffee_table, build_armchair, build_tv_console, build_side_table, build_main_art
from decor import (build_rug, build_pillows, build_throw, build_books, build_vases_and_tableware,
                   build_branch_arrangements, build_fiddle_leaf)

GLB_PATH = ROOT / "public" / "assets" / "room" / "living-room.glb"
BLEND_PATH = HERE / "living_room_source.blend"
BUILD_INFO = HERE / "build_info.json"


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "LivingRoom_G1"
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.unit_settings.length_unit = "METERS"
    # solid colour world (not exported; preview script adds HDRI)
    world = bpy.data.worlds.new("World")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.04, 0.04, 0.04, 1.0)
        bg.inputs[1].default_value = 1.0
    scene.world = world
    ensure_collection()


def build_all():
    t0 = time.time()
    reset_scene()
    M = build_materials()
    print("[build] materials ready", flush=True)

    arch = build_architecture(M)
    print(f"[build] architecture ({time.time() - t0:.1f}s)", flush=True)

    curtains = build_curtains(M)
    tv = build_tv(M)
    ac = build_ac(M)
    chandelier = build_chandelier(M)
    floor_lamp = build_floor_lamp(M)
    entry_fx = build_entry_fixtures(M)
    print(f"[build] devices & fixtures ({time.time() - t0:.1f}s)", flush=True)

    sofa = build_sofa(M)
    coffee = build_coffee_table(M)
    armchair = build_armchair(M)
    console = build_tv_console(M)
    side_table = build_side_table(M)
    main_art = build_main_art(M)
    print(f"[build] furniture ({time.time() - t0:.1f}s)", flush=True)

    rug = build_rug(M)
    pillows = build_pillows(M)
    throw = build_throw(M)
    books = build_books(M)
    tableware = build_vases_and_tableware(M)
    branches = build_branch_arrangements(M)
    plant = build_fiddle_leaf(M)
    print(f"[build] decor & planting ({time.time() - t0:.1f}s)", flush=True)

    # device metadata / extras for runtime reconciliation
    for obj, key in ((chandelier["root"], "main"), (floor_lamp["root"], "floor"), (ac["root"], "ac"),
                     (tv["screen"], "tv")):
        obj["anchor_three"] = ANCHORS_THREE[key]
        obj["asset"] = "G1_LivingRoom"
    chandelier["root"]["device"] = "ceiling_light"
    floor_lamp["root"]["device"] = "floor_lamp"
    ac["root"]["device"] = "air_conditioner"
    tv["screen"]["device"] = "tv_screen"
    ac["root"]["final_layout"] = "mounted on TV feature wall right of TV (lead decision 2026-12-18)"

    # sanity: all export objects in one collection
    col = bpy.data.collections[COLLECTION_NAME]
    objs = list(col.objects)
    print(f"[build] {len(objs)} export objects", flush=True)
    return {"objects": objs}


def export_glb():
    col = bpy.data.collections[COLLECTION_NAME]
    deselect_all()
    for o in col.objects:
        o.select_set(True)
    set_active(next(o for o in col.objects if o.name == "Architecture_Floor"))
    GLB_PATH.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(GLB_PATH),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_tangents=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_materials="EXPORT",
        export_extras=True,
        export_texcoords=True,
        export_normals=True,
        export_image_format="AUTO",
        export_image_quality=88,
        export_keep_originals=False,
        export_attributes=False,
        export_skins=False,
        export_morph=False,
        export_draco_mesh_compression_enable=False,
        export_unused_images=False,
        export_unused_textures=False,
        export_original_specular=False,
    )


def scene_stats():
    col = bpy.data.collections[COLLECTION_NAME]
    depsgraph = bpy.context.evaluated_depsgraph_get()
    total_tris = 0
    total_verts = 0
    mesh_count = 0
    empty_count = 0
    mats = set()
    bbox_min = Vector((1e9, 1e9, 1e9))
    bbox_max = Vector((-1e9, -1e9, -1e9))
    items = []
    for obj in sorted(col.objects, key=lambda o: o.name):
        if obj.type == "MESH":
            mesh_count += 1
            ev = obj.evaluated_get(depsgraph)
            me = ev.to_mesh()
            me.calc_loop_triangles()
            tris = len(me.loop_triangles)
            total_tris += tris
            total_verts += len(me.vertices)
            for m in me.materials:
                if m:
                    mats.add(m.name)
            for v in me.vertices:
                w = obj.matrix_world @ v.co
                for i in range(3):
                    bbox_min[i] = min(bbox_min[i], w[i])
                    bbox_max[i] = max(bbox_max[i], w[i])
            items.append({"name": obj.name, "type": "MESH", "tris": tris, "verts": len(me.vertices),
                          "materials": [m.name for m in me.materials if m]})
            ev.to_mesh_clear()
        elif obj.type == "EMPTY":
            empty_count += 1
            items.append({"name": obj.name, "type": "EMPTY", "children": [c.name for c in obj.children]})
    return {
        "objects_total": len(col.objects),
        "meshes": mesh_count,
        "empties": empty_count,
        "triangles": total_tris,
        "vertices": total_verts,
        "materials": sorted(mats),
        "material_count": len(mats),
        "bounds_blender": {"min": [round(v, 4) for v in bbox_min], "max": [round(v, 4) for v in bbox_max]},
        "objects": items,
    }


def main():
    t0 = time.time()
    build_all()
    print(f"[build] geometry complete ({time.time() - t0:.1f}s), exporting ...", flush=True)
    export_glb()
    print(f"[build] GLB exported {GLB_PATH} ({GLB_PATH.stat().st_size / 1e6:.2f} MB)", flush=True)

    stats = scene_stats()
    stats["glb_bytes"] = GLB_PATH.stat().st_size
    stats["anchors_three"] = ANCHORS_THREE
    stats["built_utc"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    stats["build_seconds"] = round(time.time() - t0, 1)
    with BUILD_INFO.open("w", encoding="utf-8") as f:
        json.dump(stats, f, indent=2, ensure_ascii=False)
    print("[build] stats:", {k: v for k, v in stats.items() if k not in ("objects", "materials", "anchors_three")}, flush=True)

    # save source blend for reproducibility (not required at runtime)
    try:
        bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH), check_existing=False)
        print(f"[build] saved source blend {BLEND_PATH.name}", flush=True)
    except Exception as exc:  # noqa: BLE001
        print("[build] WARN could not save blend:", exc, flush=True)
    print(f"[build] DONE in {time.time() - t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()
