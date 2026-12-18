# Security policy & deployment notes · AI Super Butler

Last updated: 2026-12-18 (ASB-RELEASE-GATE-001).

See the current audit evidence: [`docs/release-gate/SECURITY_AUDIT_REPORT.md`](docs/release-gate/SECURITY_AUDIT_REPORT.md), [`docs/release-gate/DEPENDENCY_RISK_REPORT.md`](docs/release-gate/DEPENDENCY_RISK_REPORT.md), [`docs/release-gate/ACCESSIBILITY_AUDIT_REPORT.md`](docs/release-gate/ACCESSIBILITY_AUDIT_REPORT.md).

## Scope and threat model

This repository is a **local-first demo / reference prototype** (Vite preview/static bundle + browser WASM models). It is **not** a hardened multi-user product and has not undergone an independent security audit.

Assumed deployment:
- Run on a trusted local machine; preview/dev server bound to `127.0.0.1` (localhost).
- Desktop browser with WebGL2/rVFC; user selects local video files they are allowed to process.
- No backend, database, account system, authentication, multi-tenancy, telemetry or cloud inference.
- All "devices" are simulated visuals, not real actuators; no real camera or smart-home integration.

**Do not** expose the preview/dev server to the public internet or an untrusted LAN: there is no authentication, no rate limiting, no CSP hardening at the server layer, and the QA debug bridge (`window.__ASB__`, query test flags, failure injection) is enabled for local testing.

## Data handling (privacy)

- Local MP4 → Object URL → `<video>` → transient `ImageBitmap` → local Worker (MediaPipe WASM/GPU) → normalized landmarks/boxes/events in memory.
- **No uploads, no cloud inference, no analytics/telemetry, no cookies/localStorage for vision.** No camera/mic access, no `getUserMedia`.
- Video frames are not persisted by the app or stored in G1; only normalized geometry/scores/labels/timestamps and G1 records remain in memory. The overlay is an explanatory canvas (not a stored image).
- Diagnostic reports (`getDiagnostics` / Help panel) exclude video frames, full landmark arrays and raw event/landmark lists; the local video filename and session ID are **redacted** (`[local-video]` / `[session]`) before export. Downloading/copying is user-initiated and local. See `docs/release-gate/SECURITY_AUDIT_REPORT.md` (RG-02).
- Fixtures in `tests/fixtures/p1/real/` are **local-only QA stock clips (Mixkit) or derived real footage; they are excluded from the public release package and ignored by git** (no personal data from the project team/users). Do not add private recordings and do not push these clips/screenshots to a public repository.
- The app may show a selected file's filename in the local UI; it is not transmitted.

## Model / dependency supply chain

- Models (public release): **`PoseLandmarker Lite` only** (Apache-2.0 per official BlazePose GHUM model card). **`EfficientDet-Lite0` was removed** because sufficient per-weight license evidence was not available; it is archived local-only under `.tools/release-excluded/` and is not distributed. SHA-256 recorded in `public/models/p1/manifest.json` and verified by `scripts/validate-p1-models.mjs` (5 public entries + license guards). Full audit: `docs/release-gate/LICENSE_AUDIT_REPORT.md`.
- WASM copied byte-identical from pinned `@mediapipe/tasks-vision@0.10.17`; hashes verified.
- Runtime integrity is checked by manifest/script, **not** cryptographic signing; an attacker who can replace local static assets can replace models. Treat the static bundle/model directory as trusted local files.
- Runtime model loading is local only (`/models/p1`, `/wasm/p1`); no external model/CDN requests. Browser DevTools/network can confirm.
- Worker logs from MediaPipe are captured into a bounded internal ring to keep page consoles clean; fatal errors surface via protocol with limited log tail. No logs are uploaded.

## Known security-relevant limitations

- QA debug bridge and failure-injection flags are exposed in the page; disable/remove for any production deployment.
- No user authentication/authorization, no server hardening, no CSP/nonce headers configured in preview; Vite preview is not a production server.
- No malicious-file sandboxing beyond browser media decoding and existing validation (MP4 duration/type/size checks). A browser codec vulnerability is outside this app's control.
- No rate limiting on diagnostics asset probes (user-triggered HEAD requests only).
- Model accuracy/failure can drive the simulated home to an unintended scene when AUTO is on; manual locks can protect individual devices. Do not use for safety/security/medical decisions.
- `window.__ASB__.dispatch` permits arbitrary local events by design for QA; not a trust boundary.
- Mixkit fixture licensing / model terms were resolved conservatively in ASB-RELEASE-GATE-001: Mixkit clips/screenshots are excluded from public release; EfficientDet removed. See `docs/release-gate/LICENSE_AUDIT_REPORT.md` / `ASSET_EXCLUSION_RECORD.md`.
- Not tested against hostile network conditions, compromised dependencies, malicious npm packages or a compromised browser. Dependency versions are pinned in `pnpm-lock.yaml`.

## Hardening checklist before any non-local deployment

1. Remove/disable debug bridge and all `p1*` QA flags, or gate behind an explicit dev build.
2. Add authentication/access control if multi-user; serve behind TLS; set CSP, COOP/COEP where needed (must allow local WASM/worker assets), security headers, rate limits.
3. Run an independent security review & dependency audit; generate SBOM/notices; sign/release artifacts; pin provenance.
4. Re-evaluate data handling if real camera/IoT/cloud features are added (not in current scope).
5. Confirm trademark/legal items with counsel; keep Mixkit stock fixtures and EfficientDet weight out of public distribution (already excluded/removed). For hosted deployment, add runtime/deploy-time asset integrity (hash/SRI), disable QA/debug surface, and run an independent security review.

## Reporting a vulnerability

This preparation round did not establish a public issue tracker or security email. Until maintainers publish a private channel, **do not publish exploit details in a public issue**. Report privately to the repository owner/maintainer with:
- affected component/version/commit or fingerprint,
- environment (`node scripts/product-preflight.mjs` / in-app diagnostics JSON),
- minimal reproduction (do **not** include personal videos/data),
- impact assessment and suggested fix.

Maintainers should acknowledge, triage severity, prepare a fix and coordinate disclosure. No bug bounty or response SLA is promised for this prototype.

## Verification references

- `docs/product-readiness/ENGINEERING_QUALITY_REPORT.md` — error handling/resource checks/diagnostics.
- `docs/product-readiness/LONG_DURATION_TEST_REPORT.md` — 32-min real-model soak (queues/bitmaps/errors/memory).
- `docs/p1/P1.2_P1.4_SECURITY_PRIVACY_REPORT.md` — P1.2–P1.4 privacy architecture.
- `docs/p1/P1.2_P1.4_KNOWN_ISSUES.md` — accuracy/limits.
