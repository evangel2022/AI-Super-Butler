# AI Super Butler

### Your AI-Powered Smart Home, Visualized in 3D.

**English** | [简体中文](README.zh-CN.md)

<p align="center">
  <strong>Created by Lei Meng</strong><br/>
  <strong>Author &amp; Project Creator</strong><br/>
  Email: <a href="mailto:evangel2022@163.com">evangel2022@163.com</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="docs/media/readme/badge-license-mit.svg" alt="License: MIT" height="28"></a>
  <a href="docs/release-gate/FINAL_RELEASE_GATE_REPORT.md"><img src="docs/media/readme/badge-verification.svg" alt="Local verification: 105 unit tests and 32 end-to-end tests" height="28"></a>
  <a href="docs/release-gate/FINAL_RELEASE_GATE_REPORT.md"><img src="docs/media/readme/badge-release-gate.svg" alt="Release gate: CONDITIONAL GO" height="28"></a>
</p>

**AI Super Butler** is a local-first smart-home simulation and digital-twin prototype. It connects **local video input → real human pose understanding → behaviour events → automation decisions → virtual devices → an interactive 3D living room**, so you can see exactly what an automation rule is doing, why it reacted, and what it would control — without connecting a single real device.

![AI Super Butler — interactive 3D living room, first screen in simulation mode](docs/media/readme/hero-3d-living-room.png)

*Original runtime capture of the interactive 3D living room (simulation mode, 1920×1080). Project-owned asset; no third-party footage. [Screenshot provenance](docs/media/readme/README.md).*

**Jump to:** [Overview](#overview) · [Problems We Solve](#problems-we-solve) · [Core Capabilities](#core-capabilities) · [Screenshots](#screenshots) · [Architecture](#architecture) · [Installation](#installation-and-quick-start) · [Verification](#verification-and-evidence) · [Limitations](#limitations-and-responsible-use) · [License](#license-and-third-party-notices) · [Docs](#documentation-map) · [Author](#author-and-contact)

> **Project status — CONDITIONAL GO for the public source package and local desktop demo.** The current release is **pose-only** (PoseLandmarker Lite; the EfficientDet-Lite0 detector was removed because its weight license evidence was insufficient), and it does **not** bundle stock/demo videos. Local video, real pose inference, automation and 3D run entirely in your browser. See the [final release gate report](docs/release-gate/FINAL_RELEASE_GATE_REPORT.md) and [known issues](docs/release-gate/KNOWN_ISSUES.md) for the exact scope and conditions.

---

## Overview

AI Super Butler is for people who want to **understand, demonstrate and safely experiment with smart-home automation** before touching real hardware. Everything shown here is implemented and runs locally in a desktop browser:

- **A real, navigable 3D living room** — an original Blender-built room with PBR materials, day/night HDRIs, an animated character and direct 3D device interactions.
- **Virtual devices with meaningful feedback** — pendant light, floor lamp, air conditioning, two independent curtains and a TV; each changes the actual 3D scene, not just a status label.
- **Deterministic automation** — Home, Relax, Sleep and AUTO; explicit manual priority; lost-presence grace; semantic idempotency.
- **Local vision** — your own MP4 plays locally; a real MediaPipe PoseLandmarker Lite model runs in a local Worker (WebGL/GPU with CPU fallback), producing 33 pose landmarks, a single primary track and sitting / standing / walking / standing-up observations.
- **A visible decision chain** — behaviour events become existing G1 `person.*` events with a source and reason; the assistant panel explains the decision and the device results.
- **Diagnostics and recovery** — in-app environment checks, redacted diagnostics export, model/worker error isolation, retry and a controlled no-model fallback.

There is **no backend, no cloud inference, no upload, no real camera or IoT integration, and no account system**.

| At a glance | |
| --- | --- |
| **License** | [MIT](LICENSE) (project code, original 3D assets and documentation) |
| **Runtime** | Local desktop browser: Chrome / Edge with WebGL 2 and rVFC; no backend, database or telemetry |
| **Perception (current)** | PoseLandmarker Lite only — 33 landmarks, single primary person; no separate object detector and no multi-person detection |
| **Automation** | G1 deterministic rules — Home / Relax / Sleep / AUTO, manual device priority, 6 s lost-presence grace |
| **Verification** | 105 unit tests; 32 E2E tests in the full local run; 33.31-minute real-model soak (0 in-doubt bitmaps, 0 errors); 29 asset checks; 5 public model/WASM checks |
| **Release gate** | [CONDITIONAL GO](docs/release-gate/FINAL_RELEASE_GATE_REPORT.md) for the public source package + local demo; conditions are listed in [Known Issues](docs/release-gate/KNOWN_ISSUES.md) |
| **Author** | **Lei Meng** — Author & Project Creator — [evangel2022@163.com](mailto:evangel2022@163.com) |

---

## Problems We Solve

| # | Problem | How AI Super Butler addresses it | Verified capability and honest boundary |
| --- | --- | --- | --- |
| 1 | **Disconnected smart-home devices and fragmented automation experiences.** Rules, devices and dashboards often live in separate silos, making it hard to see the whole home as one experience. | One coherent 3D living room contains lighting (pendant + floor lamp), air conditioning, two independent curtains and a TV. Scenes and AUTO drive them through **one G1 event interface and one domain store**, with one visible decision/event timeline. | Implemented with **virtual devices only**. No real smart-home hardware, vendor brands, MQTT, cloud or Matter integration is included. |
| 2 | **AI perception and home automation decisions are separated.** A vision model can detect a person, but the rule that turns that observation into a device action is often invisible or tested elsewhere. | Local pose observations pass through the tracker, posture/activity analysis, reference zones, temporal debounce and the vision event adapter; those events become G1 `person.*` events and follow the same rules as simulated events. | Real local **PoseLandmarker Lite** inference and real-video closed loops are verified for reference-layout clips. No identity recognition and no general accuracy guarantee; it is pose-only and single-primary. |
| 3 | **Automation behaviour is hard to visualise.** A log of state changes does not show why a room changed or whether the result looks right. | The 3D room responds to every device change; the assistant panel shows the current scene, person state, decision reason, device results, preserved manual settings and an event stream; the overlay shows the pose skeleton and reference regions. | Implemented as an interactive 3D scene with original assets. 3D is an explanatory visual twin, not a physics simulation or a reconstruction of your real room. |
| 4 | **Experimenting with automation is risky without physical devices.** Testing rules against real lights, AC or curtains can disturb people and is hard to reset. | Simulated events, a full 3D room, virtual devices, manual overrides and explicit hand-back let you try scenarios — including short signal loss and sustained absence — with **zero hardware side effects**. Local video lets you replay real footage against the same rules. | Everything is simulated or local; no actuator output leaves the browser. **Do not use it for medical, safety, security or eldercare decisions.** |
| 5 | **Automation scenarios are difficult to reproduce and validate.** Ad-hoc demos rarely leave evidence of behaviour, failures and resource use. | Deterministic seed/scene behaviour, stable event IDs and idempotency, plus a first-class verification suite: unit tests, real-browser E2E, model/asset SHA-256 checks, a 33-minute soak, diagnostics and release-gate reports. | Verified on this repository's documented environment and synthetic/reference clips. Results are environment-specific observations, **not universal performance, accuracy or reliability guarantees**. |

---

## Core Capabilities

### Interactive 3D smart-home environment

An original, navigable 3D living room built with React Three Fiber: procedural furniture, PBR materials, 47 embedded textures, day/night HDRIs, and an original character with an animation set. Orbit, zoom and reset the view; click devices directly in the room.

### Virtual lighting, air conditioning, curtains and TV

- **Lighting** — pendant light and floor lamp: on/off and brightness, with emissive lampshades and real scene lights.
- **Air conditioning** — on/off and target temperature (16–30 °C); ambient temperature converges gradually and the Sleep scene uses a quiet night setting.
- **Curtains** — left and right independent open/close + position, with interruptible animation and daylight changes.
- **TV** — on/off, brightness and two animated screens (aurora / sunset cinema) with matching room glow.

### Home, Relax, Sleep and AUTO scenarios

Preset scenes apply a coherent device state. **AUTO** is off by default and never turns itself on. When enabled, deterministic G1 rules respond to events: entering/walking → Home, sitting → Relax, standing up → keep the scene, leaving/sustained absence → Away. Manual priority is respected and surfaced; “Hand back to AUTO” clears it.

### Local video input and real-time playback

Choose or drag a local MP4, play/pause/seek/replay/stop, select sampling FPS (2–10; default 5), and watch video with an overlay. Frames stay in the browser; nothing is uploaded or persisted. A controlled rAF/currentTime fallback exists for machines without rVFC and is explicitly labelled; it never runs models.

### Local human detection and pose-based behaviour understanding

**PoseLandmarker Lite** runs in a classic Worker at `public/models/p1/pose_landmarker_lite.task` with local WASM. It returns real 33-landmark poses (GPU, CPU fallback) and the main-thread tracker derives the primary person box. Observed states: sitting, standing, walking, standing-up (transition) and unknown. There is **no separate object detector** in the current release; multi-person detection is not implemented (see [Limitations](#limitations-and-responsible-use)).

### Behaviour events connected to G1 automation decisions

Vision results become `person.entered`, `person.sitting`, `person.standing_up`, `person.walking`, `person.stand_up`, `person.left` and `person.lost` events through a temporal adapter. The adapter handles acquisition, debounce, stop confirmation, re-acquisition and epoch resets after seek/replay. Events reach the existing G1 domain store; only when AUTO is on do they change scenes and devices.

### Manual-control priority and automation behaviour

Changing a device manually creates a per-device override. AUTO continues for other devices but does not overwrite locked ones; the UI shows preserved overrides and offers explicit hand-back. Preset scene buttons and hand-back clear overrides intentionally. Duplicate event IDs and repeated semantic states are idempotent; a lost person gets a 6-second grace window that a return can cancel.

### Diagnostics and error recovery

- **Help & diagnostics** (top toolbar): Quick Start guidance plus real local checks — WebGL 2, GPU renderer, rVFC, Worker, OffscreenCanvas, WebAssembly, origin, viewport, memory, MP4 codec, model manifest, pose model and WASM assets — with a downloadable/copyable report.
- **Privacy-first report**: no video frames, no landmarks or raw detections, no event list, no local filename or session ID (redacted as `[local-video]` / `[session]`).
- **Isolation and retry**: model init/frame/crash errors affect only AI perception; video transport, playback and G1/3D stay usable. Worker failure and media errors have their own states and retry actions. The video panel is wrapped in an error boundary.

---

## Screenshots

All images below are **original project runtime captures** from the simulation layer (`docs/media/readme/`, MIT, no third-party footage). They show the 3D room, virtual devices, manual priority and AUTO/simulation UI. Real-video/perception screenshots are not included because the licensed test clips they used are local-only QA assets and are not distributed.

| Interactive device control and manual priority | AUTO mode — sitting drives the Relax scene |
| --- | --- |
| ![Pendant light control with brightness slider and manual priority](docs/media/readme/interactive-device-controls.png) | ![AUTO mode, Relax scene with sunset TV, dimmed lights, curtains and seated character](docs/media/readme/auto-mode-relax.png) |

Sources: original G1 captures `04-light-interaction.png` and `11-auto-mode.png`; see [screenshot provenance and hashes](docs/media/readme/README.md).

To see the real-video overlay and pose model in action, follow [Local video with the real pose model](#local-video-with-the-real-pose-model) using **your own MP4**.

---

## Architecture

```mermaid
flowchart LR
  subgraph browser [Local browser - no upload]
    V[Local MP4] --> S[rVFC sampler<br/>5 FPS default]
    S --> T[Transport worker<br/>ack + backpressure]
    S --> P[Pose worker<br/>PoseLandmarker Lite]
    P --> E[Single-primary tracker<br/>pose features + behaviour]
    E --> A[Vision event adapter<br/>debounce + 6 s lost grace]
    A -->|person.* events| G[G1 domain<br/>scene / devices / AUTO / manual priority]
    T --> M[Video panel metrics]
    G --> D[Virtual devices<br/>lighting / AC / curtains / TV]
    G --> R[3D living room<br/>avatar + scene feedback]
    D --> R
    H[Help & diagnostics] -.-> T
    H -.-> P
    H -.-> G
  end
```

- **G1 is the single authority.** A single Zustand domain store owns scenes, devices, AUTO, manual overrides, person state, lost grace and idempotency. Vision never mutates devices or 3D directly: its only write path is dispatching existing `person.*` events through the adapter.
- **Two independent workers.** A transport worker handles frame sampling/acknowledgement and bitmap lifecycle; a separate classic Worker hosts MediaPipe. Perception is opt-in: **AUTO on** or **“Enable AI perception”**; the default video mode is transport-only. Replay waits for a fresh model worker before playing so the opening action is not missed.
- **Bounded, accounted resources.** One in-flight frame plus one latest pending frame per pipeline; stale epochs are dropped after seek/replay; ImageBitmaps are closed by worker/main paths and counted. Clip end drains in-flight observation before disposing the worker.
- **Local-only by construction.** Model and WASM assets are served from local `/models` and `/wasm`; the page makes no external runtime requests. `?p1Perception=0` disables perception; a controlled fallback handles missing rVFC.

**Stack:** React 19 · TypeScript · Vite · Three.js / React Three Fiber 9 / Drei · Zustand · MediaPipe Tasks Vision 0.10.17 (local) · Playwright · Vitest.

**Repository layout** (selected):

```text
src/
  domain/          G1 state, scenes, devices, rules, priority, grace
  scene/           Three.js living room, character and device visuals
  vision/          sampler, transport/perception workers, tracker, behaviour, adapter
  product/         diagnostics (local checks + redacted report)
  ui/              assistant panel, device controls, video panel, help & diagnostics
public/
  assets/          original 3D room/character + CC0 HDRIs/textures
  models/p1/       PoseLandmarker Lite + public manifest
  wasm/p1/         MediaPipe Tasks Vision WASM
tests/             unit tests + real-browser E2E (real-clip tests are local-fixture gated)
docs/              install guide, architecture, release-gate reports, license bundle
```

More detail: [Product architecture](docs/PRODUCT_ARCHITECTURE.md) · [Event interface](docs/EVENT_INTERFACE.md).

---

## Installation and Quick Start

**Requirements:** Node.js ≥ 20 (verified with v26.13.0) · pnpm 12+ (verified 12.9.1) · desktop Chrome/Edge with WebGL 2 and `requestVideoFrameCallback` (verified Chrome 160, RTX 5050; CPU delegate fallback is available). No separate Blender install is needed to run the app.

```bash
# from the repository root
pnpm install
pnpm dev
# open http://127.0.0.1:4173
```

Production build and local preview:

```bash
pnpm build
pnpm preview
# http://127.0.0.1:4173
```

> The public source package does **not** include local build caches, local audit evidence, stock footage or the removed detector weight. Build from a clean checkout with `pnpm install && pnpm build`.

### Try the simulation

1. Open the app — the 3D living room is the interface; AUTO starts off.
2. Click the pendant light, floor lamp, air conditioner, curtains or TV directly in the room, or use the bottom **Home / Relax / Sleep** scenes.
3. Turn on **AUTO**, then use the bottom-left **simulation events** (enter, sit, stand up, walk, leave, brief loss) to watch the decision chain, device changes, 3D avatar and 6-second lost-presence grace.
4. Change a device while AUTO is on to see manual priority; use **Hand back to AUTO** to clear overrides.

### Local video with the real pose model

1. Switch the input source (bottom-left) to **Local video**.
2. Select **your own local MP4** (H.264/AAC recommended). The public package does not bundle sample videos; any short clip of one person in a room works for exploration.
3. Turn on **AUTO** (to let events drive devices) or click **Enable AI perception** (observe only; devices stay untouched). Wait for **AI perception: running** — cold start is roughly 6–10 seconds depending on the machine. Loading never blocks video playback; frames before the model is ready are not inferred.
4. Press play. The overlay shows the real pose-derived primary box and 33-point skeleton plus reference regions; the panel shows model/delegate, current person state, events, inference timing and frame counts.
5. Replay waits for a fresh model worker before auto-playing. Use Help & diagnostics to check the local environment or export a redacted diagnostics JSON.

> Real-video validation needs locally supplied fixtures: the test clips used in the project's QA are local-only and excluded from the public package. Real-clip tests **skip with a clear reason** when those files are absent; paths, sources, license terms and hashes are recorded in [fixture sources](tests/fixtures/p1/real/SOURCES.md).

### Verification commands

```bash
pnpm typecheck                 # TypeScript strict check
pnpm test                      # 105 unit tests (Vitest)
pnpm build                     # tsc + Vite production build
pnpm exec playwright test      # 32 E2E in the full local run; real-clip tests skip without local fixtures

pnpm validate:models           # public model/WASM manifest: 5 entries + license guardrails
pnpm validate:assets           # G1 3D/HDRI asset integrity: 29 checks
pnpm test:e2e:release-gate     # local network, diagnostics privacy, keyboard/focus, ARIA, error state
pnpm longrun:release           # ≥32-minute pose-only real-model soak (local fixtures required)
pnpm perf:release              # real-model performance measurement (local fixtures required)
pnpm sbom:release              # regenerate licenses, LICENSE_MANIFEST, SBOM and release manifest
pnpm release:staging           # build the public staging package locally (gitignored)
node scripts/release-hygiene-scan.mjs .   # scan a checkout/tree for secrets and private paths
```

**Troubleshooting**
- **AI block stays “not enabled”** — turn on AUTO or click **Enable AI perception**. Fallback sampling never loads models.
- **No events on the first play** — wait for “running” before pressing play, then replay; early frames are not inferred.
- **Low FPS** — use desktop Chrome with hardware acceleration, close other GPU-heavy applications, and prefer 720p before 1080p. External GPU workloads can distort measurements.
- **Model error** — only AI perception is affected; video/G1 remain usable. Use **Retry model** or choose another clip; open Help & diagnostics for asset/WebGL/Worker checks.
- More: [Install & quick start guide](docs/INSTALL_AND_QUICKSTART.md).

---

## Verification and Evidence

The latest release-gate verification was executed on the final build (2026-12-18, Asia/Shanghai; Windows 11, Chrome 160, RTX 5050). The full local suite and the clean public-package run are reported separately:

| Check | Result | Where |
| --- | --- | --- |
| TypeScript (`pnpm typecheck`) | PASS | [Final report](docs/release-gate/FINAL_RELEASE_GATE_REPORT.md) |
| Unit tests (`pnpm test`) | **105 / 105** | [Final report](docs/release-gate/FINAL_RELEASE_GATE_REPORT.md) |
| Full local E2E | **32 / 32** (G1 9, P1.1 7, real-model closed loop 5, product 7, release-gate 4) | [Final report](docs/release-gate/FINAL_RELEASE_GATE_REPORT.md) |
| Clean public-package E2E (no stock fixtures) | **21 passed / 11 skipped / 0 failed**; real-clip tests skipped explicitly | [Clean install report](docs/release-gate/CLEAN_INSTALL_REPORT.md) |
| Public model / WASM manifest | 5 entries verified (1 pose model + 4 WASM), 0 failures; local-only fixture hashes 6/6 when present | [Final report](docs/release-gate/FINAL_RELEASE_GATE_REPORT.md) |
| G1 asset integrity | 29 / 29 checks | [Final report](docs/release-gate/FINAL_RELEASE_GATE_REPORT.md) |
| Real-model long run | **33.31 min**, 125 cycles, 8,714 frames, 374 events; pause/resume 47, seek 31, replay 32; **0 in-doubt bitmaps**, 0 errors, queues bounded | [Long-duration report](docs/release-gate/LONG_DURATION_TEST_REPORT.md) · [Resource lifecycle](docs/release-gate/RESOURCE_LIFECYCLE_REPORT.md) |
| Dependency audit | 0 known vulnerabilities at the recorded npm registry snapshot | [Dependency risk report](docs/release-gate/DEPENDENCY_RISK_REPORT.md) |
| Hygiene (secrets / private paths) | 0 findings in the public staging package | [Clean install report](docs/release-gate/CLEAN_INSTALL_REPORT.md) |
| Performance (local, real pose model) | 720p ≈59.8 FPS, 1080p ≈60.1 FPS; pose inference p50 30.5 ms (720p) / 33 ms (1080p) — environment-specific observations, not guarantees | [Performance measurements](docs/release-gate/PERFORMANCE_MEASUREMENTS.json) |

**Honest notes:** the long run had one 3-second FPS window at 3.98 FPS (p95 frame interval 16.8 ms; other 24 windows ≈60 FPS, median 60.16) while the shared GPU was occupied by an external job; the raw data was kept with `allChecksPassed=false`. JS-heap growth (+23.9 MB over 33 min) is observed but is not claimed to prove or rule out a leak. See the [long-duration report](docs/release-gate/LONG_DURATION_TEST_REPORT.md) for the full caveats.

---

## Limitations and Responsible Use

AI Super Butler is a **local reference prototype** and a visual sandbox — not a production smart-home hub, medical/eldercare monitor, security product, or general behaviour-recognition system.

**Perception and accuracy**
- **Pose-only, single primary person.** No separate person detector and **no multi-person detection/tracking**; the real two-person test clip yields one primary pose/track and never a second G1 person. No identity or face recognition.
- Behaviour vocabulary is limited to sitting, standing, walking, standing-up and unknown. No fall detection, eating/reading detection, medical or security claims.
- Zone/threshold tuning is based on a small reference clip set; different cameras, layouts, lighting and occlusion can fail or mis-zone. No general accuracy/F1/benchmark claim.
- Real lost/reacquire and grace-expiry tests use **derived real-footage clips** (edited concatenations with real empty-scene gaps), not a natural single-take occlusion. A shortened pre-gap may need one replay retry in E2E under heavy load; assertions for lost/grace/reacquire are unchanged.

**Product and environment**
- Desktop Chrome/Edge with WebGL 2 + rVFC; 1920×1080 design; no mobile/touch support, i18n, persistent history/settings, accounts or multi-user operation.
- Cold model startup roughly 6–10 s; early frames are not inferred. Each clip/replay recreates the model worker.
- Turning AUTO off after perception started does not stop an already-running model (events then update person/3D only; devices untouched); there is no “stop model” button. Perception stops on end/switch/unmount; `?p1Perception=0` disables it globally.
- The controlled rAF/currentTime fallback never runs models. The P1.1 fallback E2E remains timing-sensitive on loaded machines; run the suite standalone and retain logs if it flakes.
- No bundled demo/sample video: **bring your own local MP4**. The public package excludes stock QA clips; real-clip tests skip without local fixtures.
- No real camera, microphone, IoT, MQTT, Matter, cloud, backend, database or telemetry. No upload, no persistence of frames.

**Reliability and deployment**
- The 33.31-minute soak covers one page with pause/resume, seek, replay, clip ends, multiple epochs and file switches — not one uncut 30-minute video, not multi-hour operation, and not a leak-free proof. JS heap and (externally contaminated) GPU/CPU figures are observations only.
- No independent security or accessibility audit was performed; automated keyboard/focus/ARIA/contrast checks and hygiene scans are included, not a WCAG certification. Known minor items: missing `<main>` landmark, some 7–9 px labels, no background `inert`, no screen-reader manual session.
- Runtime asset integrity is checked at build/test time (SHA-256 + provenance); there is **no runtime SRI/hash** and no CSP/security headers in Vite preview. The QA/debug bridge (`window.__ASB__`, `?p1ModelFail`, …) is enabled for local diagnostics. **Do not expose the preview server to untrusted networks**; add auth, CSP, asset integrity and remove/gate QA flags before any hosted deployment.
- CI configuration exists (`.github/workflows/ci.yml`) and was validated by local equivalents; it has **not** been pushed or run remotely. No public GitHub release was created. The clean-install check used the local pnpm store (not a cold offline install).
- Not suited for safety, security, medical or eldercare decisions; automations are simulated and deterministic, not learned policies.

**Release conditions (from the release gate)**
- **CONDITIONAL GO** for the public source package + local desktop demo. Non-blocking conditions: trademark/brand clearance and legal sign-off are recommended before commercial launch; six npm packages publish no LICENSE file in their tarballs and use canonical license texts with recorded provenance (`@esbuild` is covered by its npm tarball); no remote CI run or independent audits yet; hosted-deployment hardening is required before public hosting.
- **EfficientDet-Lite0 was removed** (no sufficient per-weight license evidence); **Mixkit clips and stock-frame images are excluded** from the public package. Full evidence: [license audit](docs/release-gate/LICENSE_AUDIT_REPORT.md) · [asset exclusion record](docs/release-gate/ASSET_EXCLUSION_RECORD.md) · [known issues](docs/release-gate/KNOWN_ISSUES.md).

---

## License and Third-Party Notices

- **Project code, original 3D models, textures, documentation and README screenshots:** [MIT](LICENSE).
- **PoseLandmarker Lite** (`public/models/p1/pose_landmarker_lite.task`): **Apache-2.0**, per the official Google MediaPipe **BlazePose GHUM 3D model card**; local weight MD5 matches the official GCS object. Redistribution requires the model card, Apache-2.0 text and NOTICE; single-person, entertainment-oriented, not life-critical.
- **MediaPipe Tasks Vision** runtime and **WASM** (4 files): **Apache-2.0**; WASM is byte-identical to the pinned `@mediapipe/tasks-vision@0.10.17` package.
- **Fonts:** Manrope and Instrument Serif — **SIL OFL 1.1** (bundled via Fontsource; do not sell fonts standalone).
- **3D environment and character:** project-original (MIT); **Poly Haven** HDRIs and source PBR textures — **CC0 1.0**; provenance: [asset sources](docs/ASSET_SOURCES.md).
- **EfficientDet-Lite0 and Mixkit footage are not distributed** in the public package. Do not add them to a public repository; see [asset exclusion record](docs/release-gate/ASSET_EXCLUSION_RECORD.md).
- **npm dependencies:** 160 packages covered by the complete transitive notice bundle ([THIRD_PARTY_NOTICES_FULL.md](docs/release-gate/licenses/THIRD_PARTY_NOTICES_FULL.md)), machine-readable [LICENSE_MANIFEST.json](docs/release-gate/LICENSE_MANIFEST.json), and CycloneDX 1.5 [SBOM](docs/release-gate/sbom/asb-release-sbom.cdx.json). Summary: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Six packages use canonical license texts because their npm tarballs omit a LICENSE file; provenance is recorded per package.
- **Trademarks:** “AI Super Butler” is the project name; no registered-trademark claim is made. Third-party names are used factually only; no partnership, endorsement or trademark license is implied. MIT does not grant trademark rights.
- This is an engineering audit, **not legal advice**; obtain counsel for commercial distribution. See the full [license audit](docs/release-gate/LICENSE_AUDIT_REPORT.md) and [open-source readiness](docs/release-gate/OPEN_SOURCE_READINESS_REPORT.md).

---

## Documentation Map

| Document | What it covers |
| --- | --- |
| [Install and quick start](docs/INSTALL_AND_QUICKSTART.md) | Requirements, setup, demos, commands and troubleshooting |
| [Product architecture](docs/PRODUCT_ARCHITECTURE.md) | Current architecture, perception pipeline, G1 rules, privacy and failure domains |
| [Event interface](docs/EVENT_INTERFACE.md) | G1 event contract and state semantics |
| [Final release gate report](docs/release-gate/FINAL_RELEASE_GATE_REPORT.md) | Full R1–R5 verification, caveats and final verdict (CONDITIONAL GO) |
| [Known issues](docs/release-gate/KNOWN_ISSUES.md) | Current limitations, license conditions and follow-ups |
| [License audit](docs/release-gate/LICENSE_AUDIT_REPORT.md) · [Asset exclusion record](docs/release-gate/ASSET_EXCLUSION_RECORD.md) | Evidence for every model, dependency and excluded asset |
| [Long-duration report](docs/release-gate/LONG_DURATION_TEST_REPORT.md) · [Resource lifecycle](docs/release-gate/RESOURCE_LIFECYCLE_REPORT.md) · [Performance](docs/release-gate/PERFORMANCE_MEASUREMENTS.json) | Real-model soak, bitmap/worker lifecycle and measured performance |
| [Security audit](docs/release-gate/SECURITY_AUDIT_REPORT.md) · [Accessibility audit](docs/release-gate/ACCESSIBILITY_AUDIT_REPORT.md) · [Dependency risk](docs/release-gate/DEPENDENCY_RISK_REPORT.md) | Local processing, diagnostics privacy, keyboard/ARIA/contrast and dependency review |
| [Open-source readiness](docs/release-gate/OPEN_SOURCE_READINESS_REPORT.md) · [Clean install](docs/release-gate/CLEAN_INSTALL_REPORT.md) | Public package contents, SBOM, CI, clean-install reproduction |
| [Release file manifest](docs/release-gate/RELEASE_FILE_MANIFEST.json) · [SBOM](docs/release-gate/sbom/asb-release-sbom.cdx.json) | Machine-readable public package inventory and software bill of materials |
| [Contributing](CONTRIBUTING.md) · [Security policy](SECURITY.md) · [Changelog](CHANGELOG.md) | How to contribute, report vulnerabilities and track changes |
| [README media provenance](docs/media/readme/README.md) | Source, hashes and license of README screenshots and badges |

Historical product-readiness and P1 stage evidence are kept in the local audit bundle and are intentionally not part of the public release package.

---

## Contributing and Security

Contributions are welcome once the repository is published and maintainers confirm the contribution workflow. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Key rules: keep everything local-first, never add unverified-license weights or footage, do not fabricate evidence, preserve G1 domain authority, and add tests where behaviour changes.

For security issues, follow [SECURITY.md](SECURITY.md): this is a local prototype with no backend; do not expose the preview server to untrusted networks, and do not publish exploit details before maintainers can triage. No public issue tracker or security mailbox has been set up yet; use the maintainer contact below.

---

## Author and Contact

**Created by Lei Meng**  
**Author & Project Creator**  
Email: [evangel2022@163.com](mailto:evangel2022@163.com)

Project repository: [github.com/evangel2022/AI-Super-Butler](https://github.com/evangel2022/AI-Super-Butler) (project address; no remote publication is performed by this documentation milestone).

For questions, feedback or collaboration, email the author. No other contact channels or social accounts are published.

**English** | [简体中文](README.zh-CN.md)
