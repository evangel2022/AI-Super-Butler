# Changelog

All notable changes to AI Super Butler are recorded here. Dates are local (Asia/Shanghai). Entries before v1.0.0 describe the working-tree milestones that were published in the initial public release.

## [v1.0.1] — 2026-12-18 — CI test stabilization, canonical LICENSE, public release metadata

### Fixed
- `tests/unit/p1.1-frame-pipeline.test.ts`: the silent/crashed-worker timeout test now uses a valid 120 ms timeout (FramePipeline clamps ack timeouts to ≥100 ms) and waits 260 ms. The previous 35 ms/90 ms setup passed only by scheduler luck on slower hosts and failed on fast CI runners; assertions are unchanged.

### Changed
- Root `LICENSE` is now the canonical MIT text only; the third-party-asset scope note moved to `THIRD_PARTY_NOTICES.md` so GitHub can detect the MIT license correctly. Third-party components remain under their own licenses.
- Version metadata bumped to **1.0.1** (`package.json`, in-app diagnostics `APP_VERSION`, product stage label).

### Release
- v1.0.1 is the stable public source release; v1.0.0 remains as the initial public tag (its first CI run and rerun failed on the timing test above). No history was rewritten; fixes are a follow-up commit on `main`.

## [Unreleased] — ASB-RELEASE-GATE-001 (2026-12-18) — Public release gate closure

### Removed / excluded (license closure)
- **EfficientDet-Lite0 removed** from the public release: no sufficient per-weight official license evidence (official model-card bucket lists none; official docs state no weight license; GCS metadata has no license field). Archived at `.tools/release-excluded/` only; app is **pose-only** (PoseLandmarker Lite, explicit Apache-2.0 official card). No second-person detector boxes / multi-person detection; primary box derived from real pose landmarks. Full regression on pose-only build.
- **Mixkit six real/derived clips + stock-frame screenshots excluded** from public package and git (local QA only; license ambiguity); public manifest/SBOM no longer lists them; real-clip tests skip without local fixtures.

### Added
- R1: `LICENSE_MANIFEST.json`, complete transitive npm NOTICE bundle (`licenses/THIRD_PARTY_NOTICES_FULL.md`, 160 packages), per-package license texts, `ASSET_EXCLUSION_RECORD.md`, official GCS/model-card evidence.
- R2: enhanced `scripts/measure-product-long-run.mjs` (pause/resume, seek, replay, multi-epoch, worker lifecycle), `RESOURCE_LIFECYCLE_REPORT.md`, 33-min pose-only soak.
- R3: diagnostics redaction (local filename/session), focus trap + focus restoration, contrast/focus tokens, `tests/e2e/release-gate.spec.ts`, security/a11y/dependency reports, hygiene scan.
- R4: CycloneDX 1.5 SBOM (`sbom/asb-release-sbom.cdx.json`), `RELEASE_FILE_MANIFEST.json`, public staging script, clean-install report, `.github/workflows/ci.yml`, release-gate fingerprint script.
- R5: `FINAL_RELEASE_GATE_REPORT.md`, `FINAL_RELEASE_GATE.json`, `KNOWN_ISSUES.md`, `CHANGED_FILES.md/json`, `EVIDENCE_INDEX.md`.

### Changed
- Public manifest: only pose model + WASM (5 checks); license guards in `validate-p1-models.mjs`; PRD-02/1080p/perf/perception tests updated for pose-only; diagnostics 13 checks / 5 assets; help/UI/readme/docs updated; 6 private paths in public docs neutralized.
- `PUBLIC_RELEASE_SCOPE.md` generated in staging; local audit evidence excluded from public package.

### Verified
- See `docs/release-gate/FINAL_RELEASE_GATE_REPORT.md` for actual commands/exit codes, full regression, 33-min soak, clean install, hygiene and final verdict (CONDITIONAL GO).

## [Unreleased] — ASB-PRODUCT-READINESS-001 (2026-12-18) — Product readiness & reliability hardening

### Added
- In-app **帮助与诊断** center (top toolbar, video panel shortcut): quick start, model opt-in guidance, capability checks, local asset reachability, rollup, downloadable/copyable local diagnostics JSON, Esc/backdrop close.
- `src/product/diagnostics.ts` + `window.__ASB__.getDiagnostics()`; excludes video frames and full landmarks; local-only read-only checks.
- `scripts/product-preflight.mjs` environment check; `scripts/probe-video-perception.mjs` real-clip diagnostic probe; `scripts/fingerprint-product-readiness.mjs`; `pnpm longrun:product` 32-min real-model soak script.
- Real two-person fixture `person-two-720p.mp4` (Mixkit 5559) and two **derived real-footage** lost/reacquire fixtures from Mixkit 27591 (`person-lost-reacquire-720p.mp4`, `person-lost-away-720p.mp4`); generator `scripts/generate-product-fixtures.mjs`; manifest/SOURCES updates.
- New tests: `tests/unit/product-readiness.test.ts` (5); `tests/e2e/product-readiness.spec.ts` (7: hardened fallback, real two-person, real lost/reacquire, grace expiry→away→re-enter, help/diagnostics, copy/opt-in, replay full loop).
- Docs: `docs/product-readiness/**` (audit, UX, reliability, long-duration, license, engineering quality, open-source readiness, commercial value, known issues, final acceptance, logs/evidence/screenshots), `docs/INSTALL_AND_QUICKSTART.md`, `docs/PRODUCT_ARCHITECTURE.md`, `THIRD_PARTY_NOTICES.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md`.

### Changed
- Replay with perception requested now waits for the fresh model worker before auto-playing, so the opening action is not missed; replay epoch reset preserves full closed-loop events.
- Clip-end cleanup now drains an in-flight perception frame (≤700 ms) before disposing the model worker, removing the rare in-doubt ImageBitmap at teardown found in the 32-min soak (fix validated by a 7-min replay-heavy soak: 0 in-doubt, zero errors).
- P1.1 controlled-fallback E2E hardened: foreground tab (`bringToFront`), rewind while unconsented (still zero samples), longer poll; no P1.1 sampling semantics changed.
- Real lost/reacquire E2E hardened against short pre-gap acquisition flake under external GPU load: retry once via replay (which waits for warm model) without weakening lost/grace/reacquire assertions.
- Fixed stale P1.1-only copy in the assistant panel; accurate opt-in/perception/AUTO messaging; improved loading/error/footer copy, empty-state demo steps, AI panel typography, ARIA live status; VisionDock wrapped in existing `SceneErrorBoundary`.
- Video panel footer links to help; environment check assets now include 6 real fixtures (12 manifest-validated entries); package scripts for long-run and product tests.

### Verified (see reports for exact logs)
- Final regression: **105 unit**, **G1 9/9**, **P1.1 7/7**, **P1.2–1.4 real-model 5/5**, **product-readiness 7/7**; exact caveats and evidence in `docs/product-readiness/FINAL_ACCEPTANCE_REPORT.md` and `logs/`.
- 32-minute real-model soak (≥30 min), CPU/GPU/heap/queue/bitmap/worker lifecycle; license audit; environment preflight; product screenshots.
- No P1.5 work; no Git writes; no real camera/device/cloud.

## [P1.2–P1.4] — 2026-12-18 — Real local perception & closed loop (accepted stage)

- Real local MediaPipe PoseLandmarker Lite + EfficientDet-Lite0 in a classic Worker; single-primary tracking; posture features/behaviour classification; reference zones/exit; temporal adapter; existing `person.*` → G1 → devices/3D; manual priority/hand-back; error isolation/retry; overlay + AI panel; 720p/1080p real E2E, perf, screenshots; opt-in model loading (AUTO or explicit enable) and rVFC-only.
- Details: `docs/p1/P1.2_P1.4_*.md`, `docs/p1/P1.2_P1.4_EVIDENCE.json`.

## [P1.1] — 2026-12-18 — Local video input & transport (accepted stage)

- Local MP4 input, rVFC sampling + controlled rAF fallback, ack-only transport Worker, queue/backpressure, input-source switch/provenance, P1.1 unit/E2E evidence. Details: `docs/p1/P1.1_*.md`.

## [G1] — 2026-12-18 — 3D living room & proactive butler simulation (accepted stage)

- Original 3D room/person assets, lights/AC/curtains/TV, scenes home/relax/sleep, deterministic AUTO, manual priority, idempotency, 6s lost grace, day/night, G1 tests/screenshots/perf. Details: `docs/DELIVERY_REPORT.md`, `docs/TEST_REPORT.md`, `docs/KNOWN_ISSUES.md`.
