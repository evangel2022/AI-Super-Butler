import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const CLIPS = {
  sit: path.resolve('tests/fixtures/p1/real/person-sit-stand-720p.mp4'),
  enter: path.resolve('tests/fixtures/p1/real/person-enter-leave-720p.mp4'),
  walk1080: path.resolve('tests/fixtures/p1/real/person-walk-1080p.mp4'),
  synthetic: path.resolve('tests/fixtures/p1/video-a.mp4'),
};
const LOCAL_ONLY_NOTE =
  'local-only Mixkit real fixtures are not present (excluded from the public release); see tests/fixtures/p1/real/SOURCES.md';

function collectErrors(page: Page): { consoleErrors: string[]; pageErrors: string[] } {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  return { consoleErrors, pageErrors };
}

async function gotoReady(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query}`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.app')).toHaveAttribute('data-scene-ready', 'true', { timeout: 90_000 });
  await expect(page.locator('.app')).toHaveAttribute('data-person-ready', 'true', { timeout: 90_000 });
  await expect(page.getByTestId('loading-overlay')).toHaveCount(0, { timeout: 20_000 });
  await page.waitForTimeout(1000);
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

/** Ignore continuously simulated ambient fields (AC current temp, curtain open). */
function stableDevices(
  devices: Awaited<ReturnType<typeof snapshot>>['devices'],
): Awaited<ReturnType<typeof snapshot>>['devices'] {
  return {
    ...devices,
    ac_main: { ...devices.ac_main, currentTemperature: 0 },
    curtain_left: { ...devices.curtain_left, open: 0 },
    curtain_right: { ...devices.curtain_right, open: 0 },
  };
}

function eventTypes(state: NonNullable<Awaited<ReturnType<typeof vision>>>): string[] {
  return (state.perception?.events ?? []).map((event) => event.type).reverse();
}

async function enableAuto(page: Page): Promise<void> {
  await page.getByTestId('mode-auto').click();
  await expect.poll(async () => (await snapshot(page)).autoEnabled, { timeout: 5000 }).toBe(true);
}

async function enterVideoMode(page: Page): Promise<void> {
  await page.getByTestId('input-source-video').click();
  await expect(page.getByTestId('vision-dock')).toBeVisible();
}

async function chooseRealClip(page: Page, filePath: string, explicitPerception = false): Promise<void> {
  await page.setInputFiles('[data-testid="video-file-input"]', filePath);
  await expect(page.getByTestId('vision-dock')).toHaveAttribute('data-phase', 'ready', { timeout: 15_000 });
  if (explicitPerception) {
    await expect(page.getByTestId('perception-enable')).toBeVisible({ timeout: 5000 });
    await page.getByTestId('perception-enable').click();
  }
  await expect
    .poll(async () => (await vision(page))?.perception?.status ?? '', { timeout: 35_000 })
    .toBe('ready');
}

test('P1.2–P1.4-01 · real 720p sofa clip: sitting→stand_up→walking→sitting drives relax→home→relax and 3D sitting', async ({
  page,
}) => {
  test.skip(!fs.existsSync(CLIPS.sit), LOCAL_ONLY_NOTE);
  const errors = collectErrors(page);
  await gotoReady(page);
  await enterVideoMode(page);
  await enableAuto(page);
  await chooseRealClip(page, CLIPS.sit);

  // Real local model (not mock): pose-only release (EfficientDet-Lite0 removed for license clarity).
  const ready = (await vision(page))!;
  expect(ready.perception!.status).toBe('ready');
  expect(ready.perception!.model?.detectorEnabled).toBe(false);
  expect(ready.perception!.model?.delegate).toBe('GPU');
  expect(ready.perception!.config?.poseModel).toBe('pose_landmarker_lite.task');
  expect(ready.perception!.config?.detectorModel).toBeNull();
  await expect(page.getByTestId('perception-model')).toContainText('PoseLandmarker Lite');
  await expect(page.getByTestId('perception-model')).not.toContainText('EfficientDet');
  await expect(page.getByTestId('perception-model')).toContainText('本地姿态推理');
  await expect(page.getByTestId('vision-overlay')).toBeVisible();

  await page.getByTestId('video-play').click();
  await expect
    .poll(async () => eventTypes((await vision(page))!).join(','), { timeout: 25_000 })
    .toContain('person.sitting,person.stand_up,person.walking');
  await expect
    .poll(async () => eventTypes((await vision(page))!).filter((t) => t === 'person.sitting').length, {
      timeout: 20_000,
    })
    .toBeGreaterThanOrEqual(2);
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'ended', {
    timeout: 20_000,
  });
  const final = (await vision(page))!;
  const types = eventTypes(final);
  expect(types.slice(0, 4)).toEqual([
    'person.sitting',
    'person.stand_up',
    'person.walking',
    'person.sitting',
  ]);
  expect(types).not.toContain('person.left');
  expect(final.perception!.events.every((event) => event.dispatched)).toBe(true);
  expect(final.perception!.events.every((event) => event.decision?.inputMode === 'video')).toBe(true);
  const byType = new Map(final.perception!.events.map((event) => [event.type, event]));
  expect(final.perception!.events[0]!.type).toBe('person.sitting');
  expect(final.perception!.events[0]!.decision?.title).toBe('Person 01 坐下 · 执行休息模式');
  expect(final.perception!.events[0]!.decision?.source).toBe('auto');
  expect(final.perception!.inference.poseMs.count).toBeGreaterThanOrEqual(10);
  expect(final.perception!.inference.totalMs.p50).toBeGreaterThan(0);

  // G1 state/device closed loop: final sitting → relax; manual overrides none.
  const snap = await snapshot(page);
  expect(snap.autoEnabled).toBe(true);
  expect(snap.activeScene).toBe('relax');
  expect(snap.person).toMatchObject({ presence: 'present', activity: 'sitting', zone: 'sofa' });
  expect(snap.devices.light_main).toEqual({ enabled: true, brightness: 26 });
  expect(snap.devices.light_floor).toEqual({ enabled: true, brightness: 88 });
  expect(snap.devices.tv_main.enabled).toBe(true);
  expect(snap.devices.ac_main.temperature).toBe(25);
  expect(snap.devices.curtain_left.targetOpen).toBeCloseTo(0.42, 2);
  expect(snap.manualOverrides).toEqual([]);
  expect(snap.decision.title).toBe('Person 01 坐下 · 执行休息模式');
  expect(snap.decision.source).toBe('auto');
  expect(snap.decision.inputMode).toBe('video');
  await expect(page.getByTestId('decision-source')).toContainText('AUTO · 本地视频规则');
  await expect(page.getByTestId('person-source-tag')).toContainText('LOCAL VIDEO · 本地视频');
  await expect(page.getByTestId('brand')).toContainText('LOCAL VIDEO');
  await expect(page.getByTestId('visual-event-row')).toHaveCount(4);
  // The last sampled frame can be a transient standing pose after the final
  // sitting event; the semantic event log + G1 state remain authoritative.
  await expect(page.getByTestId('perception-current')).toContainText('人物 在场');
  await expect(page.getByTestId('perception-current')).toContainText('trk-1');
  await expect(page.locator('[data-testid="vision-overlay"]')).toHaveAttribute('data-has-person', 'true');

  // 3D avatar follows G1 state via existing Person.tsx (no 3D code changed).
  await expect
    .poll(async () => {
      const r = await runtime(page);
      return r.visible && r.phase === 'sitting' && /Sit/.test(r.clip);
    }, { timeout: 20_000 })
    .toBe(true);
  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('P1.2–P1.4-02 · real 720p doorway clip: entered→walking→left drives home→away and hides 3D avatar', async ({
  page,
}) => {
  test.skip(!fs.existsSync(CLIPS.enter), LOCAL_ONLY_NOTE);
  const errors = collectErrors(page);
  await gotoReady(page);
  await enterVideoMode(page);
  await enableAuto(page);
  await chooseRealClip(page, CLIPS.enter);
  await page.getByTestId('video-play').click();

  await expect
    .poll(async () => eventTypes((await vision(page))!).join(','), { timeout: 25_000 })
    .toContain('person.entered,person.walking');
  await expect
    .poll(async () => (await vision(page))?.perception?.events?.some((event) => event.type === 'person.left') ?? false, {
      timeout: 30_000,
    })
    .toBe(true);
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'ended', {
    timeout: 15_000,
  });
  const final = (await vision(page))!;
  const types = eventTypes(final);
  expect(types.slice(0, 3)).toEqual(['person.entered', 'person.walking', 'person.left']);
  expect(types).not.toContain('person.sitting');
  expect(types).not.toContain('person.lost');
  expect(final.perception!.events.every((event) => event.dispatched)).toBe(true);
  expect(final.perception!.events.every((event) => event.decision?.inputMode === 'video')).toBe(true);

  // G1 closed loop: entered/walking keep/add home, exit → away closes devices/curtains/TV.
  const snap = await snapshot(page);
  expect(snap.autoEnabled).toBe(true);
  expect(snap.activeScene).toBe('away');
  expect(snap.person).toMatchObject({ presence: 'away', activity: 'away', zone: 'away' });
  expect(snap.devices.light_main.enabled).toBe(false);
  expect(snap.devices.light_floor.enabled).toBe(false);
  expect(snap.devices.tv_main.enabled).toBe(false);
  expect(snap.devices.ac_main.enabled).toBe(false);
  expect(snap.devices.curtain_left.targetOpen).toBe(0);
  expect(snap.devices.curtain_right.targetOpen).toBe(0);
  expect(snap.manualOverrides).toEqual([]);
  expect(snap.decision.title).toBe('Person 01 离开 · 执行离家模式');
  expect(snap.decision.source).toBe('auto');
  expect(snap.decision.inputMode).toBe('video');
  await expect(page.getByTestId('decision-source')).toContainText('AUTO · 本地视频规则');
  await expect(page.getByTestId('visual-event-row')).toHaveCount(3);
  await expect(page.getByTestId('perception-current')).toContainText('信号暂失');

  // Existing 3D leaving path hides the avatar at the doorway.
  await expect
    .poll(async () => {
      const r = await runtime(page);
      return !r.visible && r.node === 'DOOR_OUT';
    }, { timeout: 20_000 })
    .toBe(true);
  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('P1.2–P1.4-03 · real 1080p clip plays and runs local model inference without changing G1 when AUTO is off', async ({
  page,
}) => {
  test.skip(!fs.existsSync(CLIPS.walk1080), LOCAL_ONLY_NOTE);
  const errors = collectErrors(page);
  await gotoReady(page);
  await expect(page.getByTestId('simulation-dock')).toBeVisible();
  await enterVideoMode(page);
  await chooseRealClip(page, CLIPS.walk1080, true);
  const before = await snapshot(page);
  const ready = (await vision(page))!;
  expect(ready.width).toBe(1920);
  expect(ready.height).toBe(1080);
  expect(ready.meta?.name).toBe('person-walk-1080p.mp4');
  await expect(page.getByTestId('video-meta')).toContainText('1920×1080');
  expect(ready.perception!.status).toBe('ready');
  expect(ready.perception!.model?.delegate).toBe('GPU');
  expect(ready.perception!.model?.detectorEnabled).toBe(false);

  await page.getByTestId('video-play').click();
  await expect
    .poll(
      async () => {
        const p = (await vision(page))?.perception;
        return Boolean(
          p &&
            p.framesProcessed >= 5 &&
            p.current?.track &&
            p.rawDetections.length === 0 &&
            p.rawPoseLandmarks.length === 33,
        );
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  const mid = (await vision(page))!;
  expect(mid.perception!.current).not.toBeNull();
  expect(mid.perception!.current!.track).not.toBeNull();
  expect(mid.perception!.rawPoseLandmarks.length).toBe(33);
  expect(mid.perception!.rawDetections.length).toBe(0);
  expect(mid.perception!.inference.poseMs.count).toBeGreaterThanOrEqual(5);
  expect(mid.perception!.inference.totalMs.p50).toBeGreaterThan(0);
  expect(mid.samplerMode).toBe('rvfc');
  await expect(page.getByTestId('perception-current')).toBeVisible();
  await expect(page.locator('[data-testid="vision-overlay"]')).toHaveAttribute('data-has-person', 'true');
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'ended', {
    timeout: 25_000,
  });
  await expect.poll(async () => (await vision(page))?.perception?.status, { timeout: 8000 }).toBe('stopped');

  // AUTO is off: real detections/events may update person, but devices/scene/AUTO stay untouched.
  const after = await snapshot(page);
  expect(after.autoEnabled).toBe(false);
  expect(after.activeScene).toBe(before.activeScene);
  expect(after.devices.light_main).toEqual(before.devices.light_main);
  expect(after.devices.tv_main.enabled).toBe(before.devices.tv_main.enabled);
  expect(after.manualOverrides).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('P1.2–P1.4-04 · real vision AUTO respects manual priority and hand-back', async ({ page }) => {
  test.skip(!fs.existsSync(CLIPS.sit), LOCAL_ONLY_NOTE);
  const errors = collectErrors(page);
  await gotoReady(page);
  await enterVideoMode(page);
  await enableAuto(page);
  await chooseRealClip(page, CLIPS.sit);
  // Lock the main light from video mode before the clip drives AUTO.
  await page.evaluate(() =>
    window.__ASB__!.dispatch({
      id: 'e2e-real-manual-lock',
      type: 'light.set',
      deviceId: 'light_main',
      brightness: 42,
      source: 'user',
    }),
  );
  await page.getByTestId('video-play').click();
  await expect
    .poll(async () => eventTypes((await vision(page))!).filter((t) => t === 'person.sitting').length, {
      timeout: 25_000,
    })
    .toBeGreaterThanOrEqual(2);
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'ended', {
    timeout: 15_000,
  });
  const preserved = await snapshot(page);
  expect(preserved.activeScene).toBe('relax');
  expect(preserved.devices.light_main).toEqual({ enabled: true, brightness: 42 });
  expect(preserved.manualOverrides).toEqual(['light_main']);
  expect(preserved.decision.preserved).toContain('主灯');
  expect(preserved.decision.reason).toContain('手动优先已保留');
  await expect(page.getByTestId('decision-preserved')).toContainText('主灯');
  await expect(page.getByTestId('decision-source')).toContainText('AUTO · 本地视频规则');

  // Hand back via existing G1 control: lock cleared and relax preset applied.
  await page.getByTestId('hand-back-auto').click();
  await expect.poll(async () => (await snapshot(page)).manualOverrides, { timeout: 5000 }).toEqual([]);
  const handed = await snapshot(page);
  expect(handed.activeScene).toBe('relax');
  expect(handed.devices.light_main).toEqual({ enabled: true, brightness: 26 });
  expect(handed.decision.title).toBe('手动设定已交还 AUTO');
  expect(handed.decision.inputMode).toBe('video');
  await expect(page.getByTestId('decision-source')).toContainText('AUTO · 本地视频规则');
  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('P1.2–P1.4-05 · model init/frame/crash failures are isolated, transport keeps running, and retry recovers the model', async ({
  page,
  context,
}) => {
  // --- 1) Injected model-init failure; video transport runs; retry loads the real model ---
  const errors1 = collectErrors(page);
  await gotoReady(page, '?p1ModelFail=init&p1ModelRecover=1');
  await enterVideoMode(page);
  const before = await snapshot(page);
  await page.setInputFiles('[data-testid="video-file-input"]', CLIPS.synthetic);
  await expect(page.getByTestId('vision-dock')).toHaveAttribute('data-phase', 'ready', { timeout: 15_000 });
  await expect(page.getByTestId('perception-enable')).toBeVisible({ timeout: 5000 });
  await page.getByTestId('perception-enable').click();
  await expect
    .poll(async () => (await vision(page))?.perception?.status ?? '', { timeout: 15_000 })
    .toBe('error');
  await expect(page.getByTestId('perception-error')).toBeVisible();
  await expect(page.getByTestId('perception-error')).toContainText('本地 AI 感知不可用');
  await expect(page.getByTestId('perception-retry')).toBeVisible();
  await expect(page.getByTestId('video-error')).toHaveCount(0);

  // Transport/P1.1 path still plays and acks frames despite model failure.
  await page.getByTestId('video-play').click();
  await expect
    .poll(async () => (await vision(page))?.sampler?.samples ?? 0, { timeout: 8000 })
    .toBeGreaterThanOrEqual(2);
  await expect
    .poll(async () => (await vision(page))?.pipeline?.acked ?? 0, { timeout: 8000 })
    .toBeGreaterThanOrEqual(1);
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'playing');
  expect((await vision(page))!.perception!.current).toBeNull();
  const mid = await snapshot(page);
  expect(mid.autoEnabled).toBe(false);
  expect(stableDevices(mid.devices)).toEqual(stableDevices(before.devices));
  expect(mid.timelineLength).toBe(before.timelineLength);

  // Pause, retry: recovery mode lets the real local model load on the next attempt.
  await page.getByTestId('video-play').click();
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'paused');
  await page.getByTestId('perception-retry').click();
  await expect
    .poll(async () => (await vision(page))?.perception?.status ?? '', { timeout: 35_000 })
    .toBe('ready');
  await expect(page.getByTestId('perception-error')).toHaveCount(0);
  const recovered = (await vision(page))!;
  expect(recovered.perception!.error).toBeNull();
  expect(recovered.perception!.model?.detectorEnabled).toBe(false);
  await page.getByTestId('video-play').click();
  await expect
    .poll(async () => (await vision(page))?.perception?.framesProcessed ?? 0, { timeout: 20_000 })
    .toBeGreaterThanOrEqual(2);
  await expect
    .poll(async () => (await vision(page))?.perception?.inference?.poseMs?.count ?? 0, { timeout: 8000 })
    .toBeGreaterThanOrEqual(2);
  expect(stableDevices((await snapshot(page)).devices)).toEqual(stableDevices(before.devices));
  expect((await snapshot(page)).autoEnabled).toBe(false);
  expect(errors1.pageErrors).toEqual([]);
  expect(errors1.consoleErrors).toEqual([]);

  // --- 2) Injected frame inference failure: transport continues while perception errors ---
  const page2 = await context.newPage();
  const errors2 = collectErrors(page2);
  await gotoReady(page2, '?p1ModelFail=frame');
  await enterVideoMode(page2);
  const before2 = await snapshot(page2);
  await page2.setInputFiles('[data-testid="video-file-input"]', CLIPS.synthetic);
  await expect(page2.getByTestId('vision-dock')).toHaveAttribute('data-phase', 'ready', { timeout: 15_000 });
  await expect(page2.getByTestId('perception-enable')).toBeVisible({ timeout: 5000 });
  await page2.getByTestId('perception-enable').click();
  await expect
    .poll(async () => (await vision(page2))?.perception?.status ?? '', { timeout: 35_000 })
    .toBe('ready');
  await page2.getByTestId('video-play').click();
  await expect
    .poll(async () => (await vision(page2))?.perception?.status ?? '', { timeout: 12_000 })
    .toBe('error');
  await expect(page2.getByTestId('perception-error')).toBeVisible();
  await expect(page2.getByTestId('perception-error')).toContainText('模型推理失败');
  await expect
    .poll(async () => (await vision(page2))?.sampler?.samples ?? 0, { timeout: 8000 })
    .toBeGreaterThanOrEqual(2);
  await expect(page2.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'playing');
  expect((await vision(page2))!.workerState).not.toBe('error');
  expect(stableDevices((await snapshot(page2)).devices)).toEqual(stableDevices(before2.devices));
  expect((await snapshot(page2)).timelineLength).toBe(before2.timelineLength);
  expect(errors2.pageErrors).toEqual([]);
  expect(errors2.consoleErrors).toEqual([]);
  await page2.close();

  // --- 3) Model worker crash: ack timeout surfaces as perception error only ---
  const page3 = await context.newPage();
  const errors3 = collectErrors(page3);
  await gotoReady(page3, '?p1ModelFail=crash&p1ModelTimeoutMs=900');
  await enterVideoMode(page3);
  const before3 = await snapshot(page3);
  await page3.setInputFiles('[data-testid="video-file-input"]', CLIPS.synthetic);
  await expect(page3.getByTestId('vision-dock')).toHaveAttribute('data-phase', 'ready', { timeout: 15_000 });
  await expect(page3.getByTestId('perception-enable')).toBeVisible({ timeout: 5000 });
  await page3.getByTestId('perception-enable').click();
  await expect
    .poll(async () => (await vision(page3))?.perception?.status ?? '', { timeout: 35_000 })
    .toBe('ready');
  await page3.getByTestId('video-play').click();
  await expect
    .poll(async () => (await vision(page3))?.perception?.status ?? '', { timeout: 15_000 })
    .toBe('error');
  await expect(page3.getByTestId('perception-error')).toBeVisible();
  await expect
    .poll(async () => (await vision(page3))?.sampler?.samples ?? 0, { timeout: 8000 })
    .toBeGreaterThanOrEqual(2);
  await expect(page3.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'playing');
  const v3 = (await vision(page3))!;
  expect(v3.workerState).toBe('ready'); // P1.1 transport worker is healthy
  expect(v3.pipeline?.queueDepth).toBe(0);
  expect(v3.perception!.pipeline?.inFlight).toBe(0);
  expect(stableDevices((await snapshot(page3)).devices)).toEqual(stableDevices(before3.devices));
  expect((await snapshot(page3)).timelineLength).toBe(before3.timelineLength);
  expect(errors3.pageErrors).toEqual([]);
  expect(errors3.consoleErrors).toEqual([]);
  await page3.close();
});
