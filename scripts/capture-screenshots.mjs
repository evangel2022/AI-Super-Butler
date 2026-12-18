/**
 * Captures real in-browser screenshots of AI Super Butler G1 at 1920×1080.
 * Run against a production preview: pnpm build && pnpm preview (in another shell).
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const BASE = process.env.ASB_URL ?? 'http://127.0.0.1:4173';
const OUT = path.resolve('docs/screenshots');
const VIEWPORT = { width: 1920, height: 1080 };

const args = [
  '--enable-gpu',
  '--ignore-gpu-blocklist',
  '--use-angle=d3d11',
  '--disable-dev-shm-usage',
  '--hide-scrollbars',
];

const manifest = [];
let browser;
let page;
const consoleErrors = [];

async function waitReady(target = page) {
  await target.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await target.waitForFunction(
    () =>
      document.querySelector('.app')?.getAttribute('data-scene-ready') === 'true' &&
      document.querySelector('.app')?.getAttribute('data-person-ready') === 'true',
    null,
    { timeout: 90_000 },
  );
  await target.waitForFunction(() => !document.querySelector('[data-testid="loading-overlay"]'), null, {
    timeout: 30_000,
  });
  await target.evaluate(() => document.fonts.ready);
  await target.waitForTimeout(1600);
}

async function snap(name, caption, extra = {}) {
  const file = `${name}.png`;
  await page.screenshot({ path: path.join(OUT, file), fullPage: false });
  const snap = await page.evaluate(() => window.__ASB__?.snapshot?.());
  manifest.push({
    file,
    caption,
    capturedAt: new Date().toISOString(),
    viewport: VIEWPORT,
    ambient: snap?.ambient,
    scene: snap?.activeScene,
    auto: snap?.autoEnabled,
    person: snap?.person,
    ...extra,
  });
  console.log(`captured ${file} — ${caption}`);
}

async function dispatch(event) {
  await page.evaluate((e) => window.__ASB__.dispatch(e), event);
}

async function settle(ms = 1500) {
  await page.waitForTimeout(ms);
}

async function clickDevice(id) {
  const point = await page.evaluate((deviceId) => window.__ASB__.getDevicePoint(deviceId), id);
  if (!point) throw new Error(`No screen point for ${id}`);
  await page.mouse.click(point.x, point.y);
  await page.waitForFunction(
    (deviceId) =>
      document.querySelector('[data-testid="device-popover"]')?.getAttribute('data-device') === deviceId,
    id,
    { timeout: 10_000 },
  );
  await page.waitForTimeout(320);
}

async function setRange(testId, value) {
  await page.getByTestId(testId).evaluate((el, next) => {
    const input = el;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, String(next));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
  await page.waitForTimeout(160);
}

async function closePopover() {
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
}

async function run() {
  await fs.mkdir(OUT, { recursive: true });
  browser = await chromium.launch({ channel: 'chrome', headless: true, args });
  page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => consoleErrors.push(err.message));

  // 01 — First screen, full interface, day + home
  await waitReady();
  await snap('01-first-screen-day', '应用首屏 · 日间回家模式 · 完整 UI', { view: 'full' });

  // 02 — Clean architectural view, day
  await waitReady();
  await page.goto(`${BASE}/?view=clean`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => document.querySelector('.app')?.getAttribute('data-scene-ready') === 'true',
    null,
    { timeout: 90_000 },
  );
  await page.waitForTimeout(2200);
  await snap('02-living-room-day', '客厅白天 · 无 UI 干净视图（?view=clean）', { view: 'clean' });

  // 03 — Clean architectural view, night / home
  await dispatch({ type: 'ambient.set', ambient: 'night', source: 'user' });
  await settle(1900);
  await snap('03-living-room-night', '客厅夜间 · 暖光与夜间窗景 · 干净视图', { view: 'clean' });

  // 04 — Main light interaction (3D click + popover + real light/fixture response)
  await waitReady();
  await clickDevice('light_main');
  await setRange('light-main-brightness', 38);
  await settle(1500);
  await snap('04-light-interaction', '灯光交互 · 点击主灯调至 38% · 灯罩与场景光照同步', {
    device: 'light_main',
  });
  await closePopover();

  // 05 — Curtain interaction (independent sides, gathered left + partly open right)
  await clickDevice('curtain_left');
  await page.getByTestId('curtain-left-close').click();
  await setRange('curtain-right-slider', 68);
  await settle(1900);
  await snap('05-curtain-interaction', '窗帘交互 · 左帘合拢、右帘 68% · 自然光随开合变化', {
    device: 'curtain_left',
  });
  await closePopover();

  // 06 — AC control
  await clickDevice('ac_main');
  await setRange('ac-temperature', 22);
  await settle(1200);
  await snap('06-ac-control', '空调控制 · 目标 22°C、室温趋近与制冷状态', { device: 'ac_main' });
  await closePopover();

  // 07 — TV interaction at night (relax + TV popover)
  await dispatch({ type: 'ambient.set', ambient: 'night', source: 'user' });
  await page.getByTestId('mode-relax').click();
  await settle(1900);
  await clickDevice('tv_main');
  await page.getByTestId('tv-content-sunset').click();
  await setRange('tv-brightness', 80);
  await settle(1500);
  await snap('07-tv-interaction', '电视交互 · 夜间休息模式 · 日落影院与亮度调节', {
    device: 'tv_main',
  });
  await closePopover();

  // 08 — Scene: home (day, UI)
  await dispatch({ type: 'ambient.set', ambient: 'day', source: 'user' });
  await page.getByTestId('mode-home').click();
  await settle(1900);
  await snap('08-scene-home', '场景模式 · 回家 Home · 主灯 88% / 落地灯 62% / 空调 24°C / 窗帘全开', {
    mode: 'home',
  });

  // 09 — Scene: relax (night, UI)
  await dispatch({ type: 'ambient.set', ambient: 'night', source: 'user' });
  await page.getByTestId('mode-relax').click();
  await settle(1900);
  await snap('09-scene-relax', '场景模式 · 休息 Relax · 主灯 26% / 落地灯 88% / 电视日落影院', {
    mode: 'relax',
  });

  // 10 — Scene: sleep (night, UI)
  await page.getByTestId('mode-sleep').click();
  await settle(2000);
  await snap('10-scene-sleep', '场景模式 · 睡眠 Sleep · 灯光与电视关闭 / 窗帘合拢 / 空调 26°C 夜间', {
    mode: 'sleep',
  });

  // 11 — AUTO proactive simulation: person sits → relax
  await dispatch({ type: 'ambient.set', ambient: 'day', source: 'user' });
  await page.getByTestId('mode-home').click();
  await settle(1000);
  await page.getByTestId('mode-auto').click();
  await page.getByTestId('sim-sitting').click();
  await page.waitForFunction(
    () => {
      const s = window.__ASB__?.snapshot?.();
      const r = window.__ASB__?.getPersonRuntime?.();
      return (
        s?.autoEnabled &&
        s?.activeScene === 'relax' &&
        r?.visible &&
        r?.node === 'SIT' &&
        (r?.clip === 'Sit' || r?.clip === 'SitIdle')
      );
    },
    null,
    { timeout: 20_000 },
  );
  await settle(900);
  await snap('11-auto-mode', 'AUTO 主动管家 · Person 01 坐下 → 自动执行休息模式与执行结果', {
    mode: 'auto',
    personActivity: 'sitting',
  });

  // 12 — Brief signal loss grace (does not trigger away)
  await page.getByTestId('sim-lost').click();
  await settle(1100);
  await snap('12-auto-grace', 'AUTO 信号短暂丢失 · 6 秒宽限内暂不执行离家模式', {
    mode: 'auto-grace',
  });

  // 13 — Manual priority preserved under AUTO
  await page.getByTestId('sim-walking').click();
  await settle(500);
  await clickDevice('light_main');
  await setRange('light-main-brightness', 40);
  await closePopover();
  await page.getByTestId('sim-walking').click().catch(() => {});
  await page.getByTestId('sim-left').click();
  await page.waitForFunction(
    () => window.__ASB__?.snapshot?.().activeScene === 'away',
    null,
    { timeout: 10_000 },
  );
  await page.waitForFunction(
    () => {
      const r = window.__ASB__?.getPersonRuntime?.();
      return r && r.visible === false;
    },
    null,
    { timeout: 20_000 },
  );
  await settle(800);
  await snap('13-manual-priority', 'AUTO 手动优先 · 主灯手动 40% 保留，不被离家模式自动覆盖', {
    mode: 'auto-manual-priority',
  });

  // Metadata
  const meta = {
    capturedAt: new Date().toISOString(),
    baseUrl: BASE,
    browser: await browser.version(),
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
    gpu: await page.evaluate(() => {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return 'unavailable';
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'webgl';
    }),
    consoleErrors,
    shots: manifest,
  };
  await fs.writeFile(path.join(OUT, 'capture-manifest.json'), JSON.stringify(meta, null, 2), 'utf8');

  if (consoleErrors.length > 0) {
    console.error('Console errors captured:', consoleErrors);
    process.exitCode = 1;
  }
}

try {
  await run();
} catch (error) {
  console.error('Screenshot capture failed:', error);
  process.exitCode = 1;
} finally {
  await browser?.close();
}
