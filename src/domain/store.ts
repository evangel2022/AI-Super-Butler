import { createStore, type StoreApi } from 'zustand/vanilla';
import { useStore } from 'zustand';
import {
  AC_COOL_RATE,
  CURTAIN_TRAVEL_SECONDS,
  LOST_GRACE_SECONDS,
  PERSON_ACTIVITY_META,
  PERSON_ZONE_META,
  SCENE_META,
  type ButlerRecord,
  type ButlerState,
  type ControlEvent,
  type DeviceId,
  type DeviceStates,
  type InputMode,
  type PersonActivity,
  type PersonEventType,
  type PersonState,
  type PersonZone,
  type SceneId,
} from './types';
import {
  applyScenePreset,
  clamp,
  curtainLabel,
  lightLabel,
  overrideNames,
  tvLabel,
  TV_CONTENT_LABEL,
  acLabel,
} from './scenes';

export interface ButlerStore extends ButlerState {
  dispatch(event: ControlEvent): ButlerRecord;
  tick(dt: number): void;
  settlePerson(zone?: PersonZone): void;
}

export interface ButlerStoreOptions {
  now?: () => number;
}

export function isSettled(state: ButlerState): boolean {
  const { curtain_left: left, curtain_right: right, ac_main: ac } = state.devices;
  const curtainsDone =
    Math.abs(left.open - left.targetOpen) < 0.0005 &&
    Math.abs(right.open - right.targetOpen) < 0.0005;
  const acDone = !ac.enabled || Math.abs(ac.temperature - ac.currentTemperature) < 0.06;
  return curtainsDone && acDone && state.person.presence !== 'lost';
}

function initialPerson(): PersonState {
  return {
    id: 'person_01',
    name: 'Person 01',
    presence: 'present',
    activity: 'standing',
    zone: 'window',
    lostGraceRemaining: 0,
  };
}

export function createInitialButlerState(now: number = Date.now()): ButlerState {
  const devices: DeviceStates = {
    light_main: { enabled: true, brightness: 88 },
    light_floor: { enabled: true, brightness: 62 },
    ac_main: {
      enabled: true,
      temperature: 24,
      currentTemperature: 26.6,
      mode: 'cool',
    },
    curtain_left: { open: 1, targetOpen: 1 },
    curtain_right: { open: 1, targetOpen: 1 },
    tv_main: { enabled: false, brightness: 72, content: 'sunset' },
  };
  const initialRecord: ButlerRecord = {
    id: 'rec-0',
    seq: 0,
    at: now,
    inputMode: 'simulation',
    source: 'system',
    kind: 'scene',
    title: '回家模式 · 场景就绪',
    reason: '初始设备状态已按回家模式配置；AUTO 未启用。人物与感知数据均为模拟（Simulation）。',
    scene: 'home',
    applied: [
      '主灯：开启 · 88%',
      '落地灯：开启 · 62%',
      '空调：开启 · 24°C · 制冷',
      '左帘：全开',
      '右帘：全开',
      '电视：关闭',
    ],
    preserved: [],
  };
  return {
    devices,
    ambient: 'day',
    autoEnabled: false,
    activeScene: 'home',
    manualOverrides: [],
    person: initialPerson(),
    timeline: [initialRecord],
    seenEventIds: [],
  };
}

function addOverride(overrides: readonly DeviceId[], id: DeviceId): DeviceId[] {
  return overrides.includes(id) ? [...overrides] : [...overrides, id];
}

function personActionLabel(type: PersonEventType): string {
  switch (type) {
    case 'person.entered':
      return '进入';
    case 'person.sitting':
      return '坐下';
    case 'person.walking':
      return '行走';
    case 'person.left':
      return '离开';
    case 'person.lost':
      return '信号短暂丢失';
    case 'person.stand_up':
      return '起身';
  }
}

function activityLabel(activity: PersonActivity): string {
  return PERSON_ACTIVITY_META[activity].label;
}

function isSemanticPersonDuplicate(person: PersonState, type: PersonEventType): boolean {
  switch (type) {
    case 'person.entered':
      return (
        person.presence === 'present' &&
        person.zone === 'entry' &&
        (person.activity === 'standing' || person.activity === 'walking')
      );
    case 'person.sitting':
      return person.presence === 'present' && person.activity === 'sitting';
    case 'person.walking':
      return person.presence === 'present' && person.activity === 'walking';
    case 'person.stand_up':
      return person.presence === 'present' && person.activity === 'standing_up';
    case 'person.left':
      return person.presence === 'away';
    case 'person.lost':
      return person.presence === 'lost';
  }
}

export function createButlerStore(options: ButlerStoreOptions = {}): StoreApi<ButlerStore> {
  const now = options.now ?? (() => Date.now());
  let seq = 0;
  /**
   * Provenance context for the record being created. Set synchronously at the
   * start of dispatch (or from the latest record before a tick-generated
   * grace record). This only labels records; it never affects control rules.
   */
  let contextInputMode: InputMode = 'simulation';

  const makeRecord = (fields: Omit<ButlerRecord, 'id' | 'seq' | 'at'>): ButlerRecord => {
    seq += 1;
    return { id: `rec-${seq}`, seq, at: now(), ...fields, inputMode: contextInputMode };
  };

  return createStore<ButlerStore>((set, get) => {
    const pushRecord = (base: ButlerState, record: ButlerRecord): Pick<ButlerState, 'timeline'> => ({
      timeline: [record, ...base.timeline].slice(0, 12),
    });

    const commit = (
      base: ButlerState,
      patch: Partial<ButlerState>,
      fields: Omit<ButlerRecord, 'id' | 'seq' | 'at'>,
      seenEventIds: string[],
    ): ButlerRecord => {
      const record = makeRecord(fields);
      set({
        ...patch,
        ...pushRecord(base, record),
        seenEventIds,
      });
      return record;
    };

    const ignored = (
      base: ButlerState,
      title: string,
      reason: string,
      seenEventIds: string[],
      personEvent?: PersonEventType,
    ): ButlerRecord =>
      commit(
        base,
        {},
        {
          source: 'system',
          kind: 'ignored',
          title,
          reason,
          scene: base.activeScene,
          applied: [],
          preserved: [],
          personEvent,
        },
        seenEventIds,
      );

    return {
      ...createInitialButlerState(now()),

      dispatch(event: ControlEvent): ButlerRecord {
        const state = get();
        contextInputMode =
          event.inputMode ?? (event.source === 'vision' ? 'video' : 'simulation');
        const inputMode = contextInputMode;
        const rawId = event.id;
        const seenEventIds = rawId
          ? [...state.seenEventIds, rawId].slice(-100)
          : state.seenEventIds;

        if (rawId && state.seenEventIds.includes(rawId)) {
          return ignored(
            state,
            '重复事件已忽略',
            '事件 ID 已处理；幂等保护阻止了重复执行，设备状态未发生变化。',
            state.seenEventIds,
            event.type.startsWith('person.') ? (event.type as PersonEventType) : undefined,
          );
        }

        switch (event.type) {
          case 'ambient.set': {
            if (event.ambient === state.ambient) {
              if (seenEventIds !== state.seenEventIds) set({ seenEventIds });
              return get().timeline[0];
            }
            set({ ambient: event.ambient, seenEventIds });
            return get().timeline[0];
          }

          case 'scene.activate': {
            const scene = event.scene;
            const hadOverrides = state.manualOverrides.length > 0;
            const wasAuto = state.autoEnabled;
            const result = applyScenePreset(state.devices, state.manualOverrides, scene, {
              ignoreOverrides: true,
            });
            const noVisibleChange =
              !result.changed &&
              !hadOverrides &&
              !wasAuto &&
              state.activeScene === scene &&
              state.manualOverrides.length === 0;
            const label = SCENE_META[scene].label;
            if (noVisibleChange) {
              return ignored(
                state,
                `${label}模式已就绪`,
                `设备已符合${label}模式预设，场景未重复执行，未产生设备副作用。`,
                seenEventIds,
              );
            }
            const reasonParts = [`用户选择${label}场景`];
            if (wasAuto) reasonParts.push('AUTO 已关闭');
            if (hadOverrides) reasonParts.push('手动锁定已清除');
            reasonParts.push('设备按场景预设执行');
            return commit(
              state,
              {
                devices: result.devices,
                autoEnabled: false,
                activeScene: scene,
                manualOverrides: [],
              },
              {
                source: 'scene',
                kind: 'scene',
                title: `切换至${label}模式`,
                reason: `${reasonParts.join('；')}。`,
                scene,
                applied: result.applied,
                preserved: [],
              },
              seenEventIds,
            );
          }

          case 'auto.set': {
            if (event.enabled === state.autoEnabled) {
              return ignored(
                state,
                `AUTO 已处于${event.enabled ? '开启' : '关闭'}状态`,
                'AUTO 状态未发生变化，未产生设备副作用。',
                seenEventIds,
              );
            }
            if (event.enabled) {
              const overrideNote =
                state.manualOverrides.length > 0
                  ? `当前有 ${state.manualOverrides.length} 项手动锁定（${overrideNames(state.manualOverrides).join('、')}），AUTO 将继续保留，不会覆盖这些设备。`
                  : '当前没有手动锁定；同一事件重复到达时不会重复执行设备动作。';
              return commit(
                state,
                { autoEnabled: true },
                {
                  source: 'auto',
                  kind: 'system',
                  title: 'AUTO 主动管家已启用',
                  reason: `本地确定性规则已启用，等待人物进入、坐下、行走或离开等感知事件。${overrideNote}`,
                  scene: state.activeScene,
                  applied: [],
                  preserved: [],
                },
                seenEventIds,
              );
            }
            return commit(
              state,
              { autoEnabled: false },
              {
                source: 'system',
                kind: 'system',
                title: 'AUTO 已关闭',
                reason: '保留当前设备状态，后续改由手动控制或场景按钮驱动。',
                scene: state.activeScene,
                applied: [],
                preserved: [],
              },
              seenEventIds,
            );
          }

          case 'override.clear': {
            if (state.manualOverrides.length === 0) {
              return ignored(
                state,
                '没有待交还的手动设定',
                '当前没有手动锁定，设备保持现有状态。',
                seenEventIds,
              );
            }
            const target: SceneId = state.activeScene ?? 'home';
            const wasList = overrideNames(state.manualOverrides).join('、');
            const result = applyScenePreset(state.devices, [], target, {
              ignoreOverrides: true,
            });
            const auto = state.autoEnabled;
            return commit(
              state,
              {
                devices: result.devices,
                manualOverrides: [],
                activeScene: target,
              },
              {
                source: auto ? 'auto' : 'scene',
                kind: auto ? 'auto' : 'scene',
                title: auto ? '手动设定已交还 AUTO' : '已恢复场景预设',
                reason: auto
                  ? `已清除 ${wasList} 的手动锁定，并重新应用当前 AI 场景判断（${SCENE_META[target].label}模式）；AUTO 保持启用。`
                  : `已清除 ${wasList} 的手动锁定，并重新应用当前场景预设（${SCENE_META[target].label}模式）。`,
                scene: target,
                applied: result.applied,
                preserved: [],
              },
              seenEventIds,
            );
          }

          case 'light.set': {
            const deviceId = event.deviceId;
            const current = state.devices[deviceId];
            let enabled = current.enabled;
            let brightness = current.brightness;
            if (event.brightness !== undefined) {
              brightness = Math.round(clamp(event.brightness, 0, 100));
              if (event.enabled === undefined) enabled = brightness > 0;
            }
            if (event.enabled !== undefined) {
              enabled = event.enabled;
              if (enabled && event.brightness === undefined && brightness <= 0) brightness = 80;
            }
            const changed = enabled !== current.enabled || brightness !== current.brightness;
            if (!changed) {
              return ignored(
                state,
                '灯光设置未变化',
                '目标值与当前状态一致，未产生设备动作，也未新增手动锁定。',
                seenEventIds,
              );
            }
            const label = deviceId === 'light_main' ? '主灯' : '落地灯';
            const overrides = addOverride(state.manualOverrides, deviceId);
            const reason = state.autoEnabled
              ? `手动控制优先；已锁定${label}，AUTO 不会覆盖该设备。`
              : `手动控制已生效，${label}已加入手动优先列表；选择场景按钮或“交还自动”可清除锁定。`;
            return commit(
              state,
              {
                devices: {
                  ...state.devices,
                  [deviceId]: { enabled, brightness },
                },
                manualOverrides: overrides,
              },
              {
                source: 'manual',
                kind: 'manual',
                title: `手动控制 · ${label}`,
                reason,
                scene: state.activeScene,
                applied: [lightLabel(deviceId, enabled, brightness)],
                preserved: [],
              },
              seenEventIds,
            );
          }

          case 'ac.set': {
            const current = state.devices.ac_main;
            const enabled = event.enabled ?? current.enabled;
            const temperature =
              event.temperature !== undefined
                ? Math.round(clamp(event.temperature, 16, 30))
                : current.temperature;
            const changed =
              enabled !== current.enabled || temperature !== current.temperature;
            if (!changed) {
              return ignored(
                state,
                '空调设置未变化',
                '目标值与当前状态一致，未产生设备动作，也未新增手动锁定。',
                seenEventIds,
              );
            }
            const overrides = addOverride(state.manualOverrides, 'ac_main');
            const reason = state.autoEnabled
              ? '手动控制优先；已锁定空调，AUTO 不会覆盖该设备。'
              : '手动控制已生效，空调已加入手动优先列表；选择场景按钮或“交还自动”可清除锁定。';
            return commit(
              state,
              {
                devices: {
                  ...state.devices,
                  ac_main: { ...current, enabled, temperature },
                },
                manualOverrides: overrides,
              },
              {
                source: 'manual',
                kind: 'manual',
                title: '手动控制 · 空调',
                reason,
                scene: state.activeScene,
                applied: [acLabel(enabled, temperature, current.mode)],
                preserved: [],
              },
              seenEventIds,
            );
          }

          case 'curtain.set': {
            const deviceId = event.deviceId;
            const current = state.devices[deviceId];
            let target = current.targetOpen;
            if (event.position !== undefined) {
              target = clamp(event.position, 0, 1);
            } else if (event.opened !== undefined) {
              target = event.opened ? 1 : 0;
            }
            target = Math.round(target * 100) / 100;
            if (target === current.targetOpen) {
              return ignored(
                state,
                '窗帘目标未变化',
                '目标开合位置与当前目标一致；未新增手动锁定，动画继续朝既有目标运行。',
                seenEventIds,
              );
            }
            const name = deviceId === 'curtain_left' ? '左帘' : '右帘';
            const wasMoving = Math.abs(current.open - current.targetOpen) > 0.001;
            const overrides = addOverride(state.manualOverrides, deviceId);
            const reason = `${
              state.autoEnabled
                ? `手动控制优先；已锁定${name}，AUTO 不会覆盖该设备。`
                : `手动控制已生效，${name}已加入手动优先列表。`
            }${wasMoving ? ' 开合动画中已更新目标，将从中途平滑反向。' : ' 开合动画将在后台连续播放。'}`;
            return commit(
              state,
              {
                devices: {
                  ...state.devices,
                  [deviceId]: { ...current, targetOpen: target },
                },
                manualOverrides: overrides,
              },
              {
                source: 'manual',
                kind: 'manual',
                title: `手动控制 · ${name}`,
                reason,
                scene: state.activeScene,
                applied: [curtainLabel(deviceId, target)],
                preserved: [],
              },
              seenEventIds,
            );
          }

          case 'tv.set': {
            const current = state.devices.tv_main;
            let enabled = event.enabled ?? current.enabled;
            let brightness =
              event.brightness !== undefined
                ? Math.round(clamp(event.brightness, 15, 100))
                : current.brightness;
            const content = event.content ?? current.content;
            if (event.enabled === true && event.brightness === undefined && brightness <= 0) {
              brightness = 70;
            }
            if (event.enabled !== undefined) enabled = event.enabled;
            const changed =
              enabled !== current.enabled ||
              brightness !== current.brightness ||
              content !== current.content;
            if (!changed) {
              return ignored(
                state,
                '电视设置未变化',
                '目标值与当前状态一致，未产生设备动作，也未新增手动锁定。',
                seenEventIds,
              );
            }
            const overrides = addOverride(state.manualOverrides, 'tv_main');
            const applied: string[] = [];
            if (enabled !== current.enabled || (enabled && (brightness !== current.brightness || content !== current.content))) {
              applied.push(tvLabel(enabled, brightness, content));
            } else if (content !== current.content) {
              applied.push(`电视：待机内容切换为 ${TV_CONTENT_LABEL[content]}`);
            } else if (brightness !== current.brightness) {
              applied.push(`电视：亮度 ${brightness}%`);
            }
            const reason = state.autoEnabled
              ? '手动控制优先；已锁定电视，AUTO 不会覆盖该设备。'
              : '手动控制已生效，电视已加入手动优先列表；选择场景按钮或“交还自动”可清除锁定。';
            return commit(
              state,
              {
                devices: {
                  ...state.devices,
                  tv_main: { enabled, brightness, content },
                },
                manualOverrides: overrides,
              },
              {
                source: 'manual',
                kind: 'manual',
                title: '手动控制 · 电视',
                reason,
                scene: state.activeScene,
                applied,
                preserved: [],
              },
              seenEventIds,
            );
          }

          case 'person.entered':
          case 'person.sitting':
          case 'person.walking':
          case 'person.left':
          case 'person.lost':
          case 'person.stand_up': {
            const eventType = event.type;
            const prev = state.person;
            const perceptionPrefix = inputMode === 'video' ? '本地视频感知' : '模拟感知';

            if (eventType === 'person.stand_up' && prev.activity !== 'sitting') {
              return ignored(
                state,
                '无需起身',
                '当前人物并非坐姿，未执行起身动作，设备状态保持不变。',
                seenEventIds,
                eventType,
              );
            }
            if (eventType === 'person.lost' && prev.presence === 'away') {
              return ignored(
                state,
                '人物已离开，无需启动宽限',
                '当前人物已处于离家状态，不重复进入信号丢失宽限。',
                seenEventIds,
                eventType,
              );
            }
            if (isSemanticPersonDuplicate(prev, eventType)) {
              return ignored(
                state,
                '重复事件已忽略',
                `Person 01 已处于“${activityLabel(prev.activity)}”状态；幂等保护阻止了重复执行，设备状态未发生变化。`,
                seenEventIds,
                eventType,
              );
            }

            const returnedFromLost = prev.presence === 'lost' && eventType !== 'person.left';
            let nextPerson: PersonState;
            switch (eventType) {
              case 'person.entered':
                nextPerson = {
                  ...prev,
                  presence: 'present',
                  activity: 'standing',
                  zone: 'entry',
                  lostGraceRemaining: 0,
                };
                break;
              case 'person.sitting':
                nextPerson = {
                  ...prev,
                  presence: 'present',
                  activity: 'sitting',
                  zone: 'sofa',
                  lostGraceRemaining: 0,
                };
                break;
              case 'person.walking':
                nextPerson = {
                  ...prev,
                  presence: 'present',
                  activity: 'walking',
                  zone: 'living',
                  lostGraceRemaining: 0,
                };
                break;
              case 'person.stand_up':
                nextPerson = {
                  ...prev,
                  presence: 'present',
                  activity: 'standing_up',
                  zone: 'sofa',
                  lostGraceRemaining: 0,
                };
                break;
              case 'person.left':
                nextPerson = {
                  ...prev,
                  presence: 'away',
                  activity: 'away',
                  zone: 'away',
                  lostGraceRemaining: 0,
                };
                break;
              case 'person.lost':
                nextPerson = {
                  ...prev,
                  presence: 'lost',
                  lostGraceRemaining: LOST_GRACE_SECONDS,
                };
                break;
            }

            if (!state.autoEnabled) {
              if (eventType === 'person.lost') {
                return commit(
                  state,
                  { person: nextPerson },
                  {
                    source: 'system',
                    kind: 'perception',
                    title: `${perceptionPrefix} · Person 01 信号短暂丢失`,
                    reason: `AUTO 未启用；仅更新人物状态并启动 ${LOST_GRACE_SECONDS} 秒宽限。宽限内重新出现将取消判断，超时后人物标记为离家，但不改变设备状态。`,
                    scene: state.activeScene,
                    applied: [],
                    preserved: [],
                    personEvent: eventType,
                  },
                  seenEventIds,
                );
              }
              const ret = returnedFromLost ? '人物重新出现，已取消丢失宽限。' : '';
              const action = personActionLabel(eventType);
              return commit(
                state,
                { person: nextPerson },
                {
                  source: 'system',
                  kind: 'perception',
                  title: `${perceptionPrefix} · Person 01 ${action}`,
                  reason: `${ret}AUTO 未启用；仅更新人物状态为“${activityLabel(nextPerson.activity)} / ${PERSON_ZONE_META[nextPerson.zone].label}”，未执行自动设备控制。`,
                  scene: state.activeScene,
                  applied: [],
                  preserved: [],
                  personEvent: eventType,
                },
                seenEventIds,
              );
            }

            // AUTO enabled: deterministic rule layer.
            const ret = returnedFromLost ? '人物重新出现，已取消丢失宽限。' : '';
            const currentSceneLabel = state.activeScene
              ? SCENE_META[state.activeScene].label
              : '未设定';

            if (eventType === 'person.lost') {
              return commit(
                state,
                { person: nextPerson },
                {
                  source: 'auto',
                  kind: 'auto',
                  title: 'Person 01 短暂丢失 · 进入宽限',
                  reason: `识别到人物信号短暂丢失；启动 ${LOST_GRACE_SECONDS} 秒宽限，暂不执行离家模式。宽限内重新出现将取消判断并保持当前场景。`,
                  scene: state.activeScene,
                  applied: [],
                  preserved: [],
                  personEvent: eventType,
                },
                seenEventIds,
              );
            }

            let targetScene: SceneId | null = null;
            let title = '';
            let reason = '';
            if (eventType === 'person.entered') {
              targetScene = 'home';
              title = 'Person 01 进入 · 执行回家模式';
              reason = `${ret}规则：人物进入 → 回家模式。`;
            } else if (eventType === 'person.sitting') {
              targetScene = 'relax';
              title = 'Person 01 坐下 · 执行休息模式';
              reason = `${ret}规则：人物坐下 → 休息模式。`;
            } else if (eventType === 'person.walking') {
              if (state.activeScene === 'home') {
                title = 'Person 01 行走 · 保持回家模式';
                reason = `${ret}人物开始行走；当前已处于回家模式，保持现有设备状态，不重复执行设备动作。`;
              } else {
                targetScene = 'home';
                title = 'Person 01 行走 · 恢复回家模式';
                reason = `${ret}人物起身行走；规则：恢复活动 → 回家模式。`;
              }
            } else if (eventType === 'person.left') {
              targetScene = 'away';
              title = 'Person 01 离开 · 执行离家模式';
              reason = '规则：人物离开 → 离家模式，关闭主要设备并合上窗帘。';
            } else {
              title = 'Person 01 起身 · 保持当前场景';
              reason = `${ret}人物从沙发起身；起身不单独改变场景，保持当前${currentSceneLabel}模式，等待行走或离开事件。`;
            }

            let devices = state.devices;
            let activeScene = state.activeScene;
            let applied: string[] = [];
            let preserved: string[] = [];
            if (targetScene) {
              const result = applyScenePreset(
                state.devices,
                state.manualOverrides,
                targetScene,
              );
              devices = result.devices;
              activeScene = targetScene;
              applied = result.applied;
              preserved = result.preserved;
              if (preserved.length > 0) {
                reason += ` 手动优先已保留：${preserved.join('、')}；这些设备未被自动覆盖。`;
              }
              if (!result.changed && preserved.length === 0) {
                reason += ' 设备已处于目标状态，无需重复执行。';
              }
            }

            return commit(
              state,
              { person: nextPerson, devices, activeScene },
              {
                source: 'auto',
                kind: 'auto',
                title,
                reason,
                scene: activeScene,
                applied,
                preserved,
                personEvent: eventType,
              },
              seenEventIds,
            );
          }

          default: {
            return ignored(
              state,
              '未知事件',
              '事件类型不在统一协议内，未执行任何动作。',
              seenEventIds,
            );
          }
        }
      },

      tick(dt: number): void {
        if (!(dt > 0)) return;
        const state = get();
        const step = dt / CURTAIN_TRAVEL_SECONDS;

        const advanceCurtain = (
          current: DeviceStates['curtain_left'],
        ): DeviceStates['curtain_left'] => {
          if (current.open === current.targetOpen) return current;
          const delta = current.targetOpen - current.open;
          if (Math.abs(delta) <= step + 1e-9) {
            return { ...current, open: current.targetOpen };
          }
          const move = Math.sign(delta) * step;
          return { ...current, open: clamp(current.open + move, 0, 1) };
        };

        const curtainLeft = advanceCurtain(state.devices.curtain_left);
        const curtainRight = advanceCurtain(state.devices.curtain_right);
        const curtainsChanged =
          curtainLeft.open !== state.devices.curtain_left.open ||
          curtainRight.open !== state.devices.curtain_right.open;

        let ac = state.devices.ac_main;
        let acChanged = false;
        if (ac.enabled) {
          const diff = ac.temperature - ac.currentTemperature;
          if (Math.abs(diff) > 0.01) {
            const stepTemp = Math.min(Math.abs(diff), AC_COOL_RATE * dt);
            let nextTemp = ac.currentTemperature + Math.sign(diff) * stepTemp;
            if (Math.abs(ac.temperature - nextTemp) < 0.05) nextTemp = ac.temperature;
            if (nextTemp !== ac.currentTemperature) {
              ac = { ...ac, currentTemperature: nextTemp };
              acChanged = true;
            }
          }
        }

        let person = state.person;
        let lostChanged = false;
        let devices: DeviceStates = {
          ...state.devices,
          curtain_left: curtainLeft,
          curtain_right: curtainRight,
          ac_main: ac,
        };
        let activeScene = state.activeScene;
        let record: ButlerRecord | null = null;
        let newTimeline: ButlerRecord[] | null = null;

        if (state.person.presence === 'lost') {
          const remaining = state.person.lostGraceRemaining - dt;
          if (remaining > 0) {
            if (remaining !== state.person.lostGraceRemaining) {
              person = { ...state.person, lostGraceRemaining: remaining };
              lostChanged = true;
            }
          } else {
            person = {
              ...state.person,
              presence: 'away',
              activity: 'away',
              zone: 'away',
              lostGraceRemaining: 0,
            };
            lostChanged = true;
            // Grace-timeout records inherit provenance from the state that
            // started the lost window (the latest timeline record).
            contextInputMode = state.timeline[0]?.inputMode ?? contextInputMode;
            if (state.autoEnabled) {
              const result = applyScenePreset(devices, state.manualOverrides, 'away');
              devices = result.devices;
              activeScene = 'away';
              let reason = `人物信号丢失已超过 ${LOST_GRACE_SECONDS} 秒宽限，仍无重新识别；规则：持续丢失 → 离家模式。`;
              if (result.preserved.length > 0) {
                reason += ` 手动优先已保留：${result.preserved.join('、')}；这些设备未被自动覆盖。`;
              }
              record = makeRecord({
                source: 'auto',
                kind: 'auto',
                title: 'Person 01 持续未出现 · 执行离家模式',
                reason,
                scene: 'away',
                applied: result.applied,
                preserved: result.preserved,
                personEvent: 'person.lost',
              });
            } else {
              record = makeRecord({
                source: 'system',
                kind: 'system',
                title: 'Person 01 已标记为离家',
                reason: `人物信号丢失已超过 ${LOST_GRACE_SECONDS} 秒宽限；AUTO 未启用，未改变设备状态。`,
                scene: state.activeScene,
                applied: [],
                preserved: [],
                personEvent: 'person.lost',
              });
            }
            newTimeline = [record, ...state.timeline].slice(0, 12);
          }
        }

        if (!curtainsChanged && !acChanged && !lostChanged) return;

        set({
          devices,
          person,
          activeScene,
          ...(newTimeline ? { timeline: newTimeline } : {}),
        });
      },

      settlePerson(zone?: PersonZone): void {
        const state = get();
        const { activity, presence } = state.person;
        if (presence !== 'present') return;
        if (activity !== 'walking' && activity !== 'standing_up') return;
        set({
          person: {
            ...state.person,
            activity: 'standing',
            zone: zone ?? (activity === 'standing_up' ? 'sofa' : 'living'),
          },
        });
      },
    };
  });
}

export const butlerStore: StoreApi<ButlerStore> = createButlerStore();

export function useButlerStore<T>(selector: (state: ButlerStore) => T): T {
  return useStore(butlerStore, selector);
}
