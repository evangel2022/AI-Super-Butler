/**
 * Captures real P1.1 screenshots at 1920x1080 from the built preview.
 * Run: node scripts/capture-p1.1-screenshots.mjs (preview must be running).
 * Uses original synthetic fixtures only; no model/detection is implied.
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const BASE_URL = process.env.P1_11_BASE_URL ?? 'http://127.0.0.1:4173';
const VIDEO_A = path.resolve('tests/fixtures/p1/video-a.mp4');
const OUT = path.resolve('docs/p1/screenshots');
const LAUNCH_ARGS = [
  '--enable-gpu',
  '--ignore-gpu-blocklist',
  '--use-angle=d3d11',
  '--disable-dev-shm-usage',
  '--autoplay-policy=no-user-gesture-required',
  '--hide-scrollbars',
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const vision = (page) => page.evaluate(() => window.__ASB__?.getVisionState() ?? null);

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
  await page.waitForTimeout(1300);
}

async function waitFor(page, getter, predicate, timeout = 15_000, interval = 100, label = 'condition') {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    last = await getter();
    if (predicate(last)) return last;
    await sleep(interval);
  }
  throw new Error(`Timed out waiting for ${label}; last=${JSON.stringify(last)?.slice(0, 400)}`);
}

async function enterVideoMode(page) {
  await page.locator('[data-testid="input-source-video"]').click();
  await page.locator('[data-testid="vision-dock"]').waitFor({ timeout: 5000 });
  await sleep(350);
}

async function chooseFile(page, filePath) {
  await page.setInputFiles('[data-testid="video-file-input"]', filePath);
  await waitFor(page, () => vision(page), (s) => s?.phase === 'ready', 15_000, 100, 'video ready');
  await sleep(250);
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

async function shot(page, name) {
  const target = path.join(OUT, name);
  await page.screenshot({ path: target, animations: 'disabled' });
  console.log(`screenshot: ${path.relative(process.cwd(), target)}`);
}

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: LAUNCH_ARGS });
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });

  // 01 default G1 simulation remains intact.
  {
    const page = await context.newPage();
    await gotoReady(page, '');
    await shot(page, '01-simulation-mode-default.png');
    await page.close();
  }

  // 02–06 sequential video states on one page.
  {
    const page = await context.newPage();
    await gotoReady(page, '');
    await enterVideoMode(page);
    await shot(page, '02-video-mode-empty.png');

    await chooseFile(page, VIDEO_A);
    await page.locator('[data-testid="video-play"]').click();
    await waitFor(page, () => vision(page), (s) => (s?.sampler?.samples ?? 0) >= 4, 12_000, 100, 'samples');
    await waitFor(page, () => vision(page), (s) => (s?.currentTimeMs ?? 0) >= 1200, 12_000, 100, 'time advance');
    await page.waitForTimeout(180);
    await shot(page, '03-video-playing-sampling.png');

    await page.locator('[data-testid="video-play"]').click();
    await waitFor(page, () => vision(page), (s) => s?.phase === 'paused', 5000, 80, 'paused');
    await page.waitForTimeout(500);
    await shot(page, '04-video-paused.png');

    await setRange(page, 4300);
    await sleep(150);
    await page.locator('[data-testid="video-play"]').click(); // resume from 4.3s so the clip ends
    await waitFor(page, () => vision(page), (s) => s?.phase === 'ended', 12_000, 100, 'ended');
    await waitFor(page, () => vision(page), (s) => s?.workerState === 'disposed' && s?.objectUrlActive === false, 6000, 100, 'ended cleanup');
    await page.waitForTimeout(250);
    await shot(page, '05-video-ended-resources-released.png');

    // Corrupt MP4 after ended → explicit error state, resources kept released.
    await page.setInputFiles('[data-testid="video-file-input"]', {
      name: 'broken.mp4',
      mimeType: 'video/mp4',
      buffer: Buffer.from('this is definitely not a valid mp4 container'),
    });
    await waitFor(page, () => vision(page), (s) => s?.phase === 'error', 15_000, 100, 'error');
    await page.waitForTimeout(400);
    await shot(page, '06-video-error-corrupt-mp4.png');
    await page.close();
  }

  // 07 video mode with AUTO enabled via the existing G1 dock (provenance only;
  // no person event is injected in this screenshot and no model exists in P1.1).
  {
    const page = await context.newPage();
    await gotoReady(page, '');
    await enterVideoMode(page);
    await chooseFile(page, VIDEO_A);
    await page.locator('[data-testid="video-play"]').click();
    await waitFor(page, () => vision(page), (s) => (s?.sampler?.samples ?? 0) >= 3, 12_000, 100, 'samples');
    await page.locator('[data-testid="mode-auto"]').click();
    await waitFor(
      page,
      () => page.locator('[data-testid="decision-source"]').innerText(),
      (text) => text.includes('AUTO · 本地视频规则'),
      5000,
      100,
      'video AUTO provenance chip',
    );
    await page.waitForTimeout(350);
    await shot(page, '07-video-mode-auto-provenance.png');
    await page.close();
  }

  // 08 simulated unsupported rVFC: sampling stays off until explicit opt-in.
  {
    const page = await context.newPage();
    await gotoReady(page, '?p1DisableRvfc=1');
    await enterVideoMode(page);
    await chooseFile(page, VIDEO_A);
    await page.locator('[data-testid="video-play"]').click();
    await page.locator('[data-testid="video-fallback-required"]').waitFor({ timeout: 8000 });
    await sleep(450);
    await shot(page, '08-video-fallback-consent-required.png');
    await page.locator('[data-testid="video-enable-fallback"]').click();
    await waitFor(page, () => vision(page), (s) => (s?.sampler?.samples ?? 0) >= 3, 8000, 100, 'fallback samples');
    await page.waitForTimeout(350);
    await shot(page, '09-video-fallback-active.png');
    await page.close();
  }

  // 10 Worker failure isolation (crash → timeout → paused + error banner; G1 intact).
  {
    const page = await context.newPage();
    await gotoReady(page, '?p1WorkerFail=crash&p1WorkerTimeoutMs=500');
    await enterVideoMode(page);
    await chooseFile(page, VIDEO_A);
    await page.locator('[data-testid="video-play"]').click();
    await page.locator('[data-testid="video-worker-error"]').waitFor({ timeout: 10_000 });
    await waitFor(page, () => vision(page), (s) => s?.phase === 'paused', 5000, 100, 'paused after crash');
    await page.waitForTimeout(450);
    await shot(page, '10-video-worker-failure-isolated.png');
    await page.close();
  }

  await context.close();
  await browser.close();
}

await main();
