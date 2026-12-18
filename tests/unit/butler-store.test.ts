import { describe, expect, it } from 'vitest';
import {
  createButlerStore,
  createInitialButlerState,
  isSettled,
  type ButlerStore,
} from '../../src/domain/store';
import { applyScenePreset, SCENE_PRESETS } from '../../src/domain/scenes';
import { LOST_GRACE_SECONDS, CURTAIN_TRAVEL_SECONDS } from '../../src/domain/types';
import type { ControlEvent } from '../../src/domain/types';
import type { StoreApi } from 'zustand/vanilla';

function makeStore(): StoreApi<ButlerStore> {
  let t = 1_790_000_000_000;
  return createButlerStore({ now: () => (t += 1000) });
}

function state(store: StoreApi<ButlerStore>) {
  return store.getState();
}

function dispatch(store: StoreApi<ButlerStore>, event: ControlEvent) {
  return state(store).dispatch(event);
}

function tick(store: StoreApi<ButlerStore>, seconds: number) {
  state(store).tick(seconds);
}

describe('initial state and scene presets', () => {
  it('starts in a settled, day-lit home scene with simulation person present', () => {
    const store = makeStore();
    const s = state(store);
    expect(s.activeScene).toBe('home');
    expect(s.autoEnabled).toBe(false);
    expect(s.ambient).toBe('day');
    expect(s.manualOverrides).toEqual([]);
    expect(s.person).toMatchObject({
      id: 'person_01',
      name: 'Person 01',
      presence: 'present',
      activity: 'standing',
      zone: 'window',
    });
    expect(s.devices.light_main).toEqual({ enabled: true, brightness: 88 });
    expect(s.devices.light_floor).toEqual({ enabled: true, brightness: 62 });
    expect(s.devices.ac_main).toMatchObject({
      enabled: true,
      temperature: 24,
      mode: 'cool',
    });
    expect(s.devices.curtain_left).toEqual({ open: 1, targetOpen: 1 });
    expect(s.devices.curtain_right).toEqual({ open: 1, targetOpen: 1 });
    expect(s.devices.tv_main.enabled).toBe(false);
    expect(s.timeline[0].title).toContain('回家模式');
    expect(s.timeline[0].reason).toContain('模拟');
    expect(isSettled(s)).toBe(false); // AC is still cooling from 26.6 to 24
  });

  it('has coherent presets for all four scenes', () => {
    expect(SCENE_PRESETS.home.light_main.enabled).toBe(true);
    expect(SCENE_PRESETS.home.ac_main.enabled).toBe(true);
    expect(SCENE_PRESETS.relax.light_main.brightness).toBeLessThan(SCENE_PRESETS.home.light_main.brightness);
    expect(SCENE_PRESETS.relax.light_floor.enabled).toBe(true);
    expect(SCENE_PRESETS.relax.tv_main.enabled).toBe(true);
    expect(SCENE_PRESETS.sleep.light_main.enabled).toBe(false);
    expect(SCENE_PRESETS.sleep.light_floor.enabled).toBe(false);
    expect(SCENE_PRESETS.sleep.curtains).toBe(0);
    expect(SCENE_PRESETS.sleep.ac_main.mode).toBe('night');
    expect(SCENE_PRESETS.away.ac_main.enabled).toBe(false);
    expect(SCENE_PRESETS.away.curtains).toBe(0);
  });

  it('applyScenePreset is pure and skips overridden devices', () => {
    const initial = createInitialButlerState(1);
    const result = applyScenePreset(initial.devices, ['light_main', 'tv_main'], 'relax');
    expect(result.devices.light_main).toEqual(initial.devices.light_main);
    expect(result.devices.tv_main.enabled).toBe(false);
    expect(result.devices.light_floor.brightness).toBe(88);
    expect(result.preserved).toEqual(['主灯', '电视']);
    expect(result.applied.some((line) => line.startsWith('主灯'))).toBe(false);
    expect(result.applied.some((line) => line.startsWith('电视'))).toBe(false);
    expect(result.changed).toBe(true);
  });
});

describe('manual device control', () => {
  it('toggles and dims the main light with consistent state and audit record', () => {
    const store = makeStore();
    dispatch(store, { type: 'light.set', deviceId: 'light_main', enabled: false, source: 'user' });
    let s = state(store);
    expect(s.devices.light_main).toEqual({ enabled: false, brightness: 88 });
    expect(s.manualOverrides).toContain('light_main');
    expect(s.timeline[0].source).toBe('manual');
    expect(s.timeline[0].applied).toEqual(['主灯：关闭']);

    dispatch(store, { type: 'light.set', deviceId: 'light_main', brightness: 42, source: 'user' });
    s = state(store);
    expect(s.devices.light_main).toEqual({ enabled: true, brightness: 42 });
    expect(s.timeline[0].applied).toEqual(['主灯：开启 · 42%']);

    dispatch(store, { type: 'light.set', deviceId: 'light_main', brightness: 0, source: 'user' });
    s = state(store);
    expect(s.devices.light_main).toEqual({ enabled: false, brightness: 0 });
  });

  it('converges lamp temperature and clamps AC limits', () => {
    const store = makeStore();
    dispatch(store, { type: 'ac.set', enabled: true, temperature: 16, source: 'user' });
    expect(state(store).devices.ac_main.temperature).toBe(16);
    dispatch(store, { type: 'ac.set', temperature: 30, source: 'user' });
    expect(state(store).devices.ac_main.temperature).toBe(30);
    dispatch(store, { type: 'ac.set', temperature: 24, source: 'user' });
    const start = state(store).devices.ac_main.currentTemperature;
    tick(store, 2);
    const after = state(store).devices.ac_main.currentTemperature;
    expect(after).toBeLessThan(start);
    expect(after).toBeGreaterThan(24);
    tick(store, 30);
    expect(state(store).devices.ac_main.currentTemperature).toBe(24);
  });

  it('animates curtains continuously, supports mid-flight reversal and independent sides', () => {
    const store = makeStore();
    dispatch(store, { type: 'scene.activate', scene: 'sleep', source: 'user' });
    expect(state(store).devices.curtain_left.targetOpen).toBe(0);
    tick(store, CURTAIN_TRAVEL_SECONDS / 2);
    const mid = state(store).devices.curtain_left.open;
    expect(mid).toBeGreaterThan(0.3);
    expect(mid).toBeLessThan(0.8);

    // Reverse just the left curtain while both are closing.
    dispatch(store, { type: 'curtain.set', deviceId: 'curtain_left', opened: true, source: 'user' });
    expect(state(store).devices.curtain_left.targetOpen).toBe(1);
    expect(state(store).devices.curtain_right.targetOpen).toBe(0);
    tick(store, 0.25);
    expect(state(store).devices.curtain_left.open).toBeGreaterThan(mid);
    expect(state(store).devices.curtain_right.open).toBeLessThan(mid);
    tick(store, 0.6);
    expect(state(store).devices.curtain_left.open).toBeCloseTo(1, 3);
    tick(store, 2);
    expect(state(store).devices.curtain_right.open).toBe(0);
    expect(state(store).devices.curtain_left.open).toBe(1);
  });

  it('interrupts an opening curtain and reverses toward closing', () => {
    const store = makeStore();
    dispatch(store, { type: 'scene.activate', scene: 'sleep', source: 'user' });
    tick(store, 3);
    dispatch(store, { type: 'scene.activate', scene: 'home', source: 'user' });
    tick(store, 0.7);
    const mid = state(store).devices.curtain_left.open;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    dispatch(store, { type: 'curtain.set', deviceId: 'curtain_left', position: 0, source: 'user' });
    tick(store, 0.35);
    expect(state(store).devices.curtain_left.open).toBeLessThan(mid);
    expect(state(store).devices.curtain_left.targetOpen).toBe(0);
  });

  it('controls TV power, content and brightness', () => {
    const store = makeStore();
    dispatch(store, { type: 'tv.set', enabled: true, content: 'aurora', brightness: 66, source: 'user' });
    let tv = state(store).devices.tv_main;
    expect(tv).toEqual({ enabled: true, brightness: 66, content: 'aurora' });
    expect(state(store).timeline[0].applied[0]).toContain('极光氛围');

    dispatch(store, { type: 'tv.set', content: 'sunset', source: 'user' });
    tv = state(store).devices.tv_main;
    expect(tv.content).toBe('sunset');
    expect(tv.enabled).toBe(true);

    dispatch(store, { type: 'tv.set', enabled: false, source: 'user' });
    tv = state(store).devices.tv_main;
    expect(tv.enabled).toBe(false);
    expect(tv.brightness).toBe(66);
    expect(state(store).timeline[0].applied).toEqual(['电视：关闭']);
  });

  it('ignores no-op manual settings without adding overrides', () => {
    const store = makeStore();
    dispatch(store, { type: 'tv.set', enabled: false, source: 'user' });
    const s = state(store);
    expect(s.manualOverrides).toEqual([]);
    expect(s.timeline[0].kind).toBe('ignored');
    expect(s.timeline[0].title).toContain('未变化');
  });
});

describe('scene modes', () => {
  it('applies home, relax and sleep presets with correct device states', () => {
    const store = makeStore();
    dispatch(store, { type: 'scene.activate', scene: 'relax', source: 'user' });
    let s = state(store);
    expect(s.activeScene).toBe('relax');
    expect(s.autoEnabled).toBe(false);
    expect(s.devices.light_main).toEqual({ enabled: true, brightness: 26 });
    expect(s.devices.light_floor).toEqual({ enabled: true, brightness: 88 });
    expect(s.devices.ac_main).toMatchObject({ enabled: true, temperature: 25, mode: 'cool' });
    expect(s.devices.ac_main.currentTemperature).toBe(26.6);
    expect(s.devices.curtain_left.targetOpen).toBe(0.42);
    expect(s.devices.curtain_right.targetOpen).toBe(0.42);
    expect(s.devices.tv_main).toEqual({ enabled: true, brightness: 72, content: 'sunset' });
    expect(s.manualOverrides).toEqual([]);
    expect(s.timeline[0].source).toBe('scene');
    expect(s.timeline[0].title).toContain('休息');

    dispatch(store, { type: 'scene.activate', scene: 'sleep', source: 'user' });
    s = state(store);
    expect(s.activeScene).toBe('sleep');
    expect(s.devices.light_main.enabled).toBe(false);
    expect(s.devices.light_floor.enabled).toBe(false);
    expect(s.devices.tv_main.enabled).toBe(false);
    expect(s.devices.curtain_left.targetOpen).toBe(0);
    expect(s.devices.ac_main).toMatchObject({ enabled: true, temperature: 26, mode: 'night' });

    dispatch(store, { type: 'scene.activate', scene: 'home', source: 'user' });
    s = state(store);
    expect(s.devices.light_main).toEqual({ enabled: true, brightness: 88 });
    expect(s.devices.ac_main.mode).toBe('cool');
    expect(s.devices.curtain_left.targetOpen).toBe(1);
    expect(s.devices.tv_main.enabled).toBe(false);
    expect(s.autoEnabled).toBe(false);
  });

  it('handles rapid scene switching without corrupted state', () => {
    const store = makeStore();
    for (const scene of ['relax', 'sleep', 'home', 'sleep', 'relax', 'home'] as const) {
      dispatch(store, { type: 'scene.activate', scene, source: 'user' });
      tick(store, 0.12);
    }
    const s = state(store);
    expect(s.activeScene).toBe('home');
    expect(s.devices.light_main).toEqual({ enabled: true, brightness: 88 });
    expect(s.devices.light_floor).toEqual({ enabled: true, brightness: 62 });
    expect(s.devices.curtain_left.targetOpen).toBe(1);
    expect(s.devices.curtain_right.targetOpen).toBe(1);
    expect(s.devices.tv_main.enabled).toBe(false);
    expect(s.devices.ac_main).toMatchObject({ enabled: true, temperature: 24, mode: 'cool' });
    tick(store, 5);
    expect(state(store).devices.curtain_left.open).toBe(1);
    expect(state(store).devices.curtain_right.open).toBe(1);
  });

  it('does not repeatedly apply an identical manual scene', () => {
    const store = makeStore();
    dispatch(store, { type: 'scene.activate', scene: 'home', source: 'user' });
    const before = state(store).timeline[0];
    expect(before.kind).toBe('ignored');
    const second = dispatch(store, { type: 'scene.activate', scene: 'home', source: 'user' });
    expect(second.applied).toEqual([]);
    expect(state(store).devices.light_main.brightness).toBe(88);
  });

  it('switching scenes clears manual locks by explicit user choice', () => {
    const store = makeStore();
    dispatch(store, { type: 'light.set', deviceId: 'light_main', enabled: false, source: 'user' });
    expect(state(store).manualOverrides).toContain('light_main');
    dispatch(store, { type: 'scene.activate', scene: 'relax', source: 'user' });
    const s = state(store);
    expect(s.manualOverrides).toEqual([]);
    expect(s.devices.light_main).toEqual({ enabled: true, brightness: 26 });
  });
});

describe('AUTO proactive butler', () => {
  it('enables AUTO without immediately changing devices or clearing overrides', () => {
    const store = makeStore();
    const before = structuredClone(state(store).devices);
    dispatch(store, { type: 'auto.set', enabled: true, source: 'user' });
    const s = state(store);
    expect(s.autoEnabled).toBe(true);
    expect(s.devices).toEqual(before);
    expect(s.timeline[0].title).toContain('AUTO');
  });

  it('maps entered→home, sitting→relax, walking→home, left→away', () => {
    const store = makeStore();
    dispatch(store, { type: 'auto.set', enabled: true, source: 'user' });

    dispatch(store, { type: 'person.entered', source: 'simulation' });
    let s = state(store);
    expect(s.person).toMatchObject({ presence: 'present', activity: 'standing', zone: 'entry' });
    expect(s.activeScene).toBe('home');
    expect(s.devices.light_main.brightness).toBe(88);
    expect(s.timeline[0].source).toBe('auto');

    dispatch(store, { type: 'person.sitting', source: 'simulation' });
    s = state(store);
    expect(s.person).toMatchObject({ activity: 'sitting', zone: 'sofa' });
    expect(s.activeScene).toBe('relax');
    expect(s.devices.light_main.brightness).toBe(26);
    expect(s.devices.light_floor.brightness).toBe(88);
    expect(s.devices.tv_main.enabled).toBe(true);
    expect(s.devices.curtain_left.targetOpen).toBe(0.42);
    expect(s.timeline[0].title).toContain('休息');

    dispatch(store, { type: 'person.walking', source: 'simulation' });
    s = state(store);
    expect(s.person.activity).toBe('walking');
    expect(s.activeScene).toBe('home');
    expect(s.devices.light_main.brightness).toBe(88);
    expect(s.devices.tv_main.enabled).toBe(false);
    expect(s.timeline[0].title).toContain('恢复回家');

    dispatch(store, { type: 'person.left', source: 'simulation' });
    s = state(store);
    expect(s.person).toMatchObject({ presence: 'away', activity: 'away', zone: 'away' });
    expect(s.activeScene).toBe('away');
    expect(s.devices.light_main.enabled).toBe(false);
    expect(s.devices.light_floor.enabled).toBe(false);
    expect(s.devices.ac_main.enabled).toBe(false);
    expect(s.devices.tv_main.enabled).toBe(false);
    expect(s.devices.curtain_left.targetOpen).toBe(0);
    expect(s.devices.curtain_right.targetOpen).toBe(0);
    expect(s.timeline[0].title).toContain('离家');

    dispatch(store, { type: 'person.entered', source: 'simulation' });
    s = state(store);
    expect(s.activeScene).toBe('home');
    expect(s.devices.light_main.enabled).toBe(true);
    expect(s.devices.ac_main.enabled).toBe(true);
  });

  it('keeps the current scene for stand-up, then walking restores home', () => {
    const store = makeStore();
    dispatch(store, { type: 'auto.set', enabled: true, source: 'user' });
    dispatch(store, { type: 'person.sitting', source: 'simulation' });
    expect(state(store).activeScene).toBe('relax');

    dispatch(store, { type: 'person.stand_up', source: 'simulation' });
    let s = state(store);
    expect(s.person.activity).toBe('standing_up');
    expect(s.activeScene).toBe('relax');
    expect(s.devices.light_main.brightness).toBe(26);
    expect(s.timeline[0].title).toContain('起身');

    s.settlePerson('sofa');
    expect(state(store).person).toMatchObject({ activity: 'standing', zone: 'sofa' });
    dispatch(store, { type: 'person.walking', source: 'simulation' });
    s = state(store);
    expect(s.activeScene).toBe('home');
    expect(s.devices.light_main.brightness).toBe(88);
  });

  it('does not act on person events while AUTO is off', () => {
    const store = makeStore();
    dispatch(store, { type: 'person.sitting', source: 'simulation' });
    const s = state(store);
    expect(s.person.activity).toBe('sitting');
    expect(s.activeScene).toBe('home');
    expect(s.devices.light_main.brightness).toBe(88);
    expect(s.timeline[0].kind).toBe('perception');
    expect(s.timeline[0].reason).toContain('AUTO 未启用');
  });

  it('keeps current devices when walking is detected while already home', () => {
    const store = makeStore();
    dispatch(store, { type: 'auto.set', enabled: true, source: 'user' });
    dispatch(store, { type: 'person.walking', source: 'simulation' });
    const s = state(store);
    expect(s.activeScene).toBe('home');
    expect(s.timeline[0].applied).toEqual([]);
    expect(s.timeline[0].title).toContain('保持回家模式');
    expect(s.timeline[0].reason).toContain('不重复执行');
  });
});

describe('manual priority and overrides', () => {
  it('manual changes survive subsequent AUTO events and are reported as preserved', () => {
    const store = makeStore();
    dispatch(store, { type: 'auto.set', enabled: true, source: 'user' });
    dispatch(store, { type: 'light.set', deviceId: 'light_main', enabled: true, brightness: 35, source: 'user' });
    dispatch(store, { type: 'tv.set', enabled: true, brightness: 50, content: 'aurora', source: 'user' });
    expect(state(store).manualOverrides).toEqual(['light_main', 'tv_main']);

    dispatch(store, { type: 'person.sitting', source: 'simulation' });
    const s = state(store);
    expect(s.activeScene).toBe('relax');
    expect(s.devices.light_main.brightness).toBe(35);
    expect(s.devices.tv_main).toEqual({ enabled: true, brightness: 50, content: 'aurora' });
    // Unlocked devices still follow the scene.
    expect(s.devices.light_floor.brightness).toBe(88);
    expect(s.devices.ac_main.temperature).toBe(25);
    expect(s.devices.curtain_left.targetOpen).toBe(0.42);
    expect(s.timeline[0].preserved).toEqual(['主灯', '电视']);
    expect(s.timeline[0].reason).toContain('手动优先已保留');
    expect(s.timeline[0].applied.some((line) => line.startsWith('主灯'))).toBe(false);
  });

  it('manual curtain position is not overridden mid-flight by AUTO', () => {
    const store = makeStore();
    dispatch(store, { type: 'auto.set', enabled: true, source: 'user' });
    dispatch(store, { type: 'curtain.set', deviceId: 'curtain_left', position: 0.35, source: 'user' });
    dispatch(store, { type: 'person.sitting', source: 'simulation' });
    const s = state(store);
    expect(s.devices.curtain_left.targetOpen).toBe(0.35);
    expect(s.devices.curtain_right.targetOpen).toBe(0.42);
    expect(s.timeline[0].preserved).toEqual(['左帘']);
  });

  it('“hand back to AUTO” clears locks and re-applies the current AI scene', () => {
    const store = makeStore();
    dispatch(store, { type: 'auto.set', enabled: true, source: 'user' });
    dispatch(store, { type: 'person.sitting', source: 'simulation' });
    dispatch(store, { type: 'light.set', deviceId: 'light_main', enabled: false, source: 'user' });
    expect(state(store).devices.light_main.enabled).toBe(false);
    dispatch(store, { type: 'override.clear', source: 'user' });
    const s = state(store);
    expect(s.manualOverrides).toEqual([]);
    expect(s.devices.light_main).toEqual({ enabled: true, brightness: 26 });
    expect(s.activeScene).toBe('relax');
    expect(s.autoEnabled).toBe(true);
    expect(s.timeline[0].title).toContain('交还 AUTO');
  });

  it('handles override.clear when there is nothing to clear', () => {
    const store = makeStore();
    const rec = dispatch(store, { type: 'override.clear', source: 'user' });
    expect(rec.kind).toBe('ignored');
    expect(state(store).manualOverrides).toEqual([]);
  });
});

describe('idempotency and duplicate events', () => {
  it('ignores an event with a repeated event id without side effects', () => {
    const store = makeStore();
    dispatch(store, { type: 'auto.set', enabled: true, source: 'user' });
    dispatch(store, { type: 'person.sitting', id: 'evt-1', source: 'simulation' });
    const afterFirst = structuredClone(state(store).devices);
    const timelineLength = state(store).timeline.length;

    const duplicate = dispatch(store, { type: 'person.sitting', id: 'evt-1', source: 'simulation' });
    expect(duplicate.kind).toBe('ignored');
    expect(duplicate.applied).toEqual([]);
    expect(state(store).devices).toEqual(afterFirst);
    expect(state(store).timeline.length).toBe(timelineLength + 1);
    expect(state(store).timeline[0].reason).toContain('事件 ID');
  });

  it('deduplicates semantically repeated person events even with fresh ids', () => {
    const store = makeStore();
    dispatch(store, { type: 'auto.set', enabled: true, source: 'user' });
    dispatch(store, { type: 'person.entered', id: 'e1', source: 'simulation' });
    dispatch(store, { type: 'person.sitting', id: 'e2', source: 'simulation' });
    const devicesAfterSit = structuredClone(state(store).devices);

    const repeatSit = dispatch(store, { type: 'person.sitting', id: 'e3', source: 'simulation' });
    expect(repeatSit.kind).toBe('ignored');
    expect(repeatSit.title).toBe('重复事件已忽略');
    expect(repeatSit.applied).toEqual([]);
    expect(state(store).devices).toEqual(devicesAfterSit);

    dispatch(store, { type: 'person.walking', id: 'e4', source: 'simulation' });
    const repeatWalk = dispatch(store, { type: 'person.walking', id: 'e5', source: 'simulation' });
    expect(repeatWalk.kind).toBe('ignored');
    expect(state(store).person.activity).toBe('walking');

    dispatch(store, { type: 'person.left', id: 'e6', source: 'simulation' });
    const repeatLeft = dispatch(store, { type: 'person.left', id: 'e7', source: 'simulation' });
    expect(repeatLeft.kind).toBe('ignored');
    expect(state(store).person.presence).toBe('away');
  });

  it('does not re-apply side effects for repeated entered events', () => {
    const store = makeStore();
    dispatch(store, { type: 'auto.set', enabled: true, source: 'user' });
    dispatch(store, { type: 'person.entered', source: 'simulation' });
    const snapshot = structuredClone(state(store).devices);
    const second = dispatch(store, { type: 'person.entered', source: 'simulation' });
    expect(second.kind).toBe('ignored');
    expect(second.applied).toEqual([]);
    expect(state(store).devices).toEqual(snapshot);
  });

  it('rejects stand up when the person is not sitting', () => {
    const store = makeStore();
    dispatch(store, { type: 'auto.set', enabled: true, source: 'user' });
    const rec = dispatch(store, { type: 'person.stand_up', source: 'simulation' });
    expect(rec.kind).toBe('ignored');
    expect(rec.title).toContain('无需起身');
    expect(state(store).person.activity).toBe('standing');
  });

  it('deduplicates auto.set toggles to the current value', () => {
    const store = makeStore();
    const rec = dispatch(store, { type: 'auto.set', enabled: false, source: 'user' });
    expect(rec.kind).toBe('ignored');
    expect(state(store).autoEnabled).toBe(false);
  });
});

describe('brief signal loss grace window', () => {
  it('does not trigger away immediately and keeps the current scene', () => {
    const store = makeStore();
    dispatch(store, { type: 'auto.set', enabled: true, source: 'user' });
    dispatch(store, { type: 'person.sitting', source: 'simulation' });
    tick(store, 10); // let the climate converge before snapshotting device state
    const before = structuredClone(state(store).devices);

    dispatch(store, { type: 'person.lost', source: 'simulation' });
    let s = state(store);
    expect(s.person.presence).toBe('lost');
    expect(s.person.lostGraceRemaining).toBe(LOST_GRACE_SECONDS);
    expect(s.activeScene).toBe('relax');
    expect(s.devices).toEqual(before);
    expect(s.timeline[0].reason).toContain('宽限');

    tick(store, 1.5);
    s = state(store);
    expect(s.person.presence).toBe('lost');
    expect(s.activeScene).toBe('relax');
    expect(s.devices).toEqual(before);
    expect(s.person.lostGraceRemaining).toBeCloseTo(LOST_GRACE_SECONDS - 1.5, 5);
  });

  it('cancels away when the person reappears within grace', () => {
    const store = makeStore();
    dispatch(store, { type: 'auto.set', enabled: true, source: 'user' });
    dispatch(store, { type: 'person.sitting', source: 'simulation' });
    dispatch(store, { type: 'person.lost', source: 'simulation' });
    tick(store, 2.5);
    dispatch(store, { type: 'person.walking', source: 'simulation' });
    const s = state(store);
    expect(s.person.presence).toBe('present');
    expect(s.person.lostGraceRemaining).toBe(0);
    expect(s.activeScene).toBe('home');
    expect(s.timeline[0].reason).toContain('已取消丢失宽限');
    tick(store, 10);
    expect(state(store).person.presence).toBe('present');
    expect(state(store).activeScene).toBe('home');
  });

  it('treats entered during grace as a return and stays home', () => {
    const store = makeStore();
    dispatch(store, { type: 'auto.set', enabled: true, source: 'user' });
    dispatch(store, { type: 'person.entered', source: 'simulation' });
    dispatch(store, { type: 'person.lost', source: 'simulation' });
    tick(store, 3);
    dispatch(store, { type: 'person.entered', source: 'simulation' });
    const s = state(store);
    expect(s.person.presence).toBe('present');
    expect(s.activeScene).toBe('home');
    expect(s.timeline[0].reason).toContain('已取消丢失宽限');
  });

  it('applies away after the grace window expires while AUTO is on', () => {
    const store = makeStore();
    dispatch(store, { type: 'auto.set', enabled: true, source: 'user' });
    dispatch(store, { type: 'person.entered', source: 'simulation' });
    dispatch(store, { type: 'person.lost', source: 'simulation' });
    tick(store, LOST_GRACE_SECONDS - 0.2);
    expect(state(store).person.presence).toBe('lost');
    expect(state(store).activeScene).toBe('home');

    tick(store, 0.3);
    const s = state(store);
    expect(s.person).toMatchObject({ presence: 'away', activity: 'away', zone: 'away' });
    expect(s.activeScene).toBe('away');
    expect(s.devices.light_main.enabled).toBe(false);
    expect(s.devices.light_floor.enabled).toBe(false);
    expect(s.devices.ac_main.enabled).toBe(false);
    expect(s.devices.tv_main.enabled).toBe(false);
    expect(s.timeline[0].title).toContain('持续未出现');
    expect(s.timeline[0].reason).toContain('6 秒宽限');
  });

  it('marks person away after grace without touching devices when AUTO is off', () => {
    const store = makeStore();
    tick(store, 10); // settle the initial climate ramp before snapshotting
    const before = structuredClone(state(store).devices);
    dispatch(store, { type: 'person.lost', source: 'simulation' });
    tick(store, LOST_GRACE_SECONDS + 0.1);
    const s = state(store);
    expect(s.person.presence).toBe('away');
    expect(s.devices).toEqual(before);
    expect(s.timeline[0].reason).toContain('AUTO 未启用');
  });

  it('does not start grace for an already-away person', () => {
    const store = makeStore();
    dispatch(store, { type: 'person.left', source: 'simulation' });
    const rec = dispatch(store, { type: 'person.lost', source: 'simulation' });
    expect(rec.kind).toBe('ignored');
    expect(state(store).person.presence).toBe('away');
    expect(state(store).person.lostGraceRemaining).toBe(0);
  });

  it('repeated loss events do not reset the grace countdown', () => {
    const store = makeStore();
    dispatch(store, { type: 'auto.set', enabled: true, source: 'user' });
    dispatch(store, { type: 'person.lost', source: 'simulation' });
    tick(store, 2);
    const rec = dispatch(store, { type: 'person.lost', source: 'simulation' });
    expect(rec.kind).toBe('ignored');
    expect(state(store).person.lostGraceRemaining).toBeCloseTo(LOST_GRACE_SECONDS - 2, 5);
    expect(state(store).activeScene).toBe('home');
  });
});

describe('ambient lighting and settled state', () => {
  it('switches day / night without altering devices or AI timeline', () => {
    const store = makeStore();
    const devices = structuredClone(state(store).devices);
    const timeline = structuredClone(state(store).timeline);
    dispatch(store, { type: 'ambient.set', ambient: 'night', source: 'user' });
    expect(state(store).ambient).toBe('night');
    expect(state(store).devices).toEqual(devices);
    expect(state(store).timeline).toEqual(timeline);
    dispatch(store, { type: 'ambient.set', ambient: 'day', source: 'user' });
    expect(state(store).ambient).toBe('day');
  });

  it('reports settled only when curtains, AC and grace are all at rest', () => {
    const store = makeStore();
    expect(isSettled(state(store))).toBe(false);
    tick(store, 10);
    expect(isSettled(state(store))).toBe(true);
    dispatch(store, { type: 'person.lost', source: 'simulation' });
    expect(isSettled(state(store))).toBe(false);
    tick(store, 2);
    expect(isSettled(state(store))).toBe(false);
    dispatch(store, { type: 'person.walking', source: 'simulation' });
    expect(isSettled(state(store))).toBe(true);
    dispatch(store, { type: 'scene.activate', scene: 'sleep', source: 'user' });
    expect(isSettled(state(store))).toBe(false);
    tick(store, 6);
    expect(isSettled(state(store))).toBe(true);
  });
});
