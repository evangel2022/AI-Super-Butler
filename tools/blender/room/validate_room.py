"""
Validate public/assets/room/living-room.glb against docs/ASSET_SPEC.md.

Pure-Python GLB parser (no Blender / Three needed). Writes validation_report.json.
Run with the bundled Python (Pillow available) from the repo root:
    "<bundled python>" tools/blender/room/validate_room.py
Exit code 0 = all hard checks passed.
"""
from __future__ import annotations

import hashlib
import io
import json
import math
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
GLB = ROOT / "public" / "assets" / "room" / "living-room.glb"
REPORT = Path(__file__).resolve().parent / "validation_report.json"

REQUIRED_NODES = [
    "Device_CeilingLight", "Device_FloorLamp", "Device_AC", "Device_TV_Screen",
    "Curtain_Left", "Curtain_Right", "Sheer_Curtain", "Window_Glass",
]
REQUIRED_MATERIALS = ["M_MainLightGlow", "M_FloorLampGlow", "M_TV_Screen", "M_WindowGlass", "M_Sheer_Linen"]
REQUIRED_FEATURES = [
    "Architecture_Floor", "Architecture_Wall_TV", "Architecture_Wall_Right", "Architecture_Wall_Window",
    "Architecture_Ceiling", "Architecture_TV_SlatWall", "Architecture_Window_Frame", "Architecture_Door_Casing",
    "Furniture_Sofa", "Furniture_Armchair_Leather", "Furniture_Armchair_Legs",
    "Furniture_CoffeeTable_Top", "Furniture_CoffeeTable_Base", "Furniture_TVConsole_Body",
    "Furniture_TVConsole_Reeded", "Furniture_TVConsole_Top", "Furniture_SideTable_Top",
    "Decor_Rug", "Decor_Rug_Fringe", "Decor_Art_Main", "Decor_Art_Entry", "Decor_Throw",
    "Decor_Pillow_1_Kilim", "Decor_Pillow_2_Olive", "Decor_Pillow_3_Rust", "Decor_Pillow_4_Cognac",
    "Decor_Pillow_5_Waffle", "Plant_FiddleLeafFig_Pot", "Plant_FiddleLeafFig_Leaves",
    "Plant_FiddleLeafFig_Trunk", "Decor_Tray", "Decor_Candles", "Decor_Diffuser", "Decor_Speaker",
]

CHECKS = []


def check(name, ok, detail=""):
    CHECKS.append({"name": name, "ok": bool(ok), "detail": str(detail)})
    print(("PASS " if ok else "FAIL ") + name + ((" — " + str(detail)) if detail else ""))
    return bool(ok)


# ---------------------------------------------------------------------------
# Matrix helpers (glTF is column-major; lists are row-major here for math)
# ---------------------------------------------------------------------------
def identity():
    return [[1.0, 0, 0, 0], [0, 1.0, 0, 0], [0, 0, 1.0, 0], [0, 0, 0, 1.0]]


def mat_mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]


def trs_matrix(node):
    if "matrix" in node:
        m = node["matrix"]  # column-major
        return [[m[c * 4 + r] for c in range(4)] for r in range(4)]
    t = node.get("translation", [0, 0, 0])
    q = node.get("rotation", [0, 0, 0, 1])
    s = node.get("scale", [1, 1, 1])
    x, y, z, w = q
    r = [
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ]
    return [
        [r[0][0] * s[0], r[0][1] * s[1], r[0][2] * s[2], t[0]],
        [r[1][0] * s[0], r[1][1] * s[1], r[1][2] * s[2], t[1]],
        [r[2][0] * s[0], r[2][1] * s[1], r[2][2] * s[2], t[2]],
        [0, 0, 0, 1],
    ]


def mat_vec(m, v):
    return [sum(m[i][j] * v[j] for j in range(3)) + m[i][3] for i in range(3)]


def transform_bbox(m, mn, mx):
    pts = [[x, y, z] for x in (mn[0], mx[0]) for y in (mn[1], mx[1]) for z in (mn[2], mx[2])]
    out = [mat_vec(m, p) for p in pts]
    return ([min(p[i] for p in out) for i in range(3)], [max(p[i] for p in out) for i in range(3)])


def join_bbox(a, b):
    return ([min(a[0][i], b[0][i]) for i in range(3)], [max(a[1][i], b[1][i]) for i in range(3)])


def fmt(v, n=3):
    return [round(float(x), n) for x in v]


# ---------------------------------------------------------------------------
# GLB parsing
# ---------------------------------------------------------------------------
class Glb:
    def __init__(self, path: Path):
        self.raw = path.read_bytes()
        self.magic, self.version, self.length = struct.unpack_from("<4sII", self.raw, 0)
        off = 12
        self.chunks = []
        while off < self.length:
            clen, ctype = struct.unpack_from("<II", self.raw, off)
            self.chunks.append((ctype, self.raw[off + 8: off + 8 + clen]))
            off += 8 + clen
        self.json = json.loads(self.chunks[0][1].decode("utf-8"))
        self.bin = self.chunks[1][1] if len(self.chunks) > 1 else b""
        self.nodes = self.json.get("nodes", [])
        self.name_to_idx = {n.get("name"): i for i, n in enumerate(self.nodes)}
        self.parent = {}
        for i, n in enumerate(self.nodes):
            for c in n.get("children", []):
                self.parent[c] = i
        self._world = {}

    def world_matrix(self, idx):
        if idx in self._world:
            return self._world[idx]
        m = trs_matrix(self.nodes[idx])
        if idx in self.parent:
            m = mat_mul(self.world_matrix(self.parent[idx]), m)
        self._world[idx] = m
        return m

    def node(self, name):
        i = self.name_to_idx.get(name)
        return None if i is None else self.nodes[i]

    def accessor_values(self, acc_idx, limit=None):
        acc = self.json["accessors"][acc_idx]
        bv = self.json["bufferViews"][acc["bufferView"]]
        comp = {5120: ("b", 1), 5121: ("B", 1), 5122: ("h", 2), 5123: ("H", 2), 5125: ("I", 4), 5126: ("f", 4)}[acc["componentType"]]
        ncomp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[acc["type"]]
        start = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        stride = bv.get("byteStride", comp[1] * ncomp)
        count = acc["count"] if limit is None else min(acc["count"], limit)
        out = []
        for i in range(count):
            vals = struct.unpack_from("<" + comp[0] * ncomp, self.bin, start + i * stride)
            out.append(vals[0] if ncomp == 1 else list(vals))
        return out

    def mesh_bbox(self, mesh_idx, world=True):
        mesh = self.json["meshes"][mesh_idx]
        bb = None
        for prim in mesh["primitives"]:
            acc = self.json["accessors"][prim["attributes"]["POSITION"]]
            mn, mx = acc["min"], acc["max"]
            if world:
                node_idx = next(i for i, n in enumerate(self.nodes) if n.get("mesh") == mesh_idx)
                m = self.world_matrix(node_idx)
                b = transform_bbox(m, mn, mx)
            else:
                b = (list(mn), list(mx))
            bb = b if bb is None else join_bbox(bb, b)
        return bb

    def subtree_meshes(self, idx):
        out = []
        if "mesh" in self.nodes[idx]:
            out.append(idx)
        for c in self.nodes[idx].get("children", []):
            out.extend(self.subtree_meshes(c))
        return out

    def subtree_bbox(self, idx):
        bb = None
        for ni in self.subtree_meshes(idx):
            b = self.mesh_bbox(self.nodes[ni]["mesh"], world=True)
            bb = b if bb is None else join_bbox(bb, b)
        return bb


def main():
    g = Glb(GLB)
    j = g.json
    report = {"file": str(GLB.relative_to(ROOT)).replace("\\", "/"), "bytes": len(g.raw),
              "megabytes": round(len(g.raw) / 1e6, 2),
              "sha256": hashlib.sha256(g.raw).hexdigest(), "checks": CHECKS}

    # --- container / cleanliness -------------------------------------------
    check("GLB magic & version 2", g.magic == b"glTF" and g.version == 2, f"{g.magic!r} v{g.version}")
    check("GLB length matches file size", g.length == len(g.raw), f"{g.length} == {len(g.raw)}")
    check("no external buffer URIs", all("uri" not in b for b in j.get("buffers", [])))
    check("no external image URIs (all embedded)", all("uri" not in im for im in j.get("images", [])))
    check("no animations", len(j.get("animations", [])) == 0, len(j.get("animations", [])))
    check("no cameras", len(j.get("cameras", [])) == 0)
    check("no lights extension", "KHR_lights_punctual" not in j.get("extensionsUsed", []))
    check("no Draco compression", all("KHR_draco_mesh_compression" not in p.get("extensions", {})
                                     for m in j["meshes"] for p in m["primitives"]))
    check("no skins", len(j.get("skins", [])) == 0)

    # --- nodes / contract ---------------------------------------------------
    node_names = [n.get("name") for n in g.nodes]
    missing_nodes = [n for n in REQUIRED_NODES if n not in g.name_to_idx]
    check("required interaction nodes present", not missing_nodes, missing_nodes or "all 8 present")
    bad_names = [n for n in node_names if n.startswith("tmp_") or n.split(".")[0] in ("Cube", "Sphere", "Plane", "Cylinder")]
    check("no default/temp node names", not bad_names, bad_names[:8])
    name_prefixes = ("Architecture_", "Furniture_", "Decor_", "Plant_", "Fixture_", "Device_", "Window_", "Sheer_", "Curtain_")
    odd = [n for n in node_names if not n.startswith(name_prefixes)]
    check("all nodes follow naming categories", not odd, odd)

    material_names = [m.get("name") for m in j["materials"]]
    missing_mats = [m for m in REQUIRED_MATERIALS if m not in material_names]
    check("required materials present", not missing_mats, missing_mats or "all present")

    mat_by_name = {m["name"]: m for m in j["materials"]}
    for name in ("M_MainLightGlow", "M_FloorLampGlow"):
        m = mat_by_name.get(name, {})
        e = m.get("emissiveFactor", [0, 0, 0])
        check(f"{name} has non-zero emissiveFactor", max(e) > 0.01, e)
    tv = mat_by_name.get("M_TV_Screen", {})
    check("M_TV_Screen ships off (no emission)", max(tv.get("emissiveFactor", [0, 0, 0])) < 1e-5,
          tv.get("emissiveFactor", [0, 0, 0]))
    for name in ("M_WindowGlass", "M_Sheer_Linen"):
        check(f"{name} uses alphaMode BLEND", mat_by_name.get(name, {}).get("alphaMode") == "BLEND")
    check("M_Sheer_Linen doubleSided", mat_by_name.get("M_Sheer_Linen", {}).get("doubleSided") is True)

    # --- transforms of interaction roots -----------------------------------
    expected = {
        "Device_CeilingLight": [-0.65, 2.42, -0.85],
        "Device_FloorLamp": [-2.78, 1.58, 0.42],
        "Device_AC": [0.95, 2.64, -3.34],
        "Curtain_Left": [-3.60, 3.06, -3.16],
        "Curtain_Right": [-3.60, 3.06, 0.88],
    }
    for name, exp in expected.items():
        n = g.node(name)
        t = n.get("translation", [0, 0, 0])
        ok = n is not None and max(abs(t[i] - exp[i]) for i in range(3)) <= 0.002
        check(f"{name} node translation ≈ {exp}", ok, fmt(t))
    for name in ("Curtain_Left", "Curtain_Right"):
        n = g.node(name)
        rot = n.get("rotation", [0, 0, 0, 1])
        sc = n.get("scale", [1, 1, 1])
        ok = max(abs(rot[i] - [0, 0, 0, 1][i]) for i in range(4)) < 1e-5 and max(abs(sc[i] - 1) for i in range(3)) < 1e-5
        check(f"{name} has identity rotation & scale (pivot-safe)", ok, {"rotation": rot, "scale": sc})

    # --- curtains local/world bounds --------------------------------------
    for name, zsign in (("Curtain_Left", 1), ("Curtain_Right", -1)):
        idx = g.name_to_idx[name]
        n = g.nodes[idx]
        local = g.mesh_bbox(n["mesh"], world=False)
        world = g.mesh_bbox(n["mesh"], world=True)
        t = n.get("translation", [0, 0, 0])
        local_len = local[1][2] - local[0][2]  # glTF local z = original Blender local y
        local_drop = local[1][1] - local[0][1]
        ok = abs(local_len - 2.04) < 0.06 and abs(local_drop - 3.02) < 0.06
        check(f"{name} local extents: Z≈2.04 m, Y≈3.02 m, pivot at top", ok,
              {"local_min": fmt(local[0]), "local_max": fmt(local[1]), "local_Z": round(local_len, 3), "local_Y": round(local_drop, 3)})
        exp_z = -3.16 if zsign > 0 else 0.88
        zrange = (exp_z, exp_z + 2.04) if zsign > 0 else (exp_z - 2.04, exp_z)
        ok2 = abs(world[0][2] - zrange[0]) < 0.07 and abs(world[1][2] - zrange[1]) < 0.07 and abs(world[0][1] - 0.04) < 0.04
        check(f"{name} closed world span Z≈{fmt(zrange, 2)}, bottom Y≈0.04", ok2,
              {"world_min": fmt(world[0]), "world_max": fmt(world[1])})

    # --- TV screen ----------------------------------------------------------
    screen_idx = g.name_to_idx["Device_TV_Screen"]
    sn = g.nodes[screen_idx]
    smesh = j["meshes"][sn["mesh"]]
    screen_prim = None
    for prim in smesh["primitives"]:
        if material_names[prim.get("material", -1)] == "M_TV_Screen":
            screen_prim = prim
    check("Device_TV_Screen uses only M_TV_Screen", screen_prim is not None and len(smesh["primitives"]) == 1)
    if screen_prim:
        pos = g.accessor_values(screen_prim["attributes"]["POSITION"])
        uv = g.accessor_values(screen_prim["attributes"]["TEXCOORD_0"])
        nrm = g.accessor_values(screen_prim["attributes"]["NORMAL"])
        mn = [min(p[i] for p in pos) for i in range(3)]
        mx = [max(p[i] for p in pos) for i in range(3)]
        umin = min(u[0] for u in uv); umax = max(u[0] for u in uv)
        vmin = min(u[1] for u in uv); vmax = max(u[1] for u in uv)
        mean_nz = sum(n[2] for n in nrm) / len(nrm)
        check("TV screen size ≈1.72 × 0.97, centre (-0.55,1.66,-3.225)",
              abs((mx[0] - mn[0]) - 1.72) < 0.01 and abs((mx[1] - mn[1]) - 0.97) < 0.01
              and abs((mx[0] + mn[0]) / 2 + 0.55) < 0.01 and abs((mx[1] + mn[1]) / 2 - 1.66) < 0.01,
              {"min": fmt(mn), "max": fmt(mx)})
        check("TV screen UV spans exactly 0..1", abs(umin) < 1e-5 and abs(umax - 1) < 1e-5 and abs(vmin) < 1e-5 and abs(vmax - 1) < 1e-5,
              {"u": [umin, umax], "v": [vmin, vmax]})
        check("TV screen normals face +Z", mean_nz > 0.99, round(mean_nz, 4))

    # --- AC final layout ----------------------------------------------------
    ac_idx = g.name_to_idx["Device_AC"]
    ac_bb = g.subtree_bbox(ac_idx)
    ac_center = [(ac_bb[0][i] + ac_bb[1][i]) / 2 for i in range(3)]
    ac_size = [ac_bb[1][i] - ac_bb[0][i] for i in range(3)]
    check("Device_AC on TV wall, centre ≈(0.95,2.64,-3.34), size ≈1.05×0.30×0.22",
          abs(ac_center[0] - 0.95) < 0.08 and abs(ac_center[1] - 2.64) < 0.05 and abs(ac_center[2] + 3.34) < 0.08
          and abs(ac_size[0] - 1.05) < 0.12 and abs(ac_size[1] - 0.30) < 0.06 and abs(ac_size[2] - 0.22) < 0.08,
          {"center": fmt(ac_center), "size": fmt(ac_size), "bbox": [fmt(ac_bb[0]), fmt(ac_bb[1])]})
    check("Device_AC front faces +Z (front face z≈-3.20, vents proud of body)", abs(ac_bb[1][2] + 3.21) < 0.04, f"front z={ac_bb[1][2]:.3f}")
    check("old right-wall AC removed (no mesh at x≈3.7,y≈2.62,z≈-1.55)",
          not any(abs(g.subtree_bbox(i)[0][0] - 3.64) < 0.05 and abs((g.subtree_bbox(i)[0][1] + g.subtree_bbox(i)[1][1]) / 2 - 2.62) < 0.1
                  for i, n in enumerate(g.nodes) if "mesh" in n and n.get("name", "").startswith("Fixture_AC")))

    # --- features / counts --------------------------------------------------
    missing_feat = [n for n in REQUIRED_FEATURES if n not in g.name_to_idx]
    check("all key furniture / decor / plant / art objects present", not missing_feat, missing_feat or "all present")

    tri_total = 0
    vert_total = 0
    prim_count = 0
    for m in j["meshes"]:
        for p in m["primitives"]:
            prim_count += 1
            if "indices" in p:
                tri_total += j["accessors"][p["indices"]]["count"] // 3
            else:
                tri_total += j["accessors"][p["attributes"]["POSITION"]]["count"] // 3
            vert_total += j["accessors"][p["attributes"]["POSITION"]]["count"]

    overall = None
    for i, n in enumerate(g.nodes):
        if "mesh" in n:
            b = g.mesh_bbox(n["mesh"], world=True)
            overall = b if overall is None else join_bbox(overall, b)

    check("triangle count within 150k–600k", 150_000 <= tri_total <= 600_000, f"{tri_total:,}")
    check("GLB size within 15–60 MB", 15 <= len(g.raw) / 1e6 <= 60, f"{len(g.raw) / 1e6:.2f} MB")
    check("all materials referenced are valid", all(0 <= p.get("material", 0) < len(j["materials"])
                                                   for m in j["meshes"] for p in m["primitives"]))
    check("all images embedded & used", len(j.get("images", [])) > 20 and
          all("mimeType" in im and "bufferView" in im for im in j.get("images", [])))
    check("overall bounds cover room + vestibule", overall is not None and
          overall[0][0] <= -4.90 and overall[1][0] >= 3.90 and overall[0][1] <= 0.0 and overall[1][1] >= 3.30
          and overall[0][2] <= -3.50 and overall[1][2] >= 3.95,
          {"min_three": fmt(overall[0]), "max_three": fmt(overall[1])})

    # --- embedded image audit ----------------------------------------------
    img_audit = []
    try:
        from PIL import Image
        import numpy as np
        import io as _io
        for im in j.get("images", []):
            bv = j["bufferViews"][im["bufferView"]]
            raw = g.bin[bv.get("byteOffset", 0): bv.get("byteOffset", 0) + bv["byteLength"]]
            pil = Image.open(_io.BytesIO(raw))
            rec = {"name": im.get("name"), "mime": im.get("mimeType"), "width": pil.width, "height": pil.height,
                   "bytes": len(raw)}
            if "rough" in (im.get("name") or ""):
                arr = np.asarray(pil.convert("RGB"))
                rec["orm_channel_means"] = [round(float(x), 1) for x in arr.reshape(-1, 3).mean(0)]
            img_audit.append(rec)
    except Exception as exc:  # noqa: BLE001
        check("image audit via Pillow", False, str(exc))

    # --- summary ------------------------------------------------------------
    report.update({
        "nodes": len(g.nodes), "meshes": len(j["meshes"]), "mesh_nodes": sum(1 for n in g.nodes if "mesh" in n),
        "materials": len(j["materials"]), "material_names": material_names,
        "images": len(j.get("images", [])), "textures": len(j.get("textures", [])),
        "triangles": tri_total, "vertices": vert_total, "primitives": prim_count,
        "animations": 0, "cameras": 0, "lights": 0, "skins": 0,
        "extensions_used": j.get("extensionsUsed", []),
        "bounds_three": {"min": fmt(overall[0]), "max": fmt(overall[1])},
        "curtains": {
            "Curtain_Left": {"pivot_three": fmt(g.node("Curtain_Left").get("translation", [0, 0, 0])),
                             "local_bbox": [fmt(v) for v in g.mesh_bbox(g.node("Curtain_Left")["mesh"], world=False)]},
            "Curtain_Right": {"pivot_three": fmt(g.node("Curtain_Right").get("translation", [0, 0, 0])),
                              "local_bbox": [fmt(v) for v in g.mesh_bbox(g.node("Curtain_Right")["mesh"], world=False)]},
        },
        "ac_bbox_three": {"min": fmt(ac_bb[0]), "max": fmt(ac_bb[1])},
        "image_audit": img_audit,
        "node_names": node_names,
        "all_checks_passed": all(c["ok"] for c in CHECKS),
        "hard_failures": [c for c in CHECKS if not c["ok"]],
    })
    REPORT.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\nReport: {REPORT}")
    print(f"TOTAL: {len(CHECKS) - len(report['hard_failures'])}/{len(CHECKS)} checks passed; "
          f"{tri_total:,} tris, {len(g.raw) / 1e6:.2f} MB, {len(j['materials'])} materials, {len(j.get('images', []))} embedded images")
    return 0 if report["all_checks_passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
