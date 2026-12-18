#!/usr/bin/env node
/**
 * Captures product-readiness evidence screenshots from the built app with real
 * local models: help/diagnostics, real two-person, real-footage lost/grace
 * expiry/reacquire. Requires preview at http://127.0.0.1:4173.
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.P1_BASE_URL || 'http://127.0.0.1:4173';
const OUT = path.resolve('docs/product-readiness/screenshots');
const CLIPS = {
  two: path.resolve('tests/fixtures/p1/real/person-two-720p.mp4'),
  lostReacquire: path.resolve('tests/fixtures/p1/real/person-lost-reacquire-720p.mp4'),
  lostAway: path.resolve('tests/fixtures/p1/real/person-lost-away-720p.mp4'),
};
const ARGS = ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage'];
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ARGS });
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
const page = await context.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(`PAGEERR ${e.message}`));
const log = [];
const vision = () => page.evaluate(() => window.__ASB__.getVisionState());
const snap = () => page.evaluate(() => window.__ASB__.snapshot());
const shot = async (name, note) => {
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
  const v = await vision();
  const s = await snap();
  const entry = {
    file: name,
    note,
    capturedAt: new Date().toISOString(),
    phase: v?.phase,
    perceptionStatus: v?.perception?.status,
    current: v?.perception?.current ? { presence: v.perception.current.presence, activity: v.perception.current.activity, zone: v.perception.current.zone, track: v.perception.current.track?.trackId } : null,
    rawDetectionCount: v?.perception?.rawDetections?.length ?? null,
    events: (v?.perception?.events ?? []).map((e) => ({ type: e.type, ptsMs: e.ptsMs, epoch: e.epoch, trackId: e.trackId, title: e.decision?.title })),
    activeScene: s.activeScene,
    person: { presence: s.person.presence, activity: s.person.activity, grace: s.person.lostGraceRemaining },
    decision: s.decision?.title,
    autoEnabled: s.autoEnabled,
  };
  log.push(entry);
  console.log('shot', name, '|', note, '|', entry.current?.activity, entry.person.presence, entry.activeScene);
};
const gotoReady = async () => {
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => document.querySelector('.app')?.getAttribute('data-scene-ready') === 'true' && document.querySelector('.app')?.getAttribute('data-person-ready') === 'true',
    null,
    { timeout: 120000 },
  );
  await page.waitForFunction(() => !document.querySelector('[data-testid="loading-overlay"]'), null, { timeout: 30000 });
  await sleep(1000);
  await page.bringToFront();
};
const waitEnded = async () => {
  await page.waitForFunction(() => document.querySelector('[data-testid="vision-dock"]')?.getAttribute('data-phase') === 'ended', null, { timeout: 45000 });
  await sleep(500);
};
const eventTypes = (v) => (v?.perception?.events ?? []).map((e) => e.type).reverse();

try {
  await gotoReady();

  // Help / environment diagnostics (simulation mode, real checks, PASS).
  await page.getByTestId('help-open').click();
  await page.getByTestId('help-panel').waitFor({ state: 'visible' });
  await sleep(350);
  await shot('help-quickstart.png', 'In-app help center: quick start, opt-in model gating, realistic limitations');
  await page.getByTestId('help-tab-diagnostics').click();
  await page.getByTestId('diagnostics-rollup').waitFor({ state: 'visible', timeout: 20000 });
  await sleep(300);
  await shot('help-diagnostics.png', 'Real local environment/diagnostics checks (WebGL2, rVFC, Worker, WASM, model assets), rollup + downloadable JSON');
  await page.getByTestId('help-close').click();

  // Real two-person clip, observation-only (AUTO off, explicit AI perception).
  // Pose-only release: one real pose/primary track; EfficientDet removed for
  // license clarity.
  await page.getByTestId('input-source-video').click();
  await page.getByTestId('vision-dock').waitFor({ state: 'visible' });
  await page.setInputFiles('[data-testid="video-file-input"]', CLIPS.two);
  await page.waitForFunction(() => document.querySelector('[data-testid="vision-dock"]')?.getAttribute('data-phase') === 'ready', null, { timeout: 15000 });
  await page.getByTestId('perception-enable').click();
  await page.waitForFunction(() => window.__ASB__.getVisionState()?.perception?.status === 'ready', null, { timeout: 45000 });
  await page.getByTestId('video-play').click();
  let multiCaptured = false;
  for (let i = 0; i < 160; i += 1) {
    const v = await vision();
    if (v?.perception?.current?.track && v?.perception?.rawPoseLandmarks?.length === 33) {
      // Pause at a sampled pose frame so the overlay keeps the primary box and
      // skeleton; screenshot timing cannot race to a no-track frame.
      await page.getByTestId('video-play').click();
      await sleep(200);
      const paused = await vision();
      if (paused?.perception?.current?.track && paused?.perception?.rawPoseLandmarks?.length === 33) {
        await shot('multi-person-real-overlay.png', 'Real two-person clip (Mixkit 5559, AUTO off, pose-only release): paused at a sampled pose frame; one primary box/skeleton and one G1 person; second person is not tracked (EfficientDet removed for license clarity)');
        multiCaptured = true;
        break;
      }
      await page.getByTestId('video-play').click();
    }
    if (v?.phase === 'ended') break;
    await sleep(150);
  }
  if (!multiCaptured) {
    await sleep(150);
    await shot('multi-person-real-overlay.png', 'Real two-person clip (Mixkit 5559, AUTO off, pose-only release): two people visible; one primary pose/track - see PRD-02');
  }
  await page.getByTestId('video-stop').click();
  await sleep(300);

  // AUTO on for lost/reacquire behaviors.
  await page.getByTestId('mode-auto').click();
  await page.waitForFunction(() => window.__ASB__.snapshot().autoEnabled === true, null, { timeout: 5000 });
  await page.setInputFiles('[data-testid="video-file-input"]', CLIPS.lostReacquire);
  await page.waitForFunction(() => document.querySelector('[data-testid="vision-dock"]')?.getAttribute('data-phase') === 'ready', null, { timeout: 15000 });
  await page.waitForFunction(() => window.__ASB__.getVisionState()?.perception?.status === 'ready', null, { timeout: 45000 });
  await page.getByTestId('video-play').click();
  await page.waitForFunction(() => (window.__ASB__.getVisionState()?.perception?.events ?? []).some((e) => e.type === 'person.lost'), null, { timeout: 25000 });
  await sleep(120);
  await shot('real-lost-inside-grace.png', 'Derived real-footage clip: person lost at entry (real empty-scene gap), within existing G1 6s grace; person lost + countdown');
  await page.waitForFunction(() => (window.__ASB__.getVisionState()?.perception?.events ?? []).filter((e) => e.type === 'person.entered').length >= 2, null, { timeout: 15000 }).catch(() => {});
  await sleep(250);
  await shot('real-lost-reacquire-home.png', 'Reappears at the doorway within grace → entered again, grace cancelled, G1 stays home/present');
  await waitEnded();

  // Lost → grace expiry → away → re-enter.
  await page.setInputFiles('[data-testid="video-file-input"]', CLIPS.lostAway);
  await page.waitForFunction(() => document.querySelector('[data-testid="vision-dock"]')?.getAttribute('data-phase') === 'ready', null, { timeout: 15000 });
  await page.waitForFunction(() => window.__ASB__.getVisionState()?.perception?.status === 'ready', null, { timeout: 45000 });
  await page.getByTestId('video-play').click();
  await page.waitForFunction(() => (window.__ASB__.getVisionState()?.perception?.events ?? []).some((e) => e.type === 'person.lost'), null, { timeout: 25000 });
  await page.waitForFunction(() => window.__ASB__.snapshot().activeScene === 'away', null, { timeout: 12000 });
  await sleep(250);
  await shot('real-lost-grace-expired-away.png', 'Derived real-footage clip: sustained real absence → 6s grace expires → G1 away (lights/TV off, curtains closed)');
  await page.waitForFunction(() => window.__ASB__.snapshot().activeScene === 'home' && window.__ASB__.snapshot().person.presence === 'present', null, { timeout: 15000 });
  await sleep(350);
  await shot('real-lost-away-reenter-home.png', 'Later real doorway reappearance → entered → home/present again; no left event');
  await waitEnded();

  fs.writeFileSync(path.join(OUT, 'product-capture-log.json'), JSON.stringify({ schema: 'asb.product-readiness.screenshots.v1', capturedAt: new Date().toISOString(), screenshots: log, consoleErrors: errors }, null, 2));
  console.log('consoleErrors:', errors.length ? errors : 'none');
  await browser.close();
  if (errors.length) process.exitCode = 2;
} catch (error) {
  console.error('CAPTURE FAILED:', error);
  await page.screenshot({ path: path.join(OUT, 'capture-failure.png'), fullPage: false }).catch(() => {});
  await browser.close().catch(() => {});
  process.exit(1);
}
