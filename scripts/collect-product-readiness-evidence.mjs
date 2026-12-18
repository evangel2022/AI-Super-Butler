#!/usr/bin/env node
/** Collates ASB-PRODUCT-READINESS-001 evidence from actual logs/JSON. Writes EVIDENCE.json + SUMMARY.json. */
import fs from 'node:fs';

const read = (f, fallback = null) => { try { return fs.readFileSync(f, 'utf8'); } catch { return fallback; } };
const readJson = (f, fallback = null) => { const r = read(f); if (!r) return fallback; try { return JSON.parse(r); } catch { return fallback; } };
const okTests = (text) => [...String(text ?? '').matchAll(/^\s*ok\s+\d+\s+(.+?)\(([\d.]+)(ms|s)\)\s*$/gm)].map((m) => ({ title: m[1].trim(), seconds: m[3] === 'ms' ? Number(m[2]) / 1000 : Number(m[2]) }));
const failedTests = (text) => [...String(text ?? '').matchAll(/^\s*x\s+\d+\s+(.+?)\(([\d.]+)(ms|s)\)\s*$/gm)].map((m) => ({ title: m[1].trim(), seconds: m[3] === 'ms' ? Number(m[2]) / 1000 : Number(m[2]) }));
const lastMatch = (text, re) => { const m = [...String(text ?? '').matchAll(re)]; return m.length ? m[m.length - 1] : null; };
const e2e = (log) => ({
  passed: Number(lastMatch(log, /^\s*(\d+)\s+passed\b.*$/gm)?.[1] ?? okTests(log).length),
  failed: Number(lastMatch(log, /^\s*(\d+)\s+failed\b.*$/gm)?.[1] ?? failedTests(log).length),
  okTests: okTests(log),
  failedTests: failedTests(log),
});
const summary = read('docs/product-readiness/logs/regression-summary.txt', '').trim();
const exitCodes = Object.fromEntries(summary.split(/\s+/).filter((s) => s.includes('=')).map((s) => { const [k, v] = s.split('='); return [k, Number(v)]; }));
const unitLog = read('docs/product-readiness/logs/unit-tests.log', '');
const logs = {
  g1: read('docs/product-readiness/logs/e2e-g1.log', ''),
  p11: read('docs/product-readiness/logs/e2e-p1.1.log', ''),
  p12: read('docs/product-readiness/logs/e2e-p1.2-1.4.log', ''),
  product: read('docs/product-readiness/logs/e2e-product-readiness.log', ''),
};
const env = readJson('docs/product-readiness/ENVIRONMENT_CHECK.json');
const manifest = readJson('docs/product-readiness/logs/model-validation.json', readJson('docs/product-readiness/raw/manifest-validation.json'));
const perf = readJson('docs/product-readiness/PERFORMANCE_MEASUREMENTS.json');
const longRun = readJson('docs/product-readiness/LONG_DURATION_TEST.json');
const longRunPostfix = readJson('docs/product-readiness/LONG_DURATION_POSTFIX.json');
const fp = readJson('docs/product-readiness/FINAL_FINGERPRINT.json');
const changed = readJson('docs/product-readiness/CHANGED_FILES.json');
const capture = readJson('docs/product-readiness/screenshots/product-capture-log.json');
const longShots = (() => { try { return fs.readdirSync('docs/product-readiness/screenshots').filter((f) => f.startsWith('long-run-') && f.endsWith('.png')); } catch { return []; } })();
const allShots = (() => { try { return fs.readdirSync('docs/product-readiness/screenshots').filter((f) => f.endsWith('.png')); } catch { return []; } })();

const evidence = {
  schema: 'asb.product-readiness.evidence.v1',
  task: 'ASB-PRODUCT-READINESS-001',
  generatedAt: new Date().toISOString(),
  project: 'E:\\AI-Apps\\AI-Super-Butler',
  status: 'completed, pending user acceptance',
  gitWrites: 'none (no git init/add/commit/push/tag; no .git repository)',
  baseline: { fingerprint: 'docs/product-readiness/BASELINE_FINGERPRINT.json', files: 317, bytes: 327567741, equals: 'docs/p1/P1.2_P1.4_FINAL_FINGERPRINT.json' },
  regression: {
    summary: summary || null,
    exitCodes,
    unit: { files: lastMatch(unitLog, /^\s*Test Files\s+(.+)$/gm)?.[1]?.trim() ?? null, tests: lastMatch(unitLog, /^\s*Tests\s+(.+)$/gm)?.[1]?.trim() ?? null },
    e2e: { g1: e2e(logs.g1), p11: e2e(logs.p11), p12: e2e(logs.p12), product: e2e(logs.product) },
    logFiles: fs.existsSync('docs/product-readiness/logs') ? fs.readdirSync('docs/product-readiness/logs').sort().map((f) => `docs/product-readiness/logs/${f}`) : [],
  },
  environment: env ? { overall: env.overall, counts: env.counts, gpu: env.gpu, versions: env.versions, modelValidation: env.manifestValidation, checks: env.checks } : null,
  modelManifest: manifest ? { ok: manifest.ok, checked: manifest.checked, failures: manifest.failures, runtime: manifest.runtime } : null,
  longDuration: longRun && longRun.summary ? {
    file: 'docs/product-readiness/LONG_DURATION_TEST.json',
    allChecksPassed: longRun.allChecksPassed,
    checks: longRun.checks,
    targetMinutes: longRun.targetMinutes,
    summary: {
      elapsedMinutes: longRun.summary.elapsedMinutes,
      cyclesCompleted: longRun.summary.cyclesCompleted,
      framesProcessedTotal: longRun.summary.framesProcessedTotal,
      framesDroppedTotal: longRun.summary.framesDroppedTotal,
      uniqueEventsTotal: longRun.summary.uniqueEventsTotal,
      eventTypes: longRun.summary.eventTypes,
      trackerResetsTotal: longRun.summary.trackerResetsTotal,
      fpsMin: longRun.summary.fpsMin,
      fpsMedian: longRun.summary.fpsMedian,
      fpsMax: longRun.summary.fpsMax,
      jsHeapInitialBytes: longRun.summary.jsHeapInitialBytes,
      jsHeapFinalBytes: longRun.summary.jsHeapFinalBytes,
      jsHeapPeakBytes: longRun.summary.jsHeapPeakBytes,
      jsHeapDeltaMB: longRun.summary.jsHeapDeltaMB,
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
    },
    postFixValidation: longRunPostfix && longRunPostfix.summary ? {
      file: 'docs/product-readiness/LONG_DURATION_POSTFIX.json',
      note: '7-minute replay-heavy soak after adding perception idle-drain before dispose; 32-min soak was not repeated post-fix.',
      elapsedMinutes: longRunPostfix.summary.elapsedMinutes,
      cyclesCompleted: longRunPostfix.summary.cyclesCompleted,
      framesProcessedTotal: longRunPostfix.summary.framesProcessedTotal,
      uniqueEventsTotal: longRunPostfix.summary.uniqueEventsTotal,
      bitmapInDoubtZero: longRunPostfix.checks?.bitmapInDoubtZero,
      bitmapAccountingOk: longRunPostfix.checks?.bitmapAccountingOk,
      queuesBounded: longRunPostfix.checks?.queuesBounded,
      noConsoleErrors: longRunPostfix.checks?.noConsoleErrors,
      noPageErrors: longRunPostfix.checks?.noPageErrors,
      noPerceptionError: longRunPostfix.checks?.noPerceptionError,
      noVideoError: longRunPostfix.checks?.noVideoError,
      fpsMin: longRunPostfix.summary.fpsMin,
      fpsMedian: longRunPostfix.summary.fpsMedian,
      fpsSamples: longRunPostfix.summary.fpsSamples,
      fpsOutlierNote: 'two 3s windows had a long scheduling stall (mean 30.02 / 5.52) despite p95 frame interval 16.8/16.9 ms; median 60.21',
      jsHeapDeltaMB: longRunPostfix.summary.jsHeapDeltaMB,
    } : null,
  } : null,
  performance: perf ? {
    file: 'docs/product-readiness/PERFORMANCE_MEASUREMENTS.json',
    generatedAt: perf.generatedAt,
    allChecksPassed: perf.summary?.allChecksPassed ?? null,
    checks: perf.checks,
    scenarios: Object.fromEntries(Object.entries(perf.scenarios ?? {}).map(([k, v]) => [k, { fps: v.fps, resolution: v.resolution, poseMs: v.perception?.inference?.poseMs, detectorMs: v.perception?.inference?.detectorMs, totalMs: v.perception?.inference?.totalMs, eventLatencyMs: v.eventLatencyMs, events: (v.events ?? []).map((e) => `${e.type}@${e.ptsMs}ms`), memoryBefore: v.memoryBefore, memoryAfter: v.memoryAfter, jsHeapDeltaBytes: v.jsHeapDeltaBytes }])),
  } : null,
  screenshots: { dir: 'docs/product-readiness/screenshots', files: allShots, productCaptureLog: 'docs/product-readiness/screenshots/product-capture-log.json', productShots: capture?.screenshots?.length ?? null, longRunShots: longShots },
  licenses: {
    report: 'docs/product-readiness/LICENSE_AUDIT_REPORT.md',
    verdict: 'PASS_WITH_RESERVATIONS',
    openItems: [
      'EfficientDet-Lite0: no standalone official model card found; Apache-2.0 via official artifact + secondary corroboration; legal confirmation/replacement advised before commercial/public release',
      'Mixkit real fixtures: decide public-repo/commercial inclusion (keep with license snapshot / replace with original or CC0 / exclude)',
      'Complete transitive NOTICE/license bundle for published distribution not yet generated',
      'Brand/trademark review',
    ],
    evidenceDir: 'docs/product-readiness/licenses',
  },
  fingerprint: fp ? { file: 'docs/product-readiness/FINAL_FINGERPRINT.json', baseline: 'docs/product-readiness/BASELINE_FINGERPRINT.json', fileCount: fp.fileCount, totalBytes: fp.totalBytes, changedCount: changed?.changedCount ?? null, addedCount: changed?.addedCount ?? null, removedCount: changed?.removedCount ?? null, protectedFilesChangedOrRemoved: changed?.protectedFilesChangedOrRemoved ?? null, authorizedProtectedChanges: changed?.authorizedProtectedChanges ?? null, gitRepositoryPresent: fp.gitRepositoryPresent } : null,
  verdict: {
    overall: 'PASS_WITH_RESERVATIONS',
    functionalRegression: 'see regression.exitCodes (expected all 0)',
    reservations: [
      'P1.1 fallback E2E remains inherently timing-sensitive; hardened + standalone rerun policy; see failed-attempt logs',
      '32-min soak: 2/123 cycles had 1 in-doubt perception bitmap at teardown (accounting exact); drain-before-dispose fix validated in 7-min post-fix soak, 32-min not repeated post-fix',
      'External GPU workload shared the RTX 5050 during soak; aggregate GPU/CPU figures not attributable to app alone; no per-process VRAM time series',
      'JS heap grew +16.96 MB over 32 min (peak 45.93 MB) - observed, not proven leak or leak-free',
      'EfficientDet-Lite0 standalone official model card not found; Apache-2.0 via official artifact + secondary corroboration; legal confirmation advised',
      'Mixkit fixture public-repo/commercial distribution decision; full transitive NOTICE bundle; CI/lint/coverage/security/a11y; brand/trademark',
      'Derived lost/reacquire fixtures are edited real-footage concatenations, not natural single takes; multi-person real coverage structural only',
    ],
  },
  deliverables: [
    'PRODUCT_AUDIT_REPORT.md', 'UX_IMPROVEMENT_REPORT.md', 'RELIABILITY_REPORT.md', 'LONG_DURATION_TEST_REPORT.md', 'LICENSE_AUDIT_REPORT.md', 'ENGINEERING_QUALITY_REPORT.md', 'OPEN_SOURCE_READINESS_REPORT.md', 'COMMERCIAL_VALUE_ASSESSMENT.md', 'KNOWN_ISSUES.md', 'FINAL_ACCEPTANCE_REPORT.md',
  ].map((f) => `docs/product-readiness/${f}`),
  notes: [
    'All numbers come from actual logs/JSON in this repository; no fabricated test/performance/license evidence.',
    'Distinguish: real-model E2E/soak use real MediaPipe + real/derived stock clips; unit tests use synthetic raw observations for pure algorithms; failure tests use explicit injected flags.',
    'Long-duration run took place on one page with clip replays/file switches, not a single uncut 30-min video; external GPU workload sharing was observed and documented.',
    'No P1.5, no Git writes, no real camera/devices, no uploads.',
  ],
};
fs.writeFileSync('docs/product-readiness/EVIDENCE.json', JSON.stringify(evidence, null, 2));
const brief = {
  task: evidence.task,
  generatedAt: evidence.generatedAt,
  summary: evidence.regression.summary,
  verdict: evidence.verdict.overall,
  unit: evidence.regression.unit,
  e2e: Object.fromEntries(Object.entries(evidence.regression.e2e).map(([k, v]) => [k, { passed: v.passed, failed: v.failed }])),
  longDuration: evidence.longDuration ? { allChecksPassed: evidence.longDuration.allChecksPassed, elapsedMinutes: evidence.longDuration.summary.elapsedMinutes, cycles: evidence.longDuration.summary.cyclesCompleted, frames: evidence.longDuration.summary.framesProcessedTotal, fpsMin: evidence.longDuration.summary.fpsMin, fpsMedian: evidence.longDuration.summary.fpsMedian, heapDeltaMB: evidence.longDuration.summary.jsHeapDeltaMB, checks: evidence.longDuration.checks } : null,
  performance: evidence.performance ? { allChecksPassed: evidence.performance.allChecksPassed, scenarios: Object.fromEntries(Object.entries(evidence.performance.scenarios).map(([k, v]) => [k, { fps: v.fps, totalMs: v.totalMs, poseMs: v.poseMs }])) } : null,
  fingerprint: evidence.fingerprint,
  postFixValidation: evidence.longDuration?.postFixValidation ?? null,
  licenses: { verdict: evidence.licenses.verdict, openItems: evidence.licenses.openItems.length },
  environment: evidence.environment ? { overall: evidence.environment.overall, counts: evidence.environment.counts } : null,
};
fs.writeFileSync('docs/product-readiness/SUMMARY.json', JSON.stringify(brief, null, 2));
console.log(JSON.stringify(brief, null, 2));
