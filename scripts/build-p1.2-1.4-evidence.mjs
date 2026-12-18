#!/usr/bin/env node
/**
 * Collects the final P1.2–P1.4 machine-readable evidence from real run logs,
 * performance JSON, screenshot log, model validation and fingerprints.
 * Writes docs/p1/P1.2_P1.4_EVIDENCE.json (excluded from the final fingerprint).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const read = (file, fallback = null) => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return fallback;
  }
};
const readJson = (file, fallback = null) => {
  const raw = read(file);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};
const lastMatch = (text, regex) => {
  const matches = [...String(text ?? '').matchAll(regex)];
  return matches.length ? matches[matches.length - 1] : null;
};
const okTests = (text) =>
  [...String(text ?? '').matchAll(/^\s*ok\s+\d+\s+(.+?)\(([\d.]+)(ms|s)\)\s*$/gm)].map((m) => ({
    title: m[1].trim(),
    seconds: m[3] === 'ms' ? Number(m[2]) / 1000 : Number(m[2]),
  }));
const failedTests = (text) =>
  [...String(text ?? '').matchAll(/^\s*x\s+\d+\s+(.+?)\(([\d.]+)(ms|s)\)\s*$/gm)].map((m) => ({
    title: m[1].trim(),
    seconds: m[3] === 'ms' ? Number(m[2]) / 1000 : Number(m[2]),
  }));

const summary = read('docs/p1/logs/p1.2-1.4/regression-summary.txt', '');
const unitLog = read('docs/p1/logs/p1.2-1.4/unit-tests.log', '');
const g1Log = read('docs/p1/logs/p1.2-1.4/e2e-g1.log', '');
const p11Log = read('docs/p1/logs/p1.2-1.4/e2e-p1.1.log', '');
const newLog = read('docs/p1/logs/p1.2-1.4/e2e-p1.2-1.4.log', '');
const unitTestsLine = lastMatch(unitLog, /^\s*Tests\s+(.+)$/gm)?.[1]?.trim() ?? null;
const unitFilesLine = lastMatch(unitLog, /^\s*Test Files\s+(.+)$/gm)?.[1]?.trim() ?? null;
const e2eSummary = (log) => {
  const passed = lastMatch(log, /^\s*(\d+)\s+passed\b.*$/gm)?.[1];
  const failed = lastMatch(log, /^\s*(\d+)\s+failed\b.*$/gm)?.[1];
  return {
    passed: passed ? Number(passed) : okTests(log).length,
    failed: failed ? Number(failed) : failedTests(log).length,
    okTests: okTests(log),
    failedTests: failedTests(log),
  };
};
const perf = readJson('docs/p1/P1.2_P1.4_PERFORMANCE.json');
const capture = readJson('docs/p1/screenshots/p1.2-1.4/capture-log.json');
const fingerprint = readJson('docs/p1/P1.2_P1.4_FINAL_FINGERPRINT.json');
const changed = readJson('docs/p1/P1.2_P1.4_CHANGED_FILES.json');
const manifestValidation = readJson('docs/p1/logs/p1.2-1.4/model-manifest-validation.json');
const sources = read('tests/fixtures/p1/real/SOURCES.md', '');
const parseSummary = Object.fromEntries(
  summary
    .trim()
    .split(/\s+/)
    .filter((item) => item.includes('='))
    .map((item) => {
      const [key, value] = item.split('=');
      return [key, Number(value)];
    }),
);

const evidence = {
  schema: 'asb.p1.2-1.4.evidence.v1',
  generatedAt: new Date().toISOString(),
  task: 'DSH-ASB-P1.2-1.4-CONTINUOUS-001',
  project: 'E:\\AI-Apps\\AI-Super-Butler',
  status: 'implemented, pending user acceptance; stopped before P1.5',
  gitWrites: 'none (no git init/add/commit/push/tag/remote writes)',
  regression: {
    summaryText: summary.trim(),
    exitCodes: parseSummary,
    commands: {
      typecheck: 'pnpm typecheck',
      unit: 'pnpm test',
      e2eG1: 'pnpm exec playwright test tests/e2e/butler.spec.ts',
      e2eP11: 'pnpm exec playwright test tests/e2e/p1.1-video.spec.ts',
      e2eP12P14: 'pnpm exec playwright test tests/e2e/p1.2-1.4-closed-loop.spec.ts',
    },
    unit: { files: unitFilesLine, tests: unitTestsLine, expected: '100 passed (G1 36 + P1.1 43 + P1.2–1.4 21)' },
    e2eG1: e2eSummary(g1Log),
    e2eP11: e2eSummary(p11Log),
    e2eP12P14: e2eSummary(newLog),
    logs: [
      'docs/p1/logs/p1.2-1.4/typecheck.log',
      'docs/p1/logs/p1.2-1.4/unit-tests.log',
      'docs/p1/logs/p1.2-1.4/e2e-g1.log',
      'docs/p1/logs/p1.2-1.4/e2e-p1.1.log',
      'docs/p1/logs/p1.2-1.4/e2e-p1.2-1.4.log',
      'docs/p1/logs/p1.2-1.4/regression-summary.txt',
    ],
  },
  modelManifestValidation: manifestValidation,
  realModels: {
    runtime: '@mediapipe/tasks-vision@0.10.17',
    pose: 'PoseLandmarker Lite (BlazePose GHUM 3D lite), Apache-2.0, local',
    detector: 'EfficientDet-Lite0 person detector, Apache-2.0, local',
    manifest: 'public/models/p1/manifest.json',
    validationCommand: 'node scripts/validate-p1-models.mjs',
  },
  fixtures: {
    license: 'Mixkit Stock Video Free License (see tests/fixtures/p1/real/SOURCES.md)',
    files: [
      { file: 'tests/fixtures/p1/real/person-sit-stand-720p.mp4', source: 'Mixkit 12866', role: 'sitting→stand_up→walking→sitting; relax→home→relax' },
      { file: 'tests/fixtures/p1/real/person-enter-leave-720p.mp4', source: 'Mixkit 27591', role: 'entered→walking→left; home→away; 3D hides' },
      { file: 'tests/fixtures/p1/real/person-walk-1080p.mp4', source: 'Mixkit 4855', role: '1080p inference + overlay; AUTO off; G1 untouched' },
    ],
    sourcesDocument: 'tests/fixtures/p1/real/SOURCES.md',
    sourcesDocumentBytes: Buffer.byteLength(sources),
  },
  realModelE2E: {
    testFile: 'tests/e2e/p1.2-1.4-closed-loop.spec.ts',
    tests: [
      'P1.2–P1.4-01 real 720p sofa clip: sitting→stand_up→walking→sitting → relax→home→relax + 3D sitting',
      'P1.2–P1.4-02 real 720p doorway clip: entered→walking→left → home→away + 3D hidden',
      'P1.2–P1.4-03 real 1080p clip: real inference/overlay, AUTO off, G1 untouched',
      'P1.2–P1.4-04 real vision AUTO manual priority and hand-back',
      'P1.2–P1.4-05 injected model init/frame/crash failures isolated; transport keeps running; retry recovers real model',
    ],
    note: 'All five tests use the real local MediaPipe models in a real Worker on real stock MP4 clips; synthetic video-a/b are used only in failure-isolation cases where no person event is expected.',
  },
  performance: perf
    ? {
        file: 'docs/p1/P1.2_P1.4_PERFORMANCE.json',
        generatedAt: perf.generatedAt,
        checks: perf.checks,
        summary: perf.summary,
        scenarios: Object.fromEntries(
          Object.entries(perf.scenarios ?? {}).map(([name, s]) => [
            name,
            {
              fps: s.fps,
              resolution: s.resolution,
              durationMs: s.durationMs,
              poseMs: s.perception?.inference?.poseMs,
              detectorMs: s.perception?.inference?.detectorMs,
              totalMs: s.perception?.inference?.totalMs,
              framesProcessed: s.perception?.framesProcessed ?? s.framesProcessed,
              framesDropped: s.perception?.framesDropped ?? s.framesDropped,
              events: (s.events ?? []).map((e) => `${e.epoch ?? 0}:${e.type}@${e.ptsMs}ms`),
              eventLatencyMs: s.eventLatencyMs,
              checks: undefined,
              memoryBefore: s.memoryBefore,
              memoryAfter: s.memoryAfter,
              consoleErrors: s.consoleErrors,
            },
          ]),
        ),
      }
    : null,
  screenshots: capture
    ? {
        dir: 'docs/p1/screenshots/p1.2-1.4/',
        captureLog: 'docs/p1/screenshots/p1.2-1.4/capture-log.json',
        count: capture.screenshots?.length ?? 0,
        consoleErrors: capture.consoleErrors ?? [],
        screenshots: (capture.screenshots ?? []).map((s) => ({
          file: s.file,
          note: s.note,
          phase: s.phase,
          perceptionStatus: s.perceptionStatus,
          currentActivity: s.currentActivity,
          events: s.events,
          activeScene: s.activeScene,
          decision: s.decision,
          manualOverrides: s.manualOverrides,
        })),
      }
    : null,
  fingerprint: fingerprint
    ? {
        file: 'docs/p1/P1.2_P1.4_FINAL_FINGERPRINT.json',
        baseline: fingerprint.baseline,
        fileCount: fingerprint.fileCount,
        totalBytes: fingerprint.totalBytes,
        changedCount: changed?.changedCount ?? null,
        addedCount: changed?.addedCount ?? null,
        removedCount: changed?.removedCount ?? null,
        protectedFilesChangedOrRemoved: changed?.protectedFilesChangedOrRemoved ?? null,
        protectedFilesAdded: changed?.protectedFilesAdded ?? null,
        changedFiles: 'docs/p1/P1.2_P1.4_CHANGED_FILES.json',
      }
    : null,
  honestLimitations: {
    document: 'docs/p1/P1.2_P1.4_KNOWN_ISSUES.md',
    highlights: [
      'Three staged stock clips, reference-layout heuristics; no general accuracy/F1 claim.',
      'Single primary person; real multi-person E2E not included (unit-tested primary selection only).',
      'person.lost + 6s grace + reacquire covered by unit/integration and G1 E2E, not a new real clip.',
      'Model cold init ~6.5s; early frames missed if played before ready; 1080p clip differs from 720p content.',
      'Measurements are headless Chrome on this machine; JS heap only (no GPU/WASM/native memory); ~60s long-run only.',
      'Perception is opt-in (AUTO or explicit enable) and not available in the rAF fallback path.',
    ],
  },
  boundaries: {
    noRealCamera: true,
    noUploadOrCloud: true,
    noRealHardware: true,
    noGitWrites: true,
    noP15Work: true,
    g1AndP11AuthorityPreserved: 'src/domain/*, src/scene/*, P1.1 transport worker, P1.1 tests/docs and G1 tests unchanged; verified in changed-files diff',
  },
};

writeFileSync('docs/p1/P1.2_P1.4_EVIDENCE.json', JSON.stringify(evidence, null, 2));
console.log(
  JSON.stringify(
    {
      wrote: 'docs/p1/P1.2_P1.4_EVIDENCE.json',
      summary: evidence.regression.summaryText,
      unit: evidence.regression.unit.tests,
      e2e: {
        g1: `${evidence.regression.e2eG1.passed} passed / ${evidence.regression.e2eG1.failed} failed`,
        p11: `${evidence.regression.e2eP11.passed} passed / ${evidence.regression.e2eP11.failed} failed`,
        p12p14: `${evidence.regression.e2eP12P14.passed} passed / ${evidence.regression.e2eP12P14.failed} failed`,
      },
      perfChecks: perf?.checks,
      screenshots: evidence.screenshots?.count,
      fingerprint: evidence.fingerprint,
    },
    null,
    2,
  ),
);
