# Known issues & limitations — ASB-RELEASE-GATE-001

Last updated: 2026-12-18 (Asia/Shanghai). Current authoritative issue list for the public release-gate state. Historical stage limitations: `docs/product-readiness/KNOWN_ISSUES.md`, `docs/p1/P1.2_P1.4_KNOWN_ISSUES.md` (local-only evidence). **Final verdict: see `FINAL_RELEASE_GATE_REPORT.md` (CONDITIONAL GO).**

## A. License / public-release conditions (all non-blocking after R1 closure)

1. **EfficientDet-Lite0 removed** (not in public package/SBOM): no sufficient per-weight official license evidence. Consequence: **pose-only runtime; no second-person detection boxes or multi-person detection**. Primary person box is derived from real 33-point pose. If multi-person detection is required, obtain Google's written weight-license confirmation or an alternate detector with explicit per-weight license, then re-run R1 + full regression (multi-person, 1080p, perf, long-run).
2. **Mixkit six real/derived clips and stock-frame screenshots excluded** from public package/Git (legal ambiguity of stock-in-public-repo; license snapshot retained). Local QA only; real-video/real-model tests **skip** in a clean public checkout. To get real-model CI/public demo coverage, replace with original/CC0/explicitly cleared footage and update SOURCES/manifest/screenshots; do not push Mixkit clips.
3. **6 npm packages have canonical license templates** because their published tarballs omit LICENSE files (`@mediapipe/tasks-vision`, `draco3d` Apache-2.0; `@react-three/fiber`, `maath`, `stackback`, `stats-gl` MIT). Provenance/attribution recorded in each `SOURCE.json` and notice bundle; `@esbuild/win32-x64` was covered by its npm tarball. Formal distribution may request verbatim upstream LICENSE files.
4. **Trademark/branding not cleared**: no search/registration; "AI Super Butler" and third-party marks used factually; no endorsement/partnership; MIT grants no trademark rights. Counsel opinion recommended before commercial launch.
5. **Legal advice not obtained**; engineering audit only. No unconfirmed asset remains in the public package, but legal review is recommended before commercial/public launch.
6. Complete transitive NOTICE bundle generated (160 packages); SBOM is component-inventory (not signed/attested; dependency edges direct production only). No CI remote execution (workflow config + local equivalent validation only); no Git/remote operations.

## B. Release-gate / engineering process

7. **No remote CI run** of `.github/workflows/ci.yml` (not pushed). Local equivalent commands run; CI caveat: real-clip tests skip without local fixtures. No branch protection/Dependabot/secret-scanning enabled (requires remote repo setup/authorization).
8. **No independent third-party security or accessibility audit**; automated scans/keyboard tests only. No penetration test, no malicious-file fuzzing, no screen-reader manual session (NVDA/VoiceOver), no axe-core full WCAG run, contrast checked on key tokens against light base (glass over changing 3D scene varies).
9. **No ESLint/Prettier/coverage**; quality gates = TypeScript + 105 unit + 32 E2E (in a clean public checkout without local Mixkit fixtures: 21 pass / 11 skip; local full run 32 pass) + manifest/asset/license/hygiene checks + 33-min local soak (core lifecycle pass; 1 FPS outlier window disclosed).
10. **Runtime asset integrity**: build/test-time SHA-256 + manifest + provenance checks; **no runtime SRI/cryptographic hash verification** in browser; diagnostics probes only local reachability. Fine for trusted local static assets; hosted deployment should add deploy-time integrity/CSP/SRI.
11. **No CSP/security response headers** in Vite preview; no auth/rate limiting/multi-user support; **do not expose preview to untrusted network**.
12. **Debug bridge / QA flags remain in production build** (`window.__ASB__`, `?p1ModelFail`, `?p1ModelRecover`, `?p1DisableRvfc`, `?p1Perception=0`, etc.) for local tests/diagnostics. Acceptable for local demo; disable/gate for hosted/public deployment. They are not a trust boundary (local QA).
13. **Diagnostics still includes**: UA/origin/GPU/CPU/memory/viewport, aggregate counters, G1 decision/person presence, error summaries; local filename/session ID are redacted (`[local-video]`/`[session]`), no frames/full landmarks/raw events. Review before posting diagnostics publicly.
14. **ErrorBoundary and diagnostics-failure paths are not fault-injected** in E2E; adapter-dispatch throw path catches but only unit/real-error paths tested. Diagnostics failure UI is logic + manual review, not E2E-injected.
15. **Clean install used local pnpm store cache** (not a cold/offline install); Windows host clean-install validated from staging (21 pass / 11 skip / 0 fail); CI uses Ubuntu + Node 24 (local Node 26.13) and was not run remotely; platform differences (GPU/Chrome/headless) may surface in remote CI.

## C. Model / accuracy / product scope (pose-only)

16. **Pose-only, single primary**: no identity, no multi-person detection/tracking; real two-person clip yields one pose/primary (numPoses=1), no second G1 person; track IDs may switch on overlap? (legacy detector multi-primary overlap docs historical; pose-only primary continuity remains single-track logic). No crowd analysis.
17. **Reference-layout heuristics tuned on 3 staged clips + derived/2-person clips**: not a general accuracy/F1/benchmark claim; different camera/lighting/occlusion can fail or mis-zone. `WINDOW`/reading-corner not exercised by real E2E.
18. **Real lost/reacquire uses derived real-footage clips** (edited concatenations with real empty-scene gaps; not continuous takes); natural single-take occlusion not covered. Real two-person/derived clips are local-only; public checkout only has synthetic P1.1 clips.
19. **Transient current vs semantic mismatch near clip end** (last sampled `perception-current` can be standing while confirmed event/G1 remains relax/sitting); event log/G1 authoritative.
20. **Thresholds/behaviour**: sitting 480ms, stand_up 650ms, walking 380ms, presence 260ms, missing 600ms, stop-confirm 5000ms, reacquire 900ms; brief sits/long standing pauses can be missed; stand-up timing ~2.0–2.3s; no action recognition beyond sitting/standing/walking/standing_up/unknown; no fall/eating/medical/security claims.
21. **3D follows existing G1 mapping**; not physics/vision reconstruction; exit/hide timing existing path.
22. **Desktop-only Chrome/Edge + WebGL2 + rVFC**; 1920×1080 design; no mobile/touch; no i18n; no persistent history/settings.
23. **Cold model init ~6–10s**; early frames before ready are missed; replay waits for model; each clip/replay recreates worker (~warm 1–2s, cold longer); no persistent worker pool. Initial play non-blocking (UI explains).
24. **Opt-in nuance**: model starts on AUTO or explicit 启用 AI 感知; turning AUTO off after perception started does not stop an already-running model (events update person/3D only; devices untouched); no stop-model button; model stops on end/switch/unmount; `?p1Perception=0` disables.
25. **Fallback path** (no rVFC / controlled rAF) never runs models; transport-only; explicit consent/labels; P1.1-06/02 remain timing-sensitive in E2E (hardened; PRD-01 covers pause/seek/rewind/stop); old failed logs retained.
26. **Real-video/real-model E2E PRD-03/04 retry once via replay** if pre-gap state acquisition misses under external load; assertions for lost/grace/reacquire unchanged; a retry can mask a genuine short-pre-gap timing flake — disclosed.
27. **No bundled sample clip** in public package (Mixkit excluded; original synthetic clips are for P1.1 transport, not human pose demos). Users bring their own local MP4 or locally obtained fixtures.
28. **Error/Help UX**: focus trap implemented/tested for Help dialog; not full WCAG 2.2 AA audit; some 7–9px decorative labels remain (readability limitation; contrast tokens darkened); no `prefers-reduced-motion` full pass; mobile unsupported; help focus trap doesn't set `inert` on background (Tab trapped; AT background may still be navigable).
29. **No P1.5/new model capabilities/camera/IoT/cloud/auth/backend**; not production-hardened.

## D. Reliability / long-run observations (R2)

30. **32+ min soak**: exact results in `LONG_DURATION_TEST_REPORT.md`/`LONG_DURATION_TEST.json`; one page continuous with pause/resume, seek, replay, clip end, multi-epoch and file switches (not one uncut video); real/derived fixtures local-only.
31. **External GPU contention**: the shared RTX 5050 was used by an external Python job during the run; whole-GPU nvidia-smi memory/utilization and system CPU are **not attributable to the app**. Our Chrome's dedicated GPU usage was ~1 GB in an observed sample; no per-process VRAM time series. FPS kept ~60 in prior runs; any low FPS samples are reported. Aborted/contended logs retained.
32. **JS heap** grows/varies with G1 timeline/events/3D/MediaPipe and GC timing; report records observed trend; **no leak/no-leak conclusion**; no forced-GC/heap snapshot; no multi-hour run.
33. **In-doubt ImageBitmap teardown race** previously 2/123 cycles; fixed by draining perception in-flight frames before dispose; new 33-min run verifies (see report). Abrupt unmount/forced dispose may still count an in-flight frame as in-doubt (accounted; worker terminated); normal end/replay/switch expected 0.
34. **CPU/GPU/FPS measurement limits**: system-wide CPU; whole-GPU; rAF FPS 3s windows every 5 cycles; headless Chrome; FPS outliers can occur from scheduler/external GPU; not continuous frame pacing; no hardware thermal test.
35. **Old P1.2/P1.1 flake logs** remain in `docs/p1/logs/` (local evidence); historical reports unchanged; product/readiness addenda explain. PRD-03 first-attempt failure in prior stage disclosed there; release-gate regression records current status.
36. **Model weights/license**: pose weight byte-identical to GCS at audit time; future upstream replacement requires re-validation. No runtime hash check.
37. **Staging uses `--frozen-lockfile`**; clean-install test results in `CLEAN_INSTALL_REPORT.md`; pnpm store/registry availability required; offline reproducibility depends on lockfile & registry.

## E. What would change the verdict

- **To GO (from CONDITIONAL GO):** obtain counsel/legal sign-off on trademark/brand + confirm public distribution scope; optionally resolve 6 canonical-template upstream license files; run remote CI successfully; independent security/a11y review; hosted-hardening only if going hosted. None of these is a current license/data-protection blocker for a source release + local demo.
- **To NO-GO:** reintroducing an unconfirmed-license asset (e.g., EfficientDet weight or Mixkit clips in public package), failing R2 lifecycle/errors, or discovering secret/private data in public package.
- **For commercial pilot:** replace local-only/derived demo clips with cleared footage, add legal/brand review, more camera/lighting validation, support/consent process; no medical/security/eldercare claims.
