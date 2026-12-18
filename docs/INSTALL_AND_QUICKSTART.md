# Installation & quick start · AI Super Butler (G1 + P1.1 + P1.2–P1.4, product readiness)

Last updated: 2026-12-18 · Task: ASB-PRODUCT-READINESS-001. This is a **local demo / reference prototype**, not a hardened multi-user service. No real camera, no real smart-home devices, no cloud inference.

## 1. Requirements

| Item | Requirement | Tested / notes |
| --- | --- | --- |
| OS | Windows 10/11, macOS or Linux desktop | Windows 11 tested; PowerShell commands below |
| Node.js | ≥ 20 | v26.13.0 tested |
| pnpm | 10+ (`packageManager: pnpm@12.9.1`) | pnpm 12.9.1 tested |
| Browser | Desktop Chrome or Edge with WebGL 2 & `requestVideoFrameCallback` (rVFC) | Chrome 160 tested (system channel); 1920×1080 recommended |
| GPU | Hardware-accelerated GPU strongly recommended; 4 GB+ VRAM recommended | RTX 5050 8 GB (`nvidia-smi` 8151 MiB) tested; software renderer will be slow |
| RAM | 8 GB+ | 32 GB host tested; browser progress depends on other tabs |
| Disk | ~2 GB free for dependencies/build, plus test media/logs | ~137 GB free at audit |
| Network | Only needed for `pnpm install` and (already committed) model/fixture acquisition; **runtime inference is local** | No external inference endpoints; do not upload personal footage |
| Optional | `nvidia-smi` for GPU stats; `ffmpeg` not required (fixture derivation uses browser MediaRecorder) | `ffmpeg` absent on test host |

No real camera, microphone, smart-home hub, MQTT broker, database, or account is required or supported.

## 2. Fresh install

```powershell
cd AI-Super-Butler   # 仓库根目录（或你克隆/解压后的目录）
pnpm install
node scripts/product-preflight.mjs     # environment + model/fixture manifest check
pnpm build
pnpm preview                           # http://127.0.0.1:4173
```

For development with HMR:

```powershell
pnpm dev                                # http://127.0.0.1:4173
```

> The preview server only listens on localhost by default. Do not expose it on an untrusted network; there is no authentication and the debug bridge is enabled for local QA.
> Models/WASM are already present in `public/models/p1` and `public/wasm/p1`. `pnpm build` copies them to `dist/`. The browser never fetches models from Google at runtime.

Environment check output is written to `docs/product-readiness/ENVIRONMENT_CHECK.json`. A missing `THIRD_PARTY_NOTICES.md` or asset-check failure appears as `warn`/`fail` — resolve before release.

### Optional: verify model/fixture integrity

```powershell
pnpm validate:models                   # 2 models + 4 WASM + 6 real fixtures + license docs + npm pin
pnpm validate:assets                   # 29 G1 GLB/HDRI/texture checks
```

## 3. First run / in-app help

Open <http://127.0.0.1:4173>. The 3D living room loads immediately; default mode is **SIMULATION** and AUTO is **off**.

- Click device objects (pendant, floor lamp, AC, curtains, TV) or use bottom **回家 / 休息 / 睡眠 / AUTO**.
- Click **帮助与诊断** in the top toolbar for the in-app quick start, environment checks and downloadable diagnostic JSON.
- The video panel footer has **使用说明 / 环境检查** as a shortcut.

### Demo A — simulation (no models, no video)

1. Click **回家 / 休息 / 睡眠** to observe device presets and 3D lighting.
2. Click **AUTO**, then use the simulation-person buttons (进入 / 坐下 / 起身 / 行走 / 离开 / 短暂丢失) to observe deterministic automation, manual priority and the 6-second lost grace.

### Demo B — real model + real video closed loop (AUTO)

1. Switch **输入源 → 本地视频**.
2. Click **AUTO** at the bottom (explicit opt-in; AUTO is never auto-enabled).
3. Choose one of the real clips in `tests/fixtures/p1/real/`:
   - `person-sit-stand-720p.mp4` — sitting → stand_up → walking → sitting; G1 relax → relax → home → relax; avatar sits.
   - `person-enter-leave-720p.mp4` — entered → walking → left; home → away; avatar exits/hides.
   - `person-two-720p.mp4` — real two-person clip; detector can return two people, single-primary policy keeps one G1 person; AUTO off recommended for observation-only.
   - `person-lost-reacquire-720p.mp4` — derived real-footage lost → reacquire within 6 s grace → home stays/cancels grace.
   - `person-lost-away-720p.mp4` — derived real-footage lost → grace expires → away → re-enters → home.
   - `person-walk-1080p.mp4` — 1920×1080 inference; AUTO off / explicit perception for observation-only.
4. Wait for **AI 感知：运行中** (cold model load ~6–10 s; warm ~1–2 s). Playback is not blocked by loading, but early frames before ready are not inferred.
5. Press play and watch the overlay (real detection boxes, 33-point skeleton, ROIs), current person state, visual event log and G1 decision titles.
6. Optional manual priority: lock the main light (e.g. 42%). A real `sitting → relax` event preserves the lock (`decision-preserved`) until **交还 AUTO**.

### Demo C — observation only / 1080p

1. Switch to **本地视频** with AUTO **off**.
2. Select a clip, then click **启用 AI 感知** in the AI block. Wait for **运行中**, then play.
3. Real events update the person/3D/timeline and are logged, but devices/scene/AUTO stay untouched.

### Controls and model gating

| State | Behavior |
| --- | --- |
| Simulation mode | No video, no model loading; G1 unchanged |
| Video mode, AUTO off, AI not enabled | P1.1 transport-only sampling; “AI 感知未启动” + **启用 AI 感知** |
| Video mode, AUTO on | Model sidecar starts automatically; after ready, real visual events drive G1 under existing AUTO rules |
| Video mode, AUTO off + **启用 AI 感知** | Real inference runs; events update person/3D only, devices untouched |
| No rVFC / controlled fallback | Controlled rAF/currentTime sampling only (explicit consent); **no model inference** |
| Model fails | Only AI perception shows error + retry; transport/video/playback/G1 remain usable |
| Replay with perception requested | Waits for the fresh model worker before auto-playing so the opening action isn't missed |
| `?p1Perception=0` | Disables AI perception entirely (transport remains) |

## 4. Verification commands

```powershell
pnpm typecheck
pnpm test                              # 105 unit tests (G1 36 + P1.1 43 + P1.2–1.4 21 + product 5)
pnpm build
pnpm exec playwright test              # 32 E2E total (G1 9 + P1.1 7 + P1.2–1.4 5 + product 7 + release-gate 4); 真实素材用例无本地夹具时会 skip
pnpm test:e2e:p1.1                     # timing-sensitive fallback suite; can run alone
pnpm test:e2e:p1.2-1.4
pnpm exec playwright test tests/e2e/product-readiness.spec.ts
pnpm validate:models
pnpm perf:p1.2-1.4                     # ~1.5 min, real models; writes docs/p1/P1.2_P1.4_PERFORMANCE.json
pnpm longrun:release                   # ≥32 min pose-only real-model soak incl. pause/seek/replay → docs/release-gate/LONG_DURATION_TEST.json
pnpm test:e2e:release-gate             # local network / diagnostics privacy / keyboard / ARIA / contrast / error state
node scripts/product-preflight.mjs     # writes docs/product-readiness/ENVIRONMENT_CHECK.json (historical stage)
node scripts/probe-video-perception.mjs tests/fixtures/p1/real/person-sit-stand-720p.mp4 --auto --seconds=12
```

Notes:
- Real E2E/perf/long-run need preview at `http://127.0.0.1:4173` serving the latest `dist/`; rebuild after source changes.
- Playwright uses system Chrome (`channel: chrome`) at 1920×1080. Headless is used for automation; headed behavior can differ.
- The P1.1 fallback E2E is timing-sensitive; it was hardened in this round (foreground tab + deterministic rewind). If it ever flakes on a heavily loaded machine, run `pnpm test:e2e:p1.1` alone and record the failure log.
- All current release-gate evidence and honest limitations: `docs/release-gate/`; historical stages: `docs/product-readiness/`, `docs/p1/`.
- **Public release package excludes Mixkit real/derived clips and stock-frame screenshots.** In a clean public checkout `tests/fixtures/p1/real/*.mp4` do not exist; real-video/real-model E2E tests skip with an explicit `LOCAL_ONLY_NOTE` (they are not failing). To run the real-model tests/perf/soak locally, keep/obtain those fixtures under Mixkit terms (or your own licensed clips) in `tests/fixtures/p1/real/`; see `SOURCES.md`. Synthetic P1.1 fixtures, G1/P1.1 E2E, product fallback/help, and release-gate tests run without stock clips.

## 5. Model / fixture / license notes

- Models (public release, pose-only): `public/models/p1/pose_landmarker_lite.task`; WASM under `public/wasm/p1`; manifest with SHA-256 in `public/models/p1/manifest.json` (**5 public entries**: 1 model + 4 WASM). **EfficientDet-Lite0 was removed** (no sufficient per-weight license evidence); archived at `.tools/release-excluded/` only. No second-person detection boxes/multi-person detection; the primary box is derived from real pose landmarks.
- Licenses: code MIT; **PoseLandmarker Lite** Apache-2.0 via its official model card (not the npm package license); MediaPipe Tasks Vision + WASM Apache-2.0; fonts OFL-1.1; room/person original MIT; Poly Haven CC0; **Mixkit clips are local-only QA fixtures excluded from the public package and Git** (test-only; see `SOURCES.md`). Complete 160-package npm NOTICE bundle + per-asset manifest: `docs/release-gate/LICENSE_MANIFEST.json`, `docs/release-gate/licenses/THIRD_PARTY_NOTICES_FULL.md`, root `THIRD_PARTY_NOTICES.md`, `docs/release-gate/LICENSE_AUDIT_REPORT.md`.
- Do not commit `.tools/` (working downloads/spike/frames) or `dist/`, `node_modules/`, `test-results/`.

## 6. Troubleshooting

| Symptom | Check / fix |
| --- | --- |
| AI block stuck 未启用 | Is AUTO off? Click **启用 AI 感知**, or turn AUTO on. Does environment check say rVFC unavailable? Models do not run in fallback mode. |
| AI 感知 异常 / 重试模型 | Open **帮助与诊断 → 环境与诊断**: model manifest/assets, WebGL2, Worker, WASM. Check `pnpm validate:models`, rebuild if assets changed. Model error does not break video/G1. |
| Video plays but no events early | Did you press play before “运行中”? Wait for ready, then replay; the opening frames before ready are not inferred. |
| Slow / low FPS | Use desktop Chrome with hardware acceleration, close other GPU-heavy apps/tabs (external GPU workloads can starve the shared GPU and add FPS stalls); try 720p before 1080p; check environment check GPU renderer isn't SwiftShader; try `?p1Delegate=CPU` only as fallback (slower). |
| Video rejects file | H.264/AAC MP4 recommended; duration/size/codec limits in P1.1 validation; check error banner. |
| Preview stale after build | Ensure Vite preview serves current `dist/`; restart preview. Playwright may reuse an existing preview server. |
| Port 4173 in use | Stop the old preview, or set `P1_BASE_URL` for scripts and adjust Playwright `baseURL`/preview config. |
| All events look wrong | Reference-layout thresholds are tuned on the documented clips; see known issues. Use the documented demo clips for demonstration. |

## 7. Uninstall / cleanup

Stop the preview process; delete `node_modules`, `dist`, `test-results`, `.tools` as needed. Nothing is installed as a Windows service, no system settings are modified, and no user video is stored by the app. For a clean re-check: `pnpm install && pnpm build && node scripts/product-preflight.mjs`.
