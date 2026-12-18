import { clampSampleFps, sampleIntervalMs } from '../config';
import type { FrameTicket, SamplerMode, SamplerStats, TimestampSource } from '../types';

/**
 * Minimal video surface required by the sampler. HTMLVideoElement satisfies it;
 * unit tests can supply a deterministic fake without a DOM.
 */
export interface VideoFrameSource {
  readonly currentTime: number;
  readonly paused?: boolean;
  readonly ended?: boolean;
  requestVideoFrameCallback?: (callback: VideoFrameRequestCallback) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
}

export type FrameRequester = (callback: FrameRequestCallback) => number;
export type FrameCanceler = (handle: number) => void;

export interface FrameSamplerOptions {
  sessionId: string;
  video: VideoFrameSource;
  fps?: number;
  /** Explicit opt-in required for rAF/currentTime fallback. */
  allowFallback?: boolean;
  /** Diagnostic/test force of the fallback path. */
  forceFallback?: boolean;
  /** Diagnostic/test simulation of a browser without rVFC (fallback needs opt-in). */
  disableRvfc?: boolean;
  now?: () => number;
  requestFrame?: FrameRequester;
  cancelFrame?: FrameCanceler;
  onSample: (ticket: FrameTicket) => void;
  onFallbackRequired?: (reason: string) => void;
  onStats?: (stats: SamplerStats) => void;
}

const FALLBACK_REQUIRED_REASON =
  '浏览器不支持 requestVideoFrameCallback；采样未启动。可显式启用降级采样（rAF + currentTime 估算时间戳）。';
const FALLBACK_ACTIVE_REASON =
  '受控降级采样：使用 requestAnimationFrame + video.currentTime 估算时间戳，非精确呈现帧 PTS。';

/**
 * Samples presented video frames at a configurable 2–10 FPS (default 5).
 *
 * - Primary path: requestVideoFrameCallback; ptsMs = round(metadata.mediaTime*1000).
 * - Controlled fallback: rAF + video.currentTime, only when explicitly allowed;
 *   every ticket is tagged `currentTime-fallback` and the UI must say so.
 * - frameSeq is monotonic per sampler/session (including across seek/replay).
 * - epoch increments only via beginEpoch (new video = new sampler; seek/replay call it).
 * - start/pause cancel pending callbacks; generation guards stale callbacks.
 */
export class FrameSampler {
  readonly sessionId: string;
  private readonly video: VideoFrameSource;
  private readonly now: () => number;
  private readonly requestFrame?: FrameRequester;
  private readonly cancelFrame?: FrameCanceler;
  private readonly onSample: (ticket: FrameTicket) => void;
  private readonly onFallbackRequired?: (reason: string) => void;
  private readonly onStats?: (stats: SamplerStats) => void;

  private fps: number;
  private allowFallback: boolean;
  private readonly forceFallback: boolean;
  private readonly disableRvfc: boolean;

  private running = false;
  private generation = 0;
  private pendingHandle: number | null = null;
  private pendingMode: 'rvfc' | 'raf' | null = null;
  private lastSamplePtsMs: number | null = null;
  private nextDuePtsMs: number | null = null;
  private lastSampledAtMs: number | null = null;

  private stats: SamplerStats = {
    mode: 'rvfc',
    epoch: 0,
    frameSeq: 0,
    samples: 0,
    lastPtsMs: null,
    lastFrameSeq: null,
    lastIntervalMs: null,
    lastSource: null,
    invalidPts: 0,
    droppedOutOfOrder: 0,
    callbackCount: 0,
  };

  constructor(options: FrameSamplerOptions) {
    this.sessionId = options.sessionId;
    this.video = options.video;
    this.now = options.now ?? (() => performance.now());
    this.requestFrame =
      options.requestFrame ??
      (typeof requestAnimationFrame === 'function' ? requestAnimationFrame.bind(globalThis) : undefined);
    this.cancelFrame =
      options.cancelFrame ??
      (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame.bind(globalThis) : undefined);
    this.onSample = options.onSample;
    this.onFallbackRequired = options.onFallbackRequired;
    this.onStats = options.onStats;
    this.fps = clampSampleFps(options.fps ?? 5);
    this.allowFallback = options.allowFallback === true;
    this.forceFallback = options.forceFallback === true;
    this.disableRvfc = options.disableRvfc === true;
  }

  get fpsValue(): number {
    return this.fps;
  }

  get currentEpoch(): number {
    return this.stats.epoch;
  }

  get isRunning(): boolean {
    return this.running;
  }

  getMode(): SamplerMode {
    const hasRvfc =
      !this.forceFallback &&
      !this.disableRvfc &&
      typeof this.video.requestVideoFrameCallback === 'function';
    if (hasRvfc) return 'rvfc';
    const hasFallback =
      this.allowFallback &&
      typeof this.requestFrame === 'function' &&
      typeof this.cancelFrame === 'function';
    return hasFallback ? 'raf-fallback' : 'unavailable';
  }

  getFallbackRequired(): boolean {
    return this.getMode() === 'unavailable';
  }

  getFallbackReason(): string | null {
    const mode = this.getMode();
    if (mode === 'raf-fallback') return FALLBACK_ACTIVE_REASON;
    if (mode === 'unavailable') return FALLBACK_REQUIRED_REASON;
    return null;
  }

  getStats(): SamplerStats {
    return { ...this.stats, mode: this.getMode() };
  }

  setAllowFallback(allow: boolean): void {
    this.allowFallback = allow;
    this.emitStats();
  }

  setFps(fps: number): number {
    this.fps = clampSampleFps(fps);
    if (this.lastSamplePtsMs !== null) {
      this.nextDuePtsMs = this.lastSamplePtsMs + sampleIntervalMs(this.fps);
    }
    this.emitStats();
    return this.fps;
  }

  /**
   * Start or resume sampling. Returns false when neither rVFC nor an explicitly
   * allowed fallback is available; no frames are fabricated in that case.
   */
  start(): boolean {
    const mode = this.getMode();
    if (mode === 'unavailable') {
      this.running = false;
      this.cancelPending();
      this.emitStats();
      this.onFallbackRequired?.(FALLBACK_REQUIRED_REASON);
      return false;
    }
    if (this.running) return true;
    this.running = true;
    this.generation += 1;
    const generation = this.generation;
    if (mode === 'rvfc') this.scheduleRvfc(generation);
    else this.scheduleFallback(generation);
    this.emitStats();
    return true;
  }

  /** Pause sampling and cancel any pending callback; epoch/gate are retained. */
  pause(): void {
    this.running = false;
    this.generation += 1;
    this.cancelPending();
    this.emitStats();
  }

  /**
   * Begin a new timeline epoch (seek / replay). Cancels pending callbacks and
   * resets the sampling gate, but never resets frameSeq. The sampler is left
   * paused; caller restarts sampling after seek/replay if playback continues.
   */
  beginEpoch(): number {
    this.running = false;
    this.generation += 1;
    this.cancelPending();
    this.stats.epoch += 1;
    this.lastSamplePtsMs = null;
    this.nextDuePtsMs = null;
    this.lastSampledAtMs = null;
    this.emitStats();
    return this.stats.epoch;
  }

  /** Backward-compatible alias for seek/stop callers; keeps frameSeq monotonic. */
  resetForSeek(): number {
    return this.beginEpoch();
  }

  dispose(): void {
    this.pause();
    this.generation += 1;
  }

  private scheduleRvfc(generation: number): void {
    if (!this.running || generation !== this.generation) return;
    const request = this.video.requestVideoFrameCallback;
    if (typeof request !== 'function') return;
    this.pendingMode = 'rvfc';
    this.pendingHandle = request.call(this.video, (now, metadata) => {
      if (!this.running || generation !== this.generation) return;
      this.pendingHandle = null;
      this.pendingMode = null;
      this.handleRvfc(now, metadata);
      if (this.running && generation === this.generation) this.scheduleRvfc(generation);
    });
  }

  private scheduleFallback(generation: number): void {
    if (!this.running || generation !== this.generation) return;
    if (typeof this.requestFrame !== 'function') return;
    this.pendingMode = 'raf';
    this.pendingHandle = this.requestFrame((now) => {
      if (!this.running || generation !== this.generation) return;
      this.pendingHandle = null;
      this.pendingMode = null;
      this.handleFallback(now);
      if (this.running && generation === this.generation) this.scheduleFallback(generation);
    });
  }

  private cancelPending(): void {
    const handle = this.pendingHandle;
    const mode = this.pendingMode;
    this.pendingHandle = null;
    this.pendingMode = null;
    if (handle === null) return;
    if (mode === 'rvfc') {
      this.video.cancelVideoFrameCallback?.(handle);
    } else if (mode === 'raf') {
      this.cancelFrame?.(handle);
    }
  }

  private handleRvfc(now: number, metadata: VideoFrameCallbackMetadata): void {
    this.stats.callbackCount += 1;
    const mediaTime = metadata?.mediaTime;
    if (typeof mediaTime !== 'number' || !Number.isFinite(mediaTime) || mediaTime < 0) {
      this.stats.invalidPts += 1;
      this.emitStats();
      return;
    }
    this.maybeEmit(Math.round(mediaTime * 1000), now, 'mediaTime');
  }

  private handleFallback(now: number): void {
    this.stats.callbackCount += 1;
    const currentTime = this.video.currentTime;
    if (typeof currentTime !== 'number' || !Number.isFinite(currentTime) || currentTime < 0) {
      this.stats.invalidPts += 1;
      this.emitStats();
      return;
    }
    this.maybeEmit(Math.round(currentTime * 1000), now, 'currentTime-fallback');
  }

  private maybeEmit(ptsMs: number, sampledAtMs: number, timestampSource: TimestampSource): void {
    if (this.lastSamplePtsMs !== null && ptsMs < this.lastSamplePtsMs) {
      // A backwards jump without an epoch bump is never emitted as a valid
      // timestamp; the controller must call beginEpoch on seek/replay.
      this.stats.droppedOutOfOrder += 1;
      this.emitStats();
      return;
    }
    const interval = sampleIntervalMs(this.fps);
    const due =
      this.nextDuePtsMs === null || ptsMs >= this.nextDuePtsMs - 1e-6;
    if (!due) return;

    const previousPts = this.lastSamplePtsMs;
    this.lastSamplePtsMs = ptsMs;
    if (this.nextDuePtsMs === null) {
      this.nextDuePtsMs = ptsMs + interval;
    } else {
      // Advance the sampling deadline instead of anchoring to the sampled
      // frame's PTS. With 30fps media and 5Hz sampling, frame timestamps jitter
      // around 200ms; anchoring would systematically undershoot (e.g. 233ms
      // intervals). Deadline advancement keeps the long-run rate at 5Hz.
      while (this.nextDuePtsMs <= ptsMs + 1e-6) this.nextDuePtsMs += interval;
    }
    this.lastSampledAtMs = sampledAtMs;
    this.stats.frameSeq += 1;
    this.stats.samples += 1;
    this.stats.lastPtsMs = ptsMs;
    this.stats.lastFrameSeq = this.stats.frameSeq;
    this.stats.lastIntervalMs = previousPts === null ? null : ptsMs - previousPts;
    this.stats.lastSource = timestampSource;
    this.emitStats();

    this.onSample({
      sessionId: this.sessionId,
      epoch: this.stats.epoch,
      frameSeq: this.stats.frameSeq,
      ptsMs,
      sampledAtMs,
      timestampSource,
    });
  }

  private emitStats(): void {
    this.onStats?.(this.getStats());
  }
}
