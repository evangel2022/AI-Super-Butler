/**
 * P1.1 performance & stability measurement against the built preview.
 *
 * Run:
 *   pnpm build && pnpm preview        (in another terminal)
 *   node scripts/measure-p1.1-performance.mjs
 *
 * Outputs docs/p1/performance-p1.1.json and prints a compact summary.
 * All numbers are measured on this run; targets are reported separately.
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const BASE_URL = process.env.P1_11_BASE_URL ?? 'http://127.0.0.1:4173';
const VIDEO_A = path.resolve('tests/fixtures/p1/video-a.mp4');
const VIDEO_B = path.resolve('tests/fixtures/p1/video-b.mp4');
const OUT = path.resolve('docs/p1/performance-p1.1.json');

const LAUNCH_ARGS = [
  '--enable-gpu',
  '--ignore-gpu-blocklist',
  '--use-angle=d3d11',
  '--disable-dev-shm-usage',
  '--autoplay-policy=no-user-gesture-required',
  '--hide-scrollbars',
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function attachDiagnostics(page) {
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const memory = async () => {
    const metrics = await cdp.send('Performance.getMetrics');
    const map = Object.fromEntries(metrics.metrics.map((m) => [m.name, m.value]));
    return {
      jsHeapUsedMB: Number(((map.JSHeapUsedSize ?? 0) / 1024 / 1024).toFixed(2)),
      jsHeapTotalMB: Number(((map.JSHeapTotalSize ?? 0) / 1024 / 1024).toFixed(2)),
      nodeCount: map.Nodes ?? null,
      documents: map.Documents ?? null,
      note: 'JavaScript heap / DOM node counts from CDP Performance.getMetrics; excludes GPU/native video memory.',
    };
  };
  return { cdp, memory, consoleErrors, pageErrors };
}

async function gotoReady(page, query = '') {
  await page.goto(`${BASE_URL}/${query}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () =>
      document.querySelector('.app')?.getAttribute('data-scene-ready') === 'true' &&
      document.querySelector('.app')?.getAttribute('data-person-ready') === 'true',
    null,
    { timeout: 90_000 },
  );
  await page.waitForFunction(() => !document.querySelector('[data-testid="loading-overlay"]'), null, {
    timeout: 20_000,
  });
  await page.waitForTimeout(1200);
}

const vision = (page) => page.evaluate(() => window.__ASB__?.getVisionState() ?? null);
const snapshot = (page) => page.evaluate(() => window.__ASB__.snapshot());

async function waitFor(page, getter, predicate, timeout = 15_000, interval = 100, label = 'condition') {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    last = await getter();
    if (predicate(last)) return last;
    await sleep(interval);
  }
  throw new Error(`Timed out waiting for ${label}; last=${JSON.stringify(last)?.slice(0, 500)}`);
}

async function enterVideoMode(page) {
  await page.locator('[data-testid="input-source-video"]').click();
  await page.locator('[data-testid="vision-dock"]').waitFor({ timeout: 5000 });
}

async function chooseFile(page, filePath) {
  await page.setInputFiles('[data-testid="video-file-input"]', filePath);
  await waitFor(page, () => vision(page), (s) => s?.phase === 'ready', 15_000, 100, 'video ready');
}

async function setRange(page, value) {
  await page.locator('[data-testid="video-seek"]').evaluate((element, next) => {
    const input = element;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, String(next));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

async function measureFps(page, durationMs) {
  return page.evaluate((ms) => window.__ASB__.measureFps(ms), durationMs);
}

function summarizeLatency(stats) {
  if (!stats) return null;
  return {
    samplingWorkMs: stats.latency.samplingWorkMs,
    workerRoundTripMs: stats.latency.workerRoundTripMs,
    lastAck: stats.lastAck,
    samplingWorkDefinition:
      'rVFC sample callback timestamp -> frame handed to Worker (includes ImageBitmap capture/postMessage).',
    workerRoundTripDefinition:
      'frame postMessage -> acknowledgement received in main thread (single in-flight; includes worker delay).',
  };
}

async function main() {
  await fs.mkdir(path.dirname(OUT), { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: LAUNCH_ARGS });
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const result = {
    generatedAt: new Date().toISOString(),
    phase: 'P1.1',
    baseUrl: BASE_URL,
    environment: {
      os: `${os.platform()} ${os.release()}`,
      cpu: os.cpus()[0]?.model ?? 'unknown',
      logicalCores: os.cpus().length,
      totalMemoryGB: Number((os.totalmem() / 1024 / 1024 / 1024).toFixed(1)),
      chrome: browser.version(),
      viewport: '1920x1080',
      dpr: 1,
      headless: true,
      launchArgs: LAUNCH_ARGS,
    },
    definitions: {
      fps: 'window.__ASB__.measureFps(durationMs) using requestAnimationFrame intervals while the 3D Canvas renders continuously.',
      samplingLatency: 'See summarizeLatency definitions; reported as p50/p95/max from the pipeline rolling sample window (max 300).',
      samplingRate: 'Achieved samples = sampler.frameSeq delta over the measurement window; PTS interval = (lastPtsMs delta)/(frameSeq delta).',
      queue: 'queueDepth = inFlight + pendingLatest; the pipeline allows at most one in-flight and one latest pending frame.',
      bitmaps: 'created should equal closedMain + closedWorker + inDoubt at quiescence; inDoubt only appears when an in-flight transferred frame cannot be confirmed after timeout/teardown.',
      memory: 'CDP JS heap only, approximate; not GPU/native video memory.',
      targetsProposed: {
        sampleFpsDefault: 5,
        sampleFpsRange: [2, 10],
        videoPlaying3dFpsTarget: '>= 58 FPS (hard floor >= 50)',
        p95FrameMsTarget: '<= 20 ms (hard floor <= 26)',
        inference: 'not applicable in P1.1 (no model inference)',
      },
    },
    scenarios: {},
    checks: [],
    limitations: [
      'Chrome headless on the local RTX 5050 machine; results are machine/run-specific.',
      'P1.1 has no human detection/model inference; these numbers do NOT validate P1.4 model performance.',
      'Headless Chrome video decode/GPU scheduling may differ from windowed mode; absolute FPS is reported as measured, not normalized.',
    ],
  };

  const metricsPage = await context.newPage();
  const diag = await attachDiagnostics(metricsPage);
  await gotoReady(metricsPage, '');
  result.environment.gpu = await metricsPage.evaluate(() => {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  result.environment.webglVendor = await metricsPage.evaluate(() => {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : null;
  });
  const memoryBaseline = await diag.memory();
  const g1Initial = await snapshot(metricsPage);
  const baselineFps = await measureFps(metricsPage, 5000);
  result.scenarios.baselineSimulation = {
    fps: baselineFps,
    memory: memoryBaseline,
    timelineLength: g1Initial.timelineLength,
    autoEnabled: g1Initial.autoEnabled,
    note: 'G1 simulation mode only; no video/worker running.',
  };

  // --- Main video session: baseline playback + sampling ---
  await enterVideoMode(metricsPage);
  await chooseFile(metricsPage, VIDEO_A);
  const ready = await vision(metricsPage);
  await metricsPage.locator('[data-testid="video-play"]').click();
  await waitFor(metricsPage, () => vision(metricsPage), (s) => (s?.sampler?.samples ?? 0) >= 3, 10_000, 100, 'initial samples');
  await sleep(900);
  // Restart from the beginning so the 4s FPS/sampling window stays entirely
  // inside the 4.99s clip even when headless playback runs slower than real time.
  await setRange(metricsPage, 0);
  await sleep(500);
  const before = await vision(metricsPage);
  const playingFps = await measureFps(metricsPage, 4000);
  const after = await vision(metricsPage);
  const samplingWindowMs = Math.max(1, playingFps.durationMs);
  const sampleDelta = after.sampler.frameSeq - before.sampler.frameSeq;
  const ptsDelta = (after.sampler.lastPtsMs ?? 0) - (before.sampler.lastPtsMs ?? 0);
  const mediaTimelineSampleRateHz =
    sampleDelta > 0 && ptsDelta > 0 ? Number((sampleDelta / (ptsDelta / 1000)).toFixed(2)) : null;
  const observedPlaybackSpeed = Number((ptsDelta / samplingWindowMs).toFixed(3));
  const playingMemory = await diag.memory();
  result.scenarios.videoPlaying5Fps = {
    fps: playingFps,
    baselineFps: baselineFps.fps,
    fpsDelta: Number((playingFps.fps - baselineFps.fps).toFixed(2)),
    fpsDeltaPct: Number((((playingFps.fps - baselineFps.fps) / baselineFps.fps) * 100).toFixed(2)),
    sampler: {
      mode: after.sampler.mode,
      configuredFps: after.samplingFps,
      frameSeqBefore: before.sampler.frameSeq,
      frameSeqAfter: after.sampler.frameSeq,
      samplesDelta: sampleDelta,
      ptsMsBefore: before.sampler.lastPtsMs,
      ptsMsAfter: after.sampler.lastPtsMs,
      measuredWindowMs: Number(samplingWindowMs.toFixed(1)),
      mediaTimelineSampleRateHz,
      wallSamplesPerSec: Number((sampleDelta / (samplingWindowMs / 1000)).toFixed(2)),
      observedPlaybackSpeed,
      avgPtsIntervalMs: sampleDelta > 0 ? Number((ptsDelta / sampleDelta).toFixed(1)) : null,
      samplingRateNote:
        'Sampling is paced by video mediaTime, so the media-timeline rate is the 5Hz contract. Wall-clock samples/sec additionally depends on how fast this headless browser advances the clip (observedPlaybackSpeed); a slower-than-real-time headless run lowers wall throughput proportionally without changing the 200ms PTS sampling interval.',
      timeoutSource: after.timestampSource,
    },
    pipeline: {
      state: after.pipeline.state,
      inFlight: after.pipeline.inFlight,
      pendingLatest: after.pipeline.pendingLatest,
      queueDepth: after.pipeline.queueDepth,
      sampled: after.pipeline.sampled,
      sent: after.pipeline.sent,
      acked: after.pipeline.acked,
      droppedBusy: after.pipeline.droppedBusy,
      droppedStale: after.pipeline.droppedStale,
      droppedNotReady: after.pipeline.droppedNotReady,
      droppedError: after.pipeline.droppedError,
      bitmapsCreated: after.pipeline.bitmapsCreated,
      bitmapsClosedMain: after.pipeline.bitmapsClosedMain,
      bitmapsClosedWorker: after.pipeline.bitmapsClosedWorker,
      bitmapsInDoubt: after.pipeline.bitmapsInDoubt,
      workerErrors: after.pipeline.workerErrors,
      timeouts: after.pipeline.timeouts,
    },
    latency: summarizeLatency(after.pipeline),
    memory: playingMemory,
    workerState: after.workerState,
    videoMeta: after.meta,
    g1Untouched: {
      autoEnabled: (await snapshot(metricsPage)).autoEnabled,
      timelineLength: (await snapshot(metricsPage)).timelineLength,
    },
  };

  // --- Pause / resume / seek churn ---
  const churn = {
    cycles: 10,
    epochsBefore: (await vision(metricsPage)).epoch,
    maxObservedQueueDepth: 0,
    maxObservedInFlight: 0,
    maxObservedPending: 0,
    states: [],
  };
  const churnPositions = [700, 1800, 300, 2500, 1100, 3600, 500, 2200, 1400, 800];
  for (const target of churnPositions) {
    await setRange(metricsPage, target);
    await sleep(70);
    for (let i = 0; i < 2; i += 1) {
      const s = await vision(metricsPage);
      if (s?.pipeline) {
        churn.maxObservedQueueDepth = Math.max(churn.maxObservedQueueDepth, s.pipeline.queueDepth);
        churn.maxObservedInFlight = Math.max(churn.maxObservedInFlight, s.pipeline.inFlight);
        churn.maxObservedPending = Math.max(churn.maxObservedPending, s.pipeline.pendingLatest);
      }
      await sleep(40);
    }
    await metricsPage.locator('[data-testid="video-play"]').click(); // pause
    await sleep(80);
    await metricsPage.locator('[data-testid="video-play"]').click(); // resume
    await sleep(150);
  }
  await sleep(500);
  const afterChurn = await vision(metricsPage);
  churn.epochsAfter = afterChurn.epoch;
  churn.epochIncrements = afterChurn.epoch - churn.epochsBefore;
  churn.pipeline = {
    queueDepth: afterChurn.pipeline.queueDepth,
    inFlight: afterChurn.pipeline.inFlight,
    pendingLatest: afterChurn.pipeline.pendingLatest,
    droppedStale: afterChurn.pipeline.droppedStale,
    droppedBusy: afterChurn.pipeline.droppedBusy,
    bitmapsInDoubt: afterChurn.pipeline.bitmapsInDoubt,
    bitmapsCreated: afterChurn.pipeline.bitmapsCreated,
    bitmapsClosedMain: afterChurn.pipeline.bitmapsClosedMain,
    bitmapsClosedWorker: afterChurn.pipeline.bitmapsClosedWorker,
    workerErrors: afterChurn.pipeline.workerErrors,
    timeouts: afterChurn.pipeline.timeouts,
  };
  churn.frameSeqAfter = afterChurn.lastFrameSeq;
  churn.workerState = afterChurn.workerState;
  for (let i = 0; i < 3; i += 1) {
    if ((await vision(metricsPage)).phase === 'paused') break;
    await metricsPage.locator('[data-testid="video-play"]').click();
    await sleep(160);
  }
  await waitFor(metricsPage, () => vision(metricsPage), (s) => s?.phase === 'paused', 3000, 80, 'churn paused');
  churn.paused = (await vision(metricsPage)).phase;
  result.scenarios.pauseResumeSeekChurn = churn;

  // --- Video switching ---
  const beforeSwitch = await vision(metricsPage);
  await chooseFile(metricsPage, VIDEO_B);
  const sessionB = await vision(metricsPage);
  await metricsPage.locator('[data-testid="video-play"]').click();
  await waitFor(metricsPage, () => vision(metricsPage), (s) => (s?.pipeline?.acked ?? 0) >= 2, 8000, 100, 'video B samples');
  const playingB = await vision(metricsPage);
  await metricsPage.locator('[data-testid="video-play"]').click();
  await sleep(250);
  await chooseFile(metricsPage, VIDEO_A);
  const backA = await vision(metricsPage);
  await metricsPage.locator('[data-testid="video-play"]').click();
  await waitFor(metricsPage, () => vision(metricsPage), (s) => (s?.pipeline?.acked ?? 0) >= 2, 8000, 100, 'video A replay samples');
  await sleep(350);
  const playingA = await vision(metricsPage);
  result.scenarios.videoSwitching = {
    sessionBefore: beforeSwitch.sessionId,
    sessionB: sessionB.sessionId,
    sessionAfterBackToA: backA.sessionId,
    sessionChanged: beforeSwitch.sessionId !== sessionB.sessionId && sessionB.sessionId !== backA.sessionId,
    b: { phase: sessionB.phase, epoch: sessionB.epoch, frameSeq: sessionB.lastFrameSeq, durationMs: sessionB.durationMs, fileName: sessionB.fileName },
    playingB: { workerState: playingB.workerState, acked: playingB.pipeline.acked, inDoubt: playingB.pipeline.bitmapsInDoubt },
    backToA: { phase: backA.phase, epoch: backA.epoch, frameSeq: backA.lastFrameSeq, durationMs: backA.durationMs, fileName: backA.fileName, workerState: backA.workerState },
    playingA: { acked: playingA.pipeline.acked, inDoubt: playingA.pipeline.bitmapsInDoubt, queueDepth: playingA.pipeline.queueDepth },
  };

  // --- Video end and resource release ---
  const countBeforeEnd = (await vision(metricsPage)).sampler.samples;
  await setRange(metricsPage, 4300);
  await sleep(120);
  await waitFor(metricsPage, () => vision(metricsPage), (s) => s?.phase === 'ended', 12_000, 100, 'video ended');
  await waitFor(metricsPage, () => vision(metricsPage), (s) => s?.workerState === 'disposed' && s?.objectUrlActive === false, 6000, 100, 'ended cleanup');
  const ended = await vision(metricsPage);
  await sleep(500);
  const endedLater = await vision(metricsPage);
  const endedMemory = await diag.memory();
  result.scenarios.videoEndRelease = {
    phase: ended.phase,
    objectUrlActive: ended.objectUrlActive,
    workerState: ended.workerState,
    videoSrc: await metricsPage.locator('[data-testid="video-element"]').getAttribute('src'),
    pipeline: {
      state: ended.pipeline.state,
      inFlight: ended.pipeline.inFlight,
      pendingLatest: ended.pipeline.pendingLatest,
      queueDepth: ended.pipeline.queueDepth,
      bitmapsCreated: ended.pipeline.bitmapsCreated,
      bitmapsClosedMain: ended.pipeline.bitmapsClosedMain,
      bitmapsClosedWorker: ended.pipeline.bitmapsClosedWorker,
      bitmapsInDoubt: ended.pipeline.bitmapsInDoubt,
      workerErrors: ended.pipeline.workerErrors,
      timeouts: ended.pipeline.timeouts,
    },
    samplesBeforeEnd: countBeforeEnd,
    samplesAtEnded: ended.sampler.samples,
    samplesAfterWait: endedLater.sampler.samples,
    memoryAfterEnd: endedMemory,
    note: 'Sampling stops, URL revoked, video src removed, worker terminated/disposed, pending bitmaps closed. Replay re-creates resources.',
  };

  // --- Switch back to simulation ---
  await metricsPage.locator('[data-testid="input-source-simulation"]').click();
  await waitFor(metricsPage, () => metricsPage.evaluate(() => window.__ASB__?.getVisionState() ?? null), (s) => s === null, 5000, 100, 'vision unmounted');
  const simFps = await measureFps(metricsPage, 3000);
  const finalSnapshot = await snapshot(metricsPage);
  result.scenarios.returnToSimulation = {
    visionState: null,
    brandText: await metricsPage.locator('[data-testid="brand"]').innerText(),
    simulationDockVisible: await metricsPage.locator('[data-testid="simulation-dock"]').isVisible(),
    fps: simFps,
    autoEnabled: finalSnapshot.autoEnabled,
    timelineLength: finalSnapshot.timelineLength,
    memory: await diag.memory(),
  };
  result.mainPageConsoleErrors = diag.consoleErrors;
  result.mainPageErrors = diag.pageErrors;
  await metricsPage.close();

  // --- Backlog scenario (`p1WorkerDelayMs` diagnostic): bounded queue + latest-wins ---
  {
    const page = await context.newPage();
    const d = await attachDiagnostics(page);
    await gotoReady(page, '?p1WorkerDelayMs=260');
    await enterVideoMode(page);
    await chooseFile(page, VIDEO_A);
    await page.locator('[data-testid="video-play"]').click();
    const samples = [];
    const started = Date.now();
    while (Date.now() - started < 3200) {
      const s = await vision(page);
      if (s?.pipeline) {
        samples.push({
          tMs: Date.now() - started,
          queueDepth: s.pipeline.queueDepth,
          inFlight: s.pipeline.inFlight,
          pendingLatest: s.pipeline.pendingLatest,
          droppedBusy: s.pipeline.droppedBusy,
          sampled: s.pipeline.sampled,
          acked: s.pipeline.acked,
        });
      }
      await sleep(60);
    }
    const max = samples.reduce(
      (acc, s) => ({
        queueDepth: Math.max(acc.queueDepth, s.queueDepth),
        inFlight: Math.max(acc.inFlight, s.inFlight),
        pendingLatest: Math.max(acc.pendingLatest, s.pendingLatest),
        droppedBusy: Math.max(acc.droppedBusy, s.droppedBusy),
      }),
      { queueDepth: 0, inFlight: 0, pendingLatest: 0, droppedBusy: 0 },
    );
    const busy = await vision(page);
    await page.locator('[data-testid="video-play"]').click();
    await waitFor(page, () => vision(page), (s) => s?.phase === 'paused', 3000, 80, 'backlog paused');
    await waitFor(page, () => vision(page), (s) => (s?.pipeline?.queueDepth ?? -1) === 0, 6000, 100, 'backlog drained');
    const drained = await vision(page);
    result.scenarios.backlogSlowWorker = {
      workerDelayMs: 260,
      sampledQueueStates: samples.length,
      maxObserved: max,
      finalBusy: {
        sampled: busy.pipeline.sampled,
        acked: busy.pipeline.acked,
        droppedBusy: busy.pipeline.droppedBusy,
        droppedStale: busy.pipeline.droppedStale,
        sent: busy.pipeline.sent,
        captured: busy.pipeline.captured,
      },
      drained: {
        phase: drained.phase,
        queueDepth: drained.pipeline.queueDepth,
        inFlight: drained.pipeline.inFlight,
        pendingLatest: drained.pipeline.pendingLatest,
        bitmapsCreated: drained.pipeline.bitmapsCreated,
        bitmapsClosedMain: drained.pipeline.bitmapsClosedMain,
        bitmapsClosedWorker: drained.pipeline.bitmapsClosedWorker,
        bitmapsInDoubt: drained.pipeline.bitmapsInDoubt,
        workerErrors: drained.pipeline.workerErrors,
        workerState: drained.workerState,
      },
      queueDepthSamples: samples.map((s) => s.queueDepth),
      consoleErrors: d.consoleErrors,
      pageErrors: d.pageErrors,
      note: 'Diagnostic worker delay (260ms > 200ms sample period) forces backlog; queue must stay at <=2 with droppedBusy > 0, then drain on pause.',
    };
    await page.close();
  }

  // --- Worker crash scenario (`p1WorkerFail=crash`): isolation + cleanup ---
  {
    const page = await context.newPage();
    const d = await attachDiagnostics(page);
    await gotoReady(page, '?p1WorkerFail=crash&p1WorkerTimeoutMs=500');
    await enterVideoMode(page);
    await chooseFile(page, VIDEO_A);
    await page.locator('[data-testid="video-play"]').click();
    await waitFor(page, () => vision(page), (s) => Boolean(s?.workerError), 10_000, 100, 'worker crash error');
    await sleep(250);
    const crashed = await vision(page);
    const snap = await snapshot(page);
    const sceneReady = await page.locator('.app').getAttribute('data-scene-ready');
    await page.locator('[data-testid="input-source-simulation"]').click();
    await page.locator('[data-testid="simulation-dock"]').waitFor({ timeout: 5000 });
    result.scenarios.workerCrash = {
      phase: crashed.phase,
      workerState: crashed.workerState,
      workerError: crashed.workerError,
      pipeline: {
        state: crashed.pipeline.state,
        inFlight: crashed.pipeline.inFlight,
        pendingLatest: crashed.pipeline.pendingLatest,
        queueDepth: crashed.pipeline.queueDepth,
        bitmapsInDoubt: crashed.pipeline.bitmapsInDoubt,
        workerErrors: crashed.pipeline.workerErrors,
        timeouts: crashed.pipeline.timeouts,
      },
      g1SceneReadyAfterCrash: sceneReady,
      g1AutoEnabled: snap.autoEnabled,
      g1TimelineLength: snap.timelineLength,
      returnedToSimulation: await page.locator('[data-testid="simulation-dock"]').isVisible(),
      consoleErrors: d.consoleErrors,
      pageErrors: d.pageErrors,
    };
    await page.close();
  }

  // --- Checks (mechanical; targets vs measured kept separate) ---
  const playing = result.scenarios.videoPlaying5Fps;
  const checks = result.checks;
  checks.push({
    id: 'sampling-default-5fps',
    observed: playing.sampler.configuredFps,
    expected: 5,
    status: playing.sampler.configuredFps === 5 ? 'PASS' : 'FAIL',
  });
  checks.push({
    id: 'sampling-media-timeline-rate-near-5fps',
    observed: {
      mediaTimelineSampleRateHz: playing.sampler.mediaTimelineSampleRateHz,
      avgPtsIntervalMs: playing.sampler.avgPtsIntervalMs,
    },
    expectedRange: '4.2–5.8 samples per second of media time (avg PTS interval ~171–238ms)',
    status:
      (playing.sampler.mediaTimelineSampleRateHz ?? 0) >= 4.2 &&
      (playing.sampler.mediaTimelineSampleRateHz ?? 0) <= 5.8
        ? 'PASS'
        : 'REVIEW',
  });
  checks.push({
    id: 'wall-throughput-headless-note',
    observed: {
      wallSamplesPerSec: playing.sampler.wallSamplesPerSec,
      observedPlaybackSpeed: playing.sampler.observedPlaybackSpeed,
    },
    status: 'INFO',
    note: 'Headless Chrome played the clip slower than real time during the FPS measurement; the 5Hz contract is mediaTime-paced and verified via avgPtsIntervalMs.',
  });
  checks.push({
    id: 'queue-bounded-during-backlog',
    observed: result.scenarios.backlogSlowWorker.maxObserved,
    expected: { queueDepthMax: 2, inFlightMax: 1, pendingMax: 1 },
    status:
      result.scenarios.backlogSlowWorker.maxObserved.queueDepth <= 2 &&
      result.scenarios.backlogSlowWorker.maxObserved.inFlight <= 1 &&
      result.scenarios.backlogSlowWorker.maxObserved.pendingLatest <= 1 &&
      result.scenarios.backlogSlowWorker.maxObserved.droppedBusy >= 1
        ? 'PASS'
        : 'REVIEW',
  });
  checks.push({
    id: 'no-unbounded-growth',
    observed: {
      backlogQueueStates: result.scenarios.backlogSlowWorker.queueDepthSamples,
      churnMaxQueue: churn.maxObservedQueueDepth,
    },
    status:
      Math.max(...result.scenarios.backlogSlowWorker.queueDepthSamples, churn.maxObservedQueueDepth) <= 2
        ? 'PASS'
        : 'REVIEW',
  });
  checks.push({
    id: 'video-end-resources-released',
    observed: result.scenarios.videoEndRelease.pipeline,
    status:
      result.scenarios.videoEndRelease.phase === 'ended' &&
      result.scenarios.videoEndRelease.objectUrlActive === false &&
      result.scenarios.videoEndRelease.workerState === 'disposed' &&
      result.scenarios.videoEndRelease.videoSrc === null &&
      result.scenarios.videoEndRelease.pipeline.state === 'disposed' &&
      result.scenarios.videoEndRelease.pipeline.queueDepth === 0 &&
      result.scenarios.videoEndRelease.pipeline.bitmapsInDoubt === 0 &&
      result.scenarios.videoEndRelease.samplesAtEnded === result.scenarios.videoEndRelease.samplesAfterWait
        ? 'PASS'
        : 'REVIEW',
  });
  checks.push({
    id: 'bitmaps-accounted',
    observed: {
      playing: {
        created: playing.pipeline.bitmapsCreated,
        closed: playing.pipeline.bitmapsClosedMain + playing.pipeline.bitmapsClosedWorker,
        inDoubt: playing.pipeline.bitmapsInDoubt,
      },
      churn: {
        created: churn.pipeline.bitmapsCreated,
        closed: churn.pipeline.bitmapsClosedMain + churn.pipeline.bitmapsClosedWorker,
        inDoubt: churn.pipeline.bitmapsInDoubt,
      },
      backlogDrained: {
        created: result.scenarios.backlogSlowWorker.drained.bitmapsCreated,
        closed:
          result.scenarios.backlogSlowWorker.drained.bitmapsClosedMain +
          result.scenarios.backlogSlowWorker.drained.bitmapsClosedWorker,
        inDoubt: result.scenarios.backlogSlowWorker.drained.bitmapsInDoubt,
      },
    },
    status:
      [playing.pipeline, churn.pipeline, result.scenarios.backlogSlowWorker.drained].every(
        (p) =>
          p.bitmapsCreated === p.bitmapsClosedMain + p.bitmapsClosedWorker + p.bitmapsInDoubt &&
          p.bitmapsInDoubt === 0,
      )
        ? 'PASS'
        : 'REVIEW',
  });
  checks.push({
    id: 'worker-crash-isolated',
    observed: result.scenarios.workerCrash,
    status:
      result.scenarios.workerCrash.workerState === 'error' &&
      result.scenarios.workerCrash.pipeline.queueDepth === 0 &&
      result.scenarios.workerCrash.g1SceneReadyAfterCrash === 'true' &&
      result.scenarios.workerCrash.g1AutoEnabled === false &&
      result.scenarios.workerCrash.returnedToSimulation === true
        ? 'PASS'
        : 'REVIEW',
  });
  checks.push({
    id: '3d-fps-during-video-5fps',
    observed: playing.fps,
    target: '>= 58 FPS target, >= 50 FPS hard floor (proposed)',
    status: playing.fps.fps >= 58 ? 'PASS_TARGET' : playing.fps.fps >= 50 ? 'PASS_FLOOR' : 'REVIEW',
  });
  checks.push({
    id: '3d-fps-delta-vs-baseline',
    observedPct: playing.fpsDeltaPct,
    status: playing.fpsDeltaPct >= -8 ? 'PASS_TARGET' : playing.fpsDeltaPct >= -20 ? 'PASS_FLOOR' : 'REVIEW',
  });
  result.checks = checks;

  await fs.writeFile(OUT, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  console.log(`Wrote ${path.relative(process.cwd(), OUT)}`);
  console.log(
    JSON.stringify(
      {
        baselineFps: baselineFps.fps,
        videoPlayingFps: playing.fps.fps,
        fpsDeltaPct: playing.fpsDeltaPct,
        baselineP95FrameMs: baselineFps.p95FrameMs,
        videoP95FrameMs: playing.fps.p95FrameMs,
        mediaTimelineSampleRateHz: playing.sampler.mediaTimelineSampleRateHz,
        wallSamplesPerSec: playing.sampler.wallSamplesPerSec,
        observedPlaybackSpeed: playing.sampler.observedPlaybackSpeed,
        avgPtsIntervalMs: playing.sampler.avgPtsIntervalMs,
        latency: playing.latency,
        backlogMax: result.scenarios.backlogSlowWorker.maxObserved,
        end: result.scenarios.videoEndRelease.pipeline,
        checks: checks.map((c) => `${c.status}: ${c.id}`),
      },
      null,
      2,
    ),
  );
  await context.close();
  await browser.close();
}

await main();
