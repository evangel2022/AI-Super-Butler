import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import {
  APP_VERSION,
  PRODUCT_STAGE,
  buildDiagnosticsReport,
  rollupDiagnosticChecks,
  summarizeVision,
  type DiagnosticAssets,
  type DiagnosticCheck,
  type DiagnosticEnvironment,
  type DiagnosticG1Summary,
  type DiagnosticVisionSummary,
} from '../../src/product/diagnostics';

const check = (status: DiagnosticCheck['status'], id = 'x'): DiagnosticCheck => ({
  id,
  label: 'label',
  status,
  detail: 'detail',
});

const env: DiagnosticEnvironment = {
  userAgent: 'test-agent',
  platform: 'Win32',
  language: 'zh-CN',
  online: true,
  origin: 'http://127.0.0.1:4173',
  viewport: '1920×1080',
  dpr: 1,
  hardwareConcurrency: 8,
  deviceMemoryGB: 8,
  prefersReducedMotion: false,
  webgl2: true,
  webglRenderer: 'Test GPU',
  rvfc: true,
  classicWorker: true,
  offscreenCanvas: true,
  wasm: true,
};

const assets: DiagnosticAssets = {
  manifestUrl: '/models/p1/manifest.json',
  manifestOk: true,
  schema: 'asb.p1.model-manifest.v1',
  runtime: '@mediapipe/tasks-vision',
  runtimeVersion: '0.10.17',
  checkedAt: '2026-12-18T00:00:00.000Z',
  entries: [],
  error: null,
};

const g1: DiagnosticG1Summary = {
  activeScene: 'home',
  autoEnabled: false,
  inputMode: 'simulation',
  person: { presence: 'present', activity: 'standing', zone: 'window', lostGraceRemaining: 0 },
  devices: {
    light_main: { enabled: true, brightness: 88 },
    light_floor: { enabled: true, brightness: 62 },
    tv_main: { enabled: false, brightness: 72 },
    ac_main: { enabled: true, temperature: 24 },
    curtain_left: { targetOpen: 1 },
    curtain_right: { targetOpen: 1 },
  },
  manualOverrides: [],
  timelineLength: 1,
  decision: { title: '回家模式 · 场景就绪', kind: 'scene', source: 'system', inputMode: 'simulation' },
};

describe('product-readiness diagnostics (pure helpers)', () => {
  it('rolls up checks into PASS / PASS_WITH_RESERVATIONS / FAIL', () => {
    expect(rollupDiagnosticChecks([check('pass'), check('info')]).overall).toBe('PASS');
    expect(rollupDiagnosticChecks([check('pass'), check('warn')])).toEqual({
      overall: 'PASS_WITH_RESERVATIONS',
      pass: 1,
      warn: 1,
      fail: 0,
      info: 0,
    });
    expect(rollupDiagnosticChecks([check('warn'), check('fail')]).overall).toBe('FAIL');
  });

  it('summarizes an absent video session without fabricating state', () => {
    const vision = summarizeVision(null);
    expect(vision.phase).toBe('no-video-session');
    expect(vision.fileName).toBeNull();
    expect(vision.perceptionStatus).toBeNull();
    expect(vision.current).toBeNull();
    expect(vision.framesProcessed).toBe(0);
    expect(vision.inference).toBeNull();
    expect(vision.transportPipeline).toBeNull();
  });

  it('builds a local-only diagnostic report with version/stage/notes and no raw frame fields', () => {
    const report = buildDiagnosticsReport({
      now: new Date('2026-12-18T12:00:00.000Z'),
      environment: env,
      checks: [check('pass', 'webgl2'), check('warn', 'rvfc')],
      assets,
      g1,
      vision: summarizeVision(null),
      errors: { workerError: null, videoError: null, perceptionError: null, perceptionStatus: null, transportWorkerState: null },
    });
    expect(report.schema).toBe('asb.diagnostics.v1');
    expect(report.localOnly).toBe(true);
    expect(report.appVersion).toBe(APP_VERSION);
    expect(report.stage).toBe(PRODUCT_STAGE);
    expect(report.generatedAt).toBe('2026-12-18T12:00:00.000Z');
    expect(report.rollup.overall).toBe('PASS_WITH_RESERVATIONS');
    expect(report.assets.manifestOk).toBe(true);
    expect(report.g1.activeScene).toBe('home');
    expect(report.notes.length).toBeGreaterThanOrEqual(3);
    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain('rawPoseLandmarks');
    expect(serialized).not.toContain('landmarks');
  });

  it('public manifest is pose-only and explicitly excludes EfficientDet + all Mixkit fixtures', () => {
    const manifest = JSON.parse(fs.readFileSync('public/models/p1/manifest.json', 'utf8'));
    expect(Object.keys(manifest.models)).toEqual(['pose']);
    expect(manifest.models.detector).toBeUndefined();
    expect(manifest.excludedAssets.some((entry: { id: string }) => entry.id === 'efficientdet_lite0')).toBe(true);
    expect(fs.existsSync('public/models/p1/efficientdet_lite0.tflite')).toBe(false);
    expect(manifest.fixtures.publicRelease).toBe('excluded');
    expect(manifest.fixtures.files).toBeUndefined();
    const localOnly = manifest.localOnlyExcludedFixtures;
    expect(localOnly).toHaveLength(6);
    const derived = localOnly.filter((entry: { source: string }) => entry.source.startsWith('Derived'));
    expect(derived).toHaveLength(2);
    for (const entry of localOnly) {
      expect(entry.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(entry.bytes).toBeGreaterThan(0);
    }
    expect(manifest.models.pose.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('keeps the product stage/version identifiers stable for support reports', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(PRODUCT_STAGE).toContain('Product Readiness');
  });
});
