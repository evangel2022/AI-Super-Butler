import { expect, test, type Page } from '@playwright/test';
import type { DeviceId } from '../../src/domain/types';

const POPOVER = '[data-testid="device-popover"]';

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

async function gotoReady(page: Page): Promise<void> {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.app')).toHaveAttribute('data-scene-ready', 'true', { timeout: 90_000 });
  await expect(page.locator('.app')).toHaveAttribute('data-person-ready', 'true', { timeout: 90_000 });
  await expect(page.getByTestId('loading-overlay')).toHaveCount(0, { timeout: 20_000 });
  await page.waitForTimeout(1400);
}

async function snapshot(page: Page) {
  return page.evaluate(() => window.__ASB__!.snapshot());
}

async function runtime(page: Page) {
  return page.evaluate(() => window.__ASB__!.getPersonRuntime());
}

async function closePopover(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await expect(page.locator(POPOVER)).toHaveCount(0);
}

async function openDevice(page: Page, id: DeviceId): Promise<void> {
  if ((await page.locator(POPOVER).count()) > 0) {
    await closePopover(page);
  }
  const point = await page.evaluate(
    (deviceId) => window.__ASB__!.getDevicePoint(deviceId as DeviceId),
    id,
  );
  expect(point, `projected point for ${id}`).not.toBeNull();
  await page.mouse.click(point!.x, point!.y);
  await expect(page.locator(POPOVER)).toHaveAttribute('data-device', id);
}

async function setRange(page: Page, testId: string, value: number): Promise<void> {
  const range = page.getByTestId(testId);
  await range.evaluate((element, next) => {
    const input = element as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, String(next));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

test('01 · first load renders the real 3D living room, all devices and simulation labels', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await gotoReady(page);

  await expect(page.getByTestId('brand')).toContainText('AI Super Butler');
  await expect(page.getByTestId('brand')).toContainText('系统在线');
  await expect(page.getByTestId('brand')).toContainText('SIMULATION');
  await expect(page.getByTestId('assistant-panel')).toContainText('SIMULATION · 模拟');
  await expect(page.getByTestId('assistant-panel')).toContainText('非真实摄像头输入');
  await expect(page.getByTestId('simulation-dock')).toContainText('模拟人物事件');
  await expect(page.getByTestId('mode-dock')).toContainText('AUTO');
  await expect(page.locator('canvas')).toHaveCount(1);

  const assetInfo = await page.evaluate(() => window.__ASB__!.getAssetInfo());
  expect(assetInfo.nodes).toEqual({
    main: true,
    floor: true,
    ac: true,
    curtainLeft: true,
    curtainRight: true,
    tv: true,
  });
  expect(Number(assetInfo.meshCount)).toBeGreaterThan(20);
  expect(Number(assetInfo.glowMeshCount)).toBeGreaterThanOrEqual(2);

  const snap = await snapshot(page);
  expect(snap.autoEnabled).toBe(false);
  expect(snap.activeScene).toBe('home');
  expect(snap.person.name).toBe('Person 01');
  expect(snap.person.presence).toBe('present');
  expect(snap.devices.light_main).toEqual({ enabled: true, brightness: 88 });
  expect(snap.decision.reason).toContain('模拟');

  const camera = await page.evaluate(() => window.__ASB__!.getCameraPosition());
  expect(camera).not.toBeNull();
  expect(camera![0]).toBeCloseTo(3.1, 1);
  expect(camera![1]).toBeCloseTo(2.0, 1);

  const renderInfo = await page.evaluate(() => window.__ASB__!.getRendererInfo());
  expect(renderInfo).not.toBeNull();
  expect(renderInfo!.calls).toBeGreaterThan(15);
  expect(renderInfo!.triangles).toBeGreaterThan(10_000);

  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});

test('02 · clicking 3D devices controls lights, AC, independent curtains and TV', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await gotoReady(page);
  const initialVisual = await page.evaluate(() => window.__ASB__!.getVisualState());
  expect(initialVisual.mainLight).toBeGreaterThan(5);
  expect(initialVisual.mainGlow).toBeGreaterThan(1);

  // Main light
  await openDevice(page, 'light_main');
  await expect(page.locator(POPOVER)).toContainText('主灯');
  await page.getByTestId('light-main-power').click();
  await expect.poll(async () => (await snapshot(page)).devices.light_main.enabled).toBe(false);
  expect((await snapshot(page)).manualOverrides).toContain('light_main');
  await expect(page.getByTestId('light-main-power')).toHaveAttribute('aria-checked', 'false');
  await page.waitForTimeout(750);
  const darkVisual = await page.evaluate(() => window.__ASB__!.getVisualState());
  expect(darkVisual.mainLight).toBeLessThan(initialVisual.mainLight * 0.35);
  expect(darkVisual.mainGlow).toBeLessThan(initialVisual.mainGlow * 0.35);
  await page.getByTestId('light-main-power').click();
  await setRange(page, 'light-main-brightness', 43);
  await expect.poll(async () => (await snapshot(page)).devices.light_main.brightness).toBe(43);
  await expect(page.getByTestId('light-main-brightness-value')).toHaveText('43%');
  await page.waitForTimeout(850);
  const dimVisual = await page.evaluate(() => window.__ASB__!.getVisualState());
  expect(dimVisual.mainLight).toBeGreaterThan(1);
  expect(dimVisual.mainLight).toBeLessThan(initialVisual.mainLight * 0.8);
  await closePopover(page);

  // Floor lamp
  await openDevice(page, 'light_floor');
  await page.getByTestId('light-floor-power').click();
  await expect.poll(async () => (await snapshot(page)).devices.light_floor.enabled).toBe(false);
  await closePopover(page);

  // Air conditioner
  await openDevice(page, 'ac_main');
  await expect(page.locator(POPOVER)).toContainText('空调');
  await page.getByTestId('ac-power').click();
  await expect.poll(async () => (await snapshot(page)).devices.ac_main.enabled).toBe(false);
  await page.getByTestId('ac-temp-plus').click();
  await setRange(page, 'ac-temperature', 28);
  await expect.poll(async () => (await snapshot(page)).devices.ac_main.temperature).toBe(28);
  const beforeTemp = (await snapshot(page)).devices.ac_main.currentTemperature;
  await page.getByTestId('ac-power').click();
  await expect.poll(async () => (await snapshot(page)).devices.ac_main.enabled).toBe(true);
  await page.waitForTimeout(2200);
  const afterAc = await snapshot(page);
  expect(afterAc.devices.ac_main.currentTemperature).toBeGreaterThan(beforeTemp + 0.2);
  await expect(page.getByTestId('ac-current-temp')).toContainText(
    afterAc.devices.ac_main.currentTemperature.toFixed(1),
  );
  await closePopover(page);

  // Curtains: close left, observe partial motion, reverse mid-flight
  await openDevice(page, 'curtain_left');
  await page.getByTestId('curtain-left-close').click();
  await expect.poll(async () => (await snapshot(page)).devices.curtain_left.targetOpen).toBe(0);
  expect((await snapshot(page)).devices.curtain_right.targetOpen).toBe(1);
  await page.waitForTimeout(430);
  const mid = (await snapshot(page)).devices.curtain_left.open;
  expect(mid).toBeGreaterThan(0.3);
  expect(mid).toBeLessThan(0.96);
  const closingVisual = await page.evaluate(() => window.__ASB__!.getVisualState());
  expect(closingVisual.curtainLeftScale).toBeGreaterThan(0.3);
  expect(closingVisual.curtainLeftScale).toBeLessThan(0.8);
  await page.getByTestId('curtain-left-open').click();
  await expect.poll(async () => (await snapshot(page)).devices.curtain_left.targetOpen).toBe(1);
  await page.waitForTimeout(360);
  const rebounded = (await snapshot(page)).devices.curtain_left.open;
  expect(rebounded).toBeGreaterThan(mid);
  await closePopover(page);

  // Right curtain independent of left
  await openDevice(page, 'curtain_right');
  await page.getByTestId('curtain-right-close').click();
  await expect.poll(async () => (await snapshot(page)).devices.curtain_right.targetOpen).toBe(0);
  expect((await snapshot(page)).devices.curtain_left.targetOpen).toBe(1);
  await closePopover(page);
  await page.evaluate(() => window.__ASB__!.advance(2.6));
  await expect.poll(async () => (await snapshot(page)).devices.curtain_left.open).toBe(1);
  await expect.poll(async () => (await snapshot(page)).devices.curtain_right.open).toBe(0);
  await page.waitForTimeout(650);
  const curtainVisual = await page.evaluate(() => window.__ASB__!.getVisualState());
  expect(curtainVisual.curtainLeftScale).toBeCloseTo(0.18, 2);
  expect(curtainVisual.curtainRightScale).toBeCloseTo(1, 2);
  expect(curtainVisual.sunIntensity).toBeLessThan(initialVisual.sunIntensity);

  // Television
  await openDevice(page, 'tv_main');
  await page.getByTestId('tv-power').click();
  await expect.poll(async () => (await snapshot(page)).devices.tv_main.enabled).toBe(true);
  await page.getByTestId('tv-content-aurora').click();
  await setRange(page, 'tv-brightness', 58);
  await expect
    .poll(async () => (await snapshot(page)).devices.tv_main)
    .toMatchObject({ enabled: true, content: 'aurora', brightness: 58 });
  await expect(page.getByTestId('tv-status')).toContainText('正在播放');
  await expect(page.getByTestId('tv-status')).toContainText('极光氛围');
  await page.waitForTimeout(700);
  const tvVisual = await page.evaluate(() => window.__ASB__!.getVisualState());
  expect(tvVisual.tvEnabled).toBe(true);
  expect(tvVisual.tvLight).toBeGreaterThan(0.8);
  await closePopover(page);

  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});

test('03 · scene modes apply coherent device states and survive rapid switching', async ({
  page,
}) => {
  await gotoReady(page);

  await page.getByTestId('mode-relax').click();
  await expect(page.getByTestId('mode-relax')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('scene-name')).toHaveText('休息模式');
  await expect.poll(async () => (await snapshot(page)).activeScene).toBe('relax');
  let s = await snapshot(page);
  expect(s.autoEnabled).toBe(false);
  expect(s.devices.light_main).toEqual({ enabled: true, brightness: 26 });
  expect(s.devices.light_floor).toEqual({ enabled: true, brightness: 88 });
  expect(s.devices.ac_main).toMatchObject({ enabled: true, temperature: 25, mode: 'cool' });
  expect(s.devices.curtain_left.targetOpen).toBe(0.42);
  expect(s.devices.curtain_right.targetOpen).toBe(0.42);
  expect(s.devices.tv_main).toEqual({ enabled: true, brightness: 72, content: 'sunset' });
  expect(s.decision.source).toBe('scene');
  await page.waitForTimeout(1750);
  s = await snapshot(page);
  expect(s.devices.curtain_left.open).toBeCloseTo(0.42, 2);
  expect(s.devices.curtain_right.open).toBeCloseTo(0.42, 2);

  await page.getByTestId('mode-sleep').click();
  await expect.poll(async () => (await snapshot(page)).activeScene).toBe('sleep');
  await expect(page.getByTestId('scene-name')).toHaveText('睡眠模式');
  s = await snapshot(page);
  expect(s.devices.light_main.enabled).toBe(false);
  expect(s.devices.light_floor.enabled).toBe(false);
  expect(s.devices.tv_main.enabled).toBe(false);
  expect(s.devices.curtain_left.targetOpen).toBe(0);
  expect(s.devices.curtain_right.targetOpen).toBe(0);
  expect(s.devices.ac_main).toMatchObject({ enabled: true, temperature: 26, mode: 'night' });
  await page.waitForTimeout(1750);
  s = await snapshot(page);
  expect(s.devices.curtain_left.open).toBe(0);
  expect(s.devices.curtain_right.open).toBe(0);

  await page.getByTestId('mode-home').click();
  await expect.poll(async () => (await snapshot(page)).activeScene).toBe('home');
  s = await snapshot(page);
  expect(s.devices.light_main).toEqual({ enabled: true, brightness: 88 });
  expect(s.devices.light_floor).toEqual({ enabled: true, brightness: 62 });
  expect(s.devices.curtain_left.targetOpen).toBe(1);
  expect(s.devices.curtain_right.targetOpen).toBe(1);
  expect(s.devices.tv_main.enabled).toBe(false);
  expect(s.devices.ac_main).toMatchObject({ enabled: true, temperature: 24, mode: 'cool' });

  // Rapid switching mid-animation: final state must be coherent.
  await page.getByTestId('mode-sleep').click();
  await page.getByTestId('mode-relax').click();
  await page.getByTestId('mode-home').click();
  await expect.poll(async () => (await snapshot(page)).activeScene).toBe('home');
  s = await snapshot(page);
  expect(s.devices.light_main.brightness).toBe(88);
  expect(s.devices.light_floor.brightness).toBe(62);
  expect(s.devices.tv_main.enabled).toBe(false);
  expect(s.devices.curtain_left.targetOpen).toBe(1);
  expect(s.devices.curtain_right.targetOpen).toBe(1);
  await page.waitForTimeout(1900);
  s = await snapshot(page);
  expect(s.devices.curtain_left.open).toBe(1);
  expect(s.devices.curtain_right.open).toBe(1);
  expect(s.devices.light_main.enabled).toBe(true);
  expect(s.devices.light_floor.enabled).toBe(true);
  await expect(page.getByTestId('mode-home')).toHaveAttribute('aria-pressed', 'true');
});

test('04 · AUTO responds to person events, animates the avatar and deduplicates repeats', async ({
  page,
}) => {
  await gotoReady(page);

  await page.getByTestId('mode-auto').click();
  await expect(page.getByTestId('mode-auto')).toHaveAttribute('aria-pressed', 'true');
  let s = await snapshot(page);
  expect(s.autoEnabled).toBe(true);
  expect(s.decision.title).toContain('AUTO');

  // Sitting → relax
  await page.getByTestId('sim-sitting').click();
  await expect.poll(async () => (await snapshot(page)).activeScene).toBe('relax');
  s = await snapshot(page);
  expect(s.person).toMatchObject({ presence: 'present', activity: 'sitting', zone: 'sofa' });
  expect(s.devices.light_main.brightness).toBe(26);
  expect(s.devices.light_floor.brightness).toBe(88);
  expect(s.devices.tv_main.enabled).toBe(true);
  expect(s.devices.curtain_left.targetOpen).toBe(0.42);
  expect(s.decision.title).toContain('休息');
  expect(s.decision.source).toBe('auto');
  await expect(page.getByTestId('decision-title')).toContainText('休息模式');
  await expect.poll(
    async () => {
      const r = await runtime(page);
      return r.visible && r.node === 'SIT' && (r.clip === 'Sit' || r.clip === 'SitIdle');
    },
    { timeout: 15_000 },
  ).toBe(true);

  // Walking from the sofa → stand up + walk + restore home
  await page.getByTestId('sim-walking').click();
  await expect.poll(async () => (await snapshot(page)).activeScene).toBe('home');
  s = await snapshot(page);
  expect(s.devices.light_main.brightness).toBe(88);
  expect(s.devices.tv_main.enabled).toBe(false);
  expect(s.decision.title).toContain('恢复回家');
  await expect.poll(
    async () => {
      const r = await runtime(page);
      return r.clip === 'Idle' && ['LIVING', 'WINDOW'].includes(r.node);
    },
    { timeout: 18_000 },
  ).toBe(true);
  await expect.poll(async () => (await snapshot(page)).person.activity).toBe('standing');

  // Leaving → away
  await page.getByTestId('sim-left').click();
  await expect.poll(async () => (await snapshot(page)).activeScene).toBe('away');
  s = await snapshot(page);
  expect(s.person).toMatchObject({ presence: 'away', activity: 'away', zone: 'away' });
  expect(s.devices.light_main.enabled).toBe(false);
  expect(s.devices.light_floor.enabled).toBe(false);
  expect(s.devices.tv_main.enabled).toBe(false);
  expect(s.devices.ac_main.enabled).toBe(false);
  expect(s.devices.curtain_left.targetOpen).toBe(0);
  expect(s.devices.curtain_right.targetOpen).toBe(0);
  expect(s.decision.title).toContain('离家');
  await expect.poll(
    async () => {
      const r = await runtime(page);
      return !r.visible && r.node === 'DOOR_OUT';
    },
    { timeout: 18_000 },
  ).toBe(true);

  // Entering from away → home + entrance walk
  await page.getByTestId('sim-entered').click();
  await expect.poll(async () => (await snapshot(page)).activeScene).toBe('home');
  s = await snapshot(page);
  expect(s.person).toMatchObject({ presence: 'present', activity: 'standing', zone: 'entry' });
  expect(s.devices.light_main).toEqual({ enabled: true, brightness: 88 });
  expect(s.devices.ac_main.enabled).toBe(true);
  await expect.poll(
    async () => {
      const r = await runtime(page);
      return r.visible && r.clip === 'Idle' && r.node === 'ENTRY';
    },
    { timeout: 15_000 },
  ).toBe(true);

  // Semantic duplicate: same entered state with a fresh event id
  const before = await snapshot(page);
  await page.getByTestId('sim-entered').click();
  await expect.poll(async () => (await snapshot(page)).decision.title).toContain('重复事件已忽略');
  s = await snapshot(page);
  expect(s.decision.kind).toBe('ignored');
  expect(s.decision.applied).toEqual([]);
  expect(s.devices).toEqual(before.devices);
  expect(s.timelineLength).toBe(before.timelineLength + 1);

  // Same event id: repeated light.set must be ignored without side effects
  const first = await page.evaluate(() =>
    window.__ASB__!.dispatch({
      id: 'e2e-idempotency-1',
      type: 'light.set',
      deviceId: 'light_main',
      brightness: 31,
      source: 'user',
    }),
  );
  const duplicate = await page.evaluate(() =>
    window.__ASB__!.dispatch({
      id: 'e2e-idempotency-1',
      type: 'light.set',
      deviceId: 'light_main',
      brightness: 77,
      source: 'user',
    }),
  );
  expect(first.applied.length).toBe(1);
  expect(duplicate.kind).toBe('ignored');
  expect(duplicate.applied).toEqual([]);
  expect((await snapshot(page)).devices.light_main.brightness).toBe(31);
});

test('05 · manual control overrides AUTO until explicitly handed back', async ({ page }) => {
  await gotoReady(page);
  await page.getByTestId('mode-auto').click();

  await openDevice(page, 'light_main');
  await setRange(page, 'light-main-brightness', 34);
  await expect.poll(async () => (await snapshot(page)).devices.light_main.brightness).toBe(34);
  expect((await snapshot(page)).manualOverrides).toContain('light_main');
  await expect(page.locator(POPOVER)).toContainText('手动优先');
  await closePopover(page);

  // AUTO sitting asks for relax (main 26), but manual main 34 must survive.
  await page.getByTestId('sim-sitting').click();
  await expect.poll(async () => (await snapshot(page)).activeScene).toBe('relax');
  let s = await snapshot(page);
  expect(s.devices.light_main).toEqual({ enabled: true, brightness: 34 });
  expect(s.devices.light_floor.brightness).toBe(88);
  expect(s.devices.tv_main.enabled).toBe(true);
  expect(s.decision.preserved).toContain('主灯');
  expect(s.decision.applied.some((line) => line.startsWith('主灯'))).toBe(false);
  await expect(page.getByTestId('override-strip')).toContainText('手动优先');
  await expect(page.getByTestId('decision-preserved')).toContainText('主灯');
  await expect(page.locator(POPOVER)).toHaveCount(0);

  // Hand back to AUTO → current relax scene fully applied.
  await page.getByTestId('hand-back-auto').click();
  await expect.poll(async () => (await snapshot(page)).manualOverrides.length).toBe(0);
  s = await snapshot(page);
  expect(s.devices.light_main).toEqual({ enabled: true, brightness: 26 });
  expect(s.activeScene).toBe('relax');
  expect(s.autoEnabled).toBe(true);
  expect(s.decision.title).toContain('交还 AUTO');

  // Manual light ON (50%) must survive an AUTO away (which wants it OFF).
  await openDevice(page, 'light_main');
  await setRange(page, 'light-main-brightness', 50);
  await expect.poll(async () => (await snapshot(page)).devices.light_main.brightness).toBe(50);
  await closePopover(page);
  await page.getByTestId('sim-left').click();
  await expect.poll(async () => (await snapshot(page)).activeScene).toBe('away');
  s = await snapshot(page);
  expect(s.devices.light_main).toEqual({ enabled: true, brightness: 50 });
  expect(s.devices.light_floor.enabled).toBe(false);
  expect(s.devices.ac_main.enabled).toBe(false);
  expect(s.decision.preserved).toContain('主灯');
  await expect(page.getByTestId('hand-back-auto')).toBeVisible();

  // Hand back → away fully applied; AUTO still on.
  await page.getByTestId('hand-back-auto').click();
  await expect.poll(async () => (await snapshot(page)).manualOverrides.length).toBe(0);
  s = await snapshot(page);
  expect(s.devices.light_main.enabled).toBe(false);
  expect(s.autoEnabled).toBe(true);
  expect(s.activeScene).toBe('away');

  // New entry still works after handing back.
  await page.getByTestId('sim-entered').click();
  await expect.poll(async () => (await snapshot(page)).activeScene).toBe('home');
  s = await snapshot(page);
  expect(s.devices.light_main).toEqual({ enabled: true, brightness: 88 });
  expect(s.manualOverrides).toEqual([]);
});

test('06 · short signal loss uses a grace window; return cancels it, sustained loss goes away', async ({
  page,
}) => {
  await gotoReady(page);
  await page.getByTestId('mode-auto').click();
  await page.evaluate(() => window.__ASB__!.advance(8)); // settle AC before device snapshot
  const steady = await snapshot(page);
  expect(steady.devices.ac_main.currentTemperature).toBe(24);

  await page.getByTestId('sim-lost').click();
  await expect.poll(async () => (await snapshot(page)).person.presence).toBe('lost');
  let s = await snapshot(page);
  expect(s.person.lostGraceRemaining).toBeGreaterThan(5);
  expect(s.activeScene).toBe('home');
  expect(s.devices).toEqual(steady.devices);
  expect(s.decision.title).toContain('短暂丢失');
  expect(s.decision.reason).toContain('宽限');
  await expect(page.getByTestId('grace-box')).toBeVisible();
  await expect(page.getByTestId('person-presence')).toContainText('信号暂失');

  await page.waitForTimeout(1100);
  s = await snapshot(page);
  expect(s.person.presence).toBe('lost');
  expect(s.activeScene).toBe('home');
  expect(s.devices.light_main.enabled).toBe(true);
  expect(s.devices).toEqual(steady.devices);

  // Reappearing within grace cancels the away judgement.
  await page.getByTestId('sim-walking').click();
  await expect.poll(async () => (await snapshot(page)).person.presence).toBe('present');
  s = await snapshot(page);
  expect(s.person.lostGraceRemaining).toBe(0);
  expect(s.decision.reason).toContain('已取消丢失宽限');
  await page.waitForTimeout(500);
  expect((await snapshot(page)).person.presence).toBe('present');

  // Now lose the signal and let the grace window expire.
  await page.getByTestId('sim-lost').click();
  await expect.poll(async () => (await snapshot(page)).person.presence).toBe('lost');
  await page.waitForTimeout(700);
  expect((await snapshot(page)).activeScene).toBe('home');
  await page.evaluate(() => window.__ASB__!.advance(6.2));
  await expect.poll(async () => (await snapshot(page)).person.presence).toBe('away');
  s = await snapshot(page);
  expect(s.activeScene).toBe('away');
  expect(s.devices.light_main.enabled).toBe(false);
  expect(s.devices.light_floor.enabled).toBe(false);
  expect(s.devices.ac_main.enabled).toBe(false);
  expect(s.devices.curtain_left.targetOpen).toBe(0);
  expect(s.decision.title).toContain('持续未出现');
  expect(s.decision.reason).toContain('6 秒宽限');
  await expect.poll(
    async () => {
      const r = await runtime(page);
      return !r.visible && r.node === 'DOOR_OUT';
    },
    { timeout: 15_000 },
  ).toBe(true);
});

test('07 · camera orbit, zoom and reset view work over the live scene', async ({ page }) => {
  await gotoReady(page);
  const initial = await page.evaluate(() => window.__ASB__!.getCameraPosition());
  expect(initial).not.toBeNull();

  await page.mouse.move(960, 730);
  await page.mouse.down();
  await page.mouse.move(760, 650, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(600);
  const orbited = await page.evaluate(() => window.__ASB__!.getCameraPosition());
  expect(orbited).not.toBeNull();
  const moved = Math.hypot(
    orbited![0] - initial![0],
    orbited![1] - initial![1],
    orbited![2] - initial![2],
  );
  expect(moved).toBeGreaterThan(0.15);

  await page.mouse.move(960, 620);
  await page.mouse.wheel(0, -380);
  await page.waitForTimeout(650);
  const zoomed = await page.evaluate(() => window.__ASB__!.getCameraPosition());
  expect(zoomed).not.toBeNull();
  const zoomDelta = Math.hypot(
    zoomed![0] - orbited![0],
    zoomed![1] - orbited![1],
    zoomed![2] - orbited![2],
  );
  expect(zoomDelta).toBeGreaterThan(0.05);

  await page.getByTestId('reset-view').click();
  await page.waitForTimeout(1000);
  const reset = await page.evaluate(() => window.__ASB__!.getCameraPosition());
  expect(reset).not.toBeNull();
  expect(reset![0]).toBeCloseTo(3.1, 1);
  expect(reset![1]).toBeCloseTo(2.0, 1);
  expect(reset![2]).toBeCloseTo(3.35, 1);
});

test('08 · room GLB failure shows a clear error state instead of a white screen', async ({
  page,
}) => {
  await page.route('**/assets/room/living-room.glb', (route) => route.abort());
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.app')).toHaveAttribute('data-scene-error', 'true', { timeout: 60_000 });
  await expect(page.getByTestId('scene-error')).toBeVisible();
  await expect(page.getByTestId('scene-error')).toContainText('无法加载 3D 客厅');
  await expect(page.getByTestId('scene-error')).toContainText('重新加载场景');
  await expect(page.getByTestId('brand')).toBeVisible();
  await expect(page.getByTestId('loading-overlay')).toHaveCount(0);

  const background = await page.evaluate(() => {
    const overlay = document.querySelector('[data-testid="scene-error"]') as HTMLElement;
    return getComputedStyle(overlay).backgroundColor;
  });
  expect(background).not.toBe('rgb(255, 255, 255)');
});

test('09 · person GLB failure is isolated; room and device controls remain usable', async ({
  page,
}) => {
  await page.route('**/assets/character/person.glb', (route) => route.abort());
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.app')).toHaveAttribute('data-scene-ready', 'true', { timeout: 90_000 });
  await expect(page.locator('.app')).toHaveAttribute('data-person-ready', 'false');
  await expect(page.getByTestId('person-error-notice')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('loading-overlay')).toHaveCount(0);

  await openDevice(page, 'light_main');
  await page.getByTestId('light-main-power').click();
  await expect.poll(async () => (await snapshot(page)).devices.light_main.enabled).toBe(false);
  await closePopover(page);
});
