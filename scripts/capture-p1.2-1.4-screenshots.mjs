#!/usr/bin/env node
/**
 * Captures real P1.2–P1.4 evidence screenshots (real local models, real stock
 * clips, real G1/3D state). Requires preview server at http://127.0.0.1:4173.
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.P1_BASE_URL || 'http://127.0.0.1:4173';
const OUT = path.resolve('docs/p1/screenshots/p1.2-1.4');
const CLIPS = {
  sit: path.resolve('tests/fixtures/p1/real/person-sit-stand-720p.mp4'),
  enter: path.resolve('tests/fixtures/p1/real/person-enter-leave-720p.mp4'),
  walk1080: path.resolve('tests/fixtures/p1/real/person-walk-1080p.mp4'),
  synthetic: path.resolve('tests/fixtures/p1/video-a.mp4'),
};
const ARGS = ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage'];
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ARGS });
const log = [];
const errorsAll = [];

function watch(page, label) {
  page.on('console', (m) => {
    if (m.type() === 'error') errorsAll.push(`${label}: ${m.text()}`);
  });
  page.on('pageerror', (e) => errorsAll.push(`${label}: PAGEERR ${e.message}`));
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
  await sleep(1000);
}

async function vision(page) {
  return page.evaluate(() => window.__ASB__.getVisionState());
}

async function snap(page) {
  return page.evaluate(() => window.__ASB__.snapshot());
}

async function enterVideo(page) {
  await page.getByTestId('input-source-video').click();
  await page.getByTestId('vision-dock').waitFor({ state: 'visible' });
}

async function autoOn(page) {
  await page.getByTestId('mode-auto').click();
  await page.waitForFunction(() => window.__ASB__.snapshot().autoEnabled === true, null, { timeout: 5000 });
}

async function choose(page, clip, waitPerception = true, explicitPerception = false) {
  await page.setInputFiles('[data-testid="video-file-input"]', clip);
  await page.waitForFunction(() => document.querySelector('[data-testid="vision-dock"]')?.getAttribute('data-phase') === 'ready', null, { timeout: 15000 });
  if (explicitPerception) {
    await page.getByTestId('perception-enable').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('perception-enable').click();
  }
  if (waitPerception) {
    await page.waitForFunction(() => ['ready', 'error'].includes(window.__ASB__.getVisionState()?.perception?.status), null, { timeout: 45000 });
  }
}

async function shot(page, name, note) {
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
  const s = await snap(page);
  const v = await vision(page);
  const entry = {
    file: name,
    note,
    capturedAt: new Date().toISOString(),
    phase: v?.phase,
    perceptionStatus: v?.perception?.status,
    currentActivity: v?.perception?.current?.activity,
    events: (v?.perception?.events ?? []).map((e) => ({ type: e.type, ptsMs: e.ptsMs, title: e.decision?.title, source: e.decision?.source })),
    activeScene: s.activeScene,
    decision: s.decision?.title,
    decisionSource: s.decision?.source,
    manualOverrides: s.manualOverrides,
    lightMain: s.devices.light_main,
  };
  log.push(entry);
  console.log('shot', name, '|', note, '|', entry.currentActivity, entry.activeScene, entry.decision);
}

// --- 1) 12866: real sitting → standing/walking → sitting, AUTO on ---
{
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  watch(page, 'sit');
  await gotoReady(page);
  await enterVideo(page);
  await autoOn(page);
  await choose(page, CLIPS.sit);
  await page.getByTestId('video-play').click();
  await page.waitForFunction(
    () => {
      const s = window.__ASB__.getVisionState();
      return s?.perception?.events?.some((e) => e.type === 'person.sitting') && s?.perception?.current?.activity === 'sitting';
    },
    null,
    { timeout: 15000 },
  );
  await sleep(250);
  await shot(page, '01-real-sit-overlay-relax.png', 'Real 720p clip (pre-release detector build, historical) · MediaPipe pose skeleton + person box + ROIs · person.sitting → G1 relax');
  await page.waitForFunction(
    () => window.__ASB__.getVisionState()?.perception?.events?.some((e) => e.type === 'person.walking'),
    null,
    { timeout: 20000 },
  );
  await sleep(450);
  await shot(page, '02-real-walking-overlay-home.png', 'Real walking event after stand_up · G1 home (main light restored, TV off), 3D relocates');
  await page.waitForFunction(() => document.querySelector('[data-testid="vision-dock"]')?.getAttribute('data-phase') === 'ended', null, { timeout: 20000 });
  await page.waitForFunction(
    () => {
      const r = window.__ASB__.getPersonRuntime();
      return r.visible && r.phase === 'sitting';
    },
    null,
    { timeout: 20000 },
  );
  await sleep(600);
  await shot(page, '03-real-final-sitting-relax-3d.png', 'Final real sitting event → relax again; 3D avatar seated at sofa; event timeline + provenance visible');
  await context.close();
}

// --- 2) 27591: entered → walking → left → away ---
{
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  watch(page, 'enter');
  await gotoReady(page);
  await enterVideo(page);
  await autoOn(page);
  await choose(page, CLIPS.enter);
  await page.getByTestId('video-play').click();
  await page.waitForFunction(
    () => window.__ASB__.getVisionState()?.perception?.events?.some((e) => e.type === 'person.walking') &&
      window.__ASB__.getVisionState()?.perception?.current?.activity === 'walking',
    null,
    { timeout: 25000 },
  );
  await sleep(500);
  await shot(page, '04-real-entered-walking-home.png', 'Real doorway clip · detected person walking in living/entry; entered→walking, G1 home, skeleton + person box visible');
  await page.waitForFunction(
    () => window.__ASB__.getVisionState()?.perception?.events?.some((e) => e.type === 'person.left'),
    null,
    { timeout: 30000 },
  );
  await page.waitForFunction(() => window.__ASB__.getPersonRuntime().visible === false, null, { timeout: 18000 });
  await sleep(800);
  await shot(page, '05-real-left-away-3d-hidden.png', 'Real exit-edge left event → G1 away (lights/TV/AC off, curtains closed); 3D avatar hidden at DOOR_OUT');
  await context.close();
}

// --- 3) 1080p ---
{
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  watch(page, '1080p');
  await gotoReady(page);
  await enterVideo(page);
  await choose(page, CLIPS.walk1080, true, true);
  await page.getByTestId('video-play').click();
  await page.waitForFunction(
    () => (window.__ASB__.getVisionState()?.perception?.framesProcessed ?? 0) >= 8 && window.__ASB__.getVisionState()?.perception?.current?.track,
    null,
    { timeout: 20000 },
  );
  await sleep(350);
  await shot(page, '06-real-1080p-inference.png', 'Real 1920×1080 clip (pre-release detector build, historical) · local GPU inference, overlay + inference metrics; AUTO off, G1 untouched');
  await context.close();
}

// --- 4) Model init failure isolation ---
{
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  watch(page, 'model-error');
  await gotoReady(page, '?p1ModelFail=init');
  await enterVideo(page);
  await choose(page, CLIPS.synthetic, false, true);
  await page.waitForFunction(() => window.__ASB__.getVisionState()?.perception?.status === 'error', null, { timeout: 15000 });
  await page.getByTestId('video-play').click();
  await page.waitForFunction(() => (window.__ASB__.getVisionState()?.sampler?.samples ?? 0) >= 3, null, { timeout: 8000 });
  await sleep(350);
  await shot(page, '07-model-init-failure-isolated.png', 'Injected model init failure: perception error banner + retry, while P1.1 transport/video sampling continues and G1 is untouched');
  await context.close();
}

// --- 5) Manual priority then hand-back ---
{
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  watch(page, 'manual');
  await gotoReady(page);
  await enterVideo(page);
  await autoOn(page);
  await choose(page, CLIPS.sit);
  await page.evaluate(() =>
    window.__ASB__.dispatch({ id: 'screenshot-real-manual-lock', type: 'light.set', deviceId: 'light_main', brightness: 42, source: 'user' }),
  );
  await page.getByTestId('video-play').click();
  await page.waitForFunction(
    () => window.__ASB__.getVisionState()?.perception?.events?.some((e) => e.type === 'person.sitting'),
    null,
    { timeout: 15000 },
  );
  await sleep(300);
  await shot(page, '08-real-manual-priority-preserved.png', 'Real sitting event → relax, but user manual light lock (42%) is preserved; preserved chips/source AUTO · local video rules visible');
  await page.getByTestId('hand-back-auto').click();
  await sleep(600);
  await shot(page, '09-manual-handback-relax-applied.png', 'Hand back to AUTO in video mode → relax preset re-applied (light 26%), provenance retained');
  await context.close();
}

await browser.close();
fs.writeFileSync(path.join(OUT, 'capture-log.json'), JSON.stringify({ schema: 'asb.p1.2-1.4.screenshots.v1', capturedAt: new Date().toISOString(), screenshots: log, consoleErrors: errorsAll }, null, 2));
console.log('consoleErrors:', errorsAll.length ? errorsAll : 'none');
if (errorsAll.length) process.exitCode = 2;
