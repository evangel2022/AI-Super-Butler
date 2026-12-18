import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const VIDEO_A = path.resolve('tests/fixtures/p1/video-a.mp4');
const VIDEO_B = path.resolve('tests/fixtures/p1/video-b.mp4');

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
  await page.waitForTimeout(1200);
}

async function snapshot(page: Page) {
  return page.evaluate(() => window.__ASB__!.snapshot());
}

/**
 * G1's SimulationClock keeps ticking continuous animation values (AC
 * currentTemperature and curtain open) while the video plays. Compare device
 * setpoints/state without those continuously simulated values when asserting
 * that video input did not reset G1.
 */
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

async function vision(page: Page) {
  return page.evaluate(() => window.__ASB__!.getVisionState());
}

async function enterVideoMode(page: Page): Promise<void> {
  await page.getByTestId('input-source-video').click();
  await expect(page.getByTestId('vision-dock')).toBeVisible();
}

async function chooseFile(page: Page, filePath: string): Promise<void> {
  await page.setInputFiles('[data-testid="video-file-input"]', filePath);
  await expect(page.getByTestId('vision-dock')).toHaveAttribute('data-phase', 'ready', { timeout: 15_000 });
}

async function setRange(page: Page, testId: string, value: number): Promise<void> {
  await page.getByTestId(testId).evaluate((element, next) => {
    const input = element as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, String(next));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

async function dropFile(page: Page, filePath: string): Promise<void> {
  const name = path.basename(filePath);
  const base64 = fs.readFileSync(filePath).toString('base64');
  await page.evaluate(
    ({ b64, fileName }) => {
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      const file = new File([bytes], fileName, { type: 'video/mp4' });
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(file);
      const target = document.querySelector('[data-testid="video-dropzone"]')!;
      for (const type of ['dragenter', 'dragover', 'drop']) {
        target.dispatchEvent(
          new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }),
        );
      }
    },
    { b64: base64, fileName: name },
  );
}

test('P1.1-01 · provenance, explicit mode switch and G1 state preservation', async ({ page }) => {
  const errors = collectErrors(page);
  await gotoReady(page);

  // Default: G1 simulation is untouched.
  await expect(page.getByTestId('brand')).toContainText('SIMULATION');
  await expect(page.getByTestId('assistant-panel')).toContainText('SIMULATION · 模拟');
  await expect(page.getByTestId('simulation-dock')).toContainText('模拟人物事件');
  await expect(page.getByTestId('vision-dock')).toHaveCount(0);
  const before = await snapshot(page);
  expect(before.inputMode).toBe('simulation');
  expect(before.autoEnabled).toBe(false);
  expect(before.timelineLength).toBe(1);

  await enterVideoMode(page);
  await expect(page.locator('.app')).toHaveAttribute('data-input-mode', 'video');
  await expect(page.getByTestId('brand')).toContainText('LOCAL VIDEO');
  await expect(page.getByTestId('brand')).not.toContainText('SIMULATION');
  await expect(page.getByTestId('assistant-panel')).toContainText('LOCAL VIDEO · 本地视频');
  await expect(page.getByTestId('assistant-panel')).toContainText('不上传、不保存帧');
  await expect(page.getByTestId('assistant-panel')).not.toContainText('SIMULATION · 模拟');
  await expect(page.getByTestId('simulation-dock')).toHaveCount(0);
  await expect(page.getByTestId('video-dropzone')).toBeVisible();
  await expect(page.getByTestId('decision-title')).toContainText('本地视频输入模式');
  await expect(page.getByTestId('decision-reason')).not.toContainText('模拟');
  await expect(page.getByTestId('decision-source')).toContainText('本地视频');

  // Explicit source switch alone must not reset G1 devices/person/AUTO/timeline.
  const afterMode = await snapshot(page);
  expect(afterMode.inputMode).toBe('video');
  expect(afterMode.autoEnabled).toBe(false);
  expect(afterMode.activeScene).toBe(before.activeScene);
  expect(afterMode.manualOverrides).toEqual(before.manualOverrides);
  expect(stableDevices(afterMode.devices)).toEqual(stableDevices(before.devices));
  expect(afterMode.person).toEqual(before.person);
  expect(afterMode.timelineLength).toBe(before.timelineLength);

  // Manual control while in video mode is recorded with video provenance.
  await page.evaluate(() =>
    window.__ASB__!.dispatch({
      id: 'e2e-video-manual',
      type: 'light.set',
      deviceId: 'light_main',
      brightness: 42,
      source: 'user',
    }),
  );
  await expect(page.getByTestId('decision-source')).toContainText('手动控制 · 视频模式');
  let snap = await snapshot(page);
  expect(snap.inputMode).toBe('video');
  expect(snap.decision.inputMode).toBe('video');
  expect(snap.decision.source).toBe('manual');
  expect(snap.devices.light_main).toEqual({ enabled: true, brightness: 42 });
  expect(snap.manualOverrides).toContain('light_main');
  expect(snap.autoEnabled).toBe(false);

  // A synthetic vision event (test-only injection; no model exists in P1.1)
  // with AUTO off must be labelled as local-video perception, never simulation.
  await page.evaluate(() =>
    window.__ASB__!.dispatch({
      id: 'e2e-vision-sit',
      type: 'person.sitting',
      source: 'vision',
    }),
  );
  await expect(page.getByTestId('decision-title')).toContainText('本地视频感知 · Person 01 坐下');
  await expect(page.getByTestId('decision-source')).toContainText('本地视频感知 · AUTO 未启用');
  await expect(page.getByTestId('decision-reason')).not.toContainText('模拟感知');
  snap = await snapshot(page);
  expect(snap.decision.inputMode).toBe('video');
  expect(snap.decision.kind).toBe('perception');
  expect(snap.person.activity).toBe('sitting');
  expect(snap.devices.light_main.brightness).toBe(42); // AUTO off → no device change
  expect(snap.autoEnabled).toBe(false);

  // Enable AUTO via the existing G1 dock; then a vision event triggers away
  // while the manual light lock is preserved.
  await page.getByTestId('mode-auto').click();
  await expect(page.getByTestId('decision-source')).toContainText('AUTO · 本地视频规则');
  await page.evaluate(() =>
    window.__ASB__!.dispatch({
      id: 'e2e-vision-left',
      type: 'person.left',
      source: 'vision',
    }),
  );
  await expect(page.getByTestId('decision-title')).toContainText('Person 01 离开 · 执行离家模式');
  await expect(page.getByTestId('decision-source')).toContainText('AUTO · 本地视频规则');
  await expect(page.getByTestId('decision-preserved')).toContainText('主灯');
  await expect(page.getByTestId('decision-reason')).toContainText('手动优先已保留');
  snap = await snapshot(page);
  expect(snap.decision.inputMode).toBe('video');
  expect(snap.autoEnabled).toBe(true);
  expect(snap.activeScene).toBe('away');
  expect(snap.manualOverrides).toEqual(['light_main']);
  expect(snap.devices.light_main).toEqual({ enabled: true, brightness: 42 });
  expect(snap.person.presence).toBe('away');
  const keptAfterVideo = {
    devices: snap.devices,
    person: snap.person,
    autoEnabled: snap.autoEnabled,
    activeScene: snap.activeScene,
    manualOverrides: snap.manualOverrides,
  };

  // Returning to simulation restores the original controls without resetting G1.
  await page.getByTestId('input-source-simulation').click();
  await expect(page.locator('.app')).toHaveAttribute('data-input-mode', 'simulation');
  await expect(page.getByTestId('brand')).toContainText('SIMULATION');
  await expect(page.getByTestId('assistant-panel')).toContainText('SIMULATION · 模拟');
  await expect(page.getByTestId('simulation-dock')).toBeVisible();
  await expect(page.getByTestId('vision-dock')).toHaveCount(0);
  await expect
    .poll(async () => page.evaluate(() => window.__ASB__!.getVisionState() ?? null))
    .toBeNull();
  snap = await snapshot(page);
  expect(snap.inputMode).toBe('simulation');
  expect(snap.autoEnabled).toBe(keptAfterVideo.autoEnabled);
  expect(snap.activeScene).toBe(keptAfterVideo.activeScene);
  expect(stableDevices(snap.devices)).toEqual(stableDevices(keptAfterVideo.devices));
  expect(snap.person).toEqual(keptAfterVideo.person);
  expect(snap.manualOverrides).toEqual(keptAfterVideo.manualOverrides);

  // Original simulation controls work again and are labelled simulation.
  await page.getByTestId('sim-entered').click();
  await expect(page.getByTestId('decision-title')).toContainText('Person 01 进入 · 执行回家模式');
  await expect(page.getByTestId('decision-source')).toContainText('AUTO · 本地规则');
  snap = await snapshot(page);
  expect(snap.decision.inputMode).toBe('simulation');
  expect(snap.decision.source).toBe('auto');
  expect(snap.activeScene).toBe('home');
  expect(snap.devices.light_main.brightness).toBe(42); // manual lock still respected
  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('P1.1-02 · file selection, 5 FPS rVFC sampling, pause/resume, seek epoch and configurable FPS', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await gotoReady(page);
  const g1Before = await snapshot(page);
  await enterVideoMode(page);
  await chooseFile(page, VIDEO_A);

  let state = await vision(page);
  expect(state).not.toBeNull();
  expect(state!.fileName).toBe('video-a.mp4');
  expect(state!.phase).toBe('ready');
  expect(state!.durationMs).toBeGreaterThan(4500);
  expect(state!.durationMs).toBeLessThan(5500);
  expect(state!.width).toBe(640);
  expect(state!.height).toBe(360);
  expect(state!.epoch).toBe(0);
  expect(state!.lastFrameSeq).toBe(0);
  expect(state!.samplerMode).toBe('rvfc');
  expect(state!.objectUrlActive).toBe(true);
  expect(state!.workerState).toBe('idle');
  await expect(page.getByTestId('video-filename')).toHaveText('video-a.mp4');
  await expect(page.getByTestId('video-duration')).toContainText('0:0');

  await page.getByTestId('video-play').click();
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'playing');
  await expect
    .poll(async () => (await vision(page))?.sampler?.samples ?? 0, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(3);

  const first = (await vision(page))!;
  await page.waitForTimeout(1500);
  const second = (await vision(page))!;
  expect(second.samplerMode).toBe('rvfc');
  expect(second.timestampSource).toBe('mediaTime');
  expect(second.samplingFps).toBe(5);
  expect(second.sampler!.samples).toBeGreaterThan(first.sampler!.samples);
  expect(second.lastFrameSeq).toBeGreaterThan(first.lastFrameSeq);
  expect(second.sampler!.lastPtsMs).not.toBeNull();
  expect(Number.isFinite(second.sampler!.lastPtsMs)).toBe(true);
  expect(second.sampler!.lastPtsMs!).toBeGreaterThanOrEqual(0);
  // Default 5 FPS in steady state (allow frame-boundary jitter).
  const avgInterval =
    (second.sampler!.lastPtsMs! - first.sampler!.lastPtsMs!) /
    (second.lastFrameSeq - first.lastFrameSeq);
  expect(avgInterval).toBeGreaterThan(150);
  expect(avgInterval).toBeLessThan(280);
  expect(second.pipeline!.inFlight).toBe(0);
  expect(second.pipeline!.pendingLatest).toBe(0);
  expect(second.pipeline!.queueDepth).toBeLessThanOrEqual(2);
  expect(second.pipeline!.bitmapsInDoubt).toBe(0);
  expect(second.pipeline!.bitmapsCreated).toBe(
    second.pipeline!.bitmapsClosedMain + second.pipeline!.bitmapsClosedWorker,
  );
  expect(second.pipeline!.lastAck?.timestampSource).toBe('mediaTime');
  expect(second.pipeline!.lastAck?.width).toBe(640);
  expect(second.pipeline!.lastAck?.height).toBe(360);
  expect(second.pipeline!.lastAck?.bitmapClosed).toBe(true);
  expect(second.workerState).toBe('ready');

  // Pause: no new samples, current time stops, epoch unchanged; then resume.
  const beforePause = (await vision(page))!;
  await page.getByTestId('video-play').click();
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'paused');
  await page.waitForTimeout(350);
  const pausedAt = (await vision(page))!;
  await page.waitForTimeout(800);
  const pausedLater = (await vision(page))!;
  expect(pausedAt.phase).toBe('paused');
  expect(pausedLater.sampler!.samples).toBe(pausedAt.sampler!.samples);
  expect(pausedLater.epoch).toBe(beforePause.epoch);
  expect(Math.abs(pausedLater.currentTimeMs - pausedAt.currentTimeMs)).toBeLessThan(120);
  await expect
    .poll(async () => (await vision(page))?.pipeline?.queueDepth ?? -1, { timeout: 5000 })
    .toBe(0);

  await page.getByTestId('video-play').click();
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'playing');
  await expect
    .poll(async () => (await vision(page))?.sampler?.samples ?? 0, { timeout: 6000 })
    .toBeGreaterThan(pausedLater.sampler!.samples);
  const resumed = (await vision(page))!;
  expect(resumed.epoch).toBe(pausedLater.epoch);
  expect(resumed.lastFrameSeq).toBeGreaterThan(pausedLater.lastFrameSeq);

  // Seek creates a new epoch synchronously; old epoch frames/results are dropped.
  const beforeSeek = (await vision(page))!;
  await setRange(page, 'video-seek', 3000);
  await expect.poll(async () => (await vision(page))?.epoch ?? 0, { timeout: 5000 }).toBe(beforeSeek.epoch + 1);
  await expect
    .poll(async () => (await vision(page))?.sampler?.samples ?? 0, { timeout: 6000 })
    .toBeGreaterThan(beforeSeek.sampler!.samples);
  await page.waitForTimeout(450);
  const afterSeek = (await vision(page))!;
  expect(afterSeek.epoch).toBe(beforeSeek.epoch + 1);
  expect(afterSeek.phase).toBe('playing');
  expect(afterSeek.lastFrameSeq).toBeGreaterThan(beforeSeek.lastFrameSeq);
  expect(afterSeek.currentTimeMs).toBeGreaterThan(2700);
  expect(afterSeek.timestampSource).toBe('mediaTime');
  expect(afterSeek.pipeline!.queueDepth).toBeLessThanOrEqual(2);
  expect(afterSeek.pipeline!.inFlight).toBeLessThanOrEqual(1);
  expect(afterSeek.pipeline!.pendingLatest).toBeLessThanOrEqual(1);
  expect(afterSeek.pipeline!.bitmapsInDoubt).toBe(0);

  // Configurable sampling: 10 FPS then 2 FPS; interval gates reflect the change.
  await page.getByTestId('video-sampling-fps').selectOption('10');
  expect((await vision(page))!.samplingFps).toBe(10);
  await expect
    .poll(async () => (await vision(page))?.sampler?.lastIntervalMs ?? 999, { timeout: 5000 })
    .toBeLessThan(180);
  await page.getByTestId('video-sampling-fps').selectOption('2');
  expect((await vision(page))!.samplingFps).toBe(2);
  await expect
    .poll(async () => (await vision(page))?.sampler?.lastIntervalMs ?? 0, { timeout: 5000 })
    .toBeGreaterThan(350);

  // P1.1 video input must never generate person events or touch G1 devices itself.
  const g1After = await snapshot(page);
  expect(g1After.autoEnabled).toBe(false);
  expect(g1After.activeScene).toBe(g1Before.activeScene);
  expect(stableDevices(g1After.devices)).toEqual(stableDevices(g1Before.devices));
  expect(g1After.person).toEqual(g1Before.person);
  expect(g1After.timelineLength).toBe(g1Before.timelineLength);
  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('P1.1-03 · drag-and-drop, stop, rapid seek churn and video switching', async ({ page }) => {
  const errors = collectErrors(page);
  await gotoReady(page);
  await enterVideoMode(page);

  await dropFile(page, VIDEO_B);
  await expect(page.getByTestId('vision-dock')).toHaveAttribute('data-phase', 'ready', { timeout: 15_000 });
  await expect(page.getByTestId('video-filename')).toHaveText('video-b.mp4');
  let state = (await vision(page))!;
  expect(state.durationMs).toBeGreaterThan(2500);
  expect(state.durationMs).toBeLessThan(3500);
  expect(state.epoch).toBe(0);
  const sessionB = state.sessionId;
  expect(sessionB).not.toBeNull();

  await page.getByTestId('video-play').click();
  await expect
    .poll(async () => (await vision(page))?.sampler?.samples ?? 0, { timeout: 8000 })
    .toBeGreaterThanOrEqual(2);
  const beforeStop = (await vision(page))!;

  await page.getByTestId('video-stop').click();
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'ready');
  const stopped = (await vision(page))!;
  expect(stopped.epoch).toBe(beforeStop.epoch + 1);
  expect(stopped.lastFrameSeq).toBeGreaterThanOrEqual(beforeStop.lastFrameSeq);
  expect(stopped.currentTimeMs).toBeLessThanOrEqual(160);
  await page.waitForTimeout(450);
  const stoppedLater = (await vision(page))!;
  expect(stoppedLater.sampler!.samples).toBe(stopped.sampler!.samples);
  expect(stoppedLater.phase).toBe('ready');

  // Resume and apply rapid seeks; epoch must advance and queues must stay bounded.
  await page.getByTestId('video-play').click();
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'playing');
  const beforeChurn = (await vision(page))!;
  await setRange(page, 'video-seek', 900);
  await page.waitForTimeout(40);
  await setRange(page, 'video-seek', 2200);
  await page.waitForTimeout(40);
  await setRange(page, 'video-seek', 600);
  await expect
    .poll(async () => (await vision(page))?.epoch ?? 0, { timeout: 5000 })
    .toBeGreaterThanOrEqual(beforeChurn.epoch + 3);
  await expect
    .poll(async () => (await vision(page))?.sampler?.samples ?? 0, { timeout: 6000 })
    .toBeGreaterThan(beforeChurn.sampler!.samples);
  await page.waitForTimeout(400);
  const churned = (await vision(page))!;
  expect(churned.pipeline!.queueDepth).toBeLessThanOrEqual(2);
  expect(churned.pipeline!.inFlight).toBeLessThanOrEqual(1);
  expect(churned.pipeline!.pendingLatest).toBeLessThanOrEqual(1);
  expect(churned.pipeline!.bitmapsInDoubt).toBe(0);
  expect(churned.workerState).toBe('ready');
  expect(churned.pipeline!.bitmapsCreated).toBe(
    churned.pipeline!.bitmapsClosedMain + churned.pipeline!.bitmapsClosedWorker,
  );
  await page.getByTestId('video-play').click(); // pause before switching
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'paused');

  // Switching to another file creates a new session/epoch/sequence and releases old runtime.
  await chooseFile(page, VIDEO_A);
  await expect(page.getByTestId('video-filename')).toHaveText('video-a.mp4');
  state = (await vision(page))!;
  expect(state.sessionId).not.toBe(sessionB);
  expect(state.epoch).toBe(0);
  expect(state.lastFrameSeq).toBe(0);
  expect(state.sampler!.samples).toBe(0);
  expect(state.durationMs).toBeGreaterThan(4500);
  expect(state.objectUrlActive).toBe(true);
  expect(state.workerState).toBe('idle');
  await expect(page.getByTestId('video-phase')).toContainText('就绪');

  await page.getByTestId('video-play').click();
  await expect
    .poll(async () => (await vision(page))?.pipeline?.acked ?? 0, { timeout: 8000 })
    .toBeGreaterThanOrEqual(1);
  const switchedPlaying = (await vision(page))!;
  expect(switchedPlaying.epoch).toBe(0);
  expect(switchedPlaying.pipeline!.state).toBe('ready');
  expect(switchedPlaying.pipeline!.inFlight).toBe(0);
  expect(switchedPlaying.pipeline!.bitmapsInDoubt).toBe(0);
  await page.getByTestId('video-play').click(); // pause

  // Switch back to simulation; video panel unmounts and cleanup runs without page errors.
  await page.getByTestId('input-source-simulation').click();
  await expect(page.getByTestId('vision-dock')).toHaveCount(0);
  await expect(page.getByTestId('simulation-dock')).toBeVisible();
  await expect.poll(async () => page.evaluate(() => window.__ASB__!.getVisionState() ?? null)).toBeNull();
  expect(errors.pageErrors).toEqual([]);
});

test('P1.1-04 · video end releases Object URL / Worker / bitmaps, replay creates a new epoch, and bad files show clear errors', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await gotoReady(page);
  await enterVideoMode(page);
  await chooseFile(page, VIDEO_A);
  await page.getByTestId('video-play').click();
  await expect
    .poll(async () => (await vision(page))?.sampler?.samples ?? 0, { timeout: 8000 })
    .toBeGreaterThanOrEqual(3);

  // Jump close to the end and let the video finish naturally.
  await setRange(page, 'video-seek', 4200);
  await expect
    .poll(async () => (await vision(page))?.phase, { timeout: 12_000 })
    .toBe('ended');
  await expect(page.getByTestId('video-ended-state')).toBeVisible();
  await expect
    .poll(async () => (await vision(page))?.workerState, { timeout: 6000 })
    .toBe('disposed');
  await expect.poll(async () => (await vision(page))?.objectUrlActive, { timeout: 5000 }).toBe(false);

  const ended = (await vision(page))!;
  expect(ended.fileName).toBe('video-a.mp4');
  expect(ended.phase).toBe('ended');
  expect(ended.pipeline!.state).toBe('disposed');
  expect(ended.pipeline!.inFlight).toBe(0);
  expect(ended.pipeline!.pendingLatest).toBe(0);
  expect(ended.pipeline!.queueDepth).toBe(0);
  expect(ended.pipeline!.bitmapsInDoubt).toBe(0);
  expect(ended.pipeline!.bitmapsCreated).toBeGreaterThan(0);
  expect(ended.pipeline!.bitmapsCreated).toBe(
    ended.pipeline!.bitmapsClosedMain + ended.pipeline!.bitmapsClosedWorker,
  );
  expect(await page.getByTestId('video-element').getAttribute('src')).toBeNull();
  await expect(page.getByTestId('video-replay')).toBeVisible();
  const endedEpoch = ended.epoch;
  const endedSeq = ended.lastFrameSeq;
  const endedSamples = ended.sampler!.samples;
  await page.waitForTimeout(550);
  const endedLater = (await vision(page))!;
  expect(endedLater.sampler!.samples).toBe(endedSamples); // no sampling after release

  // Replay: same file/session, new epoch, frameSeq stays monotonic, resources re-created.
  await page.getByTestId('video-replay').click();
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'playing');
  await expect
    .poll(async () => (await vision(page))?.sampler?.samples ?? 0, { timeout: 8000 })
    .toBeGreaterThan(endedSamples);
  await expect
    .poll(async () => (await vision(page))?.epoch ?? 0, { timeout: 5000 })
    .toBe(endedEpoch + 1);
  const replayed = (await vision(page))!;
  expect(replayed.epoch).toBe(endedEpoch + 1);
  expect(replayed.lastFrameSeq).toBeGreaterThan(endedSeq);
  expect(replayed.objectUrlActive).toBe(true);
  expect(replayed.workerState).toBe('ready');
  expect(replayed.pipeline!.state).toBe('ready');
  expect(replayed.pipeline!.inFlight).toBe(0);
  await expect(page.getByTestId('video-ended-state')).toHaveCount(0);
  await page.getByTestId('video-play').click(); // pause
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'paused');

  // Wrong type: explicit validation error; the existing loaded video is kept.
  await page.setInputFiles('[data-testid="video-file-input"]', {
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('not a video'),
  });
  await expect(page.getByTestId('video-error')).toContainText('仅支持本地 MP4');
  let invalid = (await vision(page))!;
  expect(invalid.error?.code).toBe('unsupported_type');
  expect(invalid.objectUrlActive).toBe(true);
  expect(invalid.phase).toBe('paused');

  // Corrupt .mp4: metadata/decode error; loaded video/object URL/resources are released.
  await page.setInputFiles('[data-testid="video-file-input"]', {
    name: 'broken.mp4',
    mimeType: 'video/mp4',
    buffer: Buffer.from('this is definitely not a valid mp4 container'),
  });
  await expect
    .poll(async () => (await vision(page))?.phase, { timeout: 15_000 })
    .toBe('error');
  await expect(page.getByTestId('video-error')).toBeVisible();
  await expect.poll(async () => (await vision(page))?.objectUrlActive, { timeout: 5000 }).toBe(false);
  const broken = (await vision(page))!;
  expect(['decode_error', 'unsupported_codec', 'metadata_timeout', 'unknown']).toContain(
    broken.error?.code,
  );
  expect(broken.error?.message.length ?? 0).toBeGreaterThan(0);
  expect(broken.workerState).toBe('idle');
  expect(await page.getByTestId('video-element').getAttribute('src')).toBeNull();
  expect(broken.pipeline).toBeNull();

  // G1/3D remain usable and switching back to simulation works after video errors.
  await expect(page.locator('.app')).toHaveAttribute('data-scene-ready', 'true');
  await page.getByTestId('input-source-simulation').click();
  await expect(page.getByTestId('brand')).toContainText('SIMULATION');
  await expect(page.getByTestId('simulation-dock')).toBeVisible();
  await page.getByTestId('sim-entered').click();
  await expect(page.getByTestId('decision-title')).toContainText('Person 01 进入');
  expect(errors.pageErrors).toEqual([]);
});

test('P1.1-05 · slow Worker: latest-wins backpressure, bounded queue and clean drain', async ({ page }) => {
  const errors = collectErrors(page);
  await gotoReady(page, '?p1WorkerDelayMs=260');
  await enterVideoMode(page);
  await chooseFile(page, VIDEO_A);
  await page.getByTestId('video-play').click();
  await expect
    .poll(async () => (await vision(page))?.pipeline?.droppedBusy ?? 0, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(1);
  await page.waitForTimeout(600);

  const busy = (await vision(page))!;
  expect(busy.samplerMode).toBe('rvfc');
  expect(busy.workerState).toBe('ready');
  expect(busy.pipeline!.inFlight).toBeLessThanOrEqual(1);
  expect(busy.pipeline!.pendingLatest).toBeLessThanOrEqual(1);
  expect(busy.pipeline!.queueDepth).toBeLessThanOrEqual(2);
  expect(busy.pipeline!.droppedBusy).toBeGreaterThanOrEqual(1);
  expect(busy.pipeline!.sampled).toBeGreaterThan(busy.pipeline!.acked);
  await expect(page.getByTestId('video-dropped-count')).not.toHaveText('0');

  // Pause sampling; the latest pending frame must drain/ack, queue must reach zero.
  await page.getByTestId('video-play').click();
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'paused');
  await expect
    .poll(async () => (await vision(page))?.pipeline?.queueDepth ?? -1, { timeout: 5000 })
    .toBe(0);
  const drained = (await vision(page))!;
  expect(drained.pipeline!.inFlight).toBe(0);
  expect(drained.pipeline!.pendingLatest).toBe(0);
  expect(drained.pipeline!.bitmapsInDoubt).toBe(0);
  expect(drained.pipeline!.bitmapsCreated).toBe(
    drained.pipeline!.bitmapsClosedMain + drained.pipeline!.bitmapsClosedWorker,
  );
  // G1 stays untouched by video backpressure.
  const snap = await snapshot(page);
  expect(snap.autoEnabled).toBe(false);
  expect(snap.timelineLength).toBe(1);
  expect(errors.pageErrors).toEqual([]);
});

test('P1.1-06 · controlled rAF/currentTime fallback is explicit, labelled and functional', async ({ page }) => {
  const errors = collectErrors(page);
  await gotoReady(page, '?p1Fallback=1');
  await enterVideoMode(page);
  await chooseFile(page, VIDEO_A);
  await page.getByTestId('video-play').click();
  await expect
    .poll(async () => (await vision(page))?.sampler?.samples ?? 0, { timeout: 8000 })
    .toBeGreaterThanOrEqual(2);

  const state = (await vision(page))!;
  expect(state.samplerMode).toBe('raf-fallback');
  expect(state.timestampSource).toBe('currentTime-fallback');
  expect(state.fallbackRequired).toBe(false);
  expect(state.fallbackReason).toContain('currentTime');
  expect(state.pipeline!.lastAck?.timestampSource).toBe('currentTime-fallback');
  expect(state.sampler!.lastSource).toBe('currentTime-fallback');
  expect(state.sampler!.lastPtsMs).not.toBeNull();
  expect(state.sampler!.lastPtsMs!).toBeGreaterThanOrEqual(0);
  await expect(page.getByTestId('video-fallback-active')).toBeVisible();
  await expect(page.getByTestId('video-fallback-active')).toContainText('currentTime');
  await expect(page.getByTestId('video-timestamp-source')).toContainText('估算');
  await expect(page.getByTestId('video-sampler-mode')).toContainText('降级');

  await page.getByTestId('video-play').click();
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'paused');
  expect(errors.pageErrors).toEqual([]);

  // Simulated "browser without rVFC": sampling must NOT start silently. The
  // clear fallback-required banner requires explicit opt-in, after which the
  // fallback is active and labelled as currentTime-estimated.
  const page2 = await page.context().newPage();
  // This is a second page; make it the foreground tab so rAF-based fallback
  // is not subject to background-tab throttling (product-readiness hardening).
  await page2.bringToFront();
  await gotoReady(page2, '?p1DisableRvfc=1');
  await page2.waitForFunction(() => document.visibilityState === 'visible', null, { timeout: 5000 });
  await enterVideoMode(page2);
  await chooseFile(page2, VIDEO_A);
  await page2.getByTestId('video-play').click();
  await expect(page2.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'playing');
  await expect(page2.getByTestId('video-fallback-required')).toBeVisible();
  await expect(page2.getByTestId('video-fallback-required')).toContainText('采样未启动');
  await expect(page2.getByTestId('video-enable-fallback')).toBeVisible();
  await page2.waitForTimeout(450);
  const unconsented = (await vision(page2))!;
  expect(unconsented.samplerMode).toBe('unavailable');
  expect(unconsented.fallbackRequired).toBe(true);
  expect(unconsented.sampler!.samples).toBe(0);
  expect(unconsented.pipeline!.sent).toBe(0);
  await expect(page2.getByTestId('video-sampled-count')).toHaveText('0');

  // Deterministic window: with sampling still unconsented (0 samples), rewind
  // the playhead so enabling the fallback has the full clip to sample. Seeking
  // must not silently start sampling before consent.
  await setRange(page2, 'video-seek', 0);
  await page2.waitForTimeout(200);
  const rewound = (await vision(page2))!;
  expect(rewound.sampler!.samples).toBe(0);
  expect(rewound.fallbackRequired).toBe(true);
  expect(rewound.samplerMode).toBe('unavailable');

  await page2.getByTestId('video-enable-fallback').click();
  await expect
    .poll(async () => (await vision(page2))?.sampler?.samples ?? 0, { timeout: 15_000 })
    .toBeGreaterThanOrEqual(2);
  const consented = (await vision(page2))!;
  expect(consented.samplerMode).toBe('raf-fallback');
  expect(consented.timestampSource).toBe('currentTime-fallback');
  expect(consented.fallbackRequired).toBe(false);
  await expect(page2.getByTestId('video-fallback-active')).toBeVisible();
  await expect(page2.getByTestId('video-fallback-required')).toHaveCount(0);
  await expect(page2.getByTestId('video-timestamp-source')).toContainText('估算');
  await page2.getByTestId('video-play').click();
  await expect(page2.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'paused');
  await page2.close();
});

test('P1.1-07 · Worker crash (timeout) and Worker init failure are isolated and release resources', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await gotoReady(page, '?p1WorkerFail=crash&p1WorkerTimeoutMs=500');
  await enterVideoMode(page);
  await chooseFile(page, VIDEO_A);
  await page.getByTestId('video-play').click();
  await expect(page.getByTestId('video-worker-error')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'paused');
  const crashed = (await vision(page))!;
  expect(crashed.pipeline!.state).toBe('error');
  expect(crashed.pipeline!.timeouts).toBeGreaterThanOrEqual(1);
  expect(crashed.workerState).toBe('error');
  expect(crashed.workerError).toBeTruthy();
  expect(crashed.pipeline!.inFlight).toBe(0);
  expect(crashed.pipeline!.pendingLatest).toBe(0);
  expect(crashed.pipeline!.queueDepth).toBe(0);
  expect(crashed.pipeline!.bitmapsInDoubt).toBeGreaterThanOrEqual(1);
  expect(crashed.sampler!.samples).toBeGreaterThanOrEqual(1);
  await expect(page.getByTestId('video-retry-worker')).toBeVisible();

  // G1 and the 3D room remain intact; simulation mode can be restored.
  const snap = await snapshot(page);
  expect(snap.autoEnabled).toBe(false);
  expect(snap.timelineLength).toBe(1);
  await expect(page.locator('.app')).toHaveAttribute('data-scene-ready', 'true');
  await page.getByTestId('input-source-simulation').click();
  await expect(page.getByTestId('simulation-dock')).toBeVisible();
  await expect(page.getByTestId('vision-dock')).toHaveCount(0);

  // Separate page: worker init failure must not block video playback or G1.
  const page2 = await page.context().newPage();
  const errors2 = collectErrors(page2);
  await gotoReady(page2, '?p1WorkerFail=init-error');
  await enterVideoMode(page2);
  await chooseFile(page2, VIDEO_A);
  await page2.getByTestId('video-play').click();
  await expect(page2.getByTestId('video-worker-error')).toBeVisible({ timeout: 8000 });
  await expect(page2.locator('[data-testid="vision-dock"]')).toHaveAttribute('data-phase', 'playing');
  const initFailed = (await vision(page2))!;
  expect(initFailed.workerState).toBe('error');
  expect(initFailed.workerError).toBeTruthy();
  expect(initFailed.pipeline!.state).toBe('error');
  expect(initFailed.sampler!.samples).toBe(0);
  expect(initFailed.pipeline!.acked).toBe(0);
  expect(initFailed.pipeline!.queueDepth).toBe(0);
  expect(initFailed.phase).toBe('playing');
  await expect(page2.getByTestId('video-worker-error')).toContainText('帧 Worker 不可用');
  await page2.getByTestId('input-source-simulation').click();
  await expect(page2.getByTestId('brand')).toContainText('SIMULATION');
  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors2.pageErrors).toEqual([]);
  await page2.close();
});
