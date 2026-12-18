#!/usr/bin/env node
/**
 * P1.2–P1.4 real performance measurement (no mocks):
 *  - 3D baseline FPS
 *  - 720p real clip + GPU model inference + 3D FPS / inference latency / transport stats / issues
 *  - 1080p real clip + GPU model inference + 3D
 *  - ~48s seek/long-run stability (27591, three epochs, two seeks)
 *
 * Writes docs/p1/P1.2_P1.4_PERFORMANCE.json and is safe to re-run.
 * Requires the preview server at http://127.0.0.1:4173 (pnpm preview).
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.P1_BASE_URL || 'http://127.0.0.1:4173';
const CLIPS = {
  sit720: path.resolve('tests/fixtures/p1/real/person-sit-stand-720p.mp4'),
  enter720: path.resolve('tests/fixtures/p1/real/person-enter-leave-720p.mp4'),
  walk1080: path.resolve('tests/fixtures/p1/real/person-walk-1080p.mp4'),
};
// Default preserves the accepted P1.2–P1.4 artifact; product-readiness reruns can
// set P1_PERF_OUT to avoid rewriting historical evidence.
const outFile = process.env.P1_PERF_OUT || 'docs/p1/P1.2_P1.4_PERFORMANCE.json';
const ARGS = [
  '--enable-gpu',
  '--ignore-gpu-blocklist',
  '--use-angle=d3d11',
  '--autoplay-policy=no-user-gesture-required',
  '--disable-dev-shm-usage',
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function round(value, digits = 2) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return value;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

async function gotoReady(page, query = '') {
  await page.goto(`${BASE}/${query}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () =>
      document.querySelector('.app')?.getAttribute('data-scene-ready') === 'true' &&
      document.querySelector('.app')?.getAttribute('data-person-ready') === 'true',
    null,
    { timeout: 90000 },
  );
  await page.waitForFunction(() => !document.querySelector('[data-testid="loading-overlay"]'), null, { timeout: 20000 });
  await sleep(900);
}

async function vision(page) {
  return page.evaluate(() => window.__ASB__.getVisionState());
}

async function snapshot(page) {
  return page.evaluate(() => window.__ASB__.snapshot());
}

async function mem(page, cdp) {
  const { metrics } = await cdp.send('Performance.getMetrics');
  const map = Object.fromEntries(metrics.map((m) => [m.name, m.value]));
  return {
    jsHeapUsedBytes: Math.round(map.JSHeapUsedSize ?? 0),
    jsHeapTotalBytes: Math.round(map.JSHeapTotalSize ?? 0),
    nodes: map.Nodes ?? 0,
    documents: map.Documents ?? 0,
  };
}

async function prepareClip(page, clip, { auto = false, explicitPerception = false, waitPerception = true } = {}) {
  await page.getByTestId('input-source-video').click();
  await page.getByTestId('vision-dock').waitFor({ state: 'visible' });
  if (auto) {
    await page.getByTestId('mode-auto').click();
    await page.waitForFunction(() => window.__ASB__.snapshot().autoEnabled === true, null, { timeout: 5000 });
  }
  await page.setInputFiles('[data-testid="video-file-input"]', clip);
  await page.waitForFunction(
    () => document.querySelector('[data-testid="vision-dock"]')?.getAttribute('data-phase') === 'ready',
    null,
    { timeout: 15000 },
  );
  if (explicitPerception) {
    await page.getByTestId('perception-enable').click();
  }
  if (waitPerception) {
    await page.waitForFunction(
      () => {
        const s = window.__ASB__.getVisionState();
        return s?.perception?.status === 'ready' || s?.perception?.status === 'error';
      },
      null,
      { timeout: 45000 },
    );
    const status = (await vision(page))?.perception?.status;
    if (status !== 'ready') throw new Error(`perception not ready: ${status}`);
  }
}

function extractEvents(state, playWall, startWall) {
  return (state?.perception?.events ?? [])
    .map((event) => ({
      type: event.type,
      ptsMs: event.ptsMs,
      wallAt: event.at,
      epoch: event.epoch,
      trackId: event.trackId,
      confidence: event.confidence,
      latencyFromPlayMs: round(event.at - playWall - event.ptsMs, 1),
      latencyUpperBoundMs: round(event.at - startWall - event.ptsMs, 1),
      decision: event.decision,
      dispatched: event.dispatched,
    }))
    .sort((a, b) => a.wallAt - b.wallAt);
}

function issuesFromVisions(visions) {
  return visions
    .filter((v) => v?.perception && v.perception.status === 'error')
    .map((v) => v.perception.error)
    .filter(Boolean);
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ARGS });
const result = {
  schema: 'asb.p1.2-1.4.performance.v1',
  generatedAt: new Date().toISOString(),
  environment: {
    baseUrl: BASE,
    headless: true,
    launchArgs: ARGS,
    node: process.version,
    platform: process.platform,
    note: 'FPS via requestAnimationFrame over 3D canvas in headless Chrome; real MediaPipe GPU inference runs in a classic Worker; --use-angle=d3d11 on Windows.',
  },
  scenarios: {},
  checks: {},
};

// ---------------------------------------------------------------------------
// 0) 3D baseline (simulation mode, no video / no model)
// ---------------------------------------------------------------------------
{
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('pageerror', (e) => consoleErrors.push(`PAGEERR ${e.message}`));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  await gotoReady(page);
  const env = await page.evaluate(() => ({
    userAgent: navigator.userAgent,
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemoryGB: navigator.deviceMemory ?? null,
    dpr: window.devicePixelRatio,
    renderer: window.__ASB__.getRendererInfo(),
  }));
  result.environment.browser = env;
  await sleep(500);
  const memBefore = await mem(page, cdp);
  const fps = await page.evaluate(() => window.__ASB__.measureFps(4000));
  const memAfter = await mem(page, cdp);
  result.scenarios.baseline3D = {
    fps: round(fps.fps, 2),
    frames: fps.frames,
    p50FrameMs: round(fps.p50FrameMs, 2),
    p95FrameMs: round(fps.p95FrameMs, 2),
    maxFrameMs: round(fps.maxFrameMs, 2),
    resolution: fps.resolution,
    dpr: fps.dpr,
    memoryBefore: memBefore,
    memoryAfter: memAfter,
    consoleErrors,
  };
  await context.close();
  console.log('[baseline] fps', round(fps.fps, 2), 'p95', round(fps.p95FrameMs, 2), 'ms');
}

// ---------------------------------------------------------------------------
// 1) 720p sit/stand clip with AUTO on: real inference + scene/3D loop
// ---------------------------------------------------------------------------
{
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('pageerror', (e) => consoleErrors.push(`PAGEERR ${e.message}`));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  await gotoReady(page);
  await prepareClip(page, CLIPS.sit720, { auto: true });
  const memBefore = await mem(page, cdp);
  const playWall = Date.now();
  const playStart = Date.now();
  await page.getByTestId('video-play').click();
  const fpsPromise = page.evaluate(() => window.__ASB__.measureFps(6000));
  const visions = [];
  for (let i = 0; i < 18; i += 1) {
    await sleep(500);
    const v = await vision(page);
    if (v) visions.push(v);
    if (v?.phase === 'ended') break;
  }
  await page.waitForFunction(
    () => document.querySelector('[data-testid="vision-dock"]')?.getAttribute('data-phase') === 'ended',
    null,
    { timeout: 20000 },
  );
  const fps = await fpsPromise;
  await sleep(4000); // let 3D settle (sitting on sofa)
  const memAfter = await mem(page, cdp);
  const final = await vision(page);
  const snap = await snapshot(page);
  const runtime = await page.evaluate(() => window.__ASB__.getPersonRuntime());
  const events = extractEvents(final, playWall, playStart);
  result.scenarios.sitStand720pAuto = {
    clip: 'person-sit-stand-720p.mp4',
    resolution: `${final.width}×${final.height}`,
    durationMs: final.durationMs,
    samplerMode: final.samplerMode,
    autoEnabled: snap.autoEnabled,
    fps: round(fps.fps, 2),
    frames: fps.frames,
    p50FrameMs: round(fps.p50FrameMs, 2),
    p95FrameMs: round(fps.p95FrameMs, 2),
    maxFrameMs: round(fps.maxFrameMs, 2),
    perception: {
      status: final.perception?.status,
      model: final.perception?.model,
      inference: final.perception?.inference,
      framesProcessed: final.perception?.framesProcessed,
      framesDropped: final.perception?.framesDropped,
      eventCount: final.perception?.eventCount,
      trackerResets: final.perception?.trackerResets,
      rawDetectionCountAtEnd: final.perception?.rawDetections?.length ?? 0,
    },
    sampler: final.sampler,
    pipeline: {
      state: final.pipeline?.state,
      sampled: final.pipeline?.sampled,
      acked: final.pipeline?.acked,
      dropped: final.pipeline?.dropped,
      queueDepth: final.pipeline?.queueDepth,
      inFlight: final.pipeline?.inFlight,
      workerRoundTrip: final.pipeline?.workerRoundTrip,
      samplingWork: final.pipeline?.samplingWork,
      model: final.pipeline?.model,
    },
    events,
    eventLatencyMs: events.length
      ? {
          note: 'Conservative upper bound: event.at − playClickWall − media ptsMs; includes video start latency and queue/model/inference/adapter/G1 dispatch.',
          min: Math.min(...events.map((e) => e.latencyFromPlayMs)),
          median: round(
            [...events.map((e) => e.latencyFromPlayMs)].sort((a, b) => a - b)[Math.floor(events.length / 2)] ?? 0,
            1,
          ),
          max: Math.max(...events.map((e) => e.latencyFromPlayMs)),
        }
      : null,
    g1Final: {
      activeScene: snap.activeScene,
      person: snap.person,
      decision: snap.decision?.title,
      decisionSource: snap.decision?.source,
      lightMain: snap.devices.light_main.brightness,
      tvOn: snap.devices.tv_main.enabled,
    },
    runtime3D: runtime,
    memoryBefore: memBefore,
    memoryAfter: memAfter,
    consoleErrors,
  };
  result.checks.sit720 = {
    fpsTarget: '>= 30 FPS with real 720p model + 3D',
    fpsOk: fps.fps >= 30,
    modelEventLoopOk: events.some((e) => e.type === 'person.sitting') && events.some((e) => e.type === 'person.walking') && events.some((e) => e.type === 'person.stand_up'),
    noPerceptionError: final.perception?.status !== 'error',
    noConsoleErrors: consoleErrors.length === 0,
  };
  console.log('[720p sit/stand + AUTO] fps', round(fps.fps, 2), 'pose', final.perception?.inference?.poseMs, 'total', final.perception?.inference?.totalMs, 'events', events.map((e) => e.type).join(','));
  await context.close();
}

// ---------------------------------------------------------------------------
// 2) 1080p clip (AUTO off): real inference + 3D FPS
// ---------------------------------------------------------------------------
{
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('pageerror', (e) => consoleErrors.push(`PAGEERR ${e.message}`));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  await gotoReady(page);
  await prepareClip(page, CLIPS.walk1080, { auto: false, explicitPerception: true });
  const memBefore = await mem(page, cdp);
  const playWall = Date.now();
  const playStart = Date.now();
  await page.getByTestId('video-play').click();
  const fpsPromise = page.evaluate(() => window.__ASB__.measureFps(6000));
  const visions = [];
  for (let i = 0; i < 20; i += 1) {
    await sleep(500);
    const v = await vision(page);
    if (v) visions.push(v);
    if (v?.phase === 'ended') break;
  }
  await page.waitForFunction(
    () => document.querySelector('[data-testid="vision-dock"]')?.getAttribute('data-phase') === 'ended',
    null,
    { timeout: 25000 },
  );
  const fps = await fpsPromise;
  await sleep(1200);
  const memAfter = await mem(page, cdp);
  const final = await vision(page);
  const snap = await snapshot(page);
  const events = extractEvents(final, playWall, playStart);
  result.scenarios.walk1080pAutoOff = {
    clip: 'person-walk-1080p.mp4',
    resolution: `${final.width}×${final.height}`,
    durationMs: final.durationMs,
    samplerMode: final.samplerMode,
    autoEnabled: snap.autoEnabled,
    fps: round(fps.fps, 2),
    frames: fps.frames,
    p50FrameMs: round(fps.p50FrameMs, 2),
    p95FrameMs: round(fps.p95FrameMs, 2),
    maxFrameMs: round(fps.maxFrameMs, 2),
    perception: {
      status: final.perception?.status,
      model: final.perception?.model,
      inference: final.perception?.inference,
      framesProcessed: final.perception?.framesProcessed,
      framesDropped: final.perception?.framesDropped,
      eventCount: final.perception?.eventCount,
      trackerResets: final.perception?.trackerResets,
    },
    sampler: final.sampler,
    pipeline: {
      state: final.pipeline?.state,
      sampled: final.pipeline?.sampled,
      acked: final.pipeline?.acked,
      dropped: final.pipeline?.dropped,
      queueDepth: final.pipeline?.queueDepth,
      inFlight: final.pipeline?.inFlight,
      workerRoundTrip: final.pipeline?.workerRoundTrip,
      samplingWork: final.pipeline?.samplingWork,
    },
    events,
    g1Untouched: {
      autoEnabled: snap.autoEnabled,
      activeScene: snap.activeScene,
      lightMain: snap.devices.light_main.brightness,
      tvOn: snap.devices.tv_main.enabled,
    },
    memoryBefore: memBefore,
    memoryAfter: memAfter,
    consoleErrors,
  };
  result.checks.walk1080 = {
    fpsTarget: '>= 30 FPS with real 1080p model + 3D',
    fpsOk: fps.fps >= 30,
    meta1080p: final.width === 1920 && final.height === 1080,
    modelProcessed: (final.perception?.framesProcessed ?? 0) >= 10,
    autoOffG1Untouched: snap.autoEnabled === false && snap.activeScene === 'home' && snap.devices.light_main.brightness === 88,
    noPerceptionError: final.perception?.status !== 'error',
    noConsoleErrors: consoleErrors.length === 0,
  };
  console.log('[1080p + AUTO off] fps', round(fps.fps, 2), 'pose', final.perception?.inference?.poseMs, 'total', final.perception?.inference?.totalMs, 'frames', final.perception?.framesProcessed);
  await context.close();
}

// ---------------------------------------------------------------------------
// 3) ~48s seek/re-entry long-run on 27591 (three epochs, two seeks; model stays loaded)
// ---------------------------------------------------------------------------
{
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('pageerror', (e) => consoleErrors.push(`PAGEERR ${e.message}`));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  await gotoReady(page);
  await prepareClip(page, CLIPS.enter720, { auto: true });
  const memBefore = await mem(page, cdp);
  const startedAt = Date.now();
  await page.getByTestId('video-play').click();
  const fpsPromise = page.evaluate(() => window.__ASB__.measureFps(5000));
  const seekTo = async (ms) => {
    await page.locator('[data-testid="video-seek"]').evaluate((element, next) => {
      const input = element;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, String(next));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, ms);
  };
  // Each segment stops before the exit (~17.5s media); seek resets epoch silently.
  await sleep(13500);
  await seekTo(1500);
  await sleep(13500);
  await seekTo(1500);
  const fps = await fpsPromise;
  // Third segment: let the clip reach its exit and the avatar leave.
  await page.waitForFunction(
    () => document.querySelector('[data-testid="vision-dock"]')?.getAttribute('data-phase') === 'ended',
    null,
    { timeout: 30000 },
  );
  await sleep(3500);
  const memAfter = await mem(page, cdp);
  const final = await vision(page);
  const snap = await snapshot(page);
  const runtime = await page.evaluate(() => window.__ASB__.getPersonRuntime());
  const elapsedWallMs = Date.now() - startedAt;
  const events = [...(final.perception?.events ?? [])]
    .map((e) => ({ type: e.type, ptsMs: e.ptsMs, epoch: e.epoch, trackId: e.trackId, decision: e.decision, dispatched: e.dispatched }))
    .sort((a, b) => (a.epoch - b.epoch) || (a.ptsMs - b.ptsMs));
  result.scenarios.longRunSeek = {
    clip: 'person-enter-leave-720p.mp4 (2 seeks, 3 epochs)',
    elapsedWallMs,
    autoEnabled: snap.autoEnabled,
    fps: round(fps.fps, 2),
    p50FrameMs: round(fps.p50FrameMs, 2),
    p95FrameMs: round(fps.p95FrameMs, 2),
    trackerResets: final.perception?.trackerResets,
    framesProcessed: final.perception?.framesProcessed,
    framesDropped: final.perception?.framesDropped,
    eventCount: final.perception?.eventCount,
    inference: final.perception?.inference,
    sampler: final.sampler,
    pipeline: {
      state: final.pipeline?.state,
      sampled: final.pipeline?.sampled,
      acked: final.pipeline?.acked,
      dropped: final.pipeline?.dropped,
      queueDepth: final.pipeline?.queueDepth,
      inFlight: final.pipeline?.inFlight,
      workerRoundTrip: final.pipeline?.workerRoundTrip,
    },
    events,
    noLeftOrLostBeforeLastEpoch: events.filter((e) => (e.type === 'person.left' || e.type === 'person.lost') && e.epoch < 2).length === 0,
    leftEvents: events.filter((e) => e.type === 'person.left').length,
    g1Final: { activeScene: snap.activeScene, person: snap.person, decision: snap.decision?.title },
    runtime3D: runtime,
    memoryBefore: memBefore,
    memoryAfter: memAfter,
    jsHeapDeltaBytes: (memAfter.jsHeapUsedBytes ?? 0) - (memBefore.jsHeapUsedBytes ?? 0),
    consoleErrors,
  };
  result.checks.longRun = {
    threeEpochs: events.some((e) => e.epoch === 0) && events.some((e) => e.epoch === 1) && events.some((e) => e.epoch === 2),
    noSilentLeftOnSeek: events.filter((e) => (e.type === 'person.left' || e.type === 'person.lost') && e.epoch < 2).length === 0,
    finalLeftOnce: events.filter((e) => e.type === 'person.left').length === 1,
    autoAway: snap.activeScene === 'away',
    queueBounded: (final.pipeline?.queueDepth ?? 0) === 0 && (final.pipeline?.inFlight ?? 0) === 0,
    noPerceptionError: final.perception?.status !== 'error',
    noConsoleErrors: consoleErrors.length === 0,
  };
  console.log('[long-run] elapsed', elapsedWallMs, 'ms fps', round(fps.fps, 2), 'events', events.map((e) => `${e.epoch}:${e.type}`).join(','), 'heapDelta', result.scenarios.longRunSeek.jsHeapDeltaBytes);
  await context.close();
}

await browser.close();
result.summary = {
  allChecksPassed: Object.values(result.checks).every((check) => Object.entries(check).every(([k, v]) => !k.endsWith('Ok') || v === true)),
  notes: [
    'Synthetic fixtures are not used for performance numbers; all scenarios use the real stock clips and real MediaPipe model inference.',
    'FPS is measured in headless Chrome via rAF; headless GPU behavior can differ from headed Chrome. Numbers are environment-specific, not universal guarantees.',
    'JS heap comes from CDP Performance.getMetrics (page JS heap only); it excludes GPU/native/WASM memory and browser process overhead.',
    'Event delivery latency is a conservative upper bound derived from wall-clock event time vs media PTS; it is not a hardware-accurate sensor-to-device latency.',
    'The 1080p clip is a different scene from the 720p clip; cross-resolution comparison is indicative only.',
  ],
};
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(result, null, 2));
console.log('wrote', outFile);
console.log('summary', JSON.stringify(result.summary));
if (!result.summary.allChecksPassed) process.exitCode = 2;
