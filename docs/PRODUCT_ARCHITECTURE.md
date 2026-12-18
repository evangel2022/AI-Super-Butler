# Product architecture · AI Super Butler (G1 + P1.1 + P1.2–P1.4 + product readiness)

Last updated: 2026-12-18 (ASB-PRODUCT-READINESS-001). Historical design docs remain in `docs/ARCHITECTURE.md`, `docs/EVENT_INTERFACE.md`, `docs/p1/P1.2_P1.4_IMPLEMENTATION_REPORT.md`. This document is the product-readiness overview of the **current** system.

## 1. Product in one paragraph

AI Super Butler is a **local-first smart-home simulation + digital-twin prototype**: a real-time 3D living room (Three.js / React Three Fiber) with four simulated device classes (lights, AC, curtains, TV), three scene presets (home / relax / sleep), a deterministic AUTO butler, a simulated bonus person, and a **local-video → real local-model perception** path (MediaPipe PoseLandmarker Lite + EfficientDet-Lite0) that emits existing G1 `person.*` events. There are no real cameras, no real appliances, no cloud inference and no upload. It is designed for demonstration, UX/agent-policy exploration and as a reference architecture — not as a certified security/medical product.

## 2. Logical layers

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ UI layer (React 19, 1920×1080 glass overlays)                               │
│  BrandHeader · TopToolbar (+Help) · AssistantPanel (brief/timeline)         │
│  InputSourceSwitch · SimulationDock | VisionDock (+VisionOverlay) · ModeDock│
│  HelpPanel (quick start + environment/diagnostics) · Overlays/ErrorBoundaries│
└───────────────────────────────┬─────────────────────────────────────────────┘
                                │ actions / subscriptions
┌───────────────────────────────▼─────────────────────────────────────────────┐
│ Application orchestration                                                   │
│  useUiStore (inputMode/status/help) · SessionController (video lifecycle)   │
│  PerceptionEngine (pure main-thread) · Diagnostics collector                │
└───────────────────────────────┬─────────────────────────────────────────────┘
                                │ dispatch(ControlEvent) / read state
┌───────────────────────────────▼─────────────────────────────────────────────┐
│ Domain layer (framework-free TypeScript, unchanged G1 authority)            │
│  types.ts · scenes.ts (presets) · store.ts (Zustand + deterministic rules)  │
│  AUTO mapping · manual priority · semantic idempotency · 6s lost grace      │
└───────────────┬──────────────────────────────────────────┬──────────────────┘
                │ state selectors                          │ events/state
┌───────────────▼──────────────────┐          ┌────────────▼──────────────────┐
│ 3D scene (R3F/Three)             │          │ Local video & perception       │
│  SceneCanvas · RoomModel ·       │          │  <video> rVFC sampler (P1.1)   │
│  Lighting · Person · TV shader   │          │   ├ transport FramePipeline    │
│  DeviceInteractions              │          │   └ perception FramePipeline   │
└──────────────────────────────────┘          │       └ classic model Worker   │
                                              │  tracker → activity → zones →  │
                                              │  adapter → person.* → G1       │
                                              └────────────────────────────────┘
```

### State authority

- **Single business authority**: `src/domain/store.ts` (`butlerStore`). All device/scene/person changes flow through `dispatch(ControlEvent)` or `tick(dt)`.
- **UI-only state**: `src/store/ui.ts` (`useUiStore`): selected device, camera reset nonce, inputMode, scene/person load status, error message, help open/tab.
- **Video session state**: local to the mounted `VideoSessionController`; exposed read-only via snapshot + `window.__ASB__.getVisionState()` for QA. No frame pixels are stored in G1.
- **3D** is a read-only consumer of G1 + a small simulation loop; `Person.tsx` runs paths/clips driven by G1 person state and writes only its debug runtime object.

## 3. Event model (existing G1 interface)

| Event family | Source examples | Notes |
| --- | --- | --- |
| `light.*`, `ac.*`, `curtain.*`, `tv.*` | user UI clicks / debug | device commands; manual lock semantics |
| `scene.activate` | user bottom dock | sets scene, exits AUTO, clears locks |
| `auto.set` | user AUTO toggle | AUTO default off; never auto-enabled by vision/P1 |
| `ambient.set` | day/night toolbar | changes HDRI/light baseline only |
| `override.clear` | “交还 AUTO” | clears locks and reapplies active scene |
| `person.entered / sitting / walking / stand_up / left / lost` | simulation buttons (simulation source) or `PerceptionEngine` adapter (`source:'vision'`, `inputMode:'video'`) | existing mapping: entered→home, sitting→relax, walking→home (or keep home), stand_up→keep, left→away, lost→6s grace→away |

Idempotency: a repeated event `id` is ignored; same semantic state is recorded as ignored without side effects; lost grace is not reset by repeats; returning during grace cancels it. Manual overrides are per-device and preserved by AUTO. These rules were not rewritten for P1.2–P1.4 or product readiness. Full contract: `docs/EVENT_INTERFACE.md`.

## 4. Perception pipeline (P1.2–P1.4)

```
rVFC sampler (5 FPS default; 2–10 FPS configurable)
  ├─ P1.1 transport FramePipeline → module worker (ack-only) → counters/bitmap lifecycle/backpressure
  └─ P1.2–1.4 perception FramePipeline → classic worker (MediaPipe bundled)
         FilesetResolver('/wasm/p1')
         PoseLandmarker Lite (33 landmarks, numPoses=1, GPU→CPU fallback)
         (EfficientDet-Lite0 removed in ASB-RELEASE-GATE-001: no sufficient per-weight license evidence)
         warm-up → ready {model info}; per-frame ack {poses, inference}; detections=[]
  main thread PerceptionEngine:
    PrimaryTracker (pose-derived primary candidate; legacy detector-fusion logic is unit-tested but runtime detections=[]; continuity, missing/reacquire, velocity, false-pose filter)
    extractPoseFeatures → classifyActivity (sitting/standing/walking/unknown + confidence)
    resolveZone / exitCandidate (reference layout)
    VisionEventAdapter (time windows, debounce, acquisition, epoch reset, left vs lost)
    dispatch person.* (source:'vision') → G1 → devices + 3D
```

- **Only write path to G1** is `adapter.dispatch` → `butlerStore.dispatch`. The engine never mutates devices/scene/3D directly.
- **Real models only**: no mock inference in the app; injected debug failure flags are explicit query-driven QA modes (`p1ModelFail`, ...). Real E2E asserts model/delegate/frame counts; test scripts never fake model output.
- **No network**: models/WASM are local static assets; worker and page do not call external model hosts. See `docs/release-gate/LICENSE_AUDIT_REPORT.md`, `docs/release-gate/SECURITY_AUDIT_REPORT.md`.
- **Single-primary, pose-only (release gate):** overlay draws the primary pose-derived box + 33 landmarks; only one primary track can emit events. The real two-person clip yields **one pose/primary track** (numPoses=1) and no second G1 person; there is no second-person detection box or multi-person tracking after EfficientDet removal (documented limitation). Detector-fusion unit tests remain for the generic tracker algorithm, but the public runtime no longer loads a detector.
- **Reference rules**: thresholds in `src/vision/config.ts`; tuned on the documented stock clips. See `docs/p1/P1.2_P1.4_KNOWN_ISSUES.md` and `docs/product-readiness/RELIABILITY_REPORT.md`.

## 5. Model gating, privacy & failure domains

- **Opt-in**: AI perception starts only when **AUTO** is enabled or the user presses **启用 AI 感知**; default video mode is P1.1 transport-only. `?p1Perception=0` disables perception globally.
- **rVFC required**: no model inference in the controlled rAF/currentTime fallback. Fallback remains available for transport-only debugging and is labelled as estimated PTS.
- **Replay**: when perception is requested, replay waits for a fresh model worker before auto-playing (prevents missing the opening action, added in product readiness). Initial file-play still never blocks on model init; loading UI explains that early frames may be missed.
- **Failure isolation**:
  - Perception init/frame/crash/timeout → only `perception.error` + retry; transport, video, G1/3D keep working; queues bounded; explicit retry or new file. No silent retry on play after error.
  - Transport worker failure → P1.1 behavior: error banner, video paused, retry Worker; perception independent.
  - Model/transport workers are classic/module Worker instances owned by `FramePipeline`; dispose on end/switch/unmount, bitmap close accounting, epoch guards; long-run report covers repeated lifecycles.
- **UI resilience**: VisionDock is wrapped in `SceneErrorBoundary` (fallback directs user back to simulation); diagnostics fetches are timeout-bounded and failures become check rows / error banner, not crashes.
- **Privacy**: local-only; no camera/mic; no upload/persistence of frames; diagnostics report excludes frames/full landmarks/raw events **and redacts the local video filename/session ID** (`[local-video]`/`[session]`); G1/timeline in memory only. See `docs/release-gate/SECURITY_AUDIT_REPORT.md` and `docs/release-gate/ACCESSIBILITY_AUDIT_REPORT.md`.

## 6. Product-readiness additions (this round)

- **R1 UX**: stale P1.1-only copy fixed; in-app **Help center** (quick start, model opt-in, realistic limits, troubleshooting); **environment & diagnostics panel** with real capability checks, local asset reachability, rollup and downloadable JSON; readable AI panel typography; empty-state demo guidance; honest loading/error/footer copy; ARIA live status; error boundary around video panel.
- **R2 reliability**: P1.1-06 fallback E2E hardened (foreground tab, deterministic rewind without consent, longer poll); new `product-readiness.spec.ts` (7 E2E: hardened fallback, real two-person, real lost/reacquire within grace, real lost→grace→away→re-enter, help/diagnostics, copy/opt-in, replay full loop); two derived real-footage lost fixtures; 32-min real-model soak (`LONG_DURATION_TEST.json`).
- **R3 diagnostics/quality**: `src/product/diagnostics.ts` + `window.__ASB__.getDiagnostics()`; `scripts/product-preflight.mjs`; `scripts/probe-video-perception.mjs`; `scripts/fingerprint-product-readiness.mjs`; replay readiness wait; new unit tests; environment report. See `ENGINEERING_QUALITY_REPORT.md`.
- **R4 docs/licenses**: README refreshed; `docs/INSTALL_AND_QUICKSTART.md`, this architecture doc, `THIRD_PARTY_NOTICES.md`, `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md`; license evidence captured; `LICENSE_AUDIT_REPORT.md`, `OPEN_SOURCE_READINESS_REPORT.md`.
- **R5**: `COMMERCIAL_VALUE_ASSESSMENT.md` (positioning, value props, buyer/user hypotheses, business-model options, risks, evidence gaps; separate evidence vs hypothesis).

## 7. Repository / directory map

| Path | Role |
| --- | --- |
| `src/domain/**` | G1 types, presets, store/rules (unchanged authority) |
| `src/scene/**` | 3D room, lighting, person, devices, shaders (unchanged) |
| `src/ui/**` | overlays, docks, help/diagnostics, icons, formatting |
| `src/vision/**` | P1.1 sampler/controller/transport worker + P1.2–P1.4 perception engine/worker/types/config |
| `src/product/**` | browser diagnostics (new) |
| `src/debug.ts` | local QA bridge (`window.__ASB__`): snapshot, dispatch, advance, vision, diagnostics, runtime, FPS |
| `public/models/p1`, `public/wasm/p1` | local model assets + manifest |
| `tests/fixtures/p1/**` | original synthetic fixtures + real/derived stock fixtures |
| `tests/unit/**`, `tests/e2e/**` | Vitest and Playwright suites |
| `scripts/**` | validation, preflight, perf, 32-min soak, screenshot, fingerprint, evidence, probing, fixture generation |
| `docs/p1/**` | P1.1/P1.2–1.4 accepted-stage reports/evidence |
| `docs/product-readiness/**` | this round's audit/reports/evidence/logs/screenshots |
| `tools/blender/**` | reproducible room/person asset generation scripts |
| `.tools/**` | excluded working media/spike frames; never part of deliverable fingerprint/release |

## 8. Non-goals / boundaries

No P1.5, no real camera/`getUserMedia`, no upload/cloud inference, no real smart-home/IoT, no identity/face recognition, no multi-person G1 events beyond single primary, no generalized action-recognition benchmark, no multi-tenant auth, no database/backend, no training. See `docs/product-readiness/KNOWN_ISSUES.md` for the current list and `COMMERCIAL_VALUE_ASSESSMENT.md` for how these constrain positioning.
