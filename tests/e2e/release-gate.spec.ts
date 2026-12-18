import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * ASB-RELEASE-GATE-001 R3 checks: local-only processing, diagnostics privacy,
 * keyboard/focus modal behavior, focus visibility, ARIA semantics/contrast
 * tokens and error-state semantics. Automated checks only — NOT an independent
 * third-party security or WCAG audit.
 */
const CLIP = path.resolve('tests/fixtures/p1/real/person-sit-stand-720p.mp4');
const SYNTHETIC = path.resolve('tests/fixtures/p1/video-a.mp4');
const LOCAL_ONLY_NOTE =
  'local-only Mixkit real fixtures are not present (excluded from the public release); see tests/fixtures/p1/real/SOURCES.md';

async function gotoReady(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query}`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.app')).toHaveAttribute('data-scene-ready', 'true', { timeout: 90_000 });
  await expect(page.locator('.app')).toHaveAttribute('data-person-ready', 'true', { timeout: 90_000 });
  await expect(page.getByTestId('loading-overlay')).toHaveCount(0, { timeout: 20_000 });
  await page.waitForTimeout(700);
  await page.bringToFront();
  await page.waitForFunction(() => document.visibilityState === 'visible', null, { timeout: 5000 });
}

async function vision(page: Page) {
  return page.evaluate(() => window.__ASB__!.getVisionState());
}
async function snapshot(page: Page) {
  return page.evaluate(() => window.__ASB__!.snapshot());
}

function hexToRgb(hex: string): [number, number, number] {
  const normalized = hex.trim().replace('#', '');
  const value = normalized.length === 3 ? normalized.split('').map((c) => c + c).join('') : normalized;
  return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
}
function luminance([r, g, b]: [number, number, number]): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}
function contrastRatio(a: string, b: string): number {
  const l1 = luminance(hexToRgb(a));
  const l2 = luminance(hexToRgb(b));
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test('RG-01 · local-only network: page, G1, synthetic video and real pose model issue no external requests', async ({
  page,
}) => {
  const requests: Array<{ method: string; url: string }> = [];
  const external: string[] = [];
  const sockets: string[] = [];
  page.on('request', (request) => {
    requests.push({ method: request.method(), url: request.url() });
  });
  page.on('websocket', (socket) => sockets.push(socket.url()));
  await page.route('**/*', (route) => {
    const url = route.request().url();
    const allowed =
      url.startsWith('http://127.0.0.1:4173/') || url.startsWith('http://localhost:4173/') || url.startsWith('blob:') || url.startsWith('data:');
    if (!allowed) external.push(url);
    void route.continue();
  });
  await gotoReady(page);

  // Core G1 interaction should remain entirely local.
  await page.getByTestId('mode-relax').click();
  await expect.poll(async () => (await snapshot(page)).activeScene, { timeout: 5000 }).toBe('relax');

  // Local synthetic video (no model).
  await page.getByTestId('input-source-video').click();
  await page.setInputFiles('[data-testid="video-file-input"]', SYNTHETIC);
  await expect(page.getByTestId('vision-dock')).toHaveAttribute('data-phase', 'ready', { timeout: 15_000 });
  await page.getByTestId('video-play').click();
  await expect(page.getByTestId('vision-dock')).toHaveAttribute('data-phase', 'ended', { timeout: 25_000 });

  if (fs.existsSync(CLIP)) {
    // Real pose model loaded from local /models + /wasm; AUTO off + explicit perception.
    await page.getByTestId('mode-home').click();
    await page.setInputFiles('[data-testid="video-file-input"]', CLIP);
    await expect(page.getByTestId('vision-dock')).toHaveAttribute('data-phase', 'ready', { timeout: 15_000 });
    await page.getByTestId('perception-enable').click();
    await expect.poll(async () => (await vision(page))?.perception?.status ?? '', { timeout: 35_000 }).toBe('ready');
    await page.getByTestId('video-play').click();
    await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'ended', { timeout: 40_000 });
  }

  const origin = new URL(page.url()).origin;
  const foreign = requests.filter((request) => {
    const url = request.url;
    return !(url.startsWith(origin) || url.startsWith('blob:') || url.startsWith('data:') || url.startsWith('about:'));
  });
  expect(foreign, `non-local requests: ${foreign.map((r) => r.url).join(', ')}`).toEqual([]);
  expect(external, `blocked external requests: ${external.join(', ')}`).toEqual([]);
  expect(sockets).toEqual([]);
  const localRequests = requests.filter((request) => request.url.startsWith(origin));
  expect(localRequests.length).toBeGreaterThan(5);
  if (fs.existsSync(CLIP)) {
    // Real local pose model + WASM actually fetched from the local origin.
    expect(localRequests.some((request) => request.url.includes('/models/p1/pose_landmarker_lite.task'))).toBe(true);
    expect(localRequests.some((request) => request.url.includes('/wasm/p1/'))).toBe(true);
  } else {
    // Clean public checkout: synthetic video is supplied via setInputFiles (a
    // File object), so it does not produce a network request. The assertions
    // above already prove all local resource requests stayed on this origin
    // and no external request was made.
    expect(localRequests.length).toBeGreaterThan(5);
  }
  const methods = new Set(requests.map((request) => request.method));
  expect([...methods].every((method) => ['GET', 'HEAD', 'OPTIONS'].includes(method))).toBe(true);
  const resourceEntries: string[] = await page.evaluate(() =>
    performance.getEntriesByType('resource').map((entry) => (entry as PerformanceResourceTiming).name),
  );
  const foreignResources = resourceEntries.filter((url) => !url.startsWith(origin) && !url.startsWith('blob:') && !url.startsWith('data:'));
  expect(foreignResources).toEqual([]);
});

test('RG-02 · diagnostics JSON redacts local video filename/session and contains no frames, landmarks or private paths', async ({
  page,
}) => {
  test.skip(!fs.existsSync(CLIP), LOCAL_ONLY_NOTE);
  await gotoReady(page);
  await page.getByTestId('input-source-video').click();
  await page.setInputFiles('[data-testid="video-file-input"]', CLIP);
  await expect(page.getByTestId('vision-dock')).toHaveAttribute('data-phase', 'ready', { timeout: 15_000 });
  await page.getByTestId('perception-enable').click();
  await expect.poll(async () => (await vision(page))?.perception?.status ?? '', { timeout: 35_000 }).toBe('ready');
  await page.getByTestId('video-play').click();
  await expect.poll(async () => (await vision(page))?.perception?.framesProcessed ?? 0, { timeout: 20_000 }).toBeGreaterThanOrEqual(3);

  await page.getByTestId('help-open').click();
  await page.getByTestId('help-tab-diagnostics').click();
  await expect(page.getByTestId('diagnostics-rollup')).toContainText('PASS', { timeout: 20_000 });
  const report = await page.evaluate(() => window.__ASB__!.getDiagnostics());
  const serialized = JSON.stringify(report);
  // Redacted identifiers.
  expect(report.vision.fileName).toBe('[local-video]');
  expect(report.vision.sessionId).toBe('[session]');
  // No user path, filename, URL path, or Windows user name.
  for (const needle of ['person-sit-stand', 'tests/fixtures', 'tests\\fixtures', 'C:\\Users', 'E:\\AI-Apps', 'evangel', 'file://']) {
    expect(serialized.includes(needle), `diagnostics leaked: ${needle}`).toBe(false);
  }
  // No raw model data/events/frames; only aggregate counts/summary fields.
  for (const needle of ['rawPoseLandmarks', 'rawDetections', 'landmarks', 'events', 'base64', 'data:image', 'blob:']) {
    expect(serialized.includes(needle), `diagnostics contains raw field: ${needle}`).toBe(false);
  }
  expect(report.assets.entries.length).toBe(5);
  expect(report.checks.length).toBeGreaterThanOrEqual(12);
  expect(report.rollup.overall).toBe('PASS');

  // The UI download must produce the same redacted payload.
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 10_000 }),
    page.getByTestId('diagnostics-download').click(),
  ]);
  const file = await download.path();
  expect(file).not.toBeNull();
  const downloaded = fs.readFileSync(file!, 'utf8');
  const downloadedReport = JSON.parse(downloaded);
  expect(downloadedReport.schema).toBe(report.schema);
  expect(downloadedReport.vision.fileName).toBe('[local-video]');
  expect(downloadedReport.vision.sessionId).toBe('[session]');
  expect(downloadedReport.rollup.overall).toBe('PASS');
  // generatedAt differs because the UI report was refreshed after our bridge read.
  expect(Object.keys(downloadedReport).sort()).toEqual(Object.keys(report).sort());
  expect(downloaded).not.toContain('person-sit-stand');
  expect(downloaded).not.toContain('rawPoseLandmarks');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('help-panel')).toHaveCount(0);
});

test('RG-03 · help dialog keyboard/focus: opens from keyboard, traps Tab, visible focus, Esc closes and restores focus', async ({
  page,
}) => {
  await gotoReady(page);
  const trigger = page.getByTestId('help-open');
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('help-panel')).toBeVisible();
  await expect(page.getByTestId('help-panel')).toHaveAttribute('role', 'dialog');
  await expect(page.getByTestId('help-panel')).toHaveAttribute('aria-modal', 'true');
  await expect(page.getByTestId('help-close')).toBeFocused({ timeout: 3000 });

  // Tab many times: focus must never escape the dialog.
  for (let i = 0; i < 24; i += 1) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(() => Boolean(document.activeElement?.closest('[data-testid="help-panel"]')));
    expect(inside, `Tab #${i + 1} escaped the dialog`).toBe(true);
  }
  // Shift+Tab from the close button wraps to the last focusable control.
  await page.getByTestId('help-close').focus();
  await page.keyboard.down('Shift');
  await page.keyboard.press('Tab');
  await page.keyboard.up('Shift');
  const wrapped = await page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    return { inside: Boolean(active?.closest('[data-testid="help-panel"]')), tag: active?.tagName ?? null, testId: active?.getAttribute('data-testid') ?? null };
  });
  expect(wrapped.inside).toBe(true);
  expect(wrapped.tag).toBe('BUTTON');

  // Keyboard focus is visibly indicated (focus-visible outline >= 2px, non-none).
  const focusStyle = await page.evaluate(() => {
    const active = document.activeElement as HTMLElement;
    const style = getComputedStyle(active);
    return {
      focusVisible: active.matches(':focus-visible'),
      outlineStyle: style.outlineStyle,
      outlineWidth: parseFloat(style.outlineWidth || '0'),
      outlineColor: style.outlineColor,
    };
  });
  expect(focusStyle.focusVisible).toBe(true);
  expect(focusStyle.outlineStyle).not.toBe('none');
  expect(focusStyle.outlineWidth).toBeGreaterThanOrEqual(2);

  // Diagnostics tab works from the keyboard; ARIA selected state updates.
  await page.getByTestId('help-tab-diagnostics').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('help-tab-diagnostics')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('diagnostics-rollup')).toBeVisible({ timeout: 20_000 });

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('help-panel')).toHaveCount(0);
  await expect(trigger).toBeFocused({ timeout: 3000 });
});

test('RG-04 · ARIA/contrast/error semantics: pressed states, live regions, readable muted tokens, alert + retry feedback, core keyboard operation', async ({
  page,
}) => {
  await gotoReady(page);
  // Core scene buttons operate by keyboard and expose aria-pressed.
  const relax = page.getByTestId('mode-relax');
  await relax.focus();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await snapshot(page)).activeScene, { timeout: 5000 }).toBe('relax');
  await expect(relax).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('mode-auto')).toHaveAttribute('aria-pressed', 'false');
  // Source switch exposes pressed state and is reachable by keyboard.
  await expect(page.getByTestId('input-source-video')).toHaveAttribute('aria-pressed', 'false');
  const tokens = await page.evaluate(() => {
    const style = getComputedStyle(document.querySelector('.app')!);
    return {
      ink: style.getPropertyValue('--ink').trim(),
      soft: style.getPropertyValue('--ink-soft').trim(),
      faint: style.getPropertyValue('--ink-faint').trim(),
      focus: style.getPropertyValue('--focus-ring').trim(),
    };
  });
  expect(tokens.ink).toMatch(/^#[0-9a-f]{6}$/i);
  expect(contrastRatio(tokens.soft, '#f9f6ef')).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(tokens.faint, '#f9f6ef')).toBeGreaterThanOrEqual(4.5);
  expect(tokens.focus).toMatch(/^#[0-9a-f]{6}$/i);
  // Live/status regions exist for async phase, AI state, and screen-reader announcements.
  await expect(page.getByTestId('video-phase')).toHaveCount(0); // not in simulation mode; checked after entering video
  await expect(page.locator('[aria-live]').first()).toBeAttached();
  await expect(page.locator('[role="toolbar"][aria-label]')).toBeVisible();
  await expect(page.getByTestId('mode-dock')).toHaveAttribute('aria-label', '场景模式');
  await page.getByTestId('input-source-video').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('vision-dock')).toBeVisible();
  await expect(page.getByTestId('video-phase')).toHaveAttribute('aria-live', 'polite');
  await expect(page.getByTestId('input-source-video')).toHaveAttribute('aria-pressed', 'true');

  // Error state (injected init failure) must be an alert, readable, with retry feedback.
  test.skip(!fs.existsSync(CLIP), LOCAL_ONLY_NOTE);
  await page.goto('/?p1ModelFail=init&p1ModelRecover=1', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.app')).toHaveAttribute('data-scene-ready', 'true', { timeout: 90_000 });
  await expect(page.locator('.app')).toHaveAttribute('data-person-ready', 'true', { timeout: 90_000 });
  await page.getByTestId('input-source-video').click();
  await page.setInputFiles('[data-testid="video-file-input"]', CLIP);
  await expect(page.getByTestId('vision-dock')).toHaveAttribute('data-phase', 'ready', { timeout: 15_000 });
  await page.getByTestId('perception-enable').click();
  const errorBanner = page.getByTestId('perception-error');
  await expect(errorBanner).toBeVisible({ timeout: 30_000 });
  await expect(errorBanner).toHaveAttribute('role', 'alert');
  await expect(errorBanner).toContainText('AI 感知');
  await expect(page.getByTestId('perception-retry')).toBeVisible();
  // Retry recovers; focus/feedback remains visible and the user is not dropped.
  await page.getByTestId('perception-retry').click();
  await expect.poll(async () => (await vision(page))?.perception?.status ?? '', { timeout: 35_000 }).toBe('ready');
  await expect(errorBanner).toHaveCount(0);
});
