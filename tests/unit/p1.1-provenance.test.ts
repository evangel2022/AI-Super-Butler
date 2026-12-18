import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createButlerStore } from '../../src/domain/store';
import type { InputMode } from '../../src/domain/types';
import { useUiStore } from '../../src/store/ui';
import { sourceAccent, sourceChip } from '../../src/ui/format';

let clock = 1_000_000;
const now = () => clock;

beforeEach(() => {
  clock = 1_000_000;
  useUiStore.setState({ inputMode: 'simulation' });
});

afterEach(() => {
  useUiStore.setState({ inputMode: 'simulation' });
});

describe('P1.1 provenance: G1 default simulation path', () => {
  it('defaults useUiStore.inputMode to simulation and keeps the initial record labelled simulation', () => {
    expect(useUiStore.getState().inputMode).toBe('simulation');
    const store = createButlerStore({ now });
    const initial = store.getState().timeline[0]!;
    expect(initial.inputMode).toBe('simulation');
    expect(initial.title).toBe('回家模式 · 场景就绪');
    expect(initial.reason).toContain('均为模拟（Simulation）');
    expect(sourceChip(initial)).toBe('系统');
  });

  it('keeps G1 manual/AUTO/perception labels and behavior unchanged when no video provenance is present', () => {
    const store = createButlerStore({ now });
    const manual = store.getState().dispatch({
      id: 'sim-manual',
      type: 'light.set',
      deviceId: 'light_main',
      brightness: 40,
      source: 'user',
    });
    expect(manual.inputMode).toBe('simulation');
    expect(manual.source).toBe('manual');
    expect(sourceChip(manual)).toBe('手动控制');
    expect(sourceAccent(manual)).toBe('manual');

    store.getState().dispatch({ id: 'auto-on', type: 'auto.set', enabled: true, source: 'user' });
    const perception = store.getState().dispatch({
      id: 'sim-sit',
      type: 'person.sitting',
      source: 'simulation',
    });
    expect(perception.inputMode).toBe('simulation');
    expect(perception.kind).toBe('auto');
    expect(perception.source).toBe('auto');
    expect(sourceChip(perception)).toBe('AUTO · 本地规则');
    expect(perception.applied.length).toBeGreaterThan(0);
    expect(store.getState().activeScene).toBe('relax');
  });

  it('keeps the legacy AUTO-off simulation perception title for simulated events', () => {
    const store = createButlerStore({ now });
    const record = store.getState().dispatch({
      id: 'sim-walk',
      type: 'person.walking',
      source: 'simulation',
    });
    expect(record.inputMode).toBe('simulation');
    expect(record.kind).toBe('perception');
    expect(record.title).toBe('模拟感知 · Person 01 行走');
    expect(sourceChip(record)).toBe('模拟感知 · AUTO 未启用');
    expect(record.reason).not.toContain('本地视频');
  });
});

describe('P1.1 provenance: video-mode records and conditional labels', () => {
  it('records inputMode=video for manual, scene, auto and override events dispatched from video mode', () => {
    const store = createButlerStore({ now });
    const manual = store.getState().dispatch({
      id: 'v-manual',
      type: 'light.set',
      deviceId: 'light_main',
      brightness: 40,
      source: 'user',
      inputMode: 'video',
    });
    expect(manual.inputMode).toBe('video');
    expect(sourceChip(manual)).toBe('手动控制 · 视频模式');
    expect(sourceAccent(manual)).toBe('video');

    const scene = store.getState().dispatch({
      id: 'v-scene',
      type: 'scene.activate',
      scene: 'relax',
      source: 'user',
      inputMode: 'video',
    });
    expect(scene.inputMode).toBe('video');
    expect(scene.source).toBe('scene');
    expect(sourceChip(scene)).toBe('场景模式 · 视频模式');

    const autoOn = store.getState().dispatch({
      id: 'v-auto',
      type: 'auto.set',
      enabled: true,
      source: 'user',
      inputMode: 'video',
    });
    expect(autoOn.inputMode).toBe('video');
    expect(sourceChip(autoOn)).toBe('AUTO · 本地视频规则');

    store.getState().dispatch({
      id: 'v-lock-for-return',
      type: 'light.set',
      deviceId: 'light_main',
      brightness: 55,
      source: 'user',
      inputMode: 'video',
    });
    const cleared = store.getState().dispatch({
      id: 'v-override',
      type: 'override.clear',
      source: 'user',
      inputMode: 'video',
    });
    expect(cleared.inputMode).toBe('video');
    expect(cleared.source).toBe('auto');
    expect(cleared.title).toBe('手动设定已交还 AUTO');
    expect(sourceChip(cleared)).toBe('AUTO · 本地视频规则');
  });

  it('labels AUTO-off vision person events as local-video perception instead of simulation', () => {
    const store = createButlerStore({ now });
    const record = store.getState().dispatch({
      id: 'vision-sit',
      type: 'person.sitting',
      source: 'vision',
    });
    expect(record.inputMode).toBe('video');
    expect(record.source).toBe('system');
    expect(record.kind).toBe('perception');
    expect(record.title).toBe('本地视频感知 · Person 01 坐下');
    expect(record.reason).not.toContain('模拟');
    expect(sourceChip(record)).toBe('本地视频感知 · AUTO 未启用');
    expect(sourceAccent(record)).toBe('video');
    expect(store.getState().person.activity).toBe('sitting');
    expect(store.getState().devices.light_main.brightness).toBe(88); // AUTO off → devices unchanged
    expect(store.getState().autoEnabled).toBe(false);
  });

  it('labels an AUTO-on vision event with video provenance while keeping G1 AUTO rules identical', () => {
    const store = createButlerStore({ now });
    store.getState().dispatch({ id: 'v-auto', type: 'auto.set', enabled: true, source: 'user', inputMode: 'video' });
    const record = store.getState().dispatch({
      id: 'vision-enter',
      type: 'person.entered',
      source: 'vision',
    });
    expect(record.inputMode).toBe('video');
    expect(record.source).toBe('auto');
    expect(record.kind).toBe('auto');
    expect(record.title).toBe('Person 01 进入 · 执行回家模式');
    expect(sourceChip(record)).toBe('AUTO · 本地视频规则');
    expect(sourceAccent(record)).toBe('video');
    expect(store.getState().activeScene).toBe('home');
    expect(store.getState().person).toMatchObject({
      presence: 'present',
      activity: 'standing',
      zone: 'entry',
    });
  });

  it('respects manual overrides for video-triggered AUTO events and labels preserved devices', () => {
    const store = createButlerStore({ now });
    store.getState().dispatch({
      id: 'v-lock',
      type: 'light.set',
      deviceId: 'light_main',
      brightness: 15,
      source: 'user',
      inputMode: 'video',
    });
    store.getState().dispatch({ id: 'v-auto', type: 'auto.set', enabled: true, source: 'user', inputMode: 'video' });
    const record = store.getState().dispatch({
      id: 'vision-sit-locked',
      type: 'person.sitting',
      source: 'vision',
    });
    const state = store.getState();
    expect(record.inputMode).toBe('video');
    expect(state.activeScene).toBe('relax');
    expect(state.devices.light_main.brightness).toBe(15); // manual lock respected
    expect(state.manualOverrides).toEqual(['light_main']);
    expect(record.preserved).toContain('主灯');
    expect(record.reason).toContain('手动优先已保留');
    expect(sourceChip(record)).toBe('AUTO · 本地视频规则');
  });

  it('propagates video provenance to tick-generated grace-timeout records', () => {
    const store = createButlerStore({ now });
    store.getState().dispatch({ id: 'v-auto', type: 'auto.set', enabled: true, source: 'user', inputMode: 'video' });
    const lost = store.getState().dispatch({ id: 'vision-lost', type: 'person.lost', source: 'vision' });
    expect(lost.inputMode).toBe('video');
    expect(lost.kind).toBe('auto');
    expect(lost.title).toBe('Person 01 短暂丢失 · 进入宽限');
    expect(sourceChip(lost)).toBe('AUTO · 本地视频规则');

    // G1 grace: still lost at 5.5s, away after the 6s boundary.
    for (let i = 0; i < 11; i += 1) store.getState().tick(0.5);
    expect(store.getState().person.presence).toBe('lost');
    store.getState().tick(0.5);
    expect(store.getState().person.presence).toBe('away');
    const finalRecord = store.getState().timeline[0]!;
    expect(finalRecord.title).toBe('Person 01 持续未出现 · 执行离家模式');
    expect(finalRecord.source).toBe('auto');
    expect(finalRecord.inputMode).toBe('video');
    expect(finalRecord.personEvent).toBe('person.lost');
    expect(sourceChip(finalRecord)).toBe('AUTO · 本地视频规则');
    expect(store.getState().activeScene).toBe('away');

    // AUTO-off variant: perception label and tick record both use video provenance.
    const offStore = createButlerStore({ now });
    const lostOff = offStore.getState().dispatch({
      id: 'vision-lost-off',
      type: 'person.lost',
      source: 'vision',
    });
    expect(lostOff.inputMode).toBe('video');
    expect(lostOff.kind).toBe('perception');
    expect(lostOff.title).toBe('本地视频感知 · Person 01 信号短暂丢失');
    expect(sourceChip(lostOff)).toBe('本地视频感知 · AUTO 未启用');
    for (let i = 0; i < 13; i += 1) offStore.getState().tick(0.5);
    const finalOff = offStore.getState().timeline[0]!;
    expect(finalOff.title).toBe('Person 01 已标记为离家');
    expect(finalOff.source).toBe('system');
    expect(finalOff.inputMode).toBe('video');
    expect(finalOff.personEvent).toBe('person.lost');
    expect(sourceChip(finalOff)).toBe('本地视频 · 系统');
  });

  it('keeps provenance on ignored duplicate vision events without changing G1 idempotency', () => {
    const store = createButlerStore({ now });
    const first = store.getState().dispatch({
      id: 'vision-entered-once',
      type: 'person.entered',
      source: 'vision',
    });
    const second = store.getState().dispatch({
      id: 'vision-entered-once',
      type: 'person.entered',
      source: 'vision',
    });
    expect(first.kind).toBe('perception');
    expect(second.kind).toBe('ignored');
    expect(second.inputMode).toBe('video');
    expect(second.source).toBe('system');
    expect(sourceChip(second)).toBe('幂等保护 · 未执行');
    expect(sourceAccent(second)).toBe('ignored');
    expect(store.getState().person.activity).toBe('standing');
  });

  it('supports explicit inputMode on ControlEvent and UI-store switching without touching G1 state', () => {
    const store = createButlerStore({ now });
    const before = store.getState();
    useUiStore.getState().setInputMode('video');
    expect(useUiStore.getState().inputMode).toBe('video');
    // UI mode switch alone must not mutate G1 devices/person/AUTO/timeline.
    expect(store.getState().devices).toEqual(before.devices);
    expect(store.getState().person).toEqual(before.person);
    expect(store.getState().autoEnabled).toBe(false);
    expect(store.getState().timeline.length).toBe(before.timeline.length);

    const explicit: InputMode = 'video';
    const record = store.getState().dispatch({
      type: 'scene.activate',
      scene: 'sleep',
      source: 'user',
      inputMode: explicit,
    });
    expect(record.inputMode).toBe('video');
    expect(record.source).toBe('scene');
    expect(store.getState().activeScene).toBe('sleep');
    expect(store.getState().autoEnabled).toBe(false);

    useUiStore.getState().setInputMode('simulation');
    expect(useUiStore.getState().inputMode).toBe('simulation');
  });
});
