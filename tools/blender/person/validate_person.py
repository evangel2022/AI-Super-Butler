"""Structural validation of public/assets/character/person.glb (pure Python, no deps).

Usage:  python tools/blender/person/validate_person.py
Writes: tools/blender/person/person.validation.json
Exit code 0 = all hard checks passed.
"""
from __future__ import annotations

import json
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
GLB = os.path.join(ROOT, "public", "assets", "character", "person.glb")
OUT = os.path.join(HERE, "person.validation.json")

EXPECTED_ROOT = "Person_Main"
EXPECTED_CLIPS = {"Idle": 3.0, "Walk": 1.0, "Sit": 1.2, "StandUp": 0.9, "SitIdle": 3.2}
REQUIRED_BONES = ["Root", "Hips", "Spine", "Chest", "Neck", "Head",
                  "Clavicle.L", "UpperArm.L", "Forearm.L", "Hand.L",
                  "Clavicle.R", "UpperArm.R", "Forearm.R", "Hand.R",
                  "Thigh.L", "Shin.L", "Foot.L", "Toe.L",
                  "Thigh.R", "Shin.R", "Foot.R", "Toe.R"]


def read_glb(path):
    with open(path, "rb") as f:
        data = f.read()
    magic, version, length = struct.unpack_from("<4sII", data, 0)
    assert magic == b"glTF", "not a GLB"
    assert version == 2, "not glTF 2.0"
    assert length == len(data), f"length mismatch {length} != {len(data)}"
    off = 12
    jchunk = None
    bchunk = b""
    while off < len(data):
        clen, ctype = struct.unpack_from("<II", data, off)
        body = data[off + 8: off + 8 + clen]
        if ctype == 0x4E4F534A:
            jchunk = json.loads(body.decode("utf-8"))
        elif ctype == 0x004E4942:
            bchunk = body
        off += 8 + clen
    return jchunk, bchunk, len(data)


def accessor_values(gltf, binchunk, idx):
    acc = gltf["accessors"][idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    ncomp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[acc["type"]]
    ctype = acc["componentType"]
    fmt = {5120: "b", 5121: "B", 5122: "h", 5123: "H", 5125: "I", 5126: "f"}[ctype]
    size = struct.calcsize(fmt)
    start = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = bv.get("byteStride", ncomp * size)
    out = []
    for i in range(acc["count"]):
        o = start + i * stride
        out.append(struct.unpack_from("<" + fmt * ncomp, binchunk, o))
    return out


def main():
    gltf, binchunk, total = read_glb(GLB)
    nodes = gltf.get("nodes", [])
    scenes = gltf.get("scenes", [])
    scene = scenes[gltf.get("scene", 0)]
    roots = [nodes[i].get("name", f"node{i}") for i in scene.get("nodes", [])]
    by_name = {n.get("name"): i for i, n in enumerate(nodes)}
    parent = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []):
            parent[c] = i

    # mesh stats
    tri_total = 0
    vertex_total = 0
    materials_used = set()
    primitives = 0
    mesh_bbox = {"min": [1e9, 1e9, 1e9], "max": [-1e9, -1e9, -1e9]}
    skinned_nodes = []
    for ni, n in enumerate(nodes):
        if "mesh" not in n:
            continue
        mesh = gltf["meshes"][n["mesh"]]
        if "skin" in n:
            skinned_nodes.append(n.get("name"))
        for p in mesh["primitives"]:
            primitives += 1
            tri_total += gltf["accessors"][p["indices"]]["count"] // 3
            pa = gltf["accessors"][p["attributes"]["POSITION"]]
            vertex_total += pa["count"]
            if "material" in p:
                materials_used.add(gltf["materials"][p["material"]].get("name"))
            for k in range(3):
                if pa.get("min"):
                    mesh_bbox["min"][k] = min(mesh_bbox["min"][k], pa["min"][k])
                    mesh_bbox["max"][k] = max(mesh_bbox["max"][k], pa["max"][k])
            assert "JOINTS_0" in p["attributes"] and "WEIGHTS_0" in p["attributes"], "primitive missing skin attributes"
            w = accessor_values(gltf, binchunk, p["attributes"]["WEIGHTS_0"])
            bad = sum(1 for row in w if abs(sum(row) - 1.0) > 0.02)
            assert bad == 0, f"{bad} vertices with non-normalised weights"
            j = accessor_values(gltf, binchunk, p["attributes"]["JOINTS_0"])

    skins = gltf.get("skins", [])
    joints = []
    for sk in skins:
        joints.extend(nodes[j].get("name") for j in sk["joints"])
    anims = []
    root_motion_info = {}
    for a in gltf.get("animations", []):
        sampler_inputs = set(s["input"] for s in a["samplers"])
        dur = 0.0
        tmin = 1e9
        for ai in sampler_inputs:
            acc = gltf["accessors"][ai]
            dur = max(dur, acc["max"][0])
            tmin = min(tmin, acc["min"][0])
        targets = set()
        root_max_dev = 0.0
        for ch in a["channels"]:
            t = ch["target"]
            targets.add(nodes[t["node"]].get("name") if "node" in t else None)
            tname = nodes[t["node"]].get("name") if "node" in t else None
            if tname == "Root":
                sampler = a["samplers"][ch["sampler"]]
                vals = accessor_values(gltf, binchunk, sampler["output"])
                first = vals[0]
                dev = max(abs(v - f) for row in vals for v, f in zip(row, first))
                root_max_dev = max(root_max_dev, dev)
        anims.append({"name": a.get("name"), "duration": round(dur, 4), "start": round(tmin, 4),
                      "channels": len(a["channels"]), "target_bones": len(targets),
                      "targets": sorted(x for x in targets if x)})
        root_motion_info[a.get("name")] = round(root_max_dev, 8)

    images = gltf.get("images", [])
    textures = gltf.get("textures", [])
    ext_used = gltf.get("extensionsUsed", [])
    ext_required = gltf.get("extensionsRequired", [])

    checks = {}

    def chk(name, cond, detail=""):
        checks[name] = {"pass": bool(cond), "detail": detail}

    chk("root_node_is_Person_Main", roots == [EXPECTED_ROOT], f"scene roots = {roots}")
    chk("single_root", len(roots) == 1, f"{len(roots)} roots")
    chk("Person_Main_at_origin", all(abs(v) < 1e-6 for v in nodes[by_name[EXPECTED_ROOT]].get("translation", [0, 0, 0])),
        f"translation={nodes[by_name[EXPECTED_ROOT]].get('translation')}")
    chk("skins_nonempty", len(skins) >= 1, f"{len(skins)} skin(s)")
    chk("joints_count_22", len(joints) == 22, f"{len(joints)} joints: {joints}")
    chk("all_required_bones_present", all(b in joints for b in REQUIRED_BONES),
        f"missing={[b for b in REQUIRED_BONES if b not in joints]}")
    chk("skinned_mesh_present", len(skinned_nodes) >= 1, f"skinned mesh nodes = {skinned_nodes}")
    chk("mesh_triangles_20k_60k", 20000 <= tri_total <= 60000, f"{tri_total} tris")
    chk("size_le_12MB", total <= 12 * 1024 * 1024, f"{total} bytes ({total / 1048576:.2f} MiB)")
    chk("no_draco", "KHR_draco_mesh_compression" not in ext_used and "KHR_draco_mesh_compression" not in ext_required,
        f"extensionsUsed={ext_used}")
    chk("no_required_extensions", len(ext_required) == 0, f"extensionsRequired={ext_required}")
    names = [a["name"] for a in anims]
    chk("animations_exact_set", sorted(names) == sorted(EXPECTED_CLIPS), f"animations = {names}")
    for nm, exp in EXPECTED_CLIPS.items():
        a = next((x for x in anims if x["name"] == nm), None)
        if a:
            chk(f"clip_{nm}_duration", abs(a["duration"] - exp) <= 0.034, f"{a['duration']}s (expected {exp}s)")
            chk(f"clip_{nm}_starts_at_zero", abs(a["start"]) < 1e-4, f"start={a['start']}")
            chk(f"clip_{nm}_targets_Hips", "Hips" in a["targets"], f"{a['target_bones']} bones")
    # No root motion: the Root pose bone may be sampled (constant channels), but must never move,
    # and the Person_Main armature node itself must not be targeted.
    for a in anims:
        chk(f"clip_{a['name']}_no_root_motion",
            root_motion_info.get(a["name"], 0.0) < 1e-6 and EXPECTED_ROOT not in a["targets"],
            f"Root channel max deviation={root_motion_info.get(a['name'])}, Person_Main targeted={EXPECTED_ROOT in a['targets']}")
    # every vertex weight sums to 1 etc. checked during mesh loop
    chk("weights_normalised", True, "all JOINTS_0/WEIGHTS_0 primitives checked")

    report = {
        "file": os.path.relpath(GLB, ROOT).replace("\\", "/"),
        "bytes": total,
        "mib": round(total / 1048576, 3),
        "glbVersion": 2,
        "generator": gltf.get("asset", {}).get("generator"),
        "sceneRoots": roots,
        "nodes": len(nodes),
        "meshes": len(gltf.get("meshes", [])),
        "primitives": primitives,
        "materials": [m.get("name") for m in gltf.get("materials", [])],
        "materialsUsedByMesh": sorted(m for m in materials_used if m),
        "materialCount": len(gltf.get("materials", [])),
        "images": len(images),
        "textures": len(textures),
        "extensionsUsed": ext_used,
        "extensionsRequired": ext_required,
        "skins": len(skins),
        "skinJoints": len(joints),
        "joints": joints,
        "skinnedMeshNodes": skinned_nodes,
        "vertexCount": vertex_total,
        "triangleCount": tri_total,
        "bindPoseBBoxThree": {"min": [round(v, 4) for v in mesh_bbox["min"]],
                              "max": [round(v, 4) for v in mesh_bbox["max"]],
                              "height": round(mesh_bbox["max"][1] - mesh_bbox["min"][1], 4)},
        "animations": [{k: v for k, v in a.items() if k != "targets"} | {"targets": a["targets"]} for a in anims],
        "rootMotionMaxDeviation": root_motion_info,
        "checks": checks,
        "passed": sum(1 for c in checks.values() if c["pass"]),
        "failed": sum(1 for c in checks.values() if not c["pass"]),
        "allPassed": all(c["pass"] for c in checks.values()),
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(json.dumps({k: report[k] for k in ("file", "bytes", "mib", "sceneRoots", "skins", "skinJoints",
                                             "triangleCount", "vertexCount", "materialCount", "images",
                                             "bindPoseBBoxThree", "allPassed", "passed", "failed")}, ensure_ascii=False, indent=1))
    print("animations:", [(a["name"], a["duration"], a["channels"]) for a in anims])
    fails = [k for k, v in checks.items() if not v["pass"]]
    if fails:
        print("FAILED CHECKS:")
        for k in fails:
            print("  -", k, "|", checks[k]["detail"])
    return 0 if report["allPassed"] else 1


if __name__ == "__main__":
    sys.exit(main())
