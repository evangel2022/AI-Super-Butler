"""
Fetch CC0 source textures and HDRIs from Poly Haven for the G1 living room.

Run from the repository root:
    python tools/blender/room/fetch_assets.py

Raw downloads are cached under tools/blender/room/sources/ (not loaded directly by
Blender). prepare_textures.py then turns them into the final, documented textures
under public/assets/room/textures/. HDRIs are written straight to public/assets/hdri/.
"""
from __future__ import annotations

import hashlib
import json
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SOURCES = Path(__file__).resolve().parent / "sources"
HDRI_DIR = ROOT / "public" / "assets" / "hdri"
HEADERS = {"User-Agent": "AI-Super-Butler-asset-pipeline/1.0 (CC0 asset fetch)"}

# asset id -> map names from Poly Haven's files API. Diffuse/nor_gl/Rough are used
# directly; AO is kept for provenance and optionally multiplied into the rug.
TEXTURES = {
    "herringbone_parquet": ["Diffuse", "nor_gl", "Rough", "AO"],
    "walnut_veneer": ["Diffuse", "nor_gl", "Rough"],
    "beige_wall_001": ["Diffuse", "nor_gl", "Rough"],
    "curly_teddy_natural": ["Diffuse", "nor_gl", "Rough"],
    "rough_linen": ["Diffuse", "nor_gl", "Rough"],
    "hessian_380": ["Diffuse", "nor_gl", "Rough"],
    "fabric_leather_01": ["Diffuse", "nor_gl", "Rough"],
    "waffle_pique_cotton": ["Diffuse", "nor_gl", "Rough"],
}

HDRIS = {
    "day": "garden_nook",
    "night": "rogland_clear_night",
}


def get_json(url: str):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


def download(url: str, dest: Path, expected_md5: str | None = None, retries: int = 3):
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 1024:
        if not expected_md5 or md5_file(dest) == expected_md5:
            return False
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=180) as r:
                data = r.read()
            dest.write_bytes(data)
            if expected_md5 and hashlib.md5(data).hexdigest() != expected_md5:
                raise RuntimeError(f"md5 mismatch for {dest.name}")
            return True
        except Exception as exc:  # noqa: BLE001 - network retry
            print(f"  retry {attempt + 1}/{retries}: {exc}", flush=True)
            time.sleep(2 + attempt * 2)
    raise RuntimeError(f"download failed: {url}")


def md5_file(path: Path) -> str:
    h = hashlib.md5()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def author_string(info) -> str:
    authors = info.get("authors") or {}
    return "; ".join(f"{k} ({v})" for k, v in authors.items())


def main():
    print("Fetching Poly Haven CC0 sources (2K maps, 2K HDRIs)...", flush=True)
    SOURCES.mkdir(parents=True, exist_ok=True)
    HDRI_DIR.mkdir(parents=True, exist_ok=True)
    manifest = {
        "license": "CC0 1.0 Universal (https://polyhaven.com/license)",
        "license_url": "https://polyhaven.com/license",
        "source_site": "https://polyhaven.com",
        "downloaded_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "textures": {},
        "hdris": {},
    }

    for asset_id, maps in TEXTURES.items():
        info = get_json(f"https://api.polyhaven.com/info/{asset_id}")
        files = get_json(f"https://api.polyhaven.com/files/{asset_id}")
        entry = {
            "name": info.get("name"),
            "authors": info.get("authors"),
            "author_string": author_string(info),
            "url": f"https://polyhaven.com/a/{asset_id}",
            "dimensions_mm": info.get("dimensions"),
            "license": "CC0 1.0 Universal",
            "maps": {},
        }
        for map_name in maps:
            variants = files.get(map_name, {})
            res = "1k" if asset_id == "waffle_pique_cotton" else "2k"
            fmt = "jpg"
            node = variants.get(res, {}).get(fmt)
            if not node:
                # fall back to any available jpg size, preferring 2k
                for r in ("2k", "1k", "4k"):
                    node = variants.get(r, {}).get(fmt)
                    if node:
                        res = r
                        break
            if not node:
                print(f"  !! {asset_id}:{map_name} unavailable, skipped")
                continue
            filename = f"{asset_id}_{map_name.lower()}_{res}.jpg"
            dest = SOURCES / asset_id / filename
            fresh = download(node["url"], dest, node.get("md5"))
            entry["maps"][map_name] = {
                "file": str(dest.relative_to(ROOT)).replace("\\", "/"),
                "resolution": res,
                "url": node["url"],
                "size_bytes": dest.stat().st_size,
                "md5": md5_file(dest),
                "downloaded_now": fresh,
            }
            print(f"  {asset_id}/{map_name} [{res}] {dest.stat().st_size / 1e6:.2f} MB", flush=True)
        manifest["textures"][asset_id] = entry

    for slot, asset_id in HDRIS.items():
        info = get_json(f"https://api.polyhaven.com/info/{asset_id}")
        files = get_json(f"https://api.polyhaven.com/files/{asset_id}")
        node = files["hdri"]["2k"]["hdr"]
        dest = HDRI_DIR / f"{slot}.hdr"
        fresh = download(node["url"], dest, node.get("md5"))
        manifest["hdris"][slot] = {
            "asset_id": asset_id,
            "name": info.get("name"),
            "authors": info.get("authors"),
            "author_string": author_string(info),
            "url": f"https://polyhaven.com/a/{asset_id}",
            "license": "CC0 1.0 Universal",
            "resolution": "2048 x 1024 (2K HDR)",
            "file": str(dest.relative_to(ROOT)).replace("\\", "/"),
            "source_url": node["url"],
            "size_bytes": dest.stat().st_size,
            "md5": md5_file(dest),
            "downloaded_now": fresh,
        }
        print(f"  HDRI {slot}: {asset_id} -> {dest.name} {dest.stat().st_size / 1e6:.2f} MB", flush=True)

    with (SOURCES / "polyhaven_manifest.json").open("w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
    print("Done. Manifest: tools/blender/room/sources/polyhaven_manifest.json")


if __name__ == "__main__":
    sys.exit(main())
