# Third-Party Notices — AI Super Butler

Last updated: 2026-12-18 (ASB-RELEASE-GATE-001). This is the human-readable summary. Authoritative per-component details, evidence URLs/files, SHA-256 and redistribution conditions: [`docs/release-gate/LICENSE_MANIFEST.json`](docs/release-gate/LICENSE_MANIFEST.json). **Complete transitive npm license texts:** [`docs/release-gate/licenses/THIRD_PARTY_NOTICES_FULL.md`](docs/release-gate/licenses/THIRD_PARTY_NOTICES_FULL.md) (160 packages, 100 deduplicated full texts; per-package copies under `docs/release-gate/licenses/npm/`). Audit narrative: [`docs/release-gate/LICENSE_AUDIT_REPORT.md`](docs/release-gate/LICENSE_AUDIT_REPORT.md). SBOM: [`docs/release-gate/sbom/asb-release-sbom.cdx.json`](docs/release-gate/sbom/asb-release-sbom.cdx.json).

> **Scope of the root `LICENSE`:** `LICENSE` contains the standard MIT license terms for AI Super Butler's project code, original 3D assets and documentation. Third-party components and assets remain under their own licenses — see the per-component notices below and in the license manifest. Third-party assets are NOT relicensed under MIT.

**Project code, docs, tests, original 3D models/textures:** MIT — see [LICENSE](LICENSE).

## Public release package — assets actually distributed

| Component | Version / file | License | Evidence | Redistribution conditions |
| --- | --- | --- | --- | --- |
| **PoseLandmarker Lite** (BlazePose Lite, float16 task) | `public/models/p1/pose_landmarker_lite.task`; 5,777,746 B; SHA-256 `59929e1d…d574a` | **Apache-2.0** | Official BlazePose GHUM 3D model card (`docs/release-gate/licenses/Model-Card-BlazePose-GHUM-3D.pdf`, text extract), Apache-2.0 text, official GCS object metadata; local MD5 `BKdd33yBGsehpFIyZt19iA==` matches GCS `md5Hash` | Include official model card + Apache-2.0 text + NOTICE; state modifications (none; byte-identical official task). Card: single-person, entertainment-oriented, **not life-critical**; do not claim medical/safety use. |
| **MediaPipe Tasks Vision** npm + WASM | `@mediapipe/tasks-vision@0.10.17`; `public/wasm/p1/*` (4 files) | **Apache-2.0** | npm package metadata (license Apache-2.0; author mediapipe@google.com); WASM byte-identical to npm package; full text `L-084` in bundle | Apache-2.0: retain copyright/license/NOTICE; include Apache text + NOTICE. |
| **Manrope** font | `@fontsource-variable/manrope@5.3.2` (bundled in `dist`) | **SIL OFL 1.1** | `docs/release-gate/licenses/OFL-Manrope.txt` | OFL 1.1: embed/redistribute with software; do not sell fonts standalone; retain copyright/license. |
| **Instrument Serif** font | `@fontsource/instrument-serif@5.3.1` (bundled in `dist`) | **SIL OFL 1.1** | `docs/release-gate/licenses/OFL-InstrumentSerif.txt` | Same as above. |
| **3D room & character models + original textures** | `public/assets/room/living-room.glb` (34.6 MB), `public/assets/character/person.glb` (3.9 MB), original textures | **MIT** (project-original) | `docs/ASSET_SOURCES.md`, `docs/ASSETS_ROOM.md`, `docs/ASSETS_PERSON.md`, `tools/blender/**` | MIT; no external 3D models / Mixamo / stock art. |
| **Poly Haven HDRI + PBR source textures (derived)** | `public/assets/hdri/day.hdr` (`garden_nook`), `night.hdr` (`rogland_clear_night`), 8 source texture sets → embedded textures | **CC0 1.0** | `docs/ASSET_SOURCES.md`, `docs/release-gate/raw/polyhaven_manifest.json`, `https://polyhaven.com/license` | CC0: copy/modify/commercial use without attribution; provenance recorded. |
| **Favicon** | `public/favicon.svg` | MIT (project-original) | LICENSE | — |

> Per-file hashes for all public assets: `LICENSE_MANIFEST.json` → `publicAssets`. The provenance check confirms: pose weight MD5 matches the official Google GCS object; all 4 WASM files match the official npm package; the removed detector copy also matched GCS MD5 (archived, not distributed).

## Excluded from public release (not distributed)

| Item | Status | Reason / evidence |
| --- | --- | --- |
| **EfficientDet-Lite0** weight (`efficientdet_lite0.tflite`, 7,254,339 B, SHA-256 `4b591000…e780993`) | **REMOVED** from public assets; archived local-only at `.tools/release-excluded/`; app is pose-only | No sufficient per-weight official license evidence: official `mediapipe-assets` bucket lists 9 model cards and **none** for EfficientDet; official Google object-detector docs describe the model but do not state weight license; GCS metadata has no license field. Secondary redistributors' Apache-2.0 claims are not sufficient primary evidence. See `LICENSE_MANIFEST.json.excludedAssets` and `LICENSE_AUDIT_REPORT.md` §2. |
| **Mixkit six real/derived clips + stock-frame screenshots** | **LOCAL-ONLY QA** (ignored by git; excluded from public package, public manifest, SBOM; tests skip without them) | Mixkit Stock Video Free License permits project use/distribution but restricts standalone/stock redistribution; public-repo inclusion is legally ambiguous. License snapshot: `docs/release-gate/licenses/Mixkit-*`; hashes/sources: `tests/fixtures/p1/real/SOURCES.md`, `LICENSE_MANIFEST.json.localOnlyExcluded`. |
| Historical stage evidence/logs/screenshots, local caches, `node_modules`, `dist`, `.tools` | Not in public package | Local audit/evidence bundle; release manifest lists exclusions. |

## npm dependencies (all 160 installed; 65 production, 95 dev/transitive-non-prod)

Generated from the installed lockfile tree on 2026-12-18. Counts: **MIT 135 · Apache-2.0 11 · OFL-1.1 2 · CC-BY-4.0 1 · ISC 9 · BSD-3-Clause 2**. All 160 packages have a license text in the full bundle:

- 157 license files came from installed packages;
- 1 from an official npm tarball;
- **6** are canonical license templates because the published npm tarball contains **no LICENSE file**: `@mediapipe/tasks-vision@0.10.17` and `draco3d@1.5.9` (Apache-2.0 canonical text; authors Google), plus `@react-three/fiber`, `maath`, `stackback`, `stats-gl` (MIT canonical text + attribution from package metadata/README); `@esbuild/win32-x64` was covered by an official npm tarball license file. Each has a `SOURCE.json` recording provenance and the limitation; upstream license files should be requested if a distributor requires verbatim upstream files. (GitHub raw fetch was blocked from this network; npm registry metadata/tarballs were checked.)
- Runtime dependencies of this app are the production subset (React, react-dom, three, @react-three/fiber, @react-three/drei, zustand, @mediapipe/tasks-vision, @fontsource-variable/manrope, @fontsource/instrument-serif + their transitive deps). DevDependencies are build/test-only and not shipped in `dist/` (Playwright, Vite, TypeScript, Vitest etc. are included for complete build reproducibility).
- Full per-package index and texts: `docs/release-gate/licenses/THIRD_PARTY_NOTICES_FULL.md`; per-package metadata: `docs/release-gate/licenses/npm/<pkg>@<version>/SOURCE.json`; machine-readable: `LICENSE_MANIFEST.json` → `npm.packages`.

## Trademarks & factual references

"AI Super Butler" is the project name; no registered-trademark claim is made. MediaPipe, Google, Chrome, Mixkit, Poly Haven, React, Three.js, npm and other names are third-party marks used only factually; no partnership, endorsement, or trademark license is claimed. No trademark search/clearance was performed (recommended before commercial launch). MIT does not grant trademark rights.

## Distribution checklist

1. Retain `LICENSE` (MIT), this file, `docs/release-gate/licenses/` (all texts, model card, OFL, Apache), `LICENSE_MANIFEST.json`, and SBOM with any public distribution.
2. Include the BlazePose model card + Apache-2.0 text + NOTICE for the pose weight and MediaPipe WASM; state no modifications.
3. Do **not** add EfficientDet-Lite0 or Mixkit clips/screenshots to the public repository/package. If you have your own Mixkit license decision or licensed replacement footage, keep it local/private or replace it; real-clip tests skip without local fixtures.
4. For the 6 canonical-template npm packages, optionally attach the upstream license file when available.
5. This is an engineering license audit, not legal advice; have counsel review before commercial/public launch.

## Historical stages

The historical audit in `docs/product-readiness/LICENSE_AUDIT_REPORT.md` (2026-12-18 earlier stage) recorded EfficientDet-Lite0 as an open reservation and Mixkit as a decision item. **This release-gate audit supersedes it**: EfficientDet was removed and Mixkit excluded; see `docs/release-gate/LICENSE_AUDIT_REPORT.md`.
