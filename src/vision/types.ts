/**
 * P1.1 video-input contracts. No human-detection/model types are introduced
 * in this phase; the worker transports frames and acknowledges them only.
 */
import type { InputMode } from '../domain/types';

export type SamplerMode = 'rvfc' | 'raf-fallback' | 'unavailable';
export type TimestampSource = 'mediaTime' | 'currentTime-fallback';

export type VideoPhase = 'idle' | 'loading' | 'ready' | 'playing' | 'paused' | 'ended' | 'error';

export type VideoErrorCode =
  | 'unsupported_type'
  | 'empty_file'
  | 'too_large'
  | 'duration_too_long'
  | 'metadata_timeout'
  | 'decode_error'
  | 'unsupported_codec'
  | 'play_rejected'
  | 'worker_unavailable'
  | 'unknown';

export interface VideoErrorInfo {
  code: VideoErrorCode;
  message: string;
  detail?: string;
}

export interface VideoFileMeta {
  name: string;
  size: number;
  type: string;
  durationMs: number;
  width: number;
  height: number;
}

/** Provenance attached to every captured frame. */
export interface FrameTicket {
  sessionId: string;
  epoch: number;
  frameSeq: number;
  /** Media PTS in milliseconds. `mediaTime` comes from rVFC metadata. */
  ptsMs: number;
  /** `performance.now()`-compatible wall time at capture. */
  sampledAtMs: number;
  /** Explicitly distinguishes exact rVFC mediaTime from fallback estimates. */
  timestampSource: TimestampSource;
}

/** The frame packet sent to the dedicated P1.1 video worker. */
export interface VideoFramePacket extends FrameTicket {
  width: number;
  height: number;
  bitmap: ImageBitmap;
}

export interface SamplerStats {
  mode: SamplerMode;
  epoch: number;
  frameSeq: number;
  samples: number;
  lastPtsMs: number | null;
  lastFrameSeq: number | null;
  lastIntervalMs: number | null;
  lastSource: TimestampSource | null;
  invalidPts: number;
  droppedOutOfOrder: number;
  callbackCount: number;
}

export interface SamplerSnapshot {
  stats: SamplerStats;
  fallbackRequired: boolean;
  fallbackReason: string | null;
}

// --- P1.2–P1.4 perception transports (real local model output; no fake data) ---

export interface NormalizedBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LandmarkPoint {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export interface RawPersonDetection {
  box: NormalizedBox;
  score: number;
  label: string;
}

export interface RawPose {
  landmarks: LandmarkPoint[];
  worldLandmarks?: LandmarkPoint[];
  /** Mean visibility / presence proxy derived from the real pose output. */
  poseScore: number;
}

export interface RawPerceptionFrame {
  detectionCount: number;
  detections: RawPersonDetection[];
  poses: RawPose[];
  inference: {
    delegate: 'GPU' | 'CPU';
    poseMs: number;
    detectorMs: number;
    totalMs: number;
    warm: boolean;
  };
}

export interface PerceptionModelInfo {
  poseModel: string;
  /** Always null in the pose-only release (EfficientDet removed for license clarity). */
  detectorModel: string | null;
  delegate: 'GPU' | 'CPU';
  /** Always false in the pose-only release. */
  detectorEnabled: boolean;
  warmupMs: number;
  initMs: number;
  poseMs: number;
  detectorMs: number;
}

export interface PerceptionWorkerConfig {
  wasmBasePath: string;
  poseModelPath: string;
  delegate: 'GPU' | 'CPU';
  numPoses: number;
  minDetectionConfidence: number;
  minPresenceConfidence: number;
  minTrackingConfidence: number;
  warmup: boolean;
  debugFail?: 'none' | 'init' | 'frame' | 'crash';
}

export type VisualActivity = 'unknown' | 'sitting' | 'standing' | 'walking' | 'standing_up';

export interface PoseFeatures {
  leftKneeAngle: number | null;
  rightKneeAngle: number | null;
  leftHipAngle: number | null;
  rightHipAngle: number | null;
  kneeAngle: number | null;
  hipAngle: number | null;
  torsoLeanDeg: number | null;
  hipY: number | null;
  kneeY: number | null;
  ankleY: number | null;
  shoulderY: number | null;
  /** (kneeY - hipY) / torsoLength: seated thighs are foreshortened in the image. */
  thighRatio: number | null;
  visibility: number;
  poseScore: number;
  keypointCount: number;
}

export interface TrackedPrimaryState {
  trackId: string;
  bbox: NormalizedBox;
  center: { x: number; y: number };
  detectionScore: number;
  poseScore: number;
  motionSpeed: number;
  heightSpeed: number;
  missingMs: number;
  ageFrames: number;
  landmarks: LandmarkPoint[];
  poseFeatures: PoseFeatures;
}

export interface FusedVisionState {
  epoch: number;
  frameSeq: number;
  ptsMs: number;
  receivedAtMs: number;
  /** present | missing (after missing threshold) | unknown (not yet enough evidence). */
  presence: 'present' | 'missing' | 'unknown';
  track: TrackedPrimaryState | null;
  activity: VisualActivity;
  activityConfidence: number;
  zone: 'entry' | 'sofa' | 'living' | 'window' | 'away' | 'unknown';
  zoneConfidence: number;
  exitCandidate: boolean;
  inferenceMs: number;
  latencyMs: number;
  delegate: 'GPU' | 'CPU' | null;
}

export interface VisualEventRecord {
  id: string;
  type: 'person.entered' | 'person.sitting' | 'person.walking' | 'person.stand_up' | 'person.left' | 'person.lost';
  ptsMs: number;
  at: number;
  epoch: number;
  frameSeq: number;
  trackId: string | null;
  confidence: number;
  dispatched: boolean;
  decision?: {
    source: string;
    kind: string;
    title: string;
    inputMode: string | null;
  } | null;
  error?: string;
}

export interface PerceptionEngineSnapshot {
  state: string;
  current: FusedVisionState | null;
  events: VisualEventRecord[];
  eventCount: number;
  framesProcessed: number;
  framesDropped: number;
  trackerResets: number;
  lastFeatures: PoseFeatures | null;
  rawDetections: RawPersonDetection[];
  rawPoseLandmarks: LandmarkPoint[];
  model: PerceptionModelInfo | null;
  delegate: 'GPU' | 'CPU' | null;
  inference: {
    poseMs: { count: number; p50: number; p95: number; max: number };
    detectorMs: { count: number; p50: number; p95: number; max: number };
    totalMs: { count: number; p50: number; p95: number; max: number };
  };
  eventLogLimited: number;
}

export type PerceptionRuntimeStatus = 'disabled' | 'idle' | 'initializing' | 'ready' | 'error' | 'stopped';

export interface PerceptionSnapshot extends PerceptionEngineSnapshot {
  enabled: boolean;
  status: PerceptionRuntimeStatus;
  error: string | null;
  pipeline: FramePipelineStats | null;
  config: {
    poseModel: string;
    detectorModel: string | null;
    delegateRequested: 'GPU' | 'CPU';
    detectorEnabled: boolean;
  } | null;
}

// --- Worker protocol (P1.1: transport + acknowledgement only, no inference) ---

export interface WorkerInitMessage {
  kind: 'init';
  /** Test/diagnostic only; 0 in normal operation. */
  debugDelayMs: number;
  /** Test/diagnostic only; 'none' in normal operation. */
  failMode: 'none' | 'init-error' | 'frame-error' | 'crash';
  /** Optional P1.2–P1.4 real local-model configuration (absent for P1.1 transport worker). */
  perception?: PerceptionWorkerConfig;
}

export interface WorkerFrameMessage {
  kind: 'frame';
  requestId: number;
  packet: VideoFramePacket;
}

export interface WorkerDisposeMessage {
  kind: 'dispose';
}

export type WorkerRequest = WorkerInitMessage | WorkerFrameMessage | WorkerDisposeMessage;

export interface WorkerReadyResponse {
  kind: 'ready';
  backend: 'frame-transport';
  workerMs: number;
  model?: PerceptionModelInfo;
}

export interface WorkerAckResponse {
  kind: 'ack';
  requestId: number;
  epoch: number;
  frameSeq: number;
  ptsMs: number;
  width: number;
  height: number;
  timestampSource: TimestampSource;
  workerMs: number;
  bitmapClosed: boolean;
  /** Real model observations (only from the perception worker). */
  perception?: RawPerceptionFrame;
}

export interface WorkerErrorResponse {
  kind: 'error';
  requestId?: number;
  epoch?: number;
  frameSeq?: number;
  code: 'init_failed' | 'frame_failed' | 'invalid_packet' | 'disposed';
  message: string;
  bitmapClosed?: boolean;
}

export interface WorkerDisposedResponse {
  kind: 'disposed';
}

export type WorkerResponse =
  | WorkerReadyResponse
  | WorkerAckResponse
  | WorkerErrorResponse
  | WorkerDisposedResponse;

// --- Pipeline statistics (diagnostics only; never sent to G1) ---

export interface PipelineAckInfo {
  epoch: number;
  frameSeq: number;
  ptsMs: number;
  width: number;
  height: number;
  timestampSource: TimestampSource;
  samplingWorkMs: number;
  workerRoundTripMs: number;
  workerMs: number;
  bitmapClosed: boolean;
}

export type PipelineState = 'idle' | 'initializing' | 'ready' | 'error' | 'disposed';

export interface FramePipelineStats {
  state: PipelineState;
  sessionId: string;
  epoch: number;
  inFlight: number;
  pendingLatest: number;
  queueDepth: number;
  sampled: number;
  captured: number;
  sent: number;
  acked: number;
  droppedStale: number;
  droppedBusy: number;
  droppedNotReady: number;
  droppedError: number;
  bitmapsCreated: number;
  bitmapsClosedMain: number;
  bitmapsClosedWorker: number;
  bitmapsInDoubt: number;
  workerErrors: number;
  timeouts: number;
  workerRestarts: number;
  workerInitMs: number | null;
  model: PerceptionModelInfo | null;
  lastAck: PipelineAckInfo | null;
  lastError: string | null;
  latency: {
    samplingWorkMs: { count: number; p50: number; p95: number; max: number };
    workerRoundTripMs: { count: number; p50: number; p95: number; max: number };
  };
}

export interface VisionSnapshot {
  phase: VideoPhase;
  inputMode: InputMode;
  fileName: string | null;
  fileSize: number;
  meta: VideoFileMeta | null;
  durationMs: number;
  currentTimeMs: number;
  width: number;
  height: number;
  sessionId: string | null;
  epoch: number;
  samplingFps: number;
  samplerMode: SamplerMode;
  timestampSource: TimestampSource | null;
  fallbackRequired: boolean;
  fallbackReason: string | null;
  workerState: 'idle' | 'initializing' | 'ready' | 'error' | 'disposed';
  workerError: string | null;
  error: VideoErrorInfo | null;
  objectUrlActive: boolean;
  lastFrameSeq: number;
  lastPtsMs: number | null;
  pipeline: FramePipelineStats | null;
  sampler: SamplerStats | null;
  perception: PerceptionSnapshot | null;
}

export type VisionDebugSnapshot = VisionSnapshot;
