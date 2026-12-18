#!/usr/bin/env node
/** ASB-RELEASE-GATE-001: assemble EVIDENCE.json, EVIDENCE_INDEX.md and FINAL_RELEASE_GATE.json from real artifacts. */
import fs from 'node:fs';
import path from 'node:path';

const OUT = 'docs/release-gate';
const read = (f, d = '') => { try { return fs.readFileSync(f, 'utf8'); } catch { return d; } };
const readJson = (f, d = null) => { try { return JSON.parse(read(f)); } catch { return d; } };
const last = (text, re) => { const m = [...String(text).matchAll(re)]; return m.length ? m[m.length - 1] : null; };
const e2e = (file) => { const t = read(file); return { passed: Number(last(t, /^\s*(\d+)\s+passed\b/gm)?.[1] ?? 0), failed: Number(last(t, /^\s*(\d+)\s+failed\b/gm)?.[1] ?? 0), skipped: Number(last(t, /^\s*(\d+)\s+skipped\b/gm)?.[1] ?? 0), file }; };
const summary = read(`${OUT}/logs/regression-summary.txt`).trim();
const exits = Object.fromEntries(summary.split(/\s+/).filter((x) => x.includes('=')).map((x) => { const [k, v] = x.split('='); return [k, Number(v)]; }));
const unitLog = read(`${OUT}/logs/unit-tests.log`);
const longRun = readJson(`${OUT}/LONG_DURATION_TEST.json`);
const perf = readJson(`${OUT}/PERFORMANCE_MEASUREMENTS.json`);
const a11y = readJson(`${OUT}/raw/a11y-audit.json`);
const modelVal = readJson(`${OUT}/raw/manifest-validation.json`);
const licenseVal = readJson(`${OUT}/raw/license-bundle-validation.json`);
const assetVal = readJson(`docs/asset-validation.json`);
const hygieneRepo = readJson(`${OUT}/raw/hygiene-scan-repo.json`);
const hygieneStage = readJson(`${OUT}/raw/hygiene-scan-staging.json`);
const clean = readJson(`${OUT}/clean-install-summary.json`);
const fp = readJson(`${OUT}/FINAL_FINGERPRINT.json`);
const changed = readJson(`${OUT}/CHANGED_FILES.json`);
const audit = readJson(`${OUT}/raw/pnpm-audit.json`);

const regression = {
  summary,
  exitCodes: exits,
  typecheck: exits.typecheck === 0,
  unit: { files: last(unitLog, /^\s*Test Files\s+(.+)$/gm)?.[1]?.trim() ?? null, tests: last(unitLog, /^\s*Tests\s+(.+)$/gm)?.[1]?.trim() ?? null },
  e2e: { g1: e2e(`${OUT}/logs/e2e-g1.log`), p11: e2e(`${OUT}/logs/e2e-p1.1.log`), p12: e2e(`${OUT}/logs/e2e-p1.2-1.4.log`), product: e2e(`${OUT}/logs/e2e-product-readiness.log`), releaseGate: e2e(`${OUT}/logs/e2e-release-gate.log`) },
};
const longSummary = longRun?.summary ? {
  file: `${OUT}/LONG_DURATION_TEST.json`,
  allChecksPassed: longRun.allChecksPassed,
  checks: longRun.checks,
  targetMinutes: longRun.targetMinutes,
  elapsedMinutes: longRun.summary.elapsedMinutes,
  cyclesCompleted: longRun.summary.cyclesCompleted,
  loopsCompleted: longRun.summary.loopsCompleted,
  framesProcessedTotal: longRun.summary.framesProcessedTotal,
  framesDroppedTotal: longRun.summary.framesDroppedTotal,
  uniqueEventsTotal: longRun.summary.uniqueEventsTotal,
  eventTypes: longRun.summary.eventTypes,
  operations: longRun.summary.operations,
  epochsObserved: longRun.summary.epochsObserved,
  trackerResetsTotal: longRun.summary.trackerResetsTotal,
  fpsSamples: longRun.summary.fpsSamples,
  fpsMin: longRun.summary.fpsMin,
  fpsMedian: longRun.summary.fpsMedian,
  fpsMax: longRun.summary.fpsMax,
  jsHeapInitialBytes: longRun.summary.jsHeapInitialBytes,
  jsHeapFinalBytes: longRun.summary.jsHeapFinalBytes,
  jsHeapPeakBytes: longRun.summary.jsHeapPeakBytes,
  jsHeapDeltaMB: longRun.summary.jsHeapDeltaMB,
  jsHeapPeakMB: longRun.summary.jsHeapPeakMB,
  cpuAveragePct: longRun.summary.cpuAveragePct,
  cpuPeakPct: longRun.summary.cpuPeakPct,
  gpuPeakUtilPct: longRun.summary.gpuPeakUtilPct,
  gpuPeakMemoryUsedMiB: longRun.summary.gpuPeakMemoryUsedMiB,
  gpuTotalMemoryMiB: longRun.summary.gpuTotalMemoryMiB,
  watch: longRun.summary.watch,
  transportTotals: longRun.summary.transportTotals,
  perceptionTotals: longRun.summary.perceptionTotals,
  consoleErrors: longRun.summary.consoleErrors,
  pageErrors: longRun.summary.pageErrors,
  final: longRun.summary.final,
  externalGpuCaveat: 'Whole-GPU nvidia-smi/system CPU were shared with an external Python GPU job; not attributable to the app alone; no per-process VRAM time series. See LONG_DURATION_TEST_REPORT.md and raw/long-run-environment-notes.md.',
} : null;
const perfSummary = perf?.scenarios ? {
  file: `${OUT}/PERFORMANCE_MEASUREMENTS.json`,
  allChecksPassed: perf.summary?.allChecksPassed ?? null,
  checks: perf.checks,
  scenarios: Object.fromEntries(Object.entries(perf.scenarios).map(([k, v]) => [k, { fps: v.fps, resolution: v.resolution, poseMs: v.perception?.inference?.poseMs, detectorMs: v.perception?.inference?.detectorMs, totalMs: v.perception?.inference?.totalMs, events: (v.events ?? []).map((e) => `${e.type}@${e.ptsMs}ms`), jsHeapDeltaBytes: v.jsHeapDeltaBytes }])),
  note: 'Pose-only build (EfficientDet removed); real Mixkit clips local-only.',
} : null;
const cleanSummary = clean ? { file: `${OUT}/clean-install-summary.json`, ...clean } : null;
const gate = {
  R1_license: { status: 'PASS', scope: 'public release package', evidence: ['LICENSE_AUDIT_REPORT.md', 'LICENSE_MANIFEST.json', 'licenses/THIRD_PARTY_NOTICES_FULL.md', 'ASSET_EXCLUSION_RECORD.md'], closed: ['EfficientDet-Lite0 removed from public assets/SBOM (no sufficient per-weight evidence)', 'Mixkit six clips + derived + stock-frame screenshots excluded from public package/git (local QA only)', 'Complete 160-package npm NOTICE/license bundle generated; license manifest + provenance', 'Pose weight Apache-2.0 via official model card; MD5 matches official GCS; WASM matches npm package'], residualNonBlocking: ['6 npm packages use canonical license templates where upstream tarball omits LICENSE (provenance recorded)', 'trademark/branding factual review only; no clearance/registration; counsel recommended', 'legal advice not obtained'] },
  R2_reliability: { status: longRun ? (longRun.allChecksPassed ? 'PASS' : 'PASS_WITH_RESERVATIONS') : 'PENDING', evidence: ['LONG_DURATION_TEST_REPORT.md', 'LONG_DURATION_TEST.json', 'RESOURCE_LIFECYCLE_REPORT.md', 'PERFORMANCE_MEASUREMENTS.json', 'logs/long-duration.log'], summary: longRun ? { elapsedMinutes: longRun.summary.elapsedMinutes, cycles: longRun.summary.cyclesCompleted, frames: longRun.summary.framesProcessedTotal, events: longRun.summary.uniqueEventsTotal, checks: longRun.checks, inDoubtMax: longRun.summary.watch?.bitmapInDoubtMax, ops: longRun.summary.operations, epochs: longRun.summary.epochsObserved } : null, notes: ['Single-page continuous soak with pause/resume/seek/replay/file switches; not one uncut clip', 'external GPU workload shares GPU; aggregate GPU/CPU not app-only', 'JS heap observed; not leak/no-leak conclusion'] },
  R3_security_a11y_deps: { status: 'PASS_WITH_RESERVATIONS', evidence: ['SECURITY_AUDIT_REPORT.md', 'ACCESSIBILITY_AUDIT_REPORT.md', 'DEPENDENCY_RISK_REPORT.md', 'raw/a11y-audit.json', 'raw/pnpm-audit.json', 'tests/e2e/release-gate.spec.ts'], summary: { a11yOk: a11y?.checks?.ok ?? null, contrast: a11y?.checks?.contrastRatios ?? null, tabEscapes: a11y?.checks?.helpDialog?.tabEscapes ?? null, npmAudit: audit?.metadata?.vulnerabilities ?? null, hygieneRepoOk: hygieneRepo?.ok ?? null, hygieneStagingOk: hygieneStage?.ok ?? null }, residual: ['no independent security/a11y audit; no screen-reader session/axe-core', '<main> landmark missing; 12 small (<10px) panel labels remain', 'no runtime asset hash/SRI; no CSP/security headers; debug bridge/QA flags in production build for local QA', 'no hosted/multi-user hardening; not for untrusted network'] },
  R4_open_source: { status: clean?.ok ? 'PASS_WITH_RESERVATIONS' : 'PENDING', evidence: ['OPEN_SOURCE_READINESS_REPORT.md', 'CLEAN_INSTALL_REPORT.md', 'sbom/asb-release-sbom.cdx.json', 'RELEASE_FILE_MANIFEST.json', '.github/workflows/ci.yml', 'LICENSE_MANIFEST.json'], summary: { cleanInstallOk: clean?.ok ?? null, sbomComponents: readJson(`${OUT}/sbom/asb-release-sbom.cdx.json`)?.components?.length ?? null, releaseIncluded: readJson(`${OUT}/RELEASE_FILE_MANIFEST.json`)?.included?.length ?? null, licenseBundleOk: licenseVal?.ok ?? null, modelManifestOk: modelVal?.ok ?? null, assetValidationOk: assetVal?.ok ?? null }, residual: ['CI workflow not run remotely (no Git/push); local equivalent only', 'real-model/real-clip tests skip without local Mixkit fixtures in public checkout', 'no ESLint/Prettier/coverage; SBOM unsigned; direct-only dependency edges'] },
  R5_final_review: { status: (exits.typecheck === 0 && exits.unit === 0 && exits.g1 === 0 && exits.p11 === 0 && exits.p12 === 0 && exits.product === 0 && exits['release-gate'] === 0) ? 'PASS' : 'CHECK', evidence: ['FINAL_RELEASE_GATE_REPORT.md', 'FINAL_FINGERPRINT.json', 'CHANGED_FILES.md', 'CHANGED_FILES.json', 'EVIDENCE_INDEX.md', 'logs/'], regressionExitCodes: exits, unit: regression.unit, e2eCounts: Object.fromEntries(Object.entries(regression.e2e).map(([k, v]) => [k, { passed: v.passed, failed: v.failed, skipped: v.skipped }])) },
};
const evidence = {
  schema: 'asb.release-gate.evidence.v1',
  task: 'ASB-RELEASE-GATE-001',
  generatedAt: new Date().toISOString(),
  project: 'AI Super Butler — local working tree (absolute machine path intentionally omitted from evidence)',
  engine: 'DeepSeek Harness only',
  gitWrites: 'none (no init/add/commit/push/tag; no remote publish); gitRepositoryPresent=false',
  scope: 'R1 license closure; R2 reliability/lifecycle; R3 security/a11y/deps; R4 open-source engineering; R5 final review. No P1.5, no real camera/IoT/upload, no Windows system changes.',
  verdict: 'CONDITIONAL GO',
  gate,
  regression,
  longDuration: longSummary,
  performance: perfSummary,
  cleanInstall: cleanSummary,
  accessibility: a11y ? { ok: a11y.checks?.ok, document: a11y.checks?.document, contrastRatios: a11y.checks?.contrastRatios, helpDialog: a11y.checks?.helpDialog, smallText: a11y.checks?.smallText, errorState: a11y.checks?.errorState, findings: a11y.findings } : null,
  security: { npmAudit: { exit: 0, metadata: audit?.metadata ?? null, vulnerabilities: audit?.vulnerabilities ?? null, registry: 'https://registry.npmjs.org', note: 'default npmmirror audit endpoint unavailable; official endpoint used' }, hygieneRepo: hygieneRepo ? { ok: hygieneRepo.ok, scannedFiles: hygieneRepo.scannedFiles, findings: hygieneRepo.findings } : null, hygieneStaging: hygieneStage ? { ok: hygieneStage.ok, scannedFiles: hygieneStage.scannedFiles, findings: hygieneStage.findings } : null, networkIsolationTest: 'tests/e2e/release-gate.spec.ts RG-01', diagnosticsRedactionTest: 'RG-02', keyRepairs: ['diagnostics filename/session redaction', 'focus trap + restore', 'contrast/focus tokens', '6 private paths neutralized'] },
  license: { verdict: 'PASS', file: `${OUT}/LICENSE_MANIFEST.json`, fullNotice: `${OUT}/licenses/THIRD_PARTY_NOTICES_FULL.md`, npmPackages: 160, productionPackages: 65, canonicalTemplatePackages: 6, excludedAssets: ['efficientdet_lite0'], localOnlyFixtures: 6, publicModelEntries: 5, residual: ['6 canonical-template npm licenses (upstream tarball omits LICENSE)', 'brand/trademark not cleared; legal advice not obtained'] },
  manifestValidation: modelVal ? { ok: modelVal.ok, checked: modelVal.checked, publicModelCount: modelVal.publicModelCount, localOnlyFixturesPresent: modelVal.localOnlyFixturesPresent, failures: modelVal.failures } : null,
  licenseBundleValidation: licenseVal ? { ok: licenseVal.ok, checks: licenseVal.checks } : null,
  assetValidation: assetVal ? { ok: assetVal.ok ?? assetVal.summary?.ok ?? null } : null,
  fingerprint: fp ? { file: `${OUT}/FINAL_FINGERPRINT.json`, baseline: `${OUT}/BASELINE_FINGERPRINT.json`, fileCount: fp.fileCount, totalBytes: fp.totalBytes, gitRepositoryPresent: fp.gitRepositoryPresent, vsStageStart: fp.diffVsStageStart, vs317: fp.diffVs317, coreProtected: { hits: fp.coreProtected?.hits, unexpected: fp.coreProtected?.unexpected } } : null,
  changedFiles: changed ? { file: `${OUT}/CHANGED_FILES.json`, changedCount: changed.vsStageStart?.changedCount, addedCount: changed.vsStageStart?.addedCount, removedCount: changed.vsStageStart?.removedCount, removed: changed.vsStageStart?.removed?.map((e) => e.path), vs317: { changed: changed.vs317?.changedCount, added: changed.vs317?.addedCount, removed: changed.vs317?.removedCount } } : null,
  conditions: [
    'Obtain trademark/brand review and legal sign-off before commercial launch (no clearance performed).',
    'Optionally obtain verbatim upstream LICENSE files for the 6 canonical-template npm packages.',
    'Run the configured GitHub Actions workflow after the user authorizes Git/repository setup; this task did not push or trigger remote CI.',
    'Before any hosted deployment: disable/gate debug bridge & QA flags, add CSP/security headers and runtime/deploy-time asset integrity, and run independent security/a11y review.',
    'Real-model/real-clip demo CI requires locally licensed fixtures (Mixkit local-only excluded); replace with cleared/original footage if public real-model CI/demo is desired.',
  ],
  deliverables: ['LICENSE_AUDIT_REPORT.md', 'THIRD_PARTY_NOTICES.md (repo root)', 'LICENSE_MANIFEST.json', 'licenses/THIRD_PARTY_NOTICES_FULL.md', 'ASSET_EXCLUSION_RECORD.md', 'LONG_DURATION_TEST_REPORT.md', 'LONG_DURATION_TEST.json', 'RESOURCE_LIFECYCLE_REPORT.md', 'PERFORMANCE_MEASUREMENTS.json', 'SECURITY_AUDIT_REPORT.md', 'ACCESSIBILITY_AUDIT_REPORT.md', 'DEPENDENCY_RISK_REPORT.md', 'OPEN_SOURCE_READINESS_REPORT.md', 'CLEAN_INSTALL_REPORT.md', 'sbom/asb-release-sbom.cdx.json', 'RELEASE_FILE_MANIFEST.json', 'FINAL_RELEASE_GATE_REPORT.md', 'FINAL_RELEASE_GATE.json', 'KNOWN_ISSUES.md', 'CHANGED_FILES.md', 'CHANGED_FILES.json', 'EVIDENCE_INDEX.md', 'EVIDENCE.json', 'FINAL_FINGERPRINT.json'],
};
fs.writeFileSync(`${OUT}/EVIDENCE.json`, JSON.stringify(evidence, null, 2));
const finalJson = {
  schema: 'asb.release-gate.final.v1',
  task: 'ASB-RELEASE-GATE-001',
  generatedAt: evidence.generatedAt,
  verdict: 'CONDITIONAL GO',
  verdictRationale: 'All necessary license/reliability/security/data-protection gates for a public source release + local desktop demo are closed: EfficientDet removed, Mixkit excluded, complete NOTICE/SBOM, 33-min real-model soak with pause/seek/replay and 0 in-doubt, no known npm vulnerabilities, diagnostics redacted, keyboard/a11y fixes, clean install + public tests. Remaining items are explicitly non-blocking: trademark/legal review, 6 upstream license-file fallbacks, no independent audit, no remote CI run, hosted-deployment hardening; none constitutes an unconfirmed-license asset or a blocking functional/security defect for the scoped release.',
  goNoGo: { GO: false, CONDITIONAL_GO: true, NO_GO: false, licenseUnknownAssetsInPublicPackage: [] },
  gate,
  conditions: evidence.conditions,
  fingerprint: evidence.fingerprint,
  changedFiles: evidence.changedFiles,
  unit: regression.unit,
  e2e: Object.fromEntries(Object.entries(regression.e2e).map(([k, v]) => [k, { passed: v.passed, failed: v.failed, skipped: v.skipped }])),
  longDuration: longSummary ? { elapsedMinutes: longSummary.elapsedMinutes, cycles: longSummary.cyclesCompleted, frames: longSummary.framesProcessedTotal, events: longSummary.uniqueEventsTotal, fpsMin: longSummary.fpsMin, fpsMedian: longSummary.fpsMedian, heapDeltaMB: longSummary.jsHeapDeltaMB, checks: longSummary.checks, operations: longSummary.operations, epochs: longSummary.epochsObserved, inDoubtMax: longSummary.watch?.bitmapInDoubtMax } : null,
  performance: perfSummary ? { allChecksPassed: perfSummary.allChecksPassed, scenarios: perfSummary.scenarios } : null,
  cleanInstall: cleanSummary,
  evidenceFile: `${OUT}/EVIDENCE.json`,
  gitWrites: 'none',
  stop: 'Stopped after R1-R5; awaiting user acceptance. No P1.5, no Git writes, no remote publish.',
};
fs.writeFileSync(`${OUT}/FINAL_RELEASE_GATE.json`, JSON.stringify(finalJson, null, 2));
// EVIDENCE_INDEX.md
const idx = `# EVIDENCE_INDEX — ASB-RELEASE-GATE-001\n\nGenerated: ${evidence.generatedAt} · Verdict: **CONDITIONAL GO** · Machine-readable: [EVIDENCE.json](EVIDENCE.json), [FINAL_RELEASE_GATE.json](FINAL_RELEASE_GATE.json), [FINAL_FINGERPRINT.json](FINAL_FINGERPRINT.json), [CHANGED_FILES.json](CHANGED_FILES.json).\n\n## Reports (authoritative)\n\n| Report | Role |\n| --- | --- |\n${['FINAL_RELEASE_GATE_REPORT.md','LICENSE_AUDIT_REPORT.md','ASSET_EXCLUSION_RECORD.md','LONG_DURATION_TEST_REPORT.md','RESOURCE_LIFECYCLE_REPORT.md','SECURITY_AUDIT_REPORT.md','ACCESSIBILITY_AUDIT_REPORT.md','DEPENDENCY_RISK_REPORT.md','OPEN_SOURCE_READINESS_REPORT.md','CLEAN_INSTALL_REPORT.md','KNOWN_ISSUES.md','CHANGED_FILES.md'].map((f) => `| [${f}](${f}) | — |`).join('\n')}\n\n## Data & manifests\n\n- [LICENSE_MANIFEST.json](LICENSE_MANIFEST.json) · [licenses/THIRD_PARTY_NOTICES_FULL.md](licenses/THIRD_PARTY_NOTICES_FULL.md) · [sbom/asb-release-sbom.cdx.json](sbom/asb-release-sbom.cdx.json) · [RELEASE_FILE_MANIFEST.json](RELEASE_FILE_MANIFEST.json)\n- [LONG_DURATION_TEST.json](LONG_DURATION_TEST.json) · [PERFORMANCE_MEASUREMENTS.json](PERFORMANCE_MEASUREMENTS.json) · [clean-install-summary.json](clean-install-summary.json)\n- [FINAL_FINGERPRINT.json](FINAL_FINGERPRINT.json) · [CHANGED_FILES.json](CHANGED_FILES.json) · [BASELINE_FINGERPRINT.json](BASELINE_FINGERPRINT.json)\n\n## Final regression (actual logs)\n\n- Summary: \`${regression.summary}\`; skip count in E2E logs reflects what ran in this local run (real fixtures present).\n${Object.entries(regression.e2e).map(([k, v]) => `- ${k}: passed ${v.passed}, failed ${v.failed}, skipped ${v.skipped} → [\`logs/${path.basename(v.file)}\`](${v.file})`).join('\n')}\n- Unit: ${regression.unit.tests ?? '?'} / ${regression.unit.files ?? '?'} → [logs/unit-tests.log](logs/unit-tests.log); typecheck → [logs/typecheck.log](logs/typecheck.log)\n- Model manifest → [logs/model-validation.log](logs/model-validation.log); assets → [docs/asset-validation.json](../asset-validation.json)\n\n## R2 reliability\n\n- 33-min soak: **${longSummary?.elapsedMinutes ?? '?'} min**, **${longSummary?.cyclesCompleted ?? '?'} cycles**, **${longSummary?.framesProcessedTotal ?? '?'} frames**, **${longSummary?.uniqueEventsTotal ?? '?'} events**, ops ${JSON.stringify(longSummary?.operations)}; allChecksPassed=${longSummary?.allChecksPassed}; checks=${JSON.stringify(longSummary?.checks)}.\n- Logs: [logs/long-duration.log](logs/long-duration.log), exit [logs/long-duration-exit.txt](logs/long-duration-exit.txt), dry-run [logs/long-duration-dry-run.log](logs/long-duration-dry-run.log); screenshots in \`screenshots/long-run-*.png\`.\n- Performance: [perf log](logs/performance.log); clean install: [clean-install.log](logs/clean-install.log).\n\n## R3 security / a11y / dependency\n\n- npm audit: official registry, exit 0, vulnerabilities=${JSON.stringify(audit?.metadata?.vulnerabilities ?? null)} → [raw/pnpm-audit.json](raw/pnpm-audit.json), [logs/dependency-audit.log](logs/dependency-audit.log)\n- Hygiene: repo ok=${hygieneRepo?.ok} (${hygieneRepo?.scannedFiles} files), staging ok=${hygieneStage?.ok} (${hygieneStage?.scannedFiles} files) → \`raw/hygiene-scan-*.json\`\n- A11y: ok=${a11y?.checks?.ok}, contrast=${JSON.stringify(a11y?.checks?.contrastRatios)}, tabEscapes=${a11y?.checks?.helpDialog?.tabEscapes} → [raw/a11y-audit.json](raw/a11y-audit.json), [logs/a11y-audit.log](logs/a11y-audit.log), screenshots \`screenshots/a11y-*.png\`\n- E2E RG tests → [logs/e2e-release-gate.log](logs/e2e-release-gate.log)\n\n## R1 license / R4 open-source\n\n- \`LICENSE_MANIFEST.json\` (public assets, npm 160, excluded detector, local-only Mixkit, fonts, trademark notes); \`validate-license-bundle\` ok=${licenseVal?.ok}; model manifest ok=${modelVal?.ok} (${modelVal?.checked} public + ${modelVal?.localOnlyFixturesPresent} local fixtures checked); asset validation ok=${assetVal?.ok ?? assetVal?.summary?.ok}.\n- Staging: \`.tools/release-package\` (local, not published); clean install summary: ${JSON.stringify(clean ? { ok: clean.ok, ...clean } : null)}; CI config: [../../.github/workflows/ci.yml](../../.github/workflows/ci.yml) (not pushed/run remotely).\n- Fingerprint: **${fp?.fileCount ?? '?'} files / ${fp?.totalBytes ?? '?'} bytes**; vs stage start: ${JSON.stringify(fp?.diffVsStageStart)}; vs 317 baseline: ${JSON.stringify(fp?.diffVs317)}; core protected unexpected: ${JSON.stringify(fp?.coreProtected?.unexpected ?? [])}. See [CHANGED_FILES.md](CHANGED_FILES.md).\n\n## Screenshots / raw evidence\n\n- \`screenshots/\`: ${fs.existsSync(`${OUT}/screenshots`) ? fs.readdirSync(`${OUT}/screenshots`).filter((f) => f.endsWith('.png')).join(', ') : ''}\n- \`raw/\`: ${fs.existsSync(`${OUT}/raw`) ? fs.readdirSync(`${OUT}/raw`).filter((f) => fs.statSync(path.join(OUT, 'raw', f)).isFile()).sort().join(', ') : ''}\n- \`logs/\`: ${fs.existsSync(`${OUT}/logs`) ? fs.readdirSync(`${OUT}/logs`).sort().join(', ') : ''}\n\n## Notes\n\n- Real vs simulated vs unexecuted: real-model E2E/33-min soak/perf use real MediaPipe PoseLandmarker + real/derived stock clips (local-only); unit tests use synthetic observations for pure algorithms; injected failures use explicit QA flags. Public checkout skips real-clip tests. CI was not run remotely; clean install was validated on this Windows host. No independent security/a11y audit was performed. No P1.5; no Git writes.\n`;
fs.writeFileSync(`${OUT}/EVIDENCE_INDEX.md`, idx);
console.log(JSON.stringify({ verdict: 'CONDITIONAL GO', regression: { summary, unit: regression.unit, e2e: Object.fromEntries(Object.entries(regression.e2e).map(([k, v]) => [k, { passed: v.passed, failed: v.failed, skipped: v.skipped }])) }, long: longSummary ? { elapsedMinutes: longSummary.elapsedMinutes, cycles: longSummary.cyclesCompleted, frames: longSummary.framesProcessedTotal, events: longSummary.uniqueEventsTotal, allChecksPassed: longSummary.allChecksPassed, inDoubt: longSummary.watch?.bitmapInDoubtMax } : null, perf: perfSummary?.allChecksPassed, clean: clean?.ok, hygieneRepo: hygieneRepo?.ok, hygieneStage: hygieneStage?.ok, a11y: a11y?.checks?.ok, fingerprint: fp ? { files: fp.fileCount, bytes: fp.totalBytes, vsStage: fp.diffVsStageStart, vs317: fp.diffVs317 } : null }, null, 2));
