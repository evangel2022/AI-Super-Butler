/**
 * P1.1 video-input configuration and diagnostic test knobs.
 * No model/detection dependencies or inference live in P1.1.
 */
export const DEFAULT_SAMPLE_FPS = 5;
export const MIN_SAMPLE_FPS = 2;
export const MAX_SAMPLE_FPS = 10;
export const SAMPLE_FPS_OPTIONS = [2, 3, 4, 5, 6, 8, 10] as const;

export const MAX_VIDEO_FILE_BYTES = 500 * 1024 * 1024;
export const METADATA_TIMEOUT_MS = 8000;
export const DEFAULT_WORKER_TIMEOUT_MS = 3000;
export const MAX_VIDEO_DURATION_SECONDS = 30 * 60;

export type WorkerFailMode = 'none' | 'init-error' | 'frame-error' | 'crash';

export interface VisionDebugConfig {
  /**
   * Diagnostic/test opt-in for the controlled rAF fallback. Also used by E2E
   * (`?p1Fallback=1`) to exercise the visible fallback path.
   */
  forceFallback: boolean;
  /**
   * Diagnostic/test-only simulation of a browser without
   * requestVideoFrameCallback. Unlike forceFallback, this leaves fallback
   * unconsented until the user clicks "启用降级采样" (or opts in via p1Fallback).
   */
  disableRvfc: boolean;
  /** Test/diagnostic delay in the frame worker (0 in normal operation). */
  workerDelayMs: number;
  /** Test/diagnostic worker failure injection (none in normal operation). */
  workerFailMode: WorkerFailMode;
  /** Per-frame worker acknowledgement timeout. */
  workerTimeoutMs: number;
}

export function clampSampleFps(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SAMPLE_FPS;
  return Math.min(MAX_SAMPLE_FPS, Math.max(MIN_SAMPLE_FPS, Math.round(value * 10) / 10));
}

export function sampleIntervalMs(fps: number): number {
  return 1000 / clampSampleFps(fps);
}

/**
 * Query-string diagnostics are intentionally explicit and inert by default.
 * They exist only to exercise backpressure, fallback and worker-failure paths
 * deterministically in automated tests/screenshots; they do not enable models
 * or change G1 control rules.
 */
export function readVisionDebugConfig(
  search: string = typeof window !== 'undefined' ? window.location.search : '',
): VisionDebugConfig {
  const params = new URLSearchParams(search);
  const failRaw = params.get('p1WorkerFail');
  const workerFailMode: WorkerFailMode =
    failRaw === 'init-error' || failRaw === 'frame-error' || failRaw === 'crash'
      ? failRaw
      : 'none';
  const delayRaw = Number(params.get('p1WorkerDelayMs') ?? '0');
  const workerDelayMs = Number.isFinite(delayRaw)
    ? Math.max(0, Math.min(5000, Math.round(delayRaw)))
    : 0;
  const timeoutRaw = Number(params.get('p1WorkerTimeoutMs') ?? '');
  const workerTimeoutMs = Number.isFinite(timeoutRaw) && timeoutRaw > 0
    ? Math.max(200, Math.min(10000, Math.round(timeoutRaw)))
    : DEFAULT_WORKER_TIMEOUT_MS;
  return {
    forceFallback: params.get('p1Fallback') === '1',
    disableRvfc: params.get('p1DisableRvfc') === '1',
    workerDelayMs,
    workerFailMode,
    workerTimeoutMs,
  };
}

export interface SampleFpsOption {
  value: number;
  label: string;
}

export const SAMPLE_FPS_SELECT_OPTIONS: SampleFpsOption[] = SAMPLE_FPS_OPTIONS.map((value) => ({
  value,
  label: `${value} FPS`,
}));

// --- P1.2–P1.4 real local-model configuration ---

export const PERCEPTION_DEBUG_DEFAULTS = {
  enabled: true,
  delegate: 'GPU' as 'GPU' | 'CPU',
  modelFail: 'none' as 'none' | 'init' | 'frame' | 'crash',
  modelTimeoutMs: 12_000,
};

export interface PerceptionDebugConfig {
  enabled: boolean;
  delegate: 'GPU' | 'CPU';
  modelFail: 'none' | 'init' | 'frame' | 'crash';
  /** Diagnostic: allow the next retry after an injected failure to load normally. */
  recover: boolean;
  modelTimeoutMs: number;
}

/**
 * Diagnostic knobs for P1.2–P1.4 model tests. Kept separate from
 * readVisionDebugConfig so all P1.1 transport behavior/config tests remain
 * byte-for-byte compatible.
 */
export function readPerceptionDebugConfig(
  search: string = typeof window !== 'undefined' ? window.location.search : '',
): PerceptionDebugConfig {
  const params = new URLSearchParams(search);
  const failRaw = params.get('p1ModelFail');
  const modelFail: PerceptionDebugConfig['modelFail'] =
    failRaw === 'init' || failRaw === 'frame' || failRaw === 'crash' ? failRaw : 'none';
  const timeoutRaw = Number(params.get('p1ModelTimeoutMs') ?? '');
  const modelTimeoutMs =
    Number.isFinite(timeoutRaw) && timeoutRaw > 0
      ? Math.max(300, Math.min(30000, Math.round(timeoutRaw)))
      : PERCEPTION_DEBUG_DEFAULTS.modelTimeoutMs;
  return {
    enabled: params.get('p1Perception') !== '0',
    delegate: params.get('p1Delegate') === 'CPU' ? 'CPU' : 'GPU',
    modelFail,
    recover: params.get('p1ModelRecover') === '1',
    modelTimeoutMs,
  };
}

export const PERCEPTION_MODEL_PATHS = {
  wasmBasePath: '/wasm/p1',
  poseModelPath: '/models/p1/pose_landmarker_lite.task',
  poseModelName: 'pose_landmarker_lite.task',
} as const;

/** Model thresholds used by the real MediaPipe Tasks Vision worker. */
export const PERCEPTION_MODEL_THRESHOLDS = {
  numPoses: 1,
  minDetectionConfidence: 0.5,
  minPresenceConfidence: 0.5,
  minTrackingConfidence: 0.5,
  warmup: true,
} as const;

/** Behaviour/tracking gates (media-time based; tune with real clips, unit-tested). */
export const PERCEPTION_GATES = {
  presenceConfirmMs: 260,
  sittingConfirmMs: 480,
  standUpConfirmMs: 650,
  walkingConfirmMs: 380,
  standingConfirmMs: 420,
  missingToLostMs: 600,
  sitKneeAngleMax: 135,
  sitKneeStrongMax: 132,
  sitHipAngleMax: 145,
  sitHipStrongMax: 165,
  standKneeAngleMin: 145,
  standHipAngleMin: 140,
  thighRatioSitMax: 0.46,
  thighRatioRelaxedSitMax: 0.46,
  thighRatioStrongSitMax: 0.36,
  stopConfirmMs: 5000,
  minPoseScore: 0.5,
  minSittingConfidence: 0.55,
  walkMotionMin: 0.075,
  walkHeightSpeedMin: 0.11,
  walkMinSpeedForHeight: 0.04,
  poseOnlyMinScore: 0.55,
  exitEdgeCenterY: 0.82,
  reacquireMs: 900,
} as const;
