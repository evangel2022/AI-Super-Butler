#!/usr/bin/env node
/**
 * Diagnostic helper: play one local video through the real local-model pipeline
 * and print a compact timeline (real detections/poses/events/G1 state).
 *
 *   node scripts/probe-video-perception.mjs <clip.mp4> [--auto] [--explicit] [--seconds=22]
 *        [--query="p1Delegate=CPU"] [--out=path.json]
 *
 * Requires preview at http://127.0.0.1:4173. Not a test assertion harness;
 * real acceptance is covered by Playwright suites and long-duration script.
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const clipArg = args.find((a) => !a.startsWith('--'));
if (!clipArg) {
  console.error('usage: node scripts/probe-video-perception.mjs <clip.mp4> [--auto] [--explicit] [--seconds=22]');
  process.exit(2);
}
const flag = (name) => args.includes(`--${name}`);
const value = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const seconds = Number(value('seconds', '22'));
const query = value('query', '');
const clip = path.resolve(clipArg);
const BASE = process.env.P1_BASE_URL || 'http://127.0.0.1:4173';
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage'],
});
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
const page = await context.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(`PAGEERR ${e.message}`));
await page.goto(`${BASE}/${query}`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(
  () =>
    document.querySelector('.app')?.getAttribute('data-scene-ready') === 'true' &&
    document.querySelector('.app')?.getAttribute('data-person-ready') === 'true',
  null,
  { timeout: 90000 },
);
await page.waitForFunction(() => !document.querySelector('[data-testid="loading-overlay"]'), null, { timeout: 20000 });
await page.waitForTimeout(900);
await page.getByTestId('input-source-video').click();
await page.getByTestId('vision-dock').waitFor({ state: 'visible' });
if (flag('auto')) {
  await page.getByTestId('mode-auto').click();
  await page.waitForFunction(() => window.__ASB__.snapshot().autoEnabled === true, null, { timeout: 5000 });
}
await page.setInputFiles('[data-testid="video-file-input"]', clip);
await page.waitForFunction(() => document.querySelector('[data-testid="vision-dock"]')?.getAttribute('data-phase') === 'ready', null, { timeout: 15000 });
if (flag('explicit')) {
  await page.getByTestId('perception-enable').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('perception-enable').click();
}
await page.waitForFunction(() => ['ready', 'error'].includes(window.__ASB__.getVisionState()?.perception?.status), null, { timeout: 45000 });
const initial = await page.evaluate(() => window.__ASB__.getVisionState());
console.log('clip', path.basename(clip), 'meta', initial?.width, 'x', initial?.height, 'duration', initial?.durationMs, 'perception', initial?.perception?.status);
const wallStart = Date.now();
await page.getByTestId('video-play').click();
const seen = new Set();
let lastLog = 0;
const timeline = [];
while (Date.now() - wallStart < seconds * 1000) {
  await page.waitForTimeout(250);
  const v = await page.evaluate(() => window.__ASB__.getVisionState());
  if (!v) continue;
  const per = v.perception;
  if (!per) continue;
  if (per.events) {
    for (const ev of [...per.events].reverse()) {
      if (!seen.has(ev.id)) {
        seen.add(ev.id);
        timeline.push({ wallMs: Date.now() - wallStart, type: ev.type, ptsMs: ev.ptsMs, epoch: ev.epoch, trackId: ev.trackId, confidence: ev.confidence, decision: ev.decision?.title, dispatched: ev.dispatched });
        console.log(`EVENT +${((Date.now() - wallStart) / 1000).toFixed(1)}s ${ev.type} pts=${ev.ptsMs} track=${ev.trackId} conf=${ev.confidence} → ${ev.decision?.title ?? ev.error}`);
      }
    }
  }
  if (Date.now() - lastLog >= 1000) {
    lastLog = Date.now();
    const c = per.current;
    const f = per.lastFeatures;
    const t = ((Date.now() - wallStart) / 1000).toFixed(1);
    console.log(
      `${t}s phase=${v.phase} per=${per.status} det=${per.rawDetections?.length ?? 0} (${(per.rawDetections ?? []).map((d) => d.score.toFixed(2)).join('/')}) poses=${per.rawPoseLandmarks?.length ?? 0}` +
        (c && c.track ? ` pres=${c.presence} act=${c.activity} conf=${c.activityConfidence} zone=${c.zone} exit=${c.exitCandidate} track=${c.track.trackId} spd=${c.track.motionSpeed.toFixed(2)} hspd=${c.track.heightSpeed.toFixed(2)}` : ' no-track') +
        (f ? ` knee=${f.kneeAngle?.toFixed(0)} hip=${f.hipAngle?.toFixed(0)} thr=${f.thighRatio?.toFixed(2)}` : ''),
    );
  }
  if (v.phase === 'ended') break;
}
const final = await page.evaluate(() => window.__ASB__.getVisionState());
const snap = await page.evaluate(() => window.__ASB__.snapshot());
await page.waitForTimeout(4000);
const runtime = await page.evaluate(() => window.__ASB__.getPersonRuntime());
const out = {
  clip: path.basename(clip),
  auto: flag('auto'),
  explicit: flag('explicit'),
  query,
  timeline,
  final: {
    phase: final?.phase,
    perceptionStatus: final?.perception?.status,
    framesProcessed: final?.perception?.framesProcessed,
    framesDropped: final?.perception?.framesDropped,
    eventCount: final?.perception?.eventCount,
    rawDetectionsAtEnd: final?.perception?.rawDetections?.length,
    trackerResets: final?.perception?.trackerResets,
    inference: final?.perception?.inference,
    events: final?.perception?.events,
    sampler: final?.sampler,
    pipeline: final?.pipeline,
  },
  g1: {
    autoEnabled: snap.autoEnabled,
    activeScene: snap.activeScene,
    person: snap.person,
    decision: snap.decision?.title,
    devices: snap.devices,
  },
  runtime3D: runtime,
  consoleErrors: errors,
};
const outPath = value('out', '');
if (outPath) fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
console.log('timeline:', timeline.map((e) => `${e.type}@${e.ptsMs}`).join(', ') || '(none)');
console.log('final:', JSON.stringify({ phase: out.final.phase, status: out.final.perceptionStatus, frames: out.final.framesProcessed, events: out.final.eventCount, scene: out.g1.activeScene, person: out.g1.person?.activity, runtime }));
console.log('consoleErrors:', errors);
await browser.close();
