import {
  DEFAULT_SAMPLE_FPS,
  MAX_VIDEO_DURATION_SECONDS,
  METADATA_TIMEOUT_MS,
  PERCEPTION_MODEL_PATHS,
  PERCEPTION_MODEL_THRESHOLDS,
  clampSampleFps,
  readPerceptionDebugConfig,
  readVisionDebugConfig,
  type PerceptionDebugConfig,
  type VisionDebugConfig,
} from '../config';
import type {
  FramePipelineStats,
  PerceptionModelInfo,
  PerceptionRuntimeStatus,
  PerceptionSnapshot,
  RawPerceptionFrame,
  SamplerStats,
  TimestampSource,
  VideoErrorInfo,
  VideoFileMeta,
  VideoPhase,
  VisionSnapshot,
} from '../types';
import { FramePipeline, type FrameCapture, type WorkerLike } from '../worker/framePipeline';
import { createBrowserFrameWorker } from '../worker/frameWorkerFactory';
import { createPerceptionWorker } from '../worker/perceptionWorkerFactory';
import { PerceptionEngine } from '../perception/engine';
import { FrameSampler } from './frameSampler';
import { mapMediaError, mapPlayRejection, validateVideoFile } from './validation';
import { butlerStore } from '../../domain/store';
import type { ButlerRecord, ControlEvent, PersonState } from '../../domain/types';

export interface VideoSessionControllerOptions {
  debug?: VisionDebugConfig;
  createWorker?: () => WorkerLike;
  capture?: FrameCapture;
  createObjectURL?: (file: Blob) => string;
  revokeObjectURL?: (url: string) => void;
  now?: () => number;
  perceptionDebug?: PerceptionDebugConfig;
  dispatch?: (event: ControlEvent) => ButlerRecord;
  getPersonState?: () => PersonState;
  getAutoEnabled?: () => boolean;
}

type Listener = (snapshot: VisionSnapshot) => void;

function newSessionId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `p11-${crypto.randomUUID()}`;
  }
  return `p11-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function asVideoError(error: unknown): VideoErrorInfo {
  if (
    error &&
    typeof error === 'object' &&
    'code' in error &&
    'message' in error &&
    typeof (error as VideoErrorInfo).code === 'string' &&
    typeof (error as VideoErrorInfo).message === 'string'
  ) {
    return error as VideoErrorInfo;
  }
  return {
    code: 'unknown',
    message: '视频处理出现未知错误，请重新选择本地 MP4 视频。',
    detail: error instanceof Error ? error.message : String(error),
  };
}

/**
 * Owns one local-video session: file/Object URL, <video> events, sampler,
 * frame pipeline/worker, playback controls and diagnostic snapshot. P1.1
 * transport remains ack-only; P1.2–P1.4 adds an independent real-model
 * perception worker + main-thread tracker/activity/adapter whose ONLY G1 write
 * path is `butlerStore.dispatch({type:'person.*', source:'vision'})`.
 */
export class VideoSessionController {
  private readonly debug: VisionDebugConfig;
  private readonly perceptionDebug: PerceptionDebugConfig;
  private readonly dispatchPerceptionEvent: (event: ControlEvent) => ButlerRecord;
  private readonly getPersonState: () => PersonState;
  private readonly getAutoEnabled: () => boolean;
  private readonly createWorker: () => WorkerLike;
  private readonly capture?: FrameCapture;
  private readonly createObjectURL: (file: Blob) => string;
  private readonly revokeObjectURL: (url: string) => void;
  private readonly now: () => number;

  private video: HTMLVideoElement | null = null;
  private file: File | null = null;
  private meta: VideoFileMeta | null = null;
  private objectUrl: string | null = null;
  private sessionId: string | null = null;
  private sampler: FrameSampler | null = null;
  private pipeline: FramePipeline | null = null;
  private ensurePromise: Promise<FramePipeline | null> | null = null;
  private ensurePerceptionPromise: Promise<FramePipeline | null> | null = null;
  private endingPromise: Promise<void> | null = null;
  private perceptionEnabled: boolean;
  private perceptionPipeline: FramePipeline | null = null;
  private perceptionPipelineStats: FramePipelineStats | null = null;
  private perceptionStatus: PerceptionRuntimeStatus = 'idle';
  private perceptionError: string | null = null;
  private perceptionModel: PerceptionModelInfo | null = null;
  private perceptionEngine: PerceptionEngine | null = null;
  private perceptionFailureSeen = false;
  /** Set once the user explicitly enables local AI perception (or AUTO asks for it). */
  private perceptionExplicit = false;

  private phase: VideoPhase = 'idle';
  private error: VideoErrorInfo | null = null;
  private workerError: string | null = null;
  private workerState: VisionSnapshot['workerState'] = 'idle';
  private pipelineStats: FramePipelineStats | null = null;
  private samplerStats: SamplerStats | null = null;
  private samplingFps = DEFAULT_SAMPLE_FPS;
  private allowFallback: boolean;
  private currentTimeMs = 0;
  private durationMs = 0;
  private width = 0;
  private height = 0;

  private loadingSource = false;
  private lifecycleToken = 0;
  private seekToken = 0;
  private disposed = false;

  private listeners = new Set<Listener>();
  private snapshot: VisionSnapshot;

  constructor(options: VideoSessionControllerOptions = {}) {
    this.debug = options.debug ?? readVisionDebugConfig();
    this.perceptionDebug = options.perceptionDebug ?? readPerceptionDebugConfig();
    this.dispatchPerceptionEvent =
      options.dispatch ?? ((event) => butlerStore.getState().dispatch(event));
    this.getPersonState =
      options.getPersonState ?? (() => butlerStore.getState().person);
    this.getAutoEnabled =
      options.getAutoEnabled ?? (() => butlerStore.getState().autoEnabled);
    this.perceptionEnabled = this.perceptionDebug.enabled;
    this.perceptionStatus = this.perceptionEnabled ? 'idle' : 'disabled';
    this.perceptionFailureSeen = false;
    this.perceptionExplicit = false;
    this.createWorker = options.createWorker ?? createBrowserFrameWorker;
    this.capture = options.capture;
    this.createObjectURL =
      options.createObjectURL ?? ((file) => URL.createObjectURL(file));
    this.revokeObjectURL =
      options.revokeObjectURL ?? ((url) => URL.revokeObjectURL(url));
    this.now = options.now ?? (() => performance.now());
    this.allowFallback = this.debug.forceFallback;
    this.snapshot = this.buildSnapshot();
  }

  // --- external subscription (React hook / debug bridge) ---

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getSnapshot(): VisionSnapshot {
    return this.snapshot;
  }

  // --- video element attachment ---

  attachVideo(video: HTMLVideoElement | null): void {
    if (this.video === video) return;
    this.detachVideo();
    this.video = video;
    if (!video) return;
    video.addEventListener('timeupdate', this.onTimeUpdate);
    video.addEventListener('durationchange', this.onDurationChange);
    video.addEventListener('seeked', this.onSeeked);
    video.addEventListener('ended', this.onEnded);
    video.addEventListener('error', this.onVideoError);
  }

  detachVideo(): void {
    const video = this.video;
    if (!video) return;
    video.removeEventListener('timeupdate', this.onTimeUpdate);
    video.removeEventListener('durationchange', this.onDurationChange);
    video.removeEventListener('seeked', this.onSeeked);
    video.removeEventListener('ended', this.onEnded);
    video.removeEventListener('error', this.onVideoError);
    this.video = null;
  }

  // --- public controls ---

  async selectFile(file: File): Promise<boolean> {
    if (this.disposed) return false;
    const validation = validateVideoFile({ name: file.name, type: file.type, size: file.size });
    if (!validation.ok) {
      this.error = validation.error;
      if (!this.file) this.phase = 'error';
      this.emit();
      return false;
    }
    if (this.endingPromise) await this.endingPromise;
    if (this.disposed) return false;

    await this.loadNewFile(file);
    return true;
  }

  async play(): Promise<void> {
    if (this.disposed || !this.video || !this.file || !this.sampler) return;
    if (this.phase === 'ended') {
      await this.replay();
      return;
    }
    if (this.phase === 'loading' || this.phase === 'error' || this.phase === 'playing') return;
    await this.startPlayback();
  }

  pause(): void {
    if (this.phase !== 'playing') return;
    this.sampler?.pause();
    try {
      this.video?.pause();
    } catch {
      // ignore
    }
    this.phase = 'paused';
    this.syncCurrentTimeFromVideo();
    this.emit();
  }

  async togglePlay(): Promise<void> {
    if (this.phase === 'playing') {
      this.pause();
      return;
    }
    await this.play();
  }

  stop(): void {
    if (
      !this.video ||
      !this.sampler ||
      this.phase === 'ended' ||
      this.phase === 'error' ||
      this.phase === 'loading'
    ) {
      return;
    }
    this.seekToken += 1;
    this.sampler.pause();
    try {
      this.video.pause();
    } catch {
      // ignore
    }
    const epoch = this.sampler.beginEpoch();
    this.pipeline?.setEpoch(epoch);
    this.perceptionPipeline?.setEpoch(epoch);
    this.perceptionEngine?.resetEpoch(epoch);
    try {
      this.video.currentTime = 0;
    } catch {
      // ignore
    }
    this.currentTimeMs = 0;
    this.phase = 'ready';
    this.emit();
  }

  seekTo(ms: number): void {
    if (
      !this.video ||
      !this.sampler ||
      this.phase === 'idle' ||
      this.phase === 'loading' ||
      this.phase === 'ended' ||
      this.phase === 'error'
    ) {
      return;
    }
    const maxMs = this.durationMs > 0 ? this.durationMs : 0;
    const targetMs = Math.max(0, Math.min(maxMs, Number.isFinite(ms) ? ms : 0));
    const wasPlaying = this.phase === 'playing';
    const token = ++this.seekToken;
    const epoch = this.sampler.beginEpoch();
    this.pipeline?.setEpoch(epoch);
    this.perceptionPipeline?.setEpoch(epoch);
    this.perceptionEngine?.resetEpoch(epoch);
    try {
      this.video.currentTime = targetMs / 1000;
    } catch {
      // ignore; seeked/error handlers will reflect the real state
    }
    this.currentTimeMs = targetMs;
    this.emit();

    if (!wasPlaying) return;
    void (async () => {
      await this.waitForSeeked(targetMs);
      if (
        this.disposed ||
        token !== this.seekToken ||
        this.phase !== 'playing' ||
        !this.sampler ||
        !this.pipeline ||
        this.pipeline.getState() !== 'ready'
      ) {
        return;
      }
      this.sampler.start();
    })();
  }

  setSamplingFps(fps: number): void {
    this.samplingFps = clampSampleFps(fps);
    this.sampler?.setFps(this.samplingFps);
    this.emit();
  }

  /** Explicit opt-in for the controlled rAF/currentTime fallback. */
  enableFallback(): void {
    if (this.disposed || this.allowFallback) return;
    this.allowFallback = true;
    this.sampler?.setAllowFallback(true);
    if (this.phase === 'playing' && this.pipeline?.getState() === 'ready') {
      this.sampler?.start();
    }
    this.emit();
  }

  async retryWorker(): Promise<void> {
    if (this.disposed || !this.file || !this.video) return;
    if (this.pipeline) {
      this.pipeline.dispose();
      this.pipeline = null;
    }
    this.ensurePromise = null;
    this.pipelineStats = null;
    this.workerError = null;
    this.workerState = 'idle';
    this.emit();
    const pipeline = await this.ensurePipeline();
    if (this.disposed) return;
    if (pipeline && this.phase === 'paused') {
      await this.startPlayback();
    } else if (pipeline && this.phase === 'playing') {
      this.sampler?.start();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.lifecycleToken += 1;
    this.seekToken += 1;
    this.listeners.clear();
    this.detachVideo();
    this.disposeRuntime();
    this.endingPromise = null;
    this.phase = 'idle';
  }

  /**
   * Re-arm a controller after a React StrictMode effect cleanup/re-run.
   * In a normal unmount the controller is simply garbage-collected.
   */
  reactivate(): void {
    if (!this.disposed) return;
    this.disposed = false;
    this.lifecycleToken += 1;
    this.seekToken += 1;
    this.phase = 'idle';
    this.error = null;
    this.workerError = null;
    this.workerState = 'idle';
    this.pipelineStats = null;
    this.samplerStats = null;
    this.perceptionPipelineStats = null;
    this.perceptionError = null;
    this.perceptionModel = null;
    this.perceptionStatus = this.perceptionEnabled ? 'idle' : 'disabled';
    this.perceptionEngine?.dispose();
    this.perceptionEngine = null;
    this.perceptionPipeline = null;
    this.ensurePerceptionPromise = null;
    this.perceptionExplicit = false;
    this.file = null;
    this.meta = null;
    this.sessionId = null;
    this.objectUrl = null;
    this.durationMs = 0;
    this.currentTimeMs = 0;
    this.width = 0;
    this.height = 0;
    this.ensurePromise = null;
    this.endingPromise = null;
    this.loadingSource = false;
    this.snapshot = this.buildSnapshot();
  }

  // --- internals ---

  private async loadNewFile(file: File): Promise<void> {
    const token = ++this.lifecycleToken;
    this.lifecycleToken = token;
    this.seekToken += 1;
    this.disposeRuntime();
    this.error = null;
    this.workerError = null;
    this.workerState = 'idle';
    this.pipelineStats = null;
    this.samplerStats = null;
    this.perceptionPipeline = null;
    this.perceptionPipelineStats = null;
    this.perceptionStatus = this.perceptionEnabled ? 'idle' : 'disabled';
    this.perceptionError = null;
    this.perceptionModel = null;
    this.perceptionEngine = null;
    this.ensurePerceptionPromise = null;
    this.perceptionFailureSeen = false;
    this.ensurePromise = null;
    this.endingPromise = null;
    this.file = file;
    this.meta = null;
    this.sessionId = newSessionId();
    this.perceptionEngine = new PerceptionEngine({
      sessionId: this.sessionId,
      dispatch: this.dispatchPerceptionEvent,
      getPersonState: this.getPersonState,
      now: () => Date.now(),
      onUpdate: () => this.emit(),
    });
    this.perceptionStatus = this.perceptionEnabled ? 'idle' : 'disabled';
    this.perceptionFailureSeen = false;
    this.durationMs = 0;
    this.currentTimeMs = 0;
    this.width = 0;
    this.height = 0;
    this.phase = 'loading';
    this.emit();

    try {
      const url = this.createObjectURL(file);
      this.objectUrl = url;
      await this.setSourceAndWait(url);
      if (this.disposed || token !== this.lifecycleToken) return;
      this.applyVideoMeta(file);
      this.createSampler();
      this.phase = 'ready';
      this.emit();
      // Start loading real models as soon as the file is ready so the user can
      // press play without waiting; playback is never blocked by model loading.
      if (this.canUsePerception()) {
        void this.ensurePerceptionRuntime();
      } else if (this.perceptionEnabled) {
        this.perceptionStatus = 'disabled';
        this.emit();
      }
    } catch (error) {
      if (this.disposed || token !== this.lifecycleToken) return;
      this.failLoad(error);
    }
  }

  private async replay(): Promise<void> {
    if (this.disposed || !this.file || !this.video || !this.sampler) return;
    if (this.endingPromise) await this.endingPromise;
    if (this.disposed || !this.file || !this.video || !this.sampler) return;

    const token = ++this.lifecycleToken;
    this.seekToken += 1;
    this.error = null;
    this.workerError = null;
    this.workerState = 'idle';
    this.pipelineStats = null;
    this.perceptionPipelineStats = null;
    this.perceptionError = null;
    this.perceptionModel = null;
    this.ensurePerceptionPromise = null;
    this.perceptionStatus = this.canUsePerception() ? 'idle' : 'disabled';
    this.phase = 'loading';
    this.emit();

    try {
      const url = this.createObjectURL(this.file);
      this.objectUrl = url;
      await this.setSourceAndWait(url);
      if (this.disposed || token !== this.lifecycleToken) return;
      this.applyVideoMeta(this.file);
      this.currentTimeMs = 0;
      const epoch = this.sampler.beginEpoch();
      this.perceptionPipeline?.setEpoch(epoch);
      this.perceptionEngine?.resetEpoch(epoch);
      this.phase = 'ready';
      this.emit();
      // Replay auto-starts playback; when real perception is requested, wait
      // for the fresh model worker first so the replay does not silently miss
      // the opening action (e.g. the initial sitting event). Model failure is
      // non-fatal: startPlayback still runs with the explicit error state.
      if (this.canUsePerception()) {
        await this.ensurePerceptionRuntime();
        if (this.disposed || token !== this.lifecycleToken) return;
      }
      await this.startPlayback();
    } catch (error) {
      if (this.disposed || token !== this.lifecycleToken) return;
      this.failLoad(error);
    }
  }

  private async startPlayback(): Promise<void> {
    const video = this.video;
    const sampler = this.sampler;
    if (!video || !sampler || this.disposed) return;

    const pipeline = await this.ensurePipeline();
    if (this.disposed || !this.video || !this.sampler) return;
    // Model loading runs in the background; it never delays or blocks the
    // P1.1 transport pipeline / video playback.
    // Do not silently recreate a failed model pipeline on every play; errors
    // stay visible until the user presses the retry action (or a new file is
    // selected). Initializing/already-ready pipelines are reused.
    if (
      this.canUsePerception() &&
      (!this.perceptionPipeline ||
        this.perceptionPipeline.getState() === 'initializing' ||
        this.perceptionStatus === 'idle')
    ) {
      void this.ensurePerceptionRuntime();
    }

    try {
      await video.play();
    } catch (error) {
      if (this.disposed) return;
      this.error = mapPlayRejection(error);
      this.phase = 'error';
      this.sampler?.pause();
      this.emit();
      return;
    }
    if (this.disposed) {
      try {
        video.pause();
      } catch {
        // ignore
      }
      return;
    }
    this.error = null;
    this.phase = 'playing';
    this.emit();
    if (pipeline && pipeline.getState() === 'ready') {
      const started = this.sampler.start();
      if (!started) this.emit();
    }
  }

  private async ensurePipeline(): Promise<FramePipeline | null> {
    if (this.disposed) return null;
    if (this.pipeline && this.pipeline.getState() === 'ready') return this.pipeline;
    if (this.ensurePromise) return this.ensurePromise;

    const create = async (): Promise<FramePipeline | null> => {
      if (this.pipeline) {
        this.pipeline.dispose();
        this.pipeline = null;
      }
      if (this.disposed || !this.sessionId) return null;
      const pipeline = new FramePipeline({
        sessionId: this.sessionId,
        createWorker: this.createWorker,
        capture: this.capture,
        now: this.now,
        debug: {
          delayMs: this.debug.workerDelayMs,
          failMode: this.debug.workerFailMode,
          timeoutMs: this.debug.workerTimeoutMs,
        },
        onStats: (stats) => {
          if (this.disposed) return;
          this.pipelineStats = stats;
          if (this.pipeline === pipeline) {
            this.workerState = stats.state;
            if (stats.state === 'error' && stats.lastError) this.workerError = stats.lastError;
          }
          this.emit();
        },
        onError: (message) => {
          if (this.disposed) return;
          this.handlePipelineError(message);
        },
      });
      this.pipeline = pipeline;
      if (this.sampler) pipeline.setEpoch(this.sampler.currentEpoch);
      this.workerState = 'initializing';
      this.workerError = null;
      this.pipelineStats = pipeline.getStats();
      this.emit();
      try {
        await pipeline.init();
        if (this.disposed) return null;
        this.workerState = 'ready';
        this.workerError = null;
        this.pipelineStats = pipeline.getStats();
        this.emit();
        return pipeline;
      } catch (error) {
        if (this.disposed) return null;
        const message = error instanceof Error ? error.message : String(error);
        this.workerState = 'error';
        this.workerError = message;
        this.pipelineStats = pipeline.getStats();
        this.emit();
        return null;
      }
    };

    this.ensurePromise = create().finally(() => {
      this.ensurePromise = null;
    });
    return this.ensurePromise;
  }

  /**
   * Create/init the independent real-model worker. Deliberately not awaited by
   * startPlayback: P1.1 transport/playback stays responsive even while models
   * load (~0.3–4s) or if model loading fails.
   */
  private ensurePerceptionRuntime(): Promise<FramePipeline | null> {
    if (
      this.disposed ||
      !this.canUsePerception() ||
      !this.sessionId ||
      !this.perceptionEngine
    ) {
      return Promise.resolve(null);
    }
    if (this.perceptionPipeline && this.perceptionPipeline.getState() === 'ready') {
      return Promise.resolve(this.perceptionPipeline);
    }
    if (this.ensurePerceptionPromise) return this.ensurePerceptionPromise;

    const create = async (): Promise<FramePipeline | null> => {
      if (this.perceptionPipeline) {
        this.perceptionPipeline.dispose();
        this.perceptionPipeline = null;
      }
      if (
        this.disposed ||
        !this.sessionId ||
        !this.perceptionEngine ||
        !this.canUsePerception()
      ) {
        return null;
      }
      const sessionId = this.sessionId;
      const epoch = this.sampler?.currentEpoch ?? 0;
      const pipeline = new FramePipeline({
        sessionId,
        createWorker: createPerceptionWorker,
        now: this.now,
        capture: this.capture,
        perception: {
          wasmBasePath: PERCEPTION_MODEL_PATHS.wasmBasePath,
          poseModelPath: PERCEPTION_MODEL_PATHS.poseModelPath,
          delegate: this.perceptionDebug.delegate,
          numPoses: PERCEPTION_MODEL_THRESHOLDS.numPoses,
          minDetectionConfidence: PERCEPTION_MODEL_THRESHOLDS.minDetectionConfidence,
          minPresenceConfidence: PERCEPTION_MODEL_THRESHOLDS.minPresenceConfidence,
          minTrackingConfidence: PERCEPTION_MODEL_THRESHOLDS.minTrackingConfidence,
          warmup: PERCEPTION_MODEL_THRESHOLDS.warmup,
          debugFail:
            this.perceptionDebug.recover && this.perceptionFailureSeen
              ? 'none'
              : this.perceptionDebug.modelFail,
        },
        debug: {
          delayMs: 0,
          failMode: 'none',
          timeoutMs: this.perceptionDebug.modelTimeoutMs,
          initTimeoutMs: 25_000,
        },
        onStats: (stats) => {
          if (this.disposed) return;
          this.perceptionPipelineStats = stats;
          if (this.perceptionPipeline === pipeline) {
            if (stats.model) {
              this.perceptionModel = stats.model;
              this.perceptionEngine?.setModel(stats.model);
            }
            if (stats.state === 'initializing') {
              this.perceptionStatus = 'initializing';
            } else if (stats.state === 'ready') {
              this.perceptionStatus = 'ready';
              this.perceptionError = null;
            } else if (stats.state === 'error') {
              this.perceptionStatus = 'error';
              this.perceptionError = stats.lastError ?? '模型 Worker 异常';
            } else if (stats.state === 'disposed' && this.phase === 'ended') {
              this.perceptionStatus = this.perceptionError ? 'error' : 'stopped';
            }
          }
          this.emit();
        },
        onError: (message) => this.handlePerceptionError(pipeline, message),
        onPerception: (raw, meta) => this.handlePerceptionFrame(raw, meta),
      });
      this.perceptionPipeline = pipeline;
      pipeline.setEpoch(epoch);
      this.perceptionStatus = 'initializing';
      this.perceptionError = null;
      this.perceptionPipelineStats = pipeline.getStats();
      this.emit();
      try {
        await pipeline.init();
        if (this.disposed || this.perceptionPipeline !== pipeline) return null;
        this.perceptionStatus = 'ready';
        this.perceptionError = null;
        const stats = pipeline.getStats();
        this.perceptionPipelineStats = stats;
        if (stats.model) {
          this.perceptionModel = stats.model;
          this.perceptionEngine?.setModel(stats.model);
        }
        this.emit();
        return pipeline;
      } catch (error) {
        if (this.disposed || this.perceptionPipeline !== pipeline) return null;
        this.perceptionFailureSeen = true;
        this.perceptionStatus = 'error';
        this.perceptionError = error instanceof Error ? error.message : String(error);
        this.perceptionPipelineStats = pipeline.getStats();
        this.emit();
        return null;
      }
    };

    this.ensurePerceptionPromise = create().finally(() => {
      this.ensurePerceptionPromise = null;
    });
    return this.ensurePerceptionPromise;
  }

  private handlePerceptionError(pipeline: FramePipeline, message: string): void {
    if (this.disposed || this.perceptionPipeline !== pipeline) return;
    this.perceptionFailureSeen = true;
    this.perceptionStatus = 'error';
    this.perceptionError = message;
    this.emit();
  }

  /**
   * Real-model perception runs on the rVFC sampling path. When the browser
   * lacks rVFC and the controlled rAF/currentTime fallback is in use, keep
   * P1.1 fallback sampling isolated and do not start heavy model inference.
   */
  private canUsePerception(): boolean {
    return (
      this.perceptionEnabled &&
      (this.perceptionExplicit || this.getAutoEnabled()) &&
      this.sampler?.getMode() === 'rvfc'
    );
  }

  /**
   * Explicit opt-in from the video panel ("启用 AI 感知"). AUTO also opts in,
   * because AUTO means the user wants vision events to drive the home.
   */
  enablePerception(): void {
    if (this.disposed || !this.perceptionEnabled) return;
    this.perceptionExplicit = true;
    if (this.canUsePerception() && (!this.perceptionPipeline || this.perceptionStatus === 'idle')) {
      void this.ensurePerceptionRuntime();
    }
    this.emit();
  }

  private handlePerceptionFrame(
    raw: RawPerceptionFrame,
    meta: {
      sessionId: string;
      epoch: number;
      frameSeq: number;
      ptsMs: number;
      width: number;
      height: number;
      timestampSource: TimestampSource;
    },
  ): void {
    if (this.disposed || !this.perceptionEngine || !this.perceptionEnabled) return;
    if (meta.sessionId !== this.perceptionEngine.getSessionId()) return;
    if (meta.epoch !== this.perceptionEngine.getEpoch()) return;
    try {
      this.perceptionEngine.process(raw, {
        sessionId: meta.sessionId,
        epoch: meta.epoch,
        frameSeq: meta.frameSeq,
        ptsMs: meta.ptsMs,
        width: meta.width,
        height: meta.height,
        receivedAtMs: this.now(),
      });
      this.emit();
    } catch (error) {
      this.perceptionFailureSeen = true;
      this.perceptionStatus = 'error';
      this.perceptionError = `感知结果处理失败：${error instanceof Error ? error.message : String(error)}`;
      this.emit();
    }
  }

  /** Retry model worker / model loading after an error without touching G1 state. */
  async retryPerception(): Promise<void> {
    if (this.disposed || !this.canUsePerception()) return;
    if (this.perceptionPipeline) {
      const pipeline = this.perceptionPipeline;
      this.perceptionPipeline = null;
      pipeline.dispose();
      this.perceptionPipelineStats = pipeline.getStats();
    }
    this.ensurePerceptionPromise = null;
    this.perceptionError = null;
    this.perceptionStatus = 'idle';
    this.perceptionEngine?.resetEpoch(this.sampler?.currentEpoch ?? 0);
    this.emit();
    await this.ensurePerceptionRuntime();
    if (this.disposed) return;
    if (this.phase === 'playing' && this.pipeline?.getState() === 'ready') {
      this.sampler?.start();
    }
  }

  private handlePipelineError(message: string): void {
    if (this.disposed) return;
    this.workerError = message;
    this.workerState = 'error';
    this.sampler?.pause();
    try {
      this.video?.pause();
    } catch {
      // ignore
    }
    if (this.phase === 'playing') this.phase = 'paused';
    this.emit();
  }

  private handleSamplerStats(stats: SamplerStats): void {
    if (this.disposed) return;
    this.samplerStats = stats;
    if (stats.lastPtsMs !== null && (this.phase === 'playing' || this.phase === 'paused')) {
      this.currentTimeMs = Math.max(0, Math.min(this.durationMs, stats.lastPtsMs));
    }
    this.emit();
  }

  private handleFallbackRequired(): void {
    if (this.disposed) return;
    this.emit();
  }

  private handleSample(ticket: import('../types').FrameTicket): void {
    if (this.disposed) return;
    const pipeline = this.pipeline;
    if (!pipeline || pipeline.getState() !== 'ready') return;
    void pipeline.submit(ticket, this.video);
    // AUTO may have been switched on after the file was selected / while
    // playing; lazily start the model sidecar when perception is requested.
    if (this.canUsePerception() && !this.perceptionPipeline) {
      void this.ensurePerceptionRuntime();
    }
    const perceptionPipeline = this.perceptionPipeline;
    if (
      this.canUsePerception() &&
      perceptionPipeline &&
      perceptionPipeline.getState() === 'ready'
    ) {
      void perceptionPipeline.submit(ticket, this.video);
    }
  }

  private handleEnded = (): void => {
    if (
      this.disposed ||
      this.phase === 'ended' ||
      this.phase === 'loading' ||
      this.phase === 'error'
    ) {
      return;
    }
    const sampler = this.sampler;
    if (!sampler) return;
    const token = this.lifecycleToken;
    const pipeline = this.pipeline;
    const perceptionPipeline = this.perceptionPipeline;
    this.seekToken += 1;
    sampler.pause();
    this.phase = 'ended';
    this.currentTimeMs = this.durationMs;
    this.emit();

    const ending = (async () => {
      try {
        if (pipeline) {
          await pipeline.waitForIdle(700);
          if (this.disposed || token !== this.lifecycleToken) return;
          if (this.pipeline === pipeline) this.pipeline = null;
          pipeline.dispose();
          this.pipelineStats = pipeline.getStats();
        }
        if (perceptionPipeline) {
          // Drain an in-flight real-model frame before terminating the worker
          // so the bitmap is closed/acked normally rather than left "in doubt"
          // at termination (observed 2/123 cycles in the first 32-min soak).
          await perceptionPipeline.waitForIdle(700);
          if (this.disposed || token !== this.lifecycleToken) return;
          if (this.perceptionPipeline === perceptionPipeline) this.perceptionPipeline = null;
          perceptionPipeline.dispose();
          this.perceptionPipelineStats = perceptionPipeline.getStats();
        }
      } finally {
        if (!this.disposed && token === this.lifecycleToken) {
          this.releaseMediaSource();
          this.workerState = 'disposed';
          this.workerError = null;
          this.perceptionStatus = this.perceptionError
            ? 'error'
            : this.perceptionEnabled
              ? 'stopped'
              : 'disabled';
          this.ensurePerceptionPromise = null;
          this.emit();
        }
      }
    })();
    this.endingPromise = ending;
    void ending.finally(() => {
      if (this.endingPromise === ending) this.endingPromise = null;
    });
  };

  private onEnded = (): void => {
    this.handleEnded();
  };

  private onTimeUpdate = (): void => {
    if (this.disposed || this.phase === 'ended' || this.loadingSource) return;
    const before = this.currentTimeMs;
    this.syncCurrentTimeFromVideo();
    if (Math.abs(before - this.currentTimeMs) >= 20) this.emit();
  };

  private onDurationChange = (): void => {
    if (this.disposed || this.phase === 'ended' || this.loadingSource || !this.video) return;
    const duration = this.video.duration;
    if (Number.isFinite(duration) && duration > 0) {
      this.durationMs = Math.round(duration * 1000);
    }
  };

  private onSeeked = (): void => {
    if (this.disposed || this.phase === 'ended' || this.loadingSource) return;
    this.syncCurrentTimeFromVideo();
    this.emit();
  };

  private onVideoError = (): void => {
    if (this.disposed || this.loadingSource || this.phase === 'ended') return;
    this.error = mapMediaError(this.video?.error);
    this.phase = 'error';
    this.seekToken += 1;
    this.disposeRuntime();
    this.emit();
  };

  private async setSourceAndWait(url: string): Promise<void> {
    const video = this.video;
    if (!video) {
      throw {
        code: 'unknown',
        message: '视频元素尚未就绪，请稍后重试。',
      } satisfies VideoErrorInfo;
    }
    this.loadingSource = true;
    try {
      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const cleanup = () => {
          video.removeEventListener('loadedmetadata', onMetadata);
          video.removeEventListener('error', onError);
          clearTimeout(timer);
          this.loadingSource = false;
        };
        const finish = (fn: () => void) => {
          if (settled) return;
          settled = true;
          cleanup();
          fn();
        };
        const onMetadata = () => {
          finish(() => {
            const duration = video.duration;
            const width = video.videoWidth;
            const height = video.videoHeight;
            if (!Number.isFinite(duration) || duration <= 0 || width <= 0 || height <= 0) {
              reject({
                code: 'unsupported_codec',
                message: '视频缺少有效的时长或画面尺寸，可能编码不受支持或文件已损坏。',
              } satisfies VideoErrorInfo);
              return;
            }
            if (duration > MAX_VIDEO_DURATION_SECONDS) {
              reject({
                code: 'duration_too_long',
                message: `视频时长超过 ${MAX_VIDEO_DURATION_SECONDS / 60} 分钟上限，请选择较短的本地视频。`,
              } satisfies VideoErrorInfo);
              return;
            }
            resolve();
          });
        };
        const onError = () => {
          finish(() => reject(mapMediaError(video.error)));
        };
        const timer = setTimeout(() => {
          finish(() => {
            reject({
              code: 'metadata_timeout',
              message: `读取视频元数据超时（${METADATA_TIMEOUT_MS / 1000} 秒），请检查文件是否有效。`,
            } satisfies VideoErrorInfo);
          });
        }, METADATA_TIMEOUT_MS);
        video.addEventListener('loadedmetadata', onMetadata, { once: true });
        video.addEventListener('error', onError, { once: true });
        video.src = url;
        video.load();
      });
    } catch (error) {
      this.loadingSource = false;
      throw error;
    }
  }

  private applyVideoMeta(file: File): void {
    const video = this.video;
    if (!video) return;
    this.durationMs = Math.round(video.duration * 1000);
    this.width = video.videoWidth;
    this.height = video.videoHeight;
    this.meta = {
      name: file.name,
      size: file.size,
      type: file.type || 'video/mp4',
      durationMs: this.durationMs,
      width: this.width,
      height: this.height,
    };
    this.currentTimeMs = 0;
  }

  private createSampler(): void {
    if (!this.video || !this.sessionId) return;
    this.sampler = new FrameSampler({
      sessionId: this.sessionId,
      video: this.video,
      fps: this.samplingFps,
      allowFallback: this.allowFallback,
      forceFallback: this.debug.forceFallback,
      disableRvfc: this.debug.disableRvfc,
      now: this.now,
      onSample: (ticket) => this.handleSample(ticket),
      onFallbackRequired: () => this.handleFallbackRequired(),
      onStats: (stats) => this.handleSamplerStats(stats),
    });
    this.samplerStats = this.sampler.getStats();
  }

  private failLoad(error: unknown): void {
    this.error = asVideoError(error);
    this.phase = 'error';
    this.seekToken += 1;
    this.workerError = null;
    this.workerState = 'idle';
    this.disposeRuntime();
    this.pipelineStats = null;
    this.samplerStats = null;
    this.emit();
  }

  private waitForSeeked(targetMs: number): Promise<void> {
    const video = this.video;
    if (!video) return Promise.resolve();
    if (!video.seeking && Math.abs(video.currentTime * 1000 - targetMs) < 40) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        video.removeEventListener('seeked', onSeeked);
        resolve();
      };
      const onSeeked = () => finish();
      const timer = setTimeout(finish, 700);
      video.addEventListener('seeked', onSeeked, { once: true });
    });
  }

  private syncCurrentTimeFromVideo(): void {
    if (!this.video) return;
    const t = this.video.currentTime;
    if (Number.isFinite(t)) {
      this.currentTimeMs = Math.max(0, Math.min(this.durationMs || t * 1000, Math.round(t * 1000)));
    }
  }

  private releaseMediaSource(): void {
    if (this.objectUrl) {
      try {
        this.revokeObjectURL(this.objectUrl);
      } catch {
        // ignore
      }
      this.objectUrl = null;
    }
    const video = this.video;
    if (video) {
      try {
        video.pause();
      } catch {
        // ignore
      }
      video.removeAttribute('src');
      try {
        video.load();
      } catch {
        // ignore
      }
    }
  }

  /** Release sampler, worker/pipeline, Object URL and video source. */
  private disposeRuntime(): void {
    this.sampler?.dispose();
    this.sampler = null;
    if (this.pipeline) {
      this.pipeline.dispose();
      this.pipeline = null;
    }
    this.ensurePromise = null;
    if (this.perceptionPipeline) {
      this.perceptionPipeline.dispose();
      this.perceptionPipeline = null;
    }
    this.ensurePerceptionPromise = null;
    this.perceptionPipelineStats = null;
    this.perceptionEngine?.dispose();
    this.perceptionEngine = null;
    this.perceptionModel = null;
    this.perceptionError = null;
    this.perceptionStatus = this.perceptionEnabled ? 'idle' : 'disabled';
    this.releaseMediaSource();
    this.workerState = 'idle';
    this.workerError = null;
    this.loadingSource = false;
  }

  private buildSnapshot(): VisionSnapshot {
    const sampler = this.sampler;
    const mode = sampler?.getMode() ?? 'unavailable';
    return {
      phase: this.phase,
      inputMode: 'video',
      fileName: this.file?.name ?? null,
      fileSize: this.file?.size ?? 0,
      durationMs: this.durationMs,
      currentTimeMs: this.currentTimeMs,
      width: this.width,
      height: this.height,
      sessionId: this.sessionId,
      epoch: sampler?.currentEpoch ?? 0,
      samplingFps: this.samplingFps,
      samplerMode: mode,
      timestampSource: this.samplerStats?.lastSource ?? null,
      fallbackRequired: sampler ? sampler.getFallbackRequired() : false,
      fallbackReason: sampler?.getFallbackReason() ?? null,
      workerState: this.workerState,
      workerError: this.workerError,
      error: this.error,
      objectUrlActive: this.objectUrl !== null,
      lastFrameSeq: this.samplerStats?.lastFrameSeq ?? 0,
      lastPtsMs: this.samplerStats?.lastPtsMs ?? null,
      pipeline: this.pipelineStats,
      sampler: this.samplerStats,
      perception: this.buildPerceptionSnapshot(),
      meta: this.meta,
    };
  }

  private buildPerceptionSnapshot(): PerceptionSnapshot | null {
    const engine = this.perceptionEngine;
    if (!engine) return null;
    const engineSnapshot = engine.getSnapshot();
    const model = this.perceptionModel ?? engineSnapshot.model;
    return {
      ...engineSnapshot,
      model,
      delegate: model?.delegate ?? engineSnapshot.delegate,
      enabled: this.perceptionEnabled,
      status: this.perceptionStatus,
      error: this.perceptionError,
      pipeline: this.perceptionPipeline?.getStats() ?? this.perceptionPipelineStats,
      config: {
        poseModel: PERCEPTION_MODEL_PATHS.poseModelName,
        detectorModel: null,
        delegateRequested: this.perceptionDebug.delegate,
        detectorEnabled: false,
      },
    };
  }

  private emit(): void {
    if (this.disposed) return;
    this.snapshot = this.buildSnapshot();
    for (const listener of this.listeners) listener(this.snapshot);
  }
}
