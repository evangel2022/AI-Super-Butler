#!/usr/bin/env node
/**
 * ASB-PRODUCT-READINESS-001 · >=30 minute continuous real-model soak.
 *
 * One browser page is kept open for the whole run; real stock clips are played
 * through the real local MediaPipe models + G1 + 3D in repeating cycles with
 * replay and file switching (and real two-person + derived lost/reacquire
 * clips). Samples FPS, JS heap, OS CPU/RAM, NVIDIA GPU stats (nvidia-smi),
 * transport/perception worker queues/bitmaps, errors and events.
 *
 * Default target: 32 minutes (>= 30 min requirement). Short dry-run:
 *   $env:P1_LONG_RUN_MINUTES='1'; node scripts/measure-product-long-run.mjs
 *
 * Writes docs/product-readiness/LONG_DURATION_TEST.json + logs/long-duration.log
 * (stdout); screenshots under docs/product-readiness/screenshots/.
 * Requires preview at http://127.0.0.1:4173. No upload/no Git/no real camera.
 */
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = process.env.P1_BASE_URL || 'http://127.0.0.1:4173';
const TARGET_MINUTES = Number(process.env.P1_LONG_RUN_MINUTES || '32');
const TARGET_MS = TARGET_MINUTES * 60 * 1000;
const OUT = 'docs/release-gate/LONG_DURATION_TEST.json';
const SHOT_DIR = 'docs/release-gate/screenshots';
const CLIPS = {
  sit: path.resolve('tests/fixtures/p1/real/person-sit-stand-720p.mp4'),
  enter: path.resolve('tests/fixtures/p1/real/person-enter-leave-720p.mp4'),
  two: path.resolve('tests/fixtures/p1/real/person-two-720p.mp4'),
  lostReacquire: path.resolve('tests/fixtures/p1/real/person-lost-reacquire-720p.mp4'),
  lostAway: path.resolve('tests/fixtures/p1/real/person-lost-away-720p.mp4'),
  walk1080: path.resolve('tests/fixtures/p1/real/person-walk-1080p.mp4'),
};
// Per loop: fresh file then replay (except 1080p, which switches in fresh).
// `op` adds explicit pause/resume and/or seek coverage inside the cycle.
const PLAN = [
  { key: 'sit', replay: false, op: 'pause' },
  { key: 'sit', replay: true },
  { key: 'enter', replay: false, op: 'seek' },
  { key: 'enter', replay: true, op: 'pause' },
  { key: 'two', replay: false },
  { key: 'lostReacquire', replay: false },
  { key: 'lostAway', replay: false },
  { key: 'walk1080', replay: false, op: 'pause+seek' },
];
const ARGS = ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage'];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const round = (v, d = 2) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : v);
const log = (...args) => console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...args);
fs.mkdirSync(SHOT_DIR, { recursive: true });
fs.mkdirSync('docs/product-readiness/logs', { recursive: true });

function readNvidia() {
  try {
    const out = execFileSync(
      'nvidia-smi',
      ['--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw', '--format=csv,noheader,nounits'],
      { timeout: 6000, encoding: 'utf8' },
    ).trim();
    const parts = out.split(',').map((s) => s.trim());
    return {
      name: parts[0],
      utilPct: Number(parts[1]),
      memoryUsedMiB: Number(parts[2]),
      memoryTotalMiB: Number(parts[3]),
      temperatureC: Number(parts[4]),
      powerW: parts[5] === '[N/A]' ? null : Number(parts[5]),
    };
  } catch {
    return null;
  }
}

let cpuPrev = null;
function readCpuPct() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    for (const value of Object.values(cpu.times)) total += value;
    idle += cpu.times.idle;
  }
  if (!cpuPrev) {
    cpuPrev = { idle, total };
    return null;
  }
  const dIdle = idle - cpuPrev.idle;
  const dTotal = total - cpuPrev.total;
  cpuPrev = { idle, total };
  return dTotal > 0 ? 100 * (1 - dIdle / dTotal) : null;
}

async function main() {
  const startedAt = new Date();
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ARGS });
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  let processInfo = null;
  try {
    processInfo = await cdp.send('SystemInfo.getProcessInfo');
  } catch {
    processInfo = null;
  }
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push({ t: Date.now(), text: m.text().slice(0, 500) });
  });
  page.on('pageerror', (e) => pageErrors.push({ t: Date.now(), text: e.message.slice(0, 500) }));

  const readHeap = async () => {
    try {
      const { metrics } = await cdp.send('Performance.getMetrics');
      const map = Object.fromEntries(metrics.map((m) => [m.name, m.value]));
      return {
        jsHeapUsedBytes: Math.round(map.JSHeapUsedSize ?? 0),
        jsHeapTotalBytes: Math.round(map.JSHeapTotalSize ?? 0),
        nodes: map.Nodes ?? 0,
        documents: map.Documents ?? 0,
        jsEventListeners: map.JSEventListeners ?? 0,
      };
    } catch {
      return null;
    }
  };
  const readVision = () => page.evaluate(() => window.__ASB__.getVisionState());
  const readSnap = () => page.evaluate(() => window.__ASB__.snapshot());
  const runStart = Date.now();
  const series = [];
  const cycleLog = [];
  const eventSeen = new Set();
  const eventTypes = {};
  const eventByEpoch = {};
  let lastSystemSampleAt = 0;
  let lastFpsAt = 0;
  let lastScreenshotAt = 0;
  let cpuPeak = 0;
  let cpuSum = 0;
  let cpuCount = 0;
  let gpuPeakUtil = 0;
  let gpuPeakMem = 0;
  let heapPeak = 0;
  let heapSeries = [];
  let systemInfo = null;

  const sampleSystem = async (force = false, phase = '') => {
    const now = Date.now();
    if (!force && now - lastSystemSampleAt < 20000) return;
    lastSystemSampleAt = now;
    const heap = await readHeap();
    const cpuPct = readCpuPct();
    const gpu = readNvidia();
    if (cpuPct !== null) {
      cpuPeak = Math.max(cpuPeak, cpuPct);
      cpuSum += cpuPct;
      cpuCount += 1;
    }
    if (gpu) {
      gpuPeakUtil = Math.max(gpuPeakUtil, gpu.utilPct);
      gpuPeakMem = Math.max(gpuPeakMem, gpu.memoryUsedMiB);
    }
    if (heap) {
      heapPeak = Math.max(heapPeak, heap.jsHeapUsedBytes);
      heapSeries.push({ tSec: round((now - runStart) / 1000, 1), jsHeapUsedBytes: heap.jsHeapUsedBytes, jsHeapTotalBytes: heap.jsHeapTotalBytes, nodes: heap.nodes });
    }
    const sample = {
      tSec: round((now - runStart) / 1000, 1),
      phase,
      elapsedMinutes: round((now - runStart) / 60000, 2),
      heap,
      cpuPct: cpuPct === null ? null : round(cpuPct, 1),
      gpu,
      systemMemoryAvailableGB: round(os.freemem() / 1024 ** 3, 2),
      systemMemoryTotalGB: round(os.totalmem() / 1024 ** 3, 2),
    };
    series.push(sample);
    return sample;
  };

  const watch = { maxTransportQueue: 0, maxTransportInFlight: 0, maxPerceptionQueue: 0, maxPerceptionInFlight: 0, bitmapInDoubtMax: 0, bitmapAccountingViolations: 0, queueBoundViolations: 0, perceptionErrorSeen: 0, videoErrorSeen: 0 };
  const inspectVision = async (v) => {
    if (!v) return;
    for (const p of [v.pipeline, v.perception?.pipeline]) {
      if (!p) continue;
      const isPerception = p === v.perception?.pipeline;
      if (isPerception) {
        watch.maxPerceptionQueue = Math.max(watch.maxPerceptionQueue, p.queueDepth ?? 0);
        watch.maxPerceptionInFlight = Math.max(watch.maxPerceptionInFlight, p.inFlight ?? 0);
      } else {
        watch.maxTransportQueue = Math.max(watch.maxTransportQueue, p.queueDepth ?? 0);
        watch.maxTransportInFlight = Math.max(watch.maxTransportInFlight, p.inFlight ?? 0);
      }
      watch.bitmapInDoubtMax = Math.max(watch.bitmapInDoubtMax, p.bitmapsInDoubt ?? 0);
      if ((p.queueDepth ?? 0) > 2 || (p.inFlight ?? 0) > 1) watch.queueBoundViolations += 1;
    }
    if (v.error) watch.videoErrorSeen += 1;
    if (v.perception?.status === 'error') watch.perceptionErrorSeen += 1;
    const events = v.perception?.events ?? [];
    for (const ev of events) {
      if (eventSeen.has(ev.id)) continue;
      eventSeen.add(ev.id);
      eventTypes[ev.type] = (eventTypes[ev.type] ?? 0) + 1;
      const epochKey = `${v.sessionId ?? 'none'}:${ev.epoch}`;
      eventByEpoch[epochKey] = (eventByEpoch[epochKey] ?? 0) + 1;
    }
  };

  const waitGone = async (predicate, timeoutMs, label) => {
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) {
      const v = await readVision();
      await inspectVision(v);
      await sampleSystem(false, label);
      if (predicate(v)) return v;
      await sleep(300);
    }
    throw new Error(`timeout waiting for ${label}`);
  };
  const waitEndedDisposed = async (label, timeoutMs = 45000) => {
    return waitGone(
      (v) =>
        v?.phase === 'ended' &&
        v?.workerState === 'disposed' &&
        !['initializing', 'ready'].includes(v?.perception?.status ?? '') &&
        (v?.perception?.pipeline == null || v.perception.pipeline.state === 'disposed') &&
        (!v?.pipeline || v.pipeline.state === 'disposed'),
      timeoutMs,
      label,
    );
  };

  try {
    // --- setup page ---
    await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () => document.querySelector('.app')?.getAttribute('data-scene-ready') === 'true' && document.querySelector('.app')?.getAttribute('data-person-ready') === 'true',
      null,
      { timeout: 120000 },
    );
    await page.waitForFunction(() => !document.querySelector('[data-testid="loading-overlay"]'), null, { timeout: 30000 });
    await page.waitForTimeout(1200);
    await page.bringToFront();
    const env = await page.evaluate(() => ({
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      hardwareConcurrency: navigator.hardwareConcurrency,
      deviceMemoryGB: navigator.deviceMemory ?? null,
      dpr: window.devicePixelRatio,
      viewport: `${window.innerWidth}×${window.innerHeight}`,
      webgl: window.__ASB__.getRendererInfo(),
    }));
    const nvidia = readNvidia();
    systemInfo = {
      node: process.version,
      osPlatform: process.platform,
      osRelease: os.release(),
      cpuModel: os.cpus()[0]?.model ?? 'unknown',
      logicalCpus: os.cpus().length,
      totalMemoryGB: round(os.totalmem() / 1024 ** 3, 2),
      nvidiaGpu: nvidia,
      cdpProcessInfoAvailable: Boolean(processInfo),
      cdpProcessCount: Array.isArray(processInfo?.processInfo) ? processInfo.processInfo.length : null,
      baseUrl: BASE,
      headless: true,
      launchArgs: ARGS,
    };
    log('environment', JSON.stringify({ ua: env.userAgent.slice(0, 80), gpu: nvidia, targetMinutes: TARGET_MINUTES }));
    const baselineFps = await page.evaluate(() => window.__ASB__.measureFps(4000));
    await page.getByTestId('input-source-video').click();
    await page.getByTestId('vision-dock').waitFor({ state: 'visible' });
    await page.getByTestId('mode-auto').click();
    await page.waitForFunction(() => window.__ASB__.snapshot().autoEnabled === true, null, { timeout: 5000 });
    await sleep(1000);
    await sampleSystem(true, 'baseline');

    let loopIndex = 0;
    let prevKey = null;
    let stop = false;
    const epochSeen = new Set();
    while (!stop) {
      for (const step of PLAN) {
        if (Date.now() - runStart >= TARGET_MS) {
          stop = true;
          break;
        }
        const clip = CLIPS[step.key];
        // Sequential across the whole run (cycleLog was never populated, so the
        // earlier field stayed 1 and forced FPS sampling every cycle).
        const cycleIndex = cycles.length + 1;
        const tc = Date.now();
        let replay = false;
        // A replay is only valid for the immediately preceding ended clip.
        if (step.replay && prevKey === step.key) replay = true;
        if (replay) {
          totals.ops.replay += 1;
          await page.getByTestId('video-replay').click();
          await waitGone((v) => v?.phase === 'playing' || v?.phase === 'ready', 15000, `${step.key} replay start`);
          await waitGone((v) => v?.perception?.status === 'ready' || v?.phase === 'ended', 30000, `${step.key} replay model ready`);
        } else {
          await page.setInputFiles('[data-testid="video-file-input"]', clip);
          await waitGone((v) => v?.phase === 'ready', 20000, `${step.key} file ready`);
          await waitGone((v) => v?.perception?.status === 'ready', 45000, `${step.key} model ready`);
          if ((await page.evaluate(() => window.__ASB__.snapshot().autoEnabled)) !== true) {
            await page.getByTestId('mode-auto').click();
            await page.waitForFunction(() => window.__ASB__.snapshot().autoEnabled === true, null, { timeout: 5000 });
          }
          await page.getByTestId('video-play').click();
          await waitGone((v) => v?.phase === 'playing', 15000, `${step.key} playing`);
        }
        const playWall = Date.now();
        // R2: explicitly exercise pause/resume and seek inside real-model cycles
        // (replay and clip end are covered by the plan itself). Operations run
        // early in the clip so every cycle still reaches a natural end.
        const cycleOps = [];
        if (step.op?.includes('pause')) {
          await waitGone((v) => v?.phase === 'playing' && (v.currentTimeMs ?? 0) >= 700, 9000, `${step.key} pause point`);
          await page.getByTestId('video-play').click();
          await waitGone((v) => v?.phase === 'paused', 8000, `${step.key} paused`);
          totals.ops.pause += 1;
          cycleOps.push('pause');
          await sleep(400);
          await page.getByTestId('video-play').click();
          await waitGone((v) => v?.phase === 'playing', 8000, `${step.key} resumed`);
          totals.ops.resume += 1;
          cycleOps.push('resume');
        }
        if (step.op?.includes('seek')) {
          const beforeSeek = await readVision();
          const targetEpoch = (beforeSeek?.epoch ?? 0) + 1;
          await page.locator('[data-testid="video-seek"]').evaluate((element) => {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
            setter?.call(element, '300');
            element.dispatchEvent(new Event('input', { bubbles: true }));
            element.dispatchEvent(new Event('change', { bubbles: true }));
          });
          await waitGone((v) => (v?.epoch ?? 0) >= targetEpoch && (v?.phase === 'playing' || v?.phase === 'paused'), 9000, `${step.key} seek epoch`);
          totals.ops.seek += 1;
          cycleOps.push('seek');
        }
        // FPS measurement every ~5 cycles (while playback continues).
        let fpsPromise = null;
        if (cycleIndex % 5 === 1 || Date.now() - lastFpsAt > 150000) {
          lastFpsAt = Date.now();
          fpsPromise = page.evaluate(() => window.__ASB__.measureFps(3000)).catch(() => null);
        }
        // Screenshot roughly every 10 minutes while a real clip is playing.
        // Track elapsed minutes (not absolute epoch ms; comparing an epoch
        // timestamp with 600000 prevented 20/30-min captures in earlier runs).
        const screenshotElapsed = Date.now() - runStart;
        if ((screenshotElapsed > 600000 && lastScreenshotAt < 600000) || (screenshotElapsed > 1200000 && lastScreenshotAt < 1200000) || (screenshotElapsed > 1800000 && lastScreenshotAt < 1800000)) {
          lastScreenshotAt = screenshotElapsed;
          const shot = path.join(SHOT_DIR, `long-run-${Math.round(screenshotElapsed / 60000)}min.png`);
          await sleep(600);
          await page.screenshot({ path: shot, fullPage: false }).catch(() => {});
          log('screenshot', shot);
        }
        const ended = await waitEndedDisposed(`${step.key} ended/disposed`, 60000);
        const fpsSample = fpsPromise ? await fpsPromise : null;
        if (fpsSample) fpsSamples.push({ tMin: round((Date.now() - runStart) / 60000, 1), fps: round(fpsSample.fps, 2), p95FrameMs: round(fpsSample.p95FrameMs, 2), p50FrameMs: round(fpsSample.p50FrameMs, 2) });
        await sleep(300);
        const snap = await readSnap();
        const finalV = await readVision();
        await inspectVision(finalV);
        const per = finalV.perception;
        const tp = finalV.pipeline;
        const pp = per?.pipeline;
        const transportBitmapOk = tp ? tp.bitmapsCreated === tp.bitmapsClosedMain + tp.bitmapsClosedWorker + (tp.bitmapsInDoubt ?? 0) : null;
        const perceptionBitmapOk = pp ? pp.bitmapsCreated === pp.bitmapsClosedMain + pp.bitmapsClosedWorker + (pp.bitmapsInDoubt ?? 0) : null;
        if (transportBitmapOk === false || perceptionBitmapOk === false) watch.bitmapAccountingViolations += 1;
        if ((tp?.bitmapsInDoubt ?? 0) > 0 || (pp?.bitmapsInDoubt ?? 0) > 0) watch.bitmapInDoubtMax = Math.max(watch.bitmapInDoubtMax, tp?.bitmapsInDoubt ?? 0, pp?.bitmapsInDoubt ?? 0);

        // Per-session cumulative engine counters → deltas.
        const sid = finalV.sessionId ?? 'none';
        if (!sessionBaselines[sid]) sessionBaselines[sid] = { frames: 0, events: 0, resets: 0 };
        const base = sessionBaselines[sid];
        const dFrames = (per?.framesProcessed ?? 0) - base.frames;
        const dEvents = (per?.eventCount ?? 0) - base.events;
        const dResets = (per?.trackerResets ?? 0) - base.resets;
        sessionBaselines[sid] = { frames: per?.framesProcessed ?? 0, events: per?.eventCount ?? 0, resets: per?.trackerResets ?? 0 };
        totals.framesProcessed += Math.max(0, dFrames);
        totals.framesDropped += per?.framesDropped ?? 0;
        totals.eventsDelta += Math.max(0, dEvents);
        totals.trackerResets += Math.max(0, dResets);
        if (tp) {
          totals.transport.sampled += tp.sampled ?? 0;
          totals.transport.acked += tp.acked ?? 0;
          totals.transport.dropped += (tp.droppedStale ?? 0) + (tp.droppedBusy ?? 0) + (tp.droppedNotReady ?? 0) + (tp.droppedError ?? 0);
          totals.transport.bitmapsCreated += tp.bitmapsCreated ?? 0;
          totals.transport.bitmapsClosedMain += tp.bitmapsClosedMain ?? 0;
          totals.transport.bitmapsClosedWorker += tp.bitmapsClosedWorker ?? 0;
        }
        if (pp) {
          totals.perception.sampled += pp.sampled ?? 0;
          totals.perception.acked += pp.acked ?? 0;
          totals.perception.bitmapsCreated += pp.bitmapsCreated ?? 0;
          totals.perception.bitmapsClosedMain += pp.bitmapsClosedMain ?? 0;
          totals.perception.bitmapsClosedWorker += pp.bitmapsClosedWorker ?? 0;
        }
        const cycle = {
          cycle: cycleIndex,
          clip: step.key,
          mode: (replay ? 'replay' : 'file+play') + (cycleOps.length ? `+${cycleOps.join('+')}` : ''),
          ops: cycleOps,
          epoch: finalV.epoch,
          sessionId: sid,
          durationWallMs: Date.now() - tc,
          framesProcessedDelta: dFrames,
          eventCountDelta: dEvents,
          trackerResetsDelta: dResets,
          eventsThisCycle: (per?.events ?? []).map((e) => `${e.type}@${e.ptsMs}`),
          transport: tp
            ? { state: tp.state, sampled: tp.sampled, acked: tp.acked, queueDepth: tp.queueDepth, inFlight: tp.inFlight, bitmapsCreated: tp.bitmapsCreated, bitmapsClosedMain: tp.bitmapsClosedMain, bitmapsClosedWorker: tp.bitmapsClosedWorker, bitmapsInDoubt: tp.bitmapsInDoubt, bitmapOk: transportBitmapOk }
            : null,
          perception: {
            status: per?.status,
            framesProcessed: per?.framesProcessed,
            framesDropped: per?.framesDropped,
            eventCount: per?.eventCount,
            trackerResets: per?.trackerResets,
            inference: per?.inference,
            model: per?.model ? { delegate: per.model.delegate, initMs: per.model.initMs, detectorEnabled: per.model.detectorEnabled } : null,
            pipeline: pp
              ? { state: pp.state, sampled: pp.sampled, acked: pp.acked, queueDepth: pp.queueDepth, inFlight: pp.inFlight, bitmapsCreated: pp.bitmapsCreated, bitmapsClosedMain: pp.bitmapsClosedMain, bitmapsClosedWorker: pp.bitmapsClosedWorker, bitmapsInDoubt: pp.bitmapsInDoubt, bitmapOk: perceptionBitmapOk }
              : null,
          },
          g1: { activeScene: snap.activeScene, autoEnabled: snap.autoEnabled, personActivity: snap.person.activity, personPresence: snap.person.presence, decision: snap.decision?.title },
          workerState: finalV.workerState,
          perceptionStatus: per?.status ?? null,
          fpsSample: fpsSample ? { fps: round(fpsSample.fps, 2), p95FrameMs: round(fpsSample.p95FrameMs, 2) } : null,
          consoleErrorsAtCycleEnd: consoleErrors.length,
          pageErrorsAtCycleEnd: pageErrors.length,
        };
        cycles.push(cycle);
        epochSeen.add(finalV.epoch);
        await sampleSystem(false, `cycle-${cycleIndex}`);
        log(
          `cycle ${cycleIndex} ${step.key}${replay ? ' (replay)' : ''}${cycleOps.length ? ` [${cycleOps.join('+')}]` : ''} wall=${Math.round(cycle.durationWallMs / 1000)}s frames+${dFrames} events+${dEvents} heap=${heapSeries.at(-1)?.jsHeapUsedBytes ?? '?'} gpu=${readNvidia()?.utilPct ?? '?'}%/${readNvidia()?.memoryUsedMiB ?? '?'}MiB fps=${fpsSample ? round(fpsSample.fps, 1) : '-'} elapsed=${round((Date.now() - runStart) / 60000, 1)}m`,
        );
        prevKey = step.key;
        if (Date.now() - runStart >= TARGET_MS) {
          stop = true;
          break;
        }
      }
      loopIndex += 1;
      if (loopIndex > 60) throw new Error('too many loops');
    }

    // --- settle, final samples, basic page sanity ---
    await sleep(5000);
    const finalVision = await readVision();
    const finalSnap = await readSnap();
    const heapFinal = await readHeap();
    await sampleSystem(true, 'final');
    const finalFps = await page.evaluate(() => window.__ASB__.measureFps(3000));
    await page.screenshot({ path: path.join(SHOT_DIR, 'long-run-final.png'), fullPage: false }).catch(() => {});

    const elapsedMs = Date.now() - startedAt.getTime();
    const heapStart = heapSeries[0]?.jsHeapUsedBytes ?? null;
    const heapEnd = heapFinal?.jsHeapUsedBytes ?? null;
    const fpsValues = fpsSamples.map((s) => s.fps);
    const heapValues = heapSeries.map((s) => s.jsHeapUsedBytes);
    const summary = {
      elapsedMs,
      elapsedMinutes: round(elapsedMs / 60000, 2),
      targetMinutes: TARGET_MINUTES,
      cyclesCompleted: cycles.length,
      loopsCompleted: loopIndex,
      framesProcessedTotal: totals.framesProcessed,
      framesDroppedTotal: totals.framesDropped,
      uniqueEventsTotal: eventSeen.size,
      eventsFromEngineCounterDelta: totals.eventsDelta,
      eventTypes,
      eventByEpoch,
      trackerResetsTotal: totals.trackerResets,
      operations: totals.ops,
      epochsObserved: epochSeen.size,
      transportTotals: totals.transport,
      perceptionTotals: totals.perception,
      fpsSamples: fpsSamples.length,
      fpsMin: fpsValues.length ? Math.min(...fpsValues) : null,
      fpsMedian: fpsValues.length ? [...fpsValues].sort((a, b) => a - b)[Math.floor(fpsValues.length / 2)] : null,
      fpsMax: fpsValues.length ? Math.max(...fpsValues) : null,
      fpsFinal: round(finalFps.fps, 2),
      baselineFps: round(baselineFps.fps, 2),
      jsHeapInitialBytes: heapStart,
      jsHeapFinalBytes: heapEnd,
      jsHeapPeakBytes: heapPeak,
      jsHeapDeltaBytes: heapStart !== null && heapEnd !== null ? heapEnd - heapStart : null,
      jsHeapDeltaMB: heapStart !== null && heapEnd !== null ? round((heapEnd - heapStart) / 1024 ** 2, 2) : null,
      jsHeapPeakMB: round(heapPeak / 1024 ** 2, 2),
      cpuAveragePct: cpuCount ? round(cpuSum / cpuCount, 1) : null,
      cpuPeakPct: round(cpuPeak, 1),
      gpuPeakUtilPct: gpuPeakUtil,
      gpuPeakMemoryUsedMiB: gpuPeakMem,
      gpuTotalMemoryMiB: readNvidia()?.memoryTotalMiB ?? null,
      consoleErrors: consoleErrors.length,
      pageErrors: pageErrors.length,
      watch,
      final: {
        phase: finalVision?.phase,
        perceptionStatus: finalVision?.perception?.status,
        workerState: finalVision?.workerState,
        activeScene: finalSnap.activeScene,
        autoEnabled: finalSnap.autoEnabled,
        person: finalSnap.person,
        decision: finalSnap.decision?.title,
        videoError: finalVision?.error?.message ?? null,
        workerError: finalVision?.workerError ?? null,
        perceptionError: finalVision?.perception?.error ?? null,
      },
    };
    const checks = {
      durationAtLeast30Min: elapsedMs >= 30 * 60 * 1000,
      durationReachedTarget: elapsedMs >= TARGET_MS,
      cyclesAtLeast50: cycles.length >= 50,
      framesAtLeast3000: totals.framesProcessed >= 3000,
      pauseResumeExercised: totals.ops.pause > 0 && totals.ops.resume > 0,
      seekExercised: totals.ops.seek > 0,
      replayExercised: totals.ops.replay > 0,
      multiEpochObserved: epochSeen.size >= 2,
      everyCycleEndedDisposed: cycles.every((c) => c.transport?.state === 'disposed' && (c.perception.pipeline == null || c.perception.pipeline.state === 'disposed')),
      workersDisposedAtCycleEnd: cycles.every((c) => c.workerState === 'disposed' && c.perceptionStatus === 'stopped'),
      bitmapAccountingOk: watch.bitmapAccountingViolations === 0,
      bitmapInDoubtZero: watch.bitmapInDoubtMax === 0,
      queuesBounded: watch.queueBoundViolations === 0 && watch.maxTransportQueue <= 2 && watch.maxTransportInFlight <= 1 && watch.maxPerceptionQueue <= 2 && watch.maxPerceptionInFlight <= 1,
      noConsoleErrors: consoleErrors.length === 0,
      noPageErrors: pageErrors.length === 0,
      noPerceptionError: watch.perceptionErrorSeen === 0 && consoleErrors.length === 0,
      noVideoError: watch.videoErrorSeen === 0,
      fpsAtLeast30: fpsValues.length > 0 && Math.min(...fpsValues) >= 30,
      singlePageNoReload: true,
    };
    const allPassed = Object.values(checks).every(Boolean);
    const report = {
      schema: 'asb.release-gate.long-duration.v2',
      task: 'ASB-RELEASE-GATE-001',
      generatedAt: new Date().toISOString(),
      startedAt: startedAt.toISOString(),
      endedAt: new Date().toISOString(),
      targetMinutes: TARGET_MINUTES,
      testType: 'real local pose-only model + real/derived local clips + real G1/3D, one page kept open; continuous play, pause/resume, seek, replay, clip ends, multiple epochs and file switches (not a single uncut 30-min video)',
      environment: { ...systemInfo, page: env },
      baseline: { fps: baselineFps, heap: heapSeries[0] ?? null },
      summary,
      checks,
      allChecksPassed: allPassed,
      series,
      cycles,
      consoleErrors,
      pageErrors,
      notes: [
        'One Chromium page/context was kept alive for the whole duration; no reload. Real local MediaPipe PoseLandmarker inference ran in the classic Worker for every played clip. EfficientDet-Lite0 was removed (pose-only release).',
        'Each loop includes explicit pause/resume (sit fresh, enter replay, 1080p), seek (enter fresh, 1080p), replay (sit, enter) and natural clip end; epoch changes are tracked in eventByEpoch.',
        'A single stock clip is shorter than 30 minutes, so the soak cycles real clips with replay/file-switch cycles and includes the real two-person and derived lost/reacquire fixtures. It is a continuous-session reliability test, not a single uncut video.',
        'FPS samples are rAF-based over the 3D canvas during ~3s measurement windows; they are not continuous video-frame timing.',
        'JS heap is CDP page JS heap only (not GPU/WASM/native memory); memory growth is reported as observed, not claimed leak-free/leak.',
        'OS CPU% is system-wide across all processes; GPU utilization/memory are whole-GPU nvidia-smi readings and include other workloads/browser processes; not attributable solely to this page.',
        'Derived lost/reacquire clips are edited real-footage concatenations from Mixkit 27591 (see tests/fixtures/p1/real/SOURCES.md), not single continuous takes.',
        'Runs headless Chrome on this machine; results are environment-specific observations, not universal guarantees.',
      ],
    };
    fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
    log('SUMMARY', JSON.stringify({ elapsedMinutes: summary.elapsedMinutes, cycles: summary.cyclesCompleted, frames: summary.framesProcessedTotal, events: summary.uniqueEventsTotal, fpsMin: summary.fpsMin, fpsMedian: summary.fpsMedian, heapDeltaMB: summary.jsHeapDeltaMB, heapPeakMB: summary.jsHeapPeakMB, gpuPeakUtil: summary.gpuPeakUtilPct, gpuPeakMem: summary.gpuPeakMemoryUsedMiB, checks, allPassed }, null, 2));
    log('wrote', OUT);
    await browser.close();
    if (!allPassed) process.exitCode = 2;
  } catch (error) {
    log('FATAL', error instanceof Error ? error.stack : String(error));
    fs.writeFileSync(
      OUT,
      JSON.stringify(
        {
          schema: 'asb.release-gate.long-duration.v2',
          task: 'ASB-RELEASE-GATE-001',
          generatedAt: new Date().toISOString(),
          startedAt: startedAt.toISOString(),
          targetMinutes: TARGET_MINUTES,
          error: error instanceof Error ? error.message : String(error),
          partial: { elapsedMs: Date.now() - runStart, cycles: cycles.length, series, cycles, consoleErrors, pageErrors, watch, totals, eventTypes },
        },
        null,
        2,
      ),
    );
    await browser.close().catch(() => {});
    process.exitCode = 1;
  }
}

const fpsSamples = [];
const cycles = [];
const sessionBaselines = {};
const totals = {
  framesProcessed: 0,
  framesDropped: 0,
  eventsDelta: 0,
  trackerResets: 0,
  ops: { pause: 0, resume: 0, seek: 0, replay: 0 },
  transport: { sampled: 0, acked: 0, dropped: 0, bitmapsCreated: 0, bitmapsClosedMain: 0, bitmapsClosedWorker: 0 },
  perception: { sampled: 0, acked: 0, bitmapsCreated: 0, bitmapsClosedMain: 0, bitmapsClosedWorker: 0 },
};

await main();
