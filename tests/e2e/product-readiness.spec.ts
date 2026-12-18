import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const CLIPS = {
  sit: path.resolve('tests/fixtures/p1/real/person-sit-stand-720p.mp4'),
  two: path.resolve('tests/fixtures/p1/real/person-two-720p.mp4'),
  lostReacquire: path.resolve('tests/fixtures/p1/real/person-lost-reacquire-720p.mp4'),
  lostAway: path.resolve('tests/fixtures/p1/real/person-lost-away-720p.mp4'),
  synthetic: path.resolve('tests/fixtures/p1/video-a.mp4'),
};
const LOCAL_ONLY_NOTE =
  'local-only Mixkit real fixtures are not present (excluded from the public release); see tests/fixtures/p1/real/SOURCES.md';

function collectErrors(page: Page): { consoleErrors: string[]; pageErrors: string[] } {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('pageerror', (e) => pageErrors.push(e.message));
  return { consoleErrors, pageErrors };
}

async function gotoReady(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query}`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.app')).toHaveAttribute('data-scene-ready', 'true', { timeout: 90_000 });
  await expect(page.locator('.app')).toHaveAttribute('data-person-ready', 'true', { timeout: 90_000 });
  await expect(page.getByTestId('loading-overlay')).toHaveCount(0, { timeout: 20_000 });
  await page.waitForTimeout(900);
  await page.bringToFront();
  await page.waitForFunction(() => document.visibilityState === 'visible', null, { timeout: 5000 });
}

async function snapshot(page: Page) {
  return page.evaluate(() => window.__ASB__!.snapshot());
}

async function vision(page: Page) {
  return page.evaluate(() => window.__ASB__!.getVisionState());
}

async function runtime(page: Page) {
  return page.evaluate(() => window.__ASB__!.getPersonRuntime());
}

function stableDevices(devices: Awaited<ReturnType<typeof snapshot>>['devices']) {
  return {
    ...devices,
    ac_main: { ...devices.ac_main, currentTemperature: 0 },
    curtain_left: { ...devices.curtain_left, open: 0 },
    curtain_right: { ...devices.curtain_right, open: 0 },
  };
}

async function enterVideo(page: Page): Promise<void> {
  await page.getByTestId('input-source-video').click();
  await expect(page.getByTestId('vision-dock')).toBeVisible();
}

async function enableAuto(page: Page): Promise<void> {
  await page.getByTestId('mode-auto').click();
  await expect.poll(async () => (await snapshot(page)).autoEnabled, { timeout: 5000 }).toBe(true);
}

async function choose(page: Page, clip: string, explicitPerception = false): Promise<void> {
  await page.setInputFiles('[data-testid="video-file-input"]', clip);
  await expect(page.getByTestId('vision-dock')).toHaveAttribute('data-phase', 'ready', { timeout: 15_000 });
  if (explicitPerception) {
    await expect(page.getByTestId('perception-enable')).toBeVisible({ timeout: 5000 });
    await page.getByTestId('perception-enable').click();
  }
  if (explicitPerception || (await snapshot(page)).autoEnabled) {
    await expect.poll(async () => (await vision(page))?.perception?.status ?? '', { timeout: 35_000 }).toBe('ready');
  }
}

function eventTypes(state: NonNullable<Awaited<ReturnType<typeof vision>>>): string[] {
  return (state.perception?.events ?? []).map((event) => event.type).reverse();
}

/**
 * Real derived lost clips start with a short pre-gap action (real footage).
 * Under heavy external GPU load the first play can end before the pre-gap
 * state was confirmed, so no `lost` can exist. Retry by replaying once (replay
 * now waits for the warm model), without changing assertions for the actual
 * loss/reacquire behavior. Returns true when a lost event is observed.
 */
async function playUntilLost(page: Page, attempts = 2): Promise<boolean> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt > 0) {
      await expect(page.getByTestId('video-replay')).toBeVisible({ timeout: 5000 });
      await page.getByTestId('video-replay').click();
    }
    const started = Date.now();
    while (Date.now() - started < 15_000) {
      const current = await vision(page);
      if (current && eventTypes(current).includes('person.lost')) return true;
      if (current?.phase === 'ended') break;
      await page.waitForTimeout(150);
    }
  }
  return eventTypes((await vision(page))!).includes('person.lost');
}

test('PRD-01 · P1.1 controlled fallback hardened: foreground tab, rewind-while-unconsented, sampling/ack, pause/resume and seek epoch', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await gotoReady(page, '?p1DisableRvfc=1');
  await enterVideo(page);
  await page.setInputFiles('[data-testid="video-file-input"]', CLIPS.synthetic);
  await expect(page.getByTestId('vision-dock')).toHaveAttribute('data-phase', 'ready', { timeout: 15_000 });
  expect((await vision(page))!.samplerMode).toBe('unavailable');
  await page.getByTestId('video-play').click();
  await expect(page.getByTestId('video-fallback-required')).toBeVisible();
  await expect(page.getByTestId('video-enable-fallback')).toBeVisible();
  await page.waitForTimeout(450);
  let state = (await vision(page))!;
  expect(state.sampler!.samples).toBe(0);
  expect(state.pipeline!.sent).toBe(0);
  expect(state.fallbackRequired).toBe(true);

  // Rewind while still unconsented: no sampling may start, and the test gets a
  // deterministic full-clip window for fallback even on a loaded machine.
  await page.locator('[data-testid="video-seek"]').evaluate((element) => {
    const input = element;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, '0');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForTimeout(250);
  state = (await vision(page))!;
  expect(state.sampler!.samples).toBe(0);
  expect(state.fallbackRequired).toBe(true);
  expect(state.samplerMode).toBe('unavailable');

  await page.getByTestId('video-enable-fallback').click();
  await expect.poll(async () => (await vision(page))?.sampler?.samples ?? 0, { timeout: 15_000 }).toBeGreaterThanOrEqual(3);
  await expect.poll(async () => (await vision(page))?.pipeline?.acked ?? 0, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  state = (await vision(page))!;
  expect(state.samplerMode).toBe('raf-fallback');
  expect(state.timestampSource).toBe('currentTime-fallback');
  expect(state.pipeline!.lastAck?.timestampSource).toBe('currentTime-fallback');
  expect(state.pipeline!.bitmapsCreated).toBe(state.pipeline!.bitmapsClosedMain + state.pipeline!.bitmapsClosedWorker);
  expect(state.pipeline!.bitmapsInDoubt).toBe(0);
  expect(state.pipeline!.queueDepth).toBeLessThanOrEqual(2);
  expect(state.pipeline!.inFlight).toBeLessThanOrEqual(1);
  await expect(page.getByTestId('video-fallback-active')).toBeVisible();

  await page.getByTestId('video-play').click();
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'paused');
  const paused = (await vision(page))!;
  await page.waitForTimeout(500);
  expect((await vision(page))!.sampler!.samples).toBe(paused.sampler!.samples);

  await page.getByTestId('video-play').click();
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'playing');
  const beforeSeek = (await vision(page))!;
  await page.locator('[data-testid="video-seek"]').evaluate((element) => {
    const input = element;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, '1200');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect.poll(async () => (await vision(page))?.epoch ?? 0, { timeout: 5000 }).toBe(beforeSeek.epoch + 1);
  await expect.poll(async () => (await vision(page))?.sampler?.samples ?? 0, { timeout: 8000 }).toBeGreaterThan(beforeSeek.sampler!.samples);

  await page.getByTestId('video-stop').click();
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'ready');
  await page.getByTestId('input-source-simulation').click();
  await expect(page.getByTestId('vision-dock')).toHaveCount(0);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('PRD-02 · pose-only two-person clip: one real pose/primary track, no second G1 person, G1 untouched with AUTO off', async ({
  page,
}) => {
  test.skip(!fs.existsSync(CLIPS.two), LOCAL_ONLY_NOTE);
  const errors = collectErrors(page);
  await gotoReady(page);
  await enterVideo(page);
  const before = await snapshot(page);
  await choose(page, CLIPS.two, true);
  await page.getByTestId('video-play').click();

  // ASB-RELEASE-GATE-001: EfficientDet-Lite0 was removed (no sufficient
  // per-weight license evidence); public runtime is pose-only. On this real
  // two-person clip, PoseLandmarker returns at most one pose (numPoses=1), so
  // only one primary box/track exists and no second G1 person can be emitted.
  let poseOnly: Awaited<ReturnType<typeof vision>> = null;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const current = await vision(page);
    if (current?.perception?.current?.track && current?.perception?.rawPoseLandmarks?.length === 33) {
      poseOnly = current;
      break;
    }
    if (current?.phase === 'ended') break;
    await page.waitForTimeout(150);
  }
  expect(poseOnly).not.toBeNull();
  expect(poseOnly!.perception!.model?.detectorEnabled).toBe(false);
  expect(poseOnly!.perception!.rawDetections.length).toBe(0);
  expect(poseOnly!.perception!.rawPoseLandmarks.length).toBe(33);
  expect(poseOnly!.perception!.current?.track).not.toBeNull();

  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'ended', { timeout: 30_000 });
  const final = (await vision(page))!;
  const types = eventTypes(final);
  expect(types.length).toBeGreaterThan(0);
  const allowed = new Set(['person.entered', 'person.sitting', 'person.standing_up', 'person.walking', 'person.stand_up', 'person.left', 'person.lost']);
  expect(types.every((type) => allowed.has(type))).toBe(true);
  // Every event belongs to exactly one primary track at a time; separate events
  // may legitimately switch primary when two people overlap (documented limit).
  for (const event of final.perception!.events) {
    expect(event.trackId).toMatch(/^trk-\d+$/);
    expect(event.dispatched).toBe(true);
  }
  expect(final.perception!.framesProcessed).toBeGreaterThanOrEqual(10);
  expect(final.perception!.rawDetections.length).toBe(0);

  // AUTO off: multi-person visual events update person/3D only; no device/scene change.
  const after = await snapshot(page);
  expect(after.autoEnabled).toBe(false);
  expect(after.activeScene).toBe('home');
  expect(stableDevices(after.devices)).toEqual(stableDevices(before.devices));
  expect(after.manualOverrides).toEqual([]);
  await expect(page.getByTestId('perception-current')).toBeVisible();
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('PRD-03 · real-footage lost/reacquire inside grace: entered→lost→entered, grace cancels, G1 stays home and present', async ({
  page,
}) => {
  test.skip(!fs.existsSync(CLIPS.lostReacquire), LOCAL_ONLY_NOTE);
  const errors = collectErrors(page);
  await gotoReady(page);
  await enterVideo(page);
  await enableAuto(page);
  await choose(page, CLIPS.lostReacquire);
  await page.getByTestId('video-play').click();

  // First appearance and then a real loss (empty-scene gap) → lost + grace.
  expect(await playUntilLost(page)).toBe(true);
  const lostState = await snapshot(page);
  expect(lostState.person.presence).toBe('lost');
  expect(lostState.person.lostGraceRemaining).toBeGreaterThan(0);
  expect(lostState.activeScene).toBe('home');
  const enteredAtLoss = eventTypes((await vision(page))!).filter((t) => t === 'person.entered').length;
  expect(enteredAtLoss).toBeGreaterThanOrEqual(1);

  // Reappears at the doorway in real footage, within the 6 s grace → entered again.
  await expect
    .poll(async () => eventTypes((await vision(page))!).filter((t) => t === 'person.entered').length, { timeout: 15_000 })
    .toBeGreaterThan(enteredAtLoss);
  await expect.poll(async () => (await snapshot(page)).person.presence, { timeout: 6000 }).toBe('present');
  const recovered = await snapshot(page);
  expect(recovered.activeScene).toBe('home');
  expect(recovered.person.lostGraceRemaining).toBe(0);
  expect(recovered.devices.light_main).toEqual({ enabled: true, brightness: 88 });
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'ended', { timeout: 15_000 });

  const final = (await vision(page))!;
  const types = eventTypes(final);
  expect(types.filter((t) => t === 'person.lost').length).toBe(1);
  expect(types.filter((t) => t === 'person.entered').length).toBeGreaterThanOrEqual(2);
  expect(types).not.toContain('person.left');
  expect(types).not.toContain('person.sitting');
  expect(final.perception!.events.every((event) => event.dispatched && event.decision?.inputMode === 'video')).toBe(true);
  const decision = (await snapshot(page)).decision;
  expect(decision.title).toContain('进入');
  expect(decision.source).toBe('auto');
  await expect.poll(async () => {
    const r = await runtime(page);
    return r.visible && r.node === 'ENTRY';
  }, { timeout: 15_000 }).toBe(true);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('PRD-04 · real-footage lost→grace expiry→away→re-enter: observes away at 6s, then home/present after doorway return', async ({
  page,
}) => {
  test.skip(!fs.existsSync(CLIPS.lostAway), LOCAL_ONLY_NOTE);
  const errors = collectErrors(page);
  await gotoReady(page);
  await enterVideo(page);
  await enableAuto(page);
  await choose(page, CLIPS.lostAway);
  await page.getByTestId('video-play').click();

  // Under heavy external GPU load the media-time lost→grace-expiry margin can
  // be consumed by inference/frame latency before the clip's real doorway
  // reappearance, so `away` is never reached (G1 correctly keeps home). Retry
  // once via replay when warm; the requirement to actually observe `away`
  // after >=4.5s of grace and then return home remains unchanged.
  let lostAt = 0;
  let enteredAtLoss = 0;
  let awayObserved = false;
  const countLost = async () => eventTypes((await vision(page))!).filter((t) => t === 'person.lost').length;
  const lostBeforeRetry = await countLost();
  for (let attempt = 0; attempt < 2 && !awayObserved; attempt += 1) {
    let newLost = false;
    if (attempt > 0) {
      await expect(page.getByTestId('video-replay')).toBeVisible({ timeout: 5000 });
      await page.getByTestId('video-replay').click();
      // The previous attempt's lost event remains in the rolling event log;
      // require a NEW lost event from the replayed clip.
      try {
        await expect.poll(countLost, { timeout: 18_000 }).toBeGreaterThan(lostBeforeRetry);
        newLost = true;
      } catch {
        newLost = false;
      }
    } else {
      newLost = await playUntilLost(page);
    }
    if (!newLost) continue;
    lostAt = Date.now();
    enteredAtLoss = eventTypes((await vision(page))!).filter((t) => t === 'person.entered').length;
    if ((await snapshot(page)).person.presence !== 'lost') continue;
    // Sustained real absence: the existing G1 6 s grace must expire to away.
    try {
      await expect.poll(async () => (await snapshot(page)).activeScene, { timeout: 12_000 }).toBe('away');
      awayObserved = true;
    } catch {
      awayObserved = false;
    }
  }
  expect(awayObserved).toBe(true);
  const away = await snapshot(page);
  const elapsedMs = Date.now() - lostAt;
  expect(elapsedMs).toBeGreaterThanOrEqual(4500);
  expect(away.person.presence).toBe('away');
  expect(away.devices.light_main.enabled).toBe(false);
  expect(away.devices.tv_main.enabled).toBe(false);
  expect(away.decision.title).toContain('离家');

  // The later real doorway reappearance must bring it back home (not left).
  await expect
    .poll(async () => eventTypes((await vision(page))!).filter((t) => t === 'person.entered').length, { timeout: 12_000 })
    .toBeGreaterThan(enteredAtLoss);
  await expect.poll(async () => (await snapshot(page)).activeScene, { timeout: 6000 }).toBe('home');
  await expect.poll(async () => (await snapshot(page)).person.presence, { timeout: 6000 }).toBe('present');
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'ended', { timeout: 15_000 });
  const final = await snapshot(page);
  expect(final.activeScene).toBe('home');
  expect(final.devices.light_main).toEqual({ enabled: true, brightness: 88 });
  expect(final.devices.tv_main.enabled).toBe(false);
  const types = eventTypes((await vision(page))!);
  expect(types).toContain('person.lost');
  expect(types).toContain('person.entered');
  expect(types).not.toContain('person.left');
  await expect.poll(async () => {
    const r = await runtime(page);
    return r.visible && r.node === 'ENTRY';
  }, { timeout: 15_000 }).toBe(true);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('PRD-05 · help center + environment/diagnostics: real checks, refresh, downloadable JSON report, Esc/close', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await gotoReady(page);
  await page.getByTestId('help-open').click();
  await expect(page.getByTestId('help-panel')).toBeVisible();
  await expect(page.getByTestId('help-quickstart')).toContainText('本地视频');
  await expect(page.getByTestId('help-quickstart')).toContainText('启用 AI 感知');
  await expect(page.getByTestId('help-quickstart')).toContainText('不上传');
  await page.getByTestId('help-tab-diagnostics').click();
  await expect(page.getByTestId('diagnostics-rollup')).toBeVisible({ timeout: 15_000 });
  const rollup = await page.getByTestId('diagnostics-rollup').getAttribute('data-overall');
  expect(rollup).toBe('PASS');
  for (const id of ['webgl2', 'rvfc', 'classic-worker', 'wasm', 'model-manifest', 'model-pose', 'wasm-binaries', 'local-origin']) {
    await expect(page.getByTestId(`diagnostics-check-${id}`)).toHaveAttribute('data-status', 'pass');
  }
  await expect(page.getByTestId('diagnostics-check-viewport')).toHaveAttribute('data-status', 'pass');

  await page.getByTestId('diagnostics-refresh').click();
  await expect(page.getByTestId('diagnostics-rollup')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('diagnostics-refresh')).toBeEnabled({ timeout: 15_000 });

  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 10_000 }),
    page.getByTestId('diagnostics-download').click(),
  ]);
  const downloadPath = await download.path();
  expect(downloadPath).toBeTruthy();
  const report = JSON.parse(fs.readFileSync(downloadPath!, 'utf8'));
  expect(report.schema).toBe('asb.diagnostics.v1');
  expect(report.localOnly).toBe(true);
  expect(report.rollup.overall).toBe('PASS');
  expect(report.checks.length).toBeGreaterThanOrEqual(12);
  expect(report.environment.webgl2).toBe(true);
  expect(report.environment.rvfc).toBe(true);
  expect(report.assets.manifestOk).toBe(true);
  expect(report.assets.entries.length).toBe(5);
  expect(report.g1.activeScene).toBe('home');
  expect(report.vision.phase).toBe('no-video-session');
  expect(JSON.stringify(report)).not.toContain('"rawPoseLandmarks"');
  expect(JSON.stringify(report)).not.toContain('"events"');
  await expect(page.getByTestId('diagnostics-message')).toContainText('诊断 JSON');

  // Debug bridge exposes the same diagnostics collector.
  const viaBridge = await page.evaluate(() => window.__ASB__!.getDiagnostics());
  expect(viaBridge.schema).toBe('asb.diagnostics.v1');
  expect(viaBridge.rollup.overall).toBe('PASS');
  expect(viaBridge.assets.manifestOk).toBe(true);

  await page.getByTestId('help-close').click();
  await expect(page.getByTestId('help-panel')).toHaveCount(0);
  await page.getByTestId('help-open').click();
  await expect(page.getByTestId('help-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('help-panel')).toHaveCount(0);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('PRD-06 · product copy & opt-in clarity: no stale P1.1-only claim, empty-state steps, explicit AI enable shows real model', async ({
  page,
}) => {
  test.skip(!fs.existsSync(CLIPS.sit), LOCAL_ONLY_NOTE);
  const errors = collectErrors(page);
  await gotoReady(page);
  await enterVideo(page);
  await expect(page.getByTestId('video-empty-steps')).toContainText('开启 AUTO');
  await expect(page.getByTestId('video-empty-steps')).toContainText('AI 感知运行中');
  await expect(page.getByTestId('assistant-panel')).not.toContainText('不接入人体检测');
  await expect(page.getByTestId('decision-title')).toContainText('本地视频输入模式');
  await expect(page.getByTestId('decision-reason')).toContainText('启用 AI 感知');
  await expect(page.getByTestId('decision-reason')).not.toContainText('模拟');
  await expect(page.getByTestId('vision-help')).toBeVisible();

  await choose(page, CLIPS.sit, false);
  await expect(page.getByTestId('perception-status')).toHaveText('未启用');
  await expect(page.getByTestId('perception-enable')).toBeVisible();
  await expect(page.getByTestId('perception-block')).toContainText('AI 感知未启动');
  const beforeEnable = await snapshot(page);
  expect(beforeEnable.autoEnabled).toBe(false);
  await page.getByTestId('perception-enable').click();
  await expect.poll(async () => (await vision(page))?.perception?.status ?? '', { timeout: 35_000 }).toBe('ready');
  await expect(page.getByTestId('perception-model')).toContainText('PoseLandmarker Lite');
  await expect(page.getByTestId('perception-model')).not.toContainText('EfficientDet');
  await expect(page.getByTestId('perception-model')).toContainText('仅姿态');
  await expect(page.getByTestId('perception-model')).toContainText('GPU');
  await expect(page.getByTestId('vision-dock')).toContainText('AUTO 未开启');
  await expect(page.getByTestId('perception-status')).toHaveText('运行中');
  // Enabling perception alone must not enable AUTO or alter devices.
  expect((await snapshot(page)).autoEnabled).toBe(false);
  expect(stableDevices((await snapshot(page)).devices)).toEqual(stableDevices(beforeEnable.devices));
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('PRD-07 · replay waits for model re-init, resets epoch and preserves the full real sitting→standing→walking→sitting loop', async ({
  page,
}) => {
  test.skip(!fs.existsSync(CLIPS.sit), LOCAL_ONLY_NOTE);
  const errors = collectErrors(page);
  await gotoReady(page);
  await enterVideo(page);
  await enableAuto(page);
  await choose(page, CLIPS.sit);
  await page.getByTestId('video-play').click();
  await expect
    .poll(async () => eventTypes((await vision(page))!).filter((t) => t === 'person.sitting').length, { timeout: 25_000 })
    .toBeGreaterThanOrEqual(2);
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'ended', { timeout: 15_000 });
  await expect.poll(async () => (await vision(page))?.workerState, { timeout: 8000 }).toBe('disposed');
  const first = (await vision(page))!;
  expect(eventTypes(first)).toEqual(['person.sitting', 'person.stand_up', 'person.walking', 'person.sitting']);
  const epochBefore = first.epoch;

  // Replay: the controller now waits for the fresh model worker before
  // auto-playing, so the opening sitting action is not missed again.
  await page.getByTestId('video-replay').click();
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'playing', { timeout: 30_000 });
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'ended', { timeout: 25_000 });
  await expect.poll(async () => (await vision(page))?.workerState, { timeout: 8000 }).toBe('disposed');
  const second = (await vision(page))!;
  expect(second.epoch).toBe(epochBefore + 1);
  expect(second.perception!.trackerResets).toBeGreaterThanOrEqual(1);
  const epochEvents = second.perception!.events.filter((event) => event.epoch === second.epoch).map((event) => event.type).reverse();
  expect(epochEvents).toEqual(['person.sitting', 'person.stand_up', 'person.walking', 'person.sitting']);
  expect(second.perception!.events.every((event) => event.dispatched && event.decision?.inputMode === 'video')).toBe(true);
  expect(eventTypes(second)).not.toContain('person.left');
  expect(eventTypes(second)).not.toContain('person.lost');
  const snap = await snapshot(page);
  expect(snap.activeScene).toBe('relax');
  expect(snap.person).toMatchObject({ presence: 'present', activity: 'sitting', zone: 'sofa' });
  expect(snap.devices.light_main).toEqual({ enabled: true, brightness: 26 });
  expect(snap.devices.tv_main.enabled).toBe(true);
  expect(snap.decision.title).toBe('Person 01 坐下 · 执行休息模式');
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});
