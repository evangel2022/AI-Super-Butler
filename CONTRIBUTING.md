# Contributing to AI Super Butler

Thanks for considering a contribution. This project is currently a **local-first reference prototype** (G1 + P1.1 + P1.2–P1.4, product-readiness prepared, **ASB-RELEASE-GATE-001 public release gate closed**). Read `docs/INSTALL_AND_QUICKSTART.md` and `docs/PRODUCT_ARCHITECTURE.md` first. `docs/release-gate/` documents current release gates, limitations and evidence; `docs/product-readiness/` and `docs/p1/` are historical stage evidence (local-only, not in the public package).

> This preparation round did not initialize Git or make commits/pushes. Maintainers decide the repository hosting, branch protection, CLA/DCO and release process separately.

## Ground rules

1. **Local-only, privacy first**: no real camera/mic capture, no uploading video/frames/landmarks, no cloud inference or telemetry, no secrets in the repo. Do not add external runtime calls to model hosts.
2. **Do not fabricate evidence**: never mock model output in app code or tests presented as real; keep real-model E2E, simulated-unit tests and unexecuted checks clearly separated. Record real measurements with environment and limitations.
3. **Preserve G1 authority**: devices/scenes/AUTO/manual priority/lost grace live in `src/domain/**`. Visual modules may only dispatch existing `person.*` events (source `'vision'`) and must not mutate devices/3D directly. Do not silently change accepted G1/P1.1 semantics; add tests when behavior intentionally changes.
4. **Licenses and provenance (strict)**: any new model weight, WASM, media fixture, font or dependency needs an explicit license record (source URL, version/author, hash, license text/evidence, usage boundary). Do not infer a weight license solely from the npm package license; **no unconfirmed-license asset may enter the public package**. EfficientDet-Lite0 was removed for this reason. Update `public/models/p1/manifest.json`, `LICENSE_MANIFEST.json`, `tests/fixtures/p1/real/SOURCES.md` and the NOTICE bundle; run `pnpm validate:models`, `pnpm sbom:release`, `node scripts/validate-license-bundle.mjs`.
5. **Mixkit clips are local-only QA fixtures**: do **not** commit/push/upload the six MP4s or stock-frame screenshots; they are excluded from the public package and `.gitignore`d. Real-clip tests skip without them. Public fixtures must be synthetic/original or explicitly cleared for public redistribution.
6. **No personal data in fixtures**: use original synthetic media or properly licensed stock/derived fixtures; avoid real people's identifying data. Derived fixtures must be clearly labeled and remain local-only unless cleared.
7. **Keep scope**: P1.5/new vision capabilities are not part of the current scope; discuss before expanding model capabilities. The public runtime is pose-only; do not reintroduce a detector without a license review and full regression.

## Development setup

```powershell
pnpm install
pnpm dev            # http://127.0.0.1:4173
# or
pnpm build && pnpm preview
```

Requirements: Node ≥ 20, pnpm, desktop Chrome/Edge with WebGL2 + rVFC. See install guide.

## Before opening a change

```powershell
pnpm typecheck
pnpm test
pnpm validate:models
pnpm build
pnpm exec playwright test tests/e2e/butler.spec.ts
pnpm exec playwright test tests/e2e/p1.1-video.spec.ts
pnpm exec playwright test tests/e2e/p1.2-1.4-closed-loop.spec.ts
pnpm exec playwright test tests/e2e/product-readiness.spec.ts
pnpm test:e2e:release-gate
node scripts/validate-license-bundle.mjs
node scripts/release-hygiene-scan.mjs .
node scripts/product-preflight.mjs
```

- Real E2E/perf need a preview server serving current `dist/`; rebuild after changes.
- P1.1 fallback E2E is timing-sensitive; run it standalone if a loaded machine flakes. Do not weaken assertions to make it pass; fix determinism or document honestly.
- For reliability-sensitive changes (workers, queues, lifecycle, memory), run `pnpm longrun:release` (≥32 min incl. pause/resume/seek/replay) or a justified shorter variant and disclose duration; never present a shorter run as 30+ minutes.
- If you change UI text/selectors covered by tests, update tests and docs intentionally. Preserve existing testids where possible (`video-*`, `perception-*`, `decision-*`, etc.).
- Update docs under `docs/release-gate/` and fingerprints/evidence where relevant. Do not edit historical accepted reports to claim features that did not exist then; add addenda instead.

## Code conventions

- TypeScript strict; no `any` unless necessary (prefer explicit narrowing). React 19 function components; pure domain/perception logic kept free of React/Three imports where possible.
- Keep real-model work in the classic perception Worker; never run MediaPipe on the main thread.
- All timers/listeners/workers/bitmaps/Object URLs must be cleaned up on pause/dispose/end/epoch change. Bounded queues only.
- Text: bilingual labels are fine; match existing warm editorial visual language. Avoid introducing a new UI framework or chart library.
- Do not commit `.tools/`, `dist/`, `node_modules/`, `test-results/`, `playwright-report/`, `.playwright/` (see `.gitignore`).

## Adding a fixture / model asset

1. Confirm license permits use and (if applicable) **public redistribution**; save evidence under `docs/release-gate/licenses/`. Unconfirmed/stock assets stay local-only and out of public manifests/SBOM.
2. Add file under `tests/fixtures/p1/real/` or `public/models/p1/`; compute SHA-256 and bytes; update `manifest.json` + `SOURCES.md` + `THIRD_PARTY_NOTICES.md` as applicable.
3. Run `pnpm validate:models`; add tests that use it (real-model if it is real footage).
4. For derived real footage, document source segments, tool/script and that it is edited, not a continuous take.

## Reporting issues

Use the project issue tracker chosen by the maintainers (not set up in this round). Include: environment (`node scripts/product-preflight.mjs` output / in-app diagnostics JSON), reproduction steps, whether AUTO was on, selected clip (or synthetic), model/delegate, console/page errors and screenshot. **Do not attach personal video or sensitive data**; use the public fixtures or a synthetic reproduction. Security issues: follow `SECURITY.md` (do not post exploit details publicly before triage).
