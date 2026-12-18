/**
 * Measures real browser frame pacing, render stats and load time for G1.
 * Outputs docs/performance-results.json. Requires a production preview.
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const BASE = process.env.ASB_URL ?? 'http://127.0.0.1:4173';
const OUT = path.resolve('docs/performance-results.json');
const VIEWPORT = { width: 1920, height: 1080 };
const args = [
  '--enable-gpu',
  '--ignore-gpu-blocklist',
  '--use-angle=d3d11',
  '--disable-dev-shm-usage',
  '--hide-scrollbars',
];

async function sizeOf(file) {
  try {
    return (await fs.stat(file)).size;
  } catch {
    return null;
  }
}

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args });
  const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));

  const started = Date.now();
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () =>
      document.querySelector('.app')?.getAttribute('data-scene-ready') === 'true' &&
      document.querySelector('.app')?.getAttribute('data-person-ready') === 'true',
    null,
    { timeout: 90_000 },
  );
  await page.waitForFunction(() => !document.querySelector('[data-testid="loading-overlay"]'), null, {
    timeout: 30_000,
  });
  const readyMs = Date.now() - started;
  await page.waitForTimeout(2200);

  const meta = await page.evaluate(() => {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const info = window.__ASB__.getRendererInfo();
    return {
      webglRenderer: gl && ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown',
      userAgent: navigator.userAgent,
      assetInfo: window.__ASB__.getAssetInfo(),
      rendererInfo: info,
      dpr: window.devicePixelRatio,
      viewport: { width: innerWidth, height: innerHeight },
    };
  });

  async function scenario(name, prepare) {
    if (prepare) await prepare();
    await page.waitForTimeout(2200);
    const fps = await page.evaluate(() => window.__ASB__.measureFps(6000));
    const state = await page.evaluate(() => window.__ASB__.snapshot());
    const ri = await page.evaluate(() => window.__ASB__.getRendererInfo());
    return {
      name,
      fps: Number(fps.fps.toFixed(2)),
      frames: fps.frames,
      durationMs: Number(fps.durationMs.toFixed(1)),
      p50FrameMs: Number(fps.p50FrameMs.toFixed(2)),
      p95FrameMs: Number(fps.p95FrameMs.toFixed(2)),
      maxFrameMs: Number(fps.maxFrameMs.toFixed(2)),
      resolution: fps.resolution,
      dpr: fps.dpr,
      scene: state.activeScene,
      ambient: state.ambient,
      tvOn: state.devices.tv_main.enabled,
      rendererInfo: ri,
    };
  }

  const scenarios = [];
  scenarios.push(await scenario('Day · Home · curtains open · TV off (initial screen)'));

  await page.getByTestId('mode-relax').click();
  scenarios.push(
    await scenario('Night · Relax · curtains 42% · TV on (dynamic shader + lamps)', async () => {
      await page.evaluate(() =>
        window.__ASB__.dispatch({ type: 'ambient.set', ambient: 'night', source: 'user' }),
      );
    }),
  );

  await page.getByTestId('mode-sleep').click();
  scenarios.push(
    await scenario('Night · Sleep · curtains closed · lights/TV off · AC night'),
  );

  // Static-load resource sizes from the production build.
  const resourceSizes = {
    roomGlb: await sizeOf('public/assets/room/living-room.glb'),
    personGlb: await sizeOf('public/assets/character/person.glb'),
    dayHdri: await sizeOf('public/assets/hdri/day.hdr'),
    nightHdri: await sizeOf('public/assets/hdri/night.hdr'),
    distJs: (await fs.readdir('dist/assets').catch(() => []))
      .filter((f) => f.endsWith('.js'))
      .map((f) => `dist/assets/${f}`),
  };
  resourceSizes.distJs = await Promise.all(
    resourceSizes.distJs.map(async (f) => ({ file: f, bytes: await sizeOf(f) })),
  );

  const result = {
    measuredAt: new Date().toISOString(),
    environment: {
      os: process.platform,
      node: process.version,
      browser: await browser.version(),
      gpuFromBrowser: meta.webglRenderer,
      viewport: meta.viewport,
      devicePixelRatio: meta.dpr,
    },
    firstReadyMs: readyMs,
    rendererInfo: meta.rendererInfo,
    assetInfo: meta.assetInfo,
    resourceSizes,
    scenarios,
    consoleErrors: errors,
    notes: [
      'FPS is measured with requestAnimationFrame over a 6 second window at 1920×1080, DPR=1, in headless Chrome using the RTX 5050 via ANGLE/D3D11.',
      'The browser is normally capped to the display refresh interval (~60 Hz); FPS close to 60 means frame pacing held, not GPU saturation.',
      'GPU utilization percentage was not directly sampled; no claim of GPU headroom or idle power is made.',
      'Static on-demand rendering was not enabled in G1; the live scene uses frameloop="always".',
    ],
  };
  await fs.writeFile(OUT, JSON.stringify(result, null, 2), 'utf8');
  console.log(JSON.stringify(result, null, 2));
  await browser.close();
  if (errors.length) process.exitCode = 1;
}

await main();
