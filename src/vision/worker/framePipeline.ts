import { DEFAULT_WORKER_TIMEOUT_MS } from '../config';
import type {
  FramePipelineStats,
  FrameTicket,
  PerceptionModelInfo,
  PerceptionWorkerConfig,
  PipelineAckInfo,
  PipelineState,
  RawPerceptionFrame,
  TimestampSource,
  VideoFramePacket,
  WorkerAckResponse,
  WorkerErrorResponse,
  WorkerInitMessage,
  WorkerRequest,
  WorkerResponse,
} from '../types';

/** Minimal structural contract implemented by a browser Worker. */
export interface WorkerLike {
  postMessage(message: WorkerRequest, transfer: Transferable[]): void;
  terminate(): void;
  addEventListener(type: string, listener: (event: any) => void): void;
  removeEventListener(type: string, listener: (event: any) => void): void;
}

export type FrameCapture = (video: unknown) => Promise<ImageBitmap>;

export interface FramePipelineOptions {
  sessionId: string;
  createWorker: () => WorkerLike;
  /** Defaults to createImageBitmap(video). Injected in unit tests. */
  capture?: FrameCapture;
  now?: () => number;
  /** When set, the worker is initialized as a real local-model perception worker. */
  perception?: PerceptionWorkerConfig;
  /** Called for each current-epoch acknowledgement that carries real model output. */
  onPerception?: (
    frame: RawPerceptionFrame,
    meta: {
      sessionId: string;
      epoch: number;
      frameSeq: number;
      ptsMs: number;
      width: number;
      height: number;
      timestampSource: TimestampSource;
    },
  ) => void;
  /** Test/diagnostic worker behaviour; inert defaults otherwise. */
  debug?: {
    delayMs?: number;
    failMode?: 'none' | 'init-error' | 'frame-error' | 'crash';
    timeoutMs?: number;
    /** Optional separate init timeout (model loading can be slower than acks). */
    initTimeoutMs?: number;
  };
  onStats?: (stats: FramePipelineStats) => void;
  onError?: (message: string) => void;
}

interface InFlightFrame {
  requestId: number;
  epoch: number;
  frameSeq: number;
  ptsMs: number;
  sampledAtMs: number;
  sentAtMs: number;
  timestampSource: VideoFramePacket['timestampSource'];
}

interface PendingFrame {
  packet: VideoFramePacket;
  sampledAtMs: number;
}

interface WorkerListeners {
  onMessage: (event: MessageEvent<WorkerResponse>) => void;
  onError: (event: ErrorEvent) => void;
  onMessageError: (event: MessageEvent) => void;
}

const LATENCY_SAMPLE_LIMIT = 300;

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return round(sorted[index] ?? 0);
}

function latencySummary(values: readonly number[]): {
  count: number;
  p50: number;
  p95: number;
  max: number;
} {
  return {
    count: values.length,
    p50: percentile(values, 0.5),
    p95: percentile(values, 0.95),
    max: values.length > 0 ? round(Math.max(...values)) : 0,
  };
}

function closeBitmap(bitmap: ImageBitmap | null | undefined): boolean {
  if (!bitmap) return false;
  try {
    bitmap.close();
    return true;
  } catch {
    return false;
  }
}

function defaultCapture(video: unknown): Promise<ImageBitmap> {
  if (typeof createImageBitmap !== 'function') {
    return Promise.reject(new Error('createImageBitmap is not available in this browser.'));
  }
  return createImageBitmap(video as HTMLVideoElement);
}

/**
 * P1.1 frame pipeline: sampler tickets -> ImageBitmap capture -> dedicated
 * Worker. It owns backpressure and bitmap/worker cleanup:
 *
 * - single in-flight request; one "latest" pending slot (latest wins, old
 *   pending frames are closed and counted as droppedBusy);
 * - stale capture completions, stale epochs and stale acknowledgements are
 *   discarded and closed where ownership is still local;
 * - worker errors/timeouts terminate the worker, close pending frames and
 *   surface a recoverable error; the controller may create a fresh pipeline;
 * - no inference is performed in P1.1.
 */
export class FramePipeline {
  readonly sessionId: string;
  private readonly createWorker: () => WorkerLike;
  private readonly capture: FrameCapture;
  private readonly now: () => number;
  private readonly timeoutMs: number;
  private readonly initTimeoutMs: number;
  private readonly debug: NonNullable<FramePipelineOptions['debug']>;
  private readonly perception?: PerceptionWorkerConfig;
  private readonly onPerception?: FramePipelineOptions['onPerception'];
  private readonly onStats?: (stats: FramePipelineStats) => void;
  private readonly onError?: (message: string) => void;

  private worker: WorkerLike | null = null;
  private listeners: WorkerListeners | null = null;
  private state: PipelineState = 'idle';
  private initPromise: Promise<void> | null = null;
  private initResolve: (() => void) | null = null;
  private initReject: ((error: Error) => void) | null = null;
  private initTimer: ReturnType<typeof setTimeout> | null = null;
  private ackTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private idleWaiters: Array<(idle: boolean) => void> = [];

  private currentEpoch = 0;
  private requestSeq = 0;
  private initStartedAt = 0;
  private inFlight: InFlightFrame | null = null;
  private pending: PendingFrame | null = null;
  private latestCapture: { epoch: number; frameSeq: number } | null = null;

  private readonly samplingWorkSamples: number[] = [];
  private readonly workerRoundTripSamples: number[] = [];
  private readonly stats: FramePipelineStats;

  constructor(options: FramePipelineOptions) {
    this.sessionId = options.sessionId;
    this.createWorker = options.createWorker;
    this.capture = options.capture ?? defaultCapture;
    this.now = options.now ?? (() => performance.now());
    this.debug = options.debug ?? {};
    this.perception = options.perception;
    this.onPerception = options.onPerception;
    this.timeoutMs = Math.max(100, this.debug.timeoutMs ?? DEFAULT_WORKER_TIMEOUT_MS);
    this.initTimeoutMs = Math.max(1000, this.debug.initTimeoutMs ?? this.debug.timeoutMs ?? DEFAULT_WORKER_TIMEOUT_MS);
    this.onStats = options.onStats;
    this.onError = options.onError;
    this.stats = {
      state: 'idle',
      sessionId: options.sessionId,
      epoch: 0,
      inFlight: 0,
      pendingLatest: 0,
      queueDepth: 0,
      sampled: 0,
      captured: 0,
      sent: 0,
      acked: 0,
      droppedStale: 0,
      droppedBusy: 0,
      droppedNotReady: 0,
      droppedError: 0,
      bitmapsCreated: 0,
      bitmapsClosedMain: 0,
      bitmapsClosedWorker: 0,
      bitmapsInDoubt: 0,
      workerErrors: 0,
      timeouts: 0,
      workerRestarts: 0,
      workerInitMs: null,
      model: null,
      lastAck: null,
      lastError: null,
      latency: {
        samplingWorkMs: latencySummary([]),
        workerRoundTripMs: latencySummary([]),
      },
    };
  }

  getState(): PipelineState {
    return this.state;
  }

  getEpoch(): number {
    return this.currentEpoch;
  }

  getStats(): FramePipelineStats {
    this.refreshDerivedStats();
    return {
      ...this.stats,
      latency: {
        samplingWorkMs: { ...this.stats.latency.samplingWorkMs },
        workerRoundTripMs: { ...this.stats.latency.workerRoundTripMs },
      },
      lastAck: this.stats.lastAck ? { ...this.stats.lastAck } : null,
    };
  }

  /** Initialize the dedicated worker. Safe to await before starting playback. */
  async init(): Promise<void> {
    if (this.disposed) throw new Error('FramePipeline has been disposed.');
    if (this.state === 'ready' && this.worker) return;
    if (this.initPromise) return this.initPromise;

    this.state = 'initializing';
    this.stats.state = 'initializing';
    this.stats.lastError = null;
    this.initStartedAt = this.now();
    this.emit();

    const promise = new Promise<void>((resolve, reject) => {
      this.initResolve = resolve;
      this.initReject = reject;
    });
    this.initPromise = promise;

    try {
      this.worker = this.createWorker();
      this.attachWorker(this.worker);
      const initMessage: WorkerInitMessage = {
        kind: 'init',
        debugDelayMs: Math.max(0, this.debug.delayMs ?? 0),
        failMode: this.debug.failMode ?? 'none',
        ...(this.perception ? { perception: this.perception } : {}),
      };
      this.worker.postMessage(initMessage, []);
      this.initTimer = setTimeout(() => {
        if (this.state === 'initializing') {
          this.failInit(`帧 Worker 初始化超时（${this.initTimeoutMs}ms），已释放 Worker。`);
        }
      }, this.initTimeoutMs);
    } catch (error) {
      this.failInit(error instanceof Error ? error.message : String(error));
    }

    return promise;
  }

  /** Update the pipeline's current epoch; stale pending frames are closed/dropped. */
  setEpoch(epoch: number): void {
    if (this.disposed || !Number.isFinite(epoch)) return;
    if (epoch <= this.currentEpoch) return;
    this.currentEpoch = epoch;
    this.stats.epoch = epoch;
    if (this.pending) {
      const had = this.pending;
      this.pending = null;
      this.stats.pendingLatest = 0;
      this.releaseMainBitmap(had.packet.bitmap);
      this.stats.droppedStale += 1;
    }
    // An in-flight frame from the old epoch is already owned by the worker;
    // its acknowledgement will be ignored and counted as stale when it arrives.
    this.refreshDerivedStats();
    this.emit();
  }

  /**
   * Accept a sampler ticket and capture its bitmap. The capture is deliberately
   * not awaited by the rVFC callback: this method runs in the background and
   * resolves when the ticket has been handed off, queued pending, or dropped.
   */
  async submit(ticket: FrameTicket, video: unknown): Promise<void> {
    if (this.disposed) return;
    this.stats.sampled += 1;
    if (ticket.sessionId !== this.sessionId || ticket.epoch !== this.currentEpoch) {
      this.stats.droppedStale += 1;
      this.emit();
      return;
    }
    if (this.state !== 'ready' || !this.worker) {
      this.stats.droppedNotReady += 1;
      this.emit();
      return;
    }
    if (
      this.latestCapture &&
      this.latestCapture.epoch === ticket.epoch &&
      ticket.frameSeq < this.latestCapture.frameSeq
    ) {
      this.stats.droppedStale += 1;
      this.emit();
      return;
    }
    this.latestCapture = { epoch: ticket.epoch, frameSeq: ticket.frameSeq };

    let bitmap: ImageBitmap;
    try {
      bitmap = await this.capture(video);
    } catch (error) {
      this.stats.droppedError += 1;
      this.emit();
      this.onError?.(
        `视频帧捕获失败：${error instanceof Error ? error.message : String(error)}`,
      );
      return;
    }
    this.stats.bitmapsCreated += 1;

    const staleForTimeline =
      this.disposed ||
      this.state !== 'ready' ||
      ticket.epoch !== this.currentEpoch ||
      (this.latestCapture !== null && ticket.frameSeq < this.latestCapture.frameSeq);
    if (staleForTimeline) {
      this.releaseMainBitmap(bitmap);
      this.stats.droppedStale += 1;
      this.emit();
      return;
    }

    this.stats.captured += 1;
    const packet: VideoFramePacket = {
      ...ticket,
      width: bitmap.width,
      height: bitmap.height,
      bitmap,
    };

    if (this.inFlight) {
      // Latest-wins pending slot: close any older pending bitmap first.
      if (this.pending) {
        this.releaseMainBitmap(this.pending.packet.bitmap);
        this.stats.droppedBusy += 1;
        this.pending = null;
      }
      this.pending = { packet, sampledAtMs: ticket.sampledAtMs };
      this.refreshDerivedStats();
      this.emit();
      return;
    }
    this.sendPacket(packet, ticket.sampledAtMs);
  }

  /**
   * Wait until no frame is in flight or pending, or until timeout. Used before
   * end-of-video cleanup so transferred bitmaps can be acknowledged/closed.
   */
  waitForIdle(timeoutMs: number): Promise<boolean> {
    if (!this.inFlight && !this.pending) return Promise.resolve(true);
    return new Promise((resolve) => {
      let settled = false;
      const finish = (idle: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const index = this.idleWaiters.indexOf(finish);
        if (index >= 0) this.idleWaiters.splice(index, 1);
        resolve(idle);
      };
      const timer = setTimeout(() => finish(false), Math.max(0, timeoutMs));
      this.idleWaiters.push(finish);
    });
  }

  /**
   * Terminate worker and release everything owned by the pipeline. An in-flight
   * transferred bitmap cannot be closed from the main thread and is counted as
   * `bitmapsInDoubt` (the worker closes it on normal ack/error, or the browser
   * releases it when the terminated worker is torn down).
   */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearTimers();
    if (this.pending) {
      this.releaseMainBitmap(this.pending.packet.bitmap);
      this.pending = null;
      this.stats.pendingLatest = 0;
    }
    if (this.inFlight) {
      this.stats.bitmapsInDoubt += 1;
      this.inFlight = null;
      this.stats.inFlight = 0;
    }
    this.detachWorker();
    this.state = 'disposed';
    this.stats.state = 'disposed';
    this.refreshDerivedStats();
    this.emit();
    this.resolveIdleWaiters(false);
    const reject = this.initReject;
    this.initResolve = null;
    this.initReject = null;
    this.initPromise = null;
    reject?.(new Error('FramePipeline has been disposed.'));
  }

  private attachWorker(worker: WorkerLike): void {
    const listeners: WorkerListeners = {
      onMessage: (event) => this.handleWorkerMessage(event.data),
      onError: (event) => this.handleWorkerFailureEvent(event?.message ?? '帧 Worker 异常退出'),
      onMessageError: () => this.handleWorkerFailureEvent('帧 Worker 消息无法反序列化'),
    };
    worker.addEventListener('message', listeners.onMessage);
    worker.addEventListener('error', listeners.onError);
    worker.addEventListener('messageerror', listeners.onMessageError);
    this.listeners = listeners;
  }

  private detachWorker(): void {
    if (this.worker && this.listeners) {
      this.worker.removeEventListener('message', this.listeners.onMessage);
      this.worker.removeEventListener('error', this.listeners.onError);
      this.worker.removeEventListener('messageerror', this.listeners.onMessageError);
    }
    this.listeners = null;
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // Ignore termination errors; the worker is being torn down anyway.
      }
    }
    this.worker = null;
  }

  private handleWorkerMessage(message: WorkerResponse | null | undefined): void {
    if (this.disposed || !message || typeof message !== 'object') return;
    switch (message.kind) {
      case 'ready':
        this.finishInit(Math.max(0, this.now() - this.initStartedAt), message.model ?? null);
        break;
      case 'ack':
        this.handleAck(message);
        break;
      case 'error':
        this.handleWorkerErrorResponse(message);
        break;
      case 'disposed':
        break;
    }
  }

  private finishInit(workerInitMs: number, model: PerceptionModelInfo | null = null): void {
    if (this.initTimer) {
      clearTimeout(this.initTimer);
      this.initTimer = null;
    }
    this.state = 'ready';
    this.stats.state = 'ready';
    this.stats.workerInitMs = workerInitMs;
    this.stats.model = model;
    const resolve = this.initResolve;
    this.initResolve = null;
    this.initReject = null;
    this.initPromise = null;
    this.refreshDerivedStats();
    this.emit();
    resolve?.();
  }

  private failInit(message: string): void {
    if (this.initTimer) {
      clearTimeout(this.initTimer);
      this.initTimer = null;
    }
    this.detachWorker();
    this.state = 'error';
    this.stats.state = 'error';
    this.stats.lastError = message;
    this.refreshDerivedStats();
    this.emit();
    const reject = this.initReject;
    this.initResolve = null;
    this.initReject = null;
    this.initPromise = null;
    reject?.(new Error(message));
  }

  private handleAck(ack: WorkerAckResponse): void {
    if (!this.inFlight || ack.requestId !== this.inFlight.requestId) {
      // Late acknowledgement (e.g. after timeout/worker replacement).
      this.stats.droppedStale += 1;
      if (ack.bitmapClosed) this.stats.bitmapsClosedWorker += 1;
      this.emit();
      return;
    }
    this.clearAckTimer();
    const flight = this.inFlight;
    this.inFlight = null;
    this.stats.inFlight = 0;
    if (ack.bitmapClosed) this.stats.bitmapsClosedWorker += 1;

    const roundTripMs = Math.max(0, this.now() - flight.sentAtMs);
    const samplingWorkMs = Math.max(0, flight.sentAtMs - flight.sampledAtMs);
    this.recordLatency(samplingWorkMs, roundTripMs);

    const staleEpoch = ack.epoch !== this.currentEpoch;
    if (staleEpoch) {
      this.stats.droppedStale += 1;
    } else {
      this.stats.acked += 1;
      const info: PipelineAckInfo = {
        epoch: ack.epoch,
        frameSeq: ack.frameSeq,
        ptsMs: ack.ptsMs,
        width: ack.width,
        height: ack.height,
        timestampSource: ack.timestampSource,
        samplingWorkMs: round(samplingWorkMs),
        workerRoundTripMs: round(roundTripMs),
        workerMs: round(ack.workerMs),
        bitmapClosed: ack.bitmapClosed === true,
      };
      this.stats.lastAck = info;
      if (this.perception && ack.perception && this.onPerception) {
        try {
          this.onPerception(ack.perception, {
            sessionId: this.sessionId,
            epoch: ack.epoch,
            frameSeq: ack.frameSeq,
            ptsMs: ack.ptsMs,
            width: ack.width,
            height: ack.height,
            timestampSource: ack.timestampSource,
          });
        } catch (error) {
          this.stats.lastError = `感知结果处理失败：${error instanceof Error ? error.message : String(error)}`;
          this.onError?.(this.stats.lastError);
        }
      }
    }
    this.refreshDerivedStats();
    this.emit();
    this.pumpPending();
  }

  private handleWorkerErrorResponse(message: WorkerErrorResponse): void {
    if (message.code === 'init_failed') {
      this.stats.workerErrors += 1;
      this.failInit(message.message || '帧 Worker 初始化失败');
      return;
    }
    this.clearAckTimer();
    if (this.inFlight && message.requestId === this.inFlight.requestId) {
      if (message.bitmapClosed) this.stats.bitmapsClosedWorker += 1;
      this.inFlight = null;
      this.stats.inFlight = 0;
    }
    this.stats.workerErrors += 1;
    this.failWorker(message.message || '帧 Worker 处理失败');
  }

  private handleWorkerFailureEvent(message: string): void {
    if (this.disposed) return;
    if (this.state === 'initializing') {
      this.stats.workerErrors += 1;
      this.failInit(message || '帧 Worker 初始化失败');
      return;
    }
    this.stats.workerErrors += 1;
    this.failWorker(message || '帧 Worker 异常退出');
  }

  private failWorker(message: string): void {
    if (this.disposed || this.state === 'error') return;
    this.clearTimers();
    if (this.inFlight) {
      this.stats.bitmapsInDoubt += 1;
      this.inFlight = null;
      this.stats.inFlight = 0;
    }
    if (this.pending) {
      this.releaseMainBitmap(this.pending.packet.bitmap);
      this.pending = null;
      this.stats.pendingLatest = 0;
    }
    this.detachWorker();
    this.state = 'error';
    this.stats.state = 'error';
    this.stats.lastError = message;
    this.refreshDerivedStats();
    this.emit();
    this.onError?.(message);
  }

  private sendPacket(packet: VideoFramePacket, sampledAtMs: number): void {
    if (this.disposed || this.state !== 'ready' || !this.worker) {
      this.releaseMainBitmap(packet.bitmap);
      this.stats.droppedNotReady += 1;
      this.refreshDerivedStats();
      this.emit();
      return;
    }
    const requestId = ++this.requestSeq;
    const sentAtMs = this.now();
    this.inFlight = {
      requestId,
      epoch: packet.epoch,
      frameSeq: packet.frameSeq,
      ptsMs: packet.ptsMs,
      sampledAtMs,
      sentAtMs,
      timestampSource: packet.timestampSource,
    };
    this.stats.inFlight = 1;
    this.stats.sent += 1;
    this.armAckTimer(requestId);
    this.refreshDerivedStats();
    this.emit();
    try {
      this.worker.postMessage(
        { kind: 'frame', requestId, packet },
        [packet.bitmap as unknown as Transferable],
      );
    } catch (error) {
      // postMessage threw before transfer completed; ownership is still local,
      // so close the bitmap ourselves and fail the worker path.
      this.inFlight = null;
      this.stats.inFlight = 0;
      this.releaseMainBitmap(packet.bitmap);
      this.stats.workerErrors += 1;
      this.failWorker(
        `帧 Worker 发送失败：${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private pumpPending(): void {
    if (this.inFlight || this.disposed || this.state !== 'ready' || !this.worker) return;
    const pending = this.pending;
    this.pending = null;
    this.stats.pendingLatest = 0;
    if (!pending) return;
    if (pending.packet.epoch !== this.currentEpoch) {
      this.releaseMainBitmap(pending.packet.bitmap);
      this.stats.droppedStale += 1;
      this.refreshDerivedStats();
      this.emit();
      return;
    }
    this.sendPacket(pending.packet, pending.sampledAtMs);
  }

  private armAckTimer(requestId: number): void {
    this.clearAckTimer();
    this.ackTimer = setTimeout(() => {
      if (!this.inFlight || this.inFlight.requestId !== requestId) return;
      this.stats.timeouts += 1;
      this.failWorker(`帧 Worker 响应超时（${this.timeoutMs}ms），已终止并释放资源。`);
    }, this.timeoutMs);
  }

  private clearAckTimer(): void {
    if (this.ackTimer) {
      clearTimeout(this.ackTimer);
      this.ackTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearAckTimer();
    if (this.initTimer) {
      clearTimeout(this.initTimer);
      this.initTimer = null;
    }
  }

  private releaseMainBitmap(bitmap: ImageBitmap): void {
    if (closeBitmap(bitmap)) this.stats.bitmapsClosedMain += 1;
  }

  private recordLatency(samplingWorkMs: number, roundTripMs: number): void {
    this.samplingWorkSamples.push(samplingWorkMs);
    if (this.samplingWorkSamples.length > LATENCY_SAMPLE_LIMIT) this.samplingWorkSamples.shift();
    this.workerRoundTripSamples.push(roundTripMs);
    if (this.workerRoundTripSamples.length > LATENCY_SAMPLE_LIMIT) this.workerRoundTripSamples.shift();
  }

  private refreshDerivedStats(): void {
    this.stats.epoch = this.currentEpoch;
    this.stats.inFlight = this.inFlight ? 1 : 0;
    this.stats.pendingLatest = this.pending ? 1 : 0;
    this.stats.queueDepth = this.stats.inFlight + this.stats.pendingLatest;
    this.stats.latency = {
      samplingWorkMs: latencySummary(this.samplingWorkSamples),
      workerRoundTripMs: latencySummary(this.workerRoundTripSamples),
    };
  }

  private emit(): void {
    this.refreshDerivedStats();
    this.onStats?.(this.getStats());
    if (!this.inFlight && !this.pending) this.resolveIdleWaiters(true);
  }

  private resolveIdleWaiters(idle: boolean): void {
    if (this.idleWaiters.length === 0) return;
    const waiters = [...this.idleWaiters];
    this.idleWaiters = [];
    for (const waiter of waiters) waiter(idle);
  }
}
