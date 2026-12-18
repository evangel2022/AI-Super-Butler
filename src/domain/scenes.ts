import type {
  AcMode,
  DeviceId,
  DeviceStates,
  SceneId,
  TvContent,
} from './types';
import { SCENE_META } from './types';

export interface ScenePreset {
  light_main: { enabled: boolean; brightness: number };
  light_floor: { enabled: boolean; brightness: number };
  ac_main: { enabled: boolean; temperature?: number; mode?: AcMode };
  /** Desired open amount for both curtains: 0 closed, 1 fully open. */
  curtains: number;
  tv_main: { enabled: boolean; brightness?: number; content?: TvContent };
}

/**
 * Scene presets. Home / relax / sleep are directly selectable; away is produced
 * by the AUTO rules (person left, or sustained signal loss beyond grace).
 */
export const SCENE_PRESETS: Record<SceneId, ScenePreset> = {
  home: {
    light_main: { enabled: true, brightness: 88 },
    light_floor: { enabled: true, brightness: 62 },
    ac_main: { enabled: true, temperature: 24, mode: 'cool' },
    curtains: 1,
    tv_main: { enabled: false },
  },
  relax: {
    light_main: { enabled: true, brightness: 26 },
    light_floor: { enabled: true, brightness: 88 },
    ac_main: { enabled: true, temperature: 25, mode: 'cool' },
    curtains: 0.42,
    tv_main: { enabled: true, brightness: 72, content: 'sunset' },
  },
  sleep: {
    light_main: { enabled: false, brightness: 26 },
    light_floor: { enabled: false, brightness: 88 },
    ac_main: { enabled: true, temperature: 26, mode: 'night' },
    curtains: 0,
    tv_main: { enabled: false },
  },
  away: {
    light_main: { enabled: false, brightness: 88 },
    light_floor: { enabled: false, brightness: 62 },
    ac_main: { enabled: false },
    curtains: 0,
    tv_main: { enabled: false },
  },
};

export const TV_CONTENT_LABEL: Record<TvContent, string> = {
  aurora: '极光氛围',
  sunset: '日落影院',
};

export const AC_MODE_LABEL: Record<AcMode, string> = {
  cool: '制冷',
  night: '夜间静音',
};

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function percent(value: number): number {
  return Math.round(clamp(value, 0, 1) * 100);
}

export function curtainLabel(deviceId: 'curtain_left' | 'curtain_right', targetOpen: number): string {
  const name = deviceId === 'curtain_left' ? '左帘' : '右帘';
  const pct = percent(targetOpen);
  if (pct >= 100) return `${name}：全开`;
  if (pct <= 0) return `${name}：关闭`;
  return `${name}：开启至 ${pct}%`;
}

export function lightLabel(deviceId: 'light_main' | 'light_floor', enabled: boolean, brightness: number): string {
  const name = deviceId === 'light_main' ? '主灯' : '落地灯';
  return enabled ? `${name}：开启 · ${Math.round(brightness)}%` : `${name}：关闭`;
}

export function acLabel(enabled: boolean, temperature: number, mode: AcMode): string {
  if (!enabled) return '空调：关闭';
  return `空调：开启 · ${Math.round(temperature)}°C · ${AC_MODE_LABEL[mode]}`;
}

export function tvLabel(enabled: boolean, brightness: number, content: TvContent): string {
  if (!enabled) return '电视：关闭';
  return `电视：开启 · ${TV_CONTENT_LABEL[content]} · ${Math.round(brightness)}%`;
}

export interface SceneApplication {
  devices: DeviceStates;
  applied: string[];
  preserved: string[];
  changed: boolean;
}

/**
 * Pure scene application. Manual overrides are respected: an overridden device
 * is only left untouched when the preset would actually alter it. That device
 * is then reported in `preserved` for the decision brief.
 */
export function applyScenePreset(
  current: DeviceStates,
  overrides: readonly DeviceId[],
  scene: SceneId,
  options: { ignoreOverrides?: boolean } = {},
): SceneApplication {
  const preset = SCENE_PRESETS[scene];
  const overridden = new Set(options.ignoreOverrides ? [] : overrides);
  const next: DeviceStates = {
    light_main: { ...current.light_main },
    light_floor: { ...current.light_floor },
    ac_main: { ...current.ac_main },
    curtain_left: { ...current.curtain_left },
    curtain_right: { ...current.curtain_right },
    tv_main: { ...current.tv_main },
  };
  const applied: string[] = [];
  const preserved: string[] = [];

  // --- Lights ---
  for (const deviceId of ['light_main', 'light_floor'] as const) {
    const before = current[deviceId];
    const want = preset[deviceId];
    const differs = before.enabled !== want.enabled || before.brightness !== want.brightness;
    if (!differs) continue;
    if (overridden.has(deviceId)) {
      preserved.push(deviceId === 'light_main' ? '主灯' : '落地灯');
      continue;
    }
    next[deviceId] = { enabled: want.enabled, brightness: want.brightness };
    applied.push(lightLabel(deviceId, want.enabled, want.brightness));
  }

  // --- Air conditioner ---
  {
    const before = current.ac_main;
    const want = preset.ac_main;
    const wantTemperature = want.temperature ?? before.temperature;
    const wantMode = want.mode ?? before.mode;
    const differs =
      before.enabled !== want.enabled ||
      (want.enabled &&
        (before.temperature !== wantTemperature || before.mode !== wantMode));
    if (differs) {
      if (overridden.has('ac_main')) {
        preserved.push('空调');
      } else {
        next.ac_main = {
          enabled: want.enabled,
          temperature: want.enabled ? wantTemperature : before.temperature,
          mode: want.enabled ? wantMode : before.mode,
          currentTemperature: before.currentTemperature,
        };
        applied.push(acLabel(want.enabled, want.enabled ? wantTemperature : before.temperature, want.enabled ? wantMode : before.mode));
      }
    }
  }

  // --- Curtains (independent left / right) ---
  for (const deviceId of ['curtain_left', 'curtain_right'] as const) {
    const before = current[deviceId];
    const target = preset.curtains;
    if (before.targetOpen === target) continue;
    if (overridden.has(deviceId)) {
      preserved.push(deviceId === 'curtain_left' ? '左帘' : '右帘');
      continue;
    }
    next[deviceId] = { ...before, targetOpen: target };
    applied.push(curtainLabel(deviceId, target));
  }

  // --- Television ---
  {
    const before = current.tv_main;
    const want = preset.tv_main;
    if (want.enabled) {
      const wantBrightness = want.brightness ?? before.brightness;
      const wantContent = want.content ?? before.content;
      const differs =
        !before.enabled ||
        before.brightness !== wantBrightness ||
        before.content !== wantContent;
      if (differs) {
        if (overridden.has('tv_main')) {
          preserved.push('电视');
        } else {
          next.tv_main = {
            enabled: true,
            brightness: wantBrightness,
            content: wantContent,
          };
          applied.push(tvLabel(true, wantBrightness, wantContent));
        }
      }
    } else if (before.enabled) {
      if (overridden.has('tv_main')) {
        preserved.push('电视');
      } else {
        next.tv_main = { ...before, enabled: false };
        applied.push('电视：关闭');
      }
    }
  }

  return { devices: next, applied, preserved, changed: applied.length > 0 };
}

export function sceneTitle(scene: SceneId): string {
  return SCENE_META[scene].label;
}

/** Human-readable list of devices currently locked by manual control. */
export function overrideNames(overrides: readonly DeviceId[]): string[] {
  const names: Record<DeviceId, string> = {
    light_main: '主灯',
    light_floor: '落地灯',
    ac_main: '空调',
    curtain_left: '左帘',
    curtain_right: '右帘',
    tv_main: '电视',
  };
  return overrides.map((id) => names[id]);
}
