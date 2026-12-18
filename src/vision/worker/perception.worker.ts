import {
  FilesetResolver,
  PoseLandmarker,
} from '@mediapipe/tasks-vision';
import type {
  LandmarkPoint,
  PerceptionModelInfo,
  PerceptionWorkerConfig,
  RawPerceptionFrame,
  RawPersonDetection,
  RawPose,
  WorkerAckResponse,
  WorkerErrorResponse,
  WorkerRequest,
  WorkerResponse,
} from '../types';

/**
 * P1.2–P1.4 real local-model worker (classic Worker; MediaPipe needs
 * importScripts for its WASM loader, so this file must NOT be loaded as a
 * module worker).
 *
 * Runs ONLY MediaPipe Tasks Vision PoseLandmarker (BlazePose Lite) for real
 * keypoints; person presence/box are derived from the real pose landmarks by
 * the main-thread tracker. The EfficientDet-Lite0 ObjectDetector was removed
 * in ASB-RELEASE-GATE-001 because no sufficient per-weight license evidence
 * could be found (the pose model has an explicit Apache-2.0 official card).
 * All inference is local; no network calls to model hosts at runtime (assets
 * are served from `/models` and `/wasm` by the local preview/dev server).
 *
 * It returns an ack containing real model observations; main thread performs
 * tracking/behaviour/adaptation and G1 dispatch. No fake values are generated:
 * if model loading/inference fails, an explicit error is posted.
 */
interface WorkerScope {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse, transfer?: Transferable[]) => void;
  close: () => void;
}

const scope = self as unknown as WorkerScope;

// MediaPipe emits INFO/WARNING through console; keep worker logs local so the
// page's real error collectors are not polluted by benign native logs. Real
// failures are reported through the protocol below.
const logRing: string[] = [];
const captureLog =
  (level: string) =>
  (...args: unknown[]) => {
    logRing.push(`[${level}] ${args.map((a) => (typeof a === 'string' ? a : safeString(a))).join(' ')}`);
    if (logRing.length > 80) logRing.shift();
  };
function safeString(value: unknown): string {
  try {
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  } catch {
    return String(value);
  }
}
console.log = captureLog('log');
console.warn = captureLog('warn');
console.error = captureLog('error');

let poseLandmarker: PoseLandmarker | null = null;
let modelInfo: PerceptionModelInfo | null = null;
let activeDelegate: 'GPU' | 'CPU' = 'GPU';
let debugFail: 'none' | 'init' | 'frame' | 'crash' = 'none';
let crashPending = false;
let lastModelTimestampMs = 0;
let lastEpoch = -1;
let totalFrames = 0;

function postError(
  code: WorkerErrorResponse['code'],
  message: string,
  extra: Partial<WorkerErrorResponse> = {},
): void {
  const tail = logRing.slice(-3).join(' | ');
  scope.postMessage({
    kind: 'error',
    code,
    message: tail ? `${message} [worker log: ${tail}]` : message,
    ...extra,
  });
}

function safeClose(bitmap: ImageBitmap | undefined): boolean {
  try {
    bitmap?.close();
    return Boolean(bitmap);
  } catch {
    return false;
  }
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function toLandmarkPoints(landmarks: readonly { x: number; y: number; z?: number; visibility?: number }[]): LandmarkPoint[] {
  return landmarks.map((point) => ({
    x: point.x,
    y: point.y,
    z: point.z,
    visibility: point.visibility,
  }));
}

/** Visibility-weighted PoseLandmarker score (no confidence field is returned by the task). */
function computePoseScore(landmarks: readonly LandmarkPoint[]): number {
  const core = [11, 12, 23, 24, 25, 26, 27, 28, 13, 14, 15, 16];
  const visible = core
    .map((index) => landmarks[index])
    .filter((point): point is LandmarkPoint => Boolean(point))
    .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
  if (visible.length < 4) return 0;
  const visibilities = visible.map((point) => clamp01(point.visibility ?? 0.5));
  return clamp01(mean(visibilities));
}

async function createPose(wasm: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>, cfg: PerceptionWorkerConfig, delegate: 'GPU' | 'CPU'): Promise<PoseLandmarker> {
  return PoseLandmarker.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: cfg.poseModelPath, delegate },
    runningMode: 'VIDEO',
    numPoses: cfg.numPoses,
    minPoseDetectionConfidence: cfg.minDetectionConfidence,
    minPosePresenceConfidence: cfg.minPresenceConfidence,
    minTrackingConfidence: cfg.minTrackingConfidence,
  });
}

async function warmup(pose: PoseLandmarker, delegate: 'GPU' | 'CPU'): Promise<number> {
  const started = performance.now();
  try {
    const canvas = new OffscreenCanvas(320, 240);
    const context = canvas.getContext('2d');
    if (context) {
      context.fillStyle = '#101418';
      context.fillRect(0, 0, 320, 240);
    }
    const blankA = canvas.transferToImageBitmap();
    try {
      const result = pose.detectForVideo(blankA, 0);
      // No segmentation masks requested; result.close is a no-op fallback.
      (result as unknown as { close?: () => void }).close?.();
    } finally {
      safeClose(blankA);
    }
    lastModelTimestampMs = 1;
  } catch (error) {
    logRing.push(`warmup retry after ${delegate}: ${safeString(error)}`);
    // Warmup failure is not fatal; real frames will reveal real errors.
    lastModelTimestampMs = 1;
  }
  return performance.now() - started;
}

async function initModels(cfg: PerceptionWorkerConfig): Promise<void> {
  if (cfg.debugFail === 'init') {
    await new Promise((resolve) => setTimeout(resolve, 40));
    throw new Error('注入的模型初始化失败（诊断模式 p1ModelFail=init）。');
  }
  const initStarted = performance.now();
  const wasm = await FilesetResolver.forVisionTasks(cfg.wasmBasePath);

  let delegate: 'GPU' | 'CPU' = cfg.delegate;
  let pose: PoseLandmarker;
  try {
    pose = await createPose(wasm, cfg, delegate);
  } catch (gpuError) {
    if (cfg.delegate !== 'GPU') throw gpuError;
    logRing.push(`GPU pose init failed, falling back to CPU: ${safeString(gpuError)}`);
    delegate = 'CPU';
    pose = await createPose(wasm, cfg, 'CPU');
  }
  poseLandmarker = pose;
  activeDelegate = delegate;
  debugFail = cfg.debugFail ?? 'none';
  crashPending = debugFail === 'crash';
  const poseMsBefore = performance.now() - initStarted;
  const warmupMs = cfg.warmup ? await warmup(pose, delegate) : 0;
  const initMs = performance.now() - initStarted;
  modelInfo = {
    poseModel: cfg.poseModelPath,
    detectorModel: null,
    delegate,
    detectorEnabled: false,
    warmupMs: Math.round(warmupMs * 10) / 10,
    initMs: Math.round(initMs * 10) / 10,
    poseMs: Math.round(poseMsBefore * 10) / 10,
    detectorMs: 0,
  };
  lastEpoch = -1;
  lastModelTimestampMs = Math.max(lastModelTimestampMs, 1);
  totalFrames = 0;
}

function runFrame(msg: Extract<WorkerRequest, { kind: 'frame' }>): void {
  void (async () => {
    const { requestId, packet } = msg;
    const started = performance.now();
    const bitmap = packet?.bitmap;
    try {
      if (debugFail === 'crash' && crashPending) {
        crashPending = false;
        safeClose(bitmap);
        // Simulates a model worker exiting abruptly without an ack. Main thread
        // detects it via the acknowledgement timeout.
        scope.close();
        return;
      }
      if (!poseLandmarker || !bitmap || typeof bitmap.close !== 'function') {
        const closed = safeClose(bitmap);
        postError('invalid_packet', '模型未就绪或 ImageBitmap 缺失。', {
          requestId,
          epoch: packet?.epoch,
          frameSeq: packet?.frameSeq,
          bitmapClosed: closed,
        });
        return;
      }
      if (debugFail === 'frame') {
        safeClose(bitmap);
        postError('frame_failed', '注入的模型推理失败（诊断模式 p1ModelFail=frame）。', {
          requestId,
          epoch: packet.epoch,
          frameSeq: packet.frameSeq,
          bitmapClosed: true,
        });
        return;
      }

      // MediaPipe VIDEO mode needs monotonically increasing timestamps. Media
      // PTS can jump backwards on seek/replay; map to a monotonic model clock
      // while keeping the original ptsMs on the packet/ack for provenance.
      if (packet.epoch !== lastEpoch) {
        lastEpoch = packet.epoch;
        lastModelTimestampMs += 1000;
      }
      const modelTs = Math.max(packet.ptsMs, lastModelTimestampMs + 1);
      lastModelTimestampMs = modelTs;

      const width = bitmap.width;
      const height = bitmap.height;
      const tPose = performance.now();
      const poseResult = poseLandmarker.detectForVideo(bitmap, modelTs);
      const poseMs = performance.now() - tPose;

      const poses: RawPose[] = (poseResult.landmarks ?? []).map((landmarks, index) => {
        const points = toLandmarkPoints(landmarks);
        return {
          landmarks: points,
          worldLandmarks: poseResult.worldLandmarks?.[index]
            ? toLandmarkPoints(poseResult.worldLandmarks[index])
            : undefined,
          poseScore: computePoseScore(points),
        };
      });
      (poseResult as unknown as { close?: () => void }).close?.();

      // Pose-only public build: no separate detector model is loaded. The
      // tracker derives a real person candidate from the pose landmarks.
      const detections: RawPersonDetection[] = [];
      const detectorMs = 0;

      const totalMs = performance.now() - started;
      totalFrames += 1;
      safeClose(bitmap);
      const perception: RawPerceptionFrame = {
        detectionCount: detections.length,
        detections,
        poses,
        inference: {
          delegate: activeDelegate,
          poseMs: Math.round(poseMs * 10) / 10,
          detectorMs: Math.round(detectorMs * 10) / 10,
          totalMs: Math.round(totalMs * 10) / 10,
          warm: totalFrames > 1,
        },
      };
      const ack: WorkerAckResponse = {
        kind: 'ack',
        requestId,
        epoch: packet.epoch,
        frameSeq: packet.frameSeq,
        ptsMs: packet.ptsMs,
        width,
        height,
        timestampSource: packet.timestampSource,
        workerMs: Math.round(totalMs * 10) / 10,
        bitmapClosed: true,
        perception,
      };
      scope.postMessage(ack);
    } catch (error) {
      const closed = safeClose(bitmap);
      postError('frame_failed', error instanceof Error ? `${error.message}` : safeString(error), {
        requestId,
        epoch: packet?.epoch,
        frameSeq: packet?.frameSeq,
        bitmapClosed: closed,
      });
    }
  })();
}

scope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  if (!message || typeof message !== 'object') return;
  if (message.kind === 'init') {
    if (!message.perception) {
      // Not used by P1.1 transport worker; this model worker requires config.
      postError('init_failed', '感知 Worker 缺少模型配置。');
      return;
    }
    void initModels(message.perception)
      .then(() => {
        scope.postMessage({
          kind: 'ready',
          backend: 'frame-transport',
          workerMs: modelInfo?.initMs ?? 0,
          model: modelInfo ?? undefined,
        });
      })
      .catch((error) => {
        postError('init_failed', error instanceof Error ? error.message : safeString(error));
      });
    return;
  }
  if (message.kind === 'dispose') {
    try {
      poseLandmarker?.close();
    } catch {
      // ignore
    }
    poseLandmarker = null;
    scope.postMessage({ kind: 'disposed' });
    return;
  }
  if (message.kind === 'frame') {
    runFrame(message);
  }
};
