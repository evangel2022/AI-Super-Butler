export const DEVICE_IDS = [
  'light_main',
  'light_floor',
  'ac_main',
  'curtain_left',
  'curtain_right',
  'tv_main',
] as const;

export type DeviceId = (typeof DEVICE_IDS)[number];
export type LightId = 'light_main' | 'light_floor';
export type CurtainId = 'curtain_left' | 'curtain_right';

export const SCENE_IDS = ['home', 'relax', 'sleep', 'away'] as const;
export type SceneId = (typeof SCENE_IDS)[number];
export type SceneMode = Exclude<SceneId, 'away'>;

export type AmbientMode = 'day' | 'night';
export type TvContent = 'aurora' | 'sunset';
export type AcMode = 'cool' | 'night';

export type EventSource = 'user' | 'simulation' | 'auto' | 'vision' | 'scene' | 'system';
/**
 * Provenance mode of the active input source. Defaults to the G1 simulation
 * path. P1.1 adds a local-video input mode; it does not replace the 3D room.
 */
export type InputMode = 'simulation' | 'video';

export const PERSON_EVENT_TYPES = [
  'person.entered',
  'person.sitting',
  'person.walking',
  'person.left',
  'person.lost',
  'person.stand_up',
] as const;
export type PersonEventType = (typeof PERSON_EVENT_TYPES)[number];

export type PersonPresence = 'present' | 'lost' | 'away';
export type PersonActivity = 'standing' | 'walking' | 'sitting' | 'standing_up' | 'away';
export type PersonZone = 'entry' | 'living' | 'window' | 'sofa' | 'away';

export interface LightDeviceState {
  enabled: boolean;
  /** Target brightness in percent, 0–100. */
  brightness: number;
}

export interface AcDeviceState {
  enabled: boolean;
  /** Target temperature in °C, 16–30. */
  temperature: number;
  /** Simulated room temperature in °C; moves toward target while enabled. */
  currentTemperature: number;
  mode: AcMode;
}

export interface CurtainDeviceState {
  /** Actual open amount 0..1 (0 closed, 1 open). Driven by tick(). */
  open: number;
  /** Desired open amount 0..1. Animation reverses toward this at any time. */
  targetOpen: number;
}

export interface TvDeviceState {
  enabled: boolean;
  /** Screen brightness in percent, 15–100. */
  brightness: number;
  content: TvContent;
}

export interface DeviceStates {
  light_main: LightDeviceState;
  light_floor: LightDeviceState;
  ac_main: AcDeviceState;
  curtain_left: CurtainDeviceState;
  curtain_right: CurtainDeviceState;
  tv_main: TvDeviceState;
}

export interface PersonState {
  id: 'person_01';
  name: 'Person 01';
  presence: PersonPresence;
  activity: PersonActivity;
  zone: PersonZone;
  /** Seconds left in the short-signal-loss grace window. */
  lostGraceRemaining: number;
}

export type DecisionSource = 'auto' | 'manual' | 'scene' | 'system';
export type RecordKind = 'auto' | 'manual' | 'scene' | 'system' | 'ignored' | 'perception';

export interface ButlerRecord {
  id: string;
  seq: number;
  at: number;
  /** Input source mode at the time the decision was recorded. Absent = simulation. */
  inputMode?: InputMode;
  source: DecisionSource;
  kind: RecordKind;
  title: string;
  reason: string;
  scene: SceneId | null;
  applied: string[];
  preserved: string[];
  personEvent?: PersonEventType;
}

export interface ButlerState {
  devices: DeviceStates;
  ambient: AmbientMode;
  autoEnabled: boolean;
  activeScene: SceneId | null;
  manualOverrides: DeviceId[];
  person: PersonState;
  timeline: ButlerRecord[];
  /** Recent event IDs used for idempotency protection (bounded). */
  seenEventIds: string[];
}

export type ControlEvent =
  | {
      id?: string;
      inputMode?: InputMode;
      type: 'light.set';
      deviceId: LightId;
      enabled?: boolean;
      brightness?: number;
      source?: EventSource;
    }
  | {
      id?: string;
      inputMode?: InputMode;
      type: 'ac.set';
      enabled?: boolean;
      temperature?: number;
      source?: EventSource;
    }
  | {
      id?: string;
      inputMode?: InputMode;
      type: 'curtain.set';
      deviceId: CurtainId;
      opened?: boolean;
      position?: number;
      source?: EventSource;
    }
  | {
      id?: string;
      inputMode?: InputMode;
      type: 'tv.set';
      enabled?: boolean;
      brightness?: number;
      content?: TvContent;
      source?: EventSource;
    }
  | { id?: string; inputMode?: InputMode; type: 'scene.activate'; scene: SceneMode; source?: EventSource }
  | { id?: string; inputMode?: InputMode; type: 'auto.set'; enabled: boolean; source?: EventSource }
  | { id?: string; inputMode?: InputMode; type: 'ambient.set'; ambient: AmbientMode; source?: EventSource }
  | { id?: string; inputMode?: InputMode; type: 'override.clear'; source?: EventSource }
  | { id?: string; inputMode?: InputMode; type: PersonEventType; source?: EventSource };

export interface SceneMeta {
  id: SceneId;
  label: string;
  english: string;
  icon: 'home' | 'relax' | 'sleep' | 'away';
  summary: string;
}

export const SCENE_META: Record<SceneId, SceneMeta> = {
  home: {
    id: 'home',
    label: '回家',
    english: 'ARRIVE HOME',
    icon: 'home',
    summary: '明亮、舒适、有迎接感的日常居家状态',
  },
  relax: {
    id: 'relax',
    label: '休息',
    english: 'UNWIND',
    icon: 'relax',
    summary: '主灯调暗、落地灯与电视营造柔和氛围',
  },
  sleep: {
    id: 'sleep',
    label: '睡眠',
    english: 'SLEEP',
    icon: 'sleep',
    summary: '灯光与电视关闭，窗帘合拢，空调进入夜间设置',
  },
  away: {
    id: 'away',
    label: '离家',
    english: 'AWAY',
    icon: 'away',
    summary: '人物已离开，设备节能关闭',
  },
};

export const DEVICE_META: Record<
  DeviceId,
  { label: string; short: string; english: string; room: string }
> = {
  light_main: { label: '主灯', short: '主灯', english: 'Pendant Light', room: '客厅中央' },
  light_floor: { label: '落地灯', short: '落地灯', english: 'Floor Lamp', room: '窗边阅读角' },
  ac_main: { label: '空调', short: '空调', english: 'Climate', room: '右侧墙面' },
  curtain_left: { label: '左帘', short: '左帘', english: 'Left Drape', room: '电视侧窗边' },
  curtain_right: { label: '右帘', short: '右帘', english: 'Right Drape', room: '玄关侧窗边' },
  tv_main: { label: '电视', short: '电视', english: 'Television', room: '电视墙' },
};

export const PERSON_ACTIVITY_META: Record<
  PersonActivity,
  { label: string; english: string }
> = {
  standing: { label: '站立', english: 'Standing' },
  walking: { label: '行走', english: 'Walking' },
  sitting: { label: '坐下', english: 'Seated' },
  standing_up: { label: '起身', english: 'Standing up' },
  away: { label: '已离开', english: 'Away' },
};

export const PERSON_ZONE_META: Record<PersonZone, { label: string; english: string }> = {
  entry: { label: '玄关', english: 'Entry' },
  living: { label: '客厅中央', english: 'Living Area' },
  window: { label: '阅读角', english: 'Reading Nook' },
  sofa: { label: '沙发区', english: 'Sofa' },
  away: { label: '不在家', english: 'Away' },
};

export const LOST_GRACE_SECONDS = 6;
export const CURTAIN_TRAVEL_SECONDS = 1.4;
export const AC_COOL_RATE = 0.55;
