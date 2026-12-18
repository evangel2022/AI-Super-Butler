import { describe, expect, it } from 'vitest';
import { FramePipeline, type WorkerLike } from '../../src/vision/worker/framePipeline';
import type {
  FrameTicket,
  VideoFramePacket,
  WorkerFrameMessage,
  WorkerRequest,
  WorkerResponse,
} from '../../src/vision/types';

class FakeBitmap {
  width = 640;
  height = 360;
  closed = 0;
  readonly id: number;
  constructor(id: number) {
    this.id = id;
  }
  close(): void {
    this.closed += 1;
  }
}

class FakeWorker implements WorkerLike {
  requests: WorkerRequest[] = [];
  frameMessages: WorkerFrameMessage[] = [];
  transferCounts: number[] = [];
  listeners = new Map<string, Set<(event: any) => void>>();
  terminated = false;
  failInit = false;
  failFrame = false;
  crashFrames = false;
  crashAtInit = false;
  autoAck = true;
  autoReady = true;
  held: WorkerFrameMessage[] = [];

  addEventListener(type: string, listener: (event: any) => void): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(listener);
  }
  removeEventListener(type: string, listener: (event: any) => void): void {
    this.listeners.get(type)?.delete(listener);
  }
  emit(type: string, event: any): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener(event);
  }
  emitMessage(data: WorkerResponse): void {
    this.emit('message', { data });
  }
  postMessage(message: WorkerRequest, transfer: Transferable[]): void {
    this.requests.push(message);
    this.transferCounts.push(transfer?.length ?? 0);
    if (message.kind === 'init') {
      if (this.failInit) {
        queueMicrotask(() =>
          this.emitMessage({ kind: 'error', code: 'init_failed', message: 'injected init failure' }),
        );
      } else if (this.crashAtInit) {
        // never ready
      } else if (this.autoReady) {
        queueMicrotask(() => this.emitMessage({ kind: 'ready', backend: 'frame-transport', workerMs: 0 }));
      }
      return;
    }
    if (message.kind === 'frame') {
      this.frameMessages.push(message);
      this.held.push(message);
      if (this.crashFrames) return;
      if (this.failFrame) {
        queueMicrotask(() => this.errorNext());
        return;
      }
      if (this.autoAck) queueMicrotask(() => this.ackNext());
    }
  }
  ackNext(): void {
    const message = this.held.shift();
    if (!message) return;
    const p = message.packet;
    p.bitmap.close();
    this.emitMessage({
      kind: 'ack',
      requestId: message.requestId,
      epoch: p.epoch,
      frameSeq: p.frameSeq,
      ptsMs: p.ptsMs,
      width: p.width,
      height: p.height,
      timestampSource: p.timestampSource,
      workerMs: 1,
      bitmapClosed: true,
    });
  }
  errorNext(): void {
    const message = this.held.shift();
    if (!message) return;
    const p = message.packet;
    p.bitmap.close();
    this.emitMessage({
      kind: 'error',
      requestId: message.requestId,
      epoch: p.epoch,
      frameSeq: p.frameSeq,
      code: 'frame_failed',
      message: 'injected frame error',
      bitmapClosed: true,
    });
  }
  crashEvent(message = 'worker crashed'): void {
    this.emit('error', { message });
  }
  terminate(): void {
    this.terminated = true;
  }
}

interface SetupOptions {
  timeoutMs?: number;
  autoAck?: boolean;
  failInit?: boolean;
  failFrame?: boolean;
  crashFrames?: boolean;
  crashAtInit?: boolean;
  failCapture?: boolean;
}

async function settle(rounds = 4): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function ticket(frameSeq: number, epoch = 0, ptsMs = frameSeq * 200): FrameTicket {
  return {
    sessionId: 'session-test',
    epoch,
    frameSeq,
    ptsMs,
    sampledAtMs: frameSeq * 200,
    timestampSource: 'mediaTime',
  };
}

function setup(options: SetupOptions = {}) {
  const worker = new FakeWorker();
  if (options.autoAck === false) worker.autoAck = false;
  if (options.failInit) worker.failInit = true;
  if (options.failFrame) worker.failFrame = true;
  if (options.crashFrames) worker.crashFrames = true;
  if (options.crashAtInit) worker.crashAtInit = true;
  const bitmaps: FakeBitmap[] = [];
  let nextId = 0;
  let failCapture = options.failCapture === true;
  const errors: string[] = [];
  const statsLog: ReturnType<FramePipeline['getStats']>[] = [];
  const pipeline = new FramePipeline({
    sessionId: 'session-test',
    createWorker: () => worker,
    capture: async () => {
      if (failCapture) throw new Error('injected capture failure');
      nextId += 1;
      const bitmap = new FakeBitmap(nextId);
      bitmaps.push(bitmap);
      return bitmap as unknown as ImageBitmap;
    },
    debug: { timeoutMs: options.timeoutMs ?? 1500 },
    onError: (message) => errors.push(message),
    onStats: (stats) => statsLog.push(stats),
  });
  return {
    pipeline,
    worker,
    bitmaps,
    errors,
    statsLog,
    setFailCapture: (value: boolean) => {
      failCapture = value;
    },
  };
}

describe('P1.1 FramePipeline: transport, acknowledgement and ImageBitmap ownership', () => {
  it('initializes the Worker, transfers one ImageBitmap and closes it exactly once after ack', async () => {
    const { pipeline, worker, bitmaps } = setup();
    await pipeline.init();
    expect(pipeline.getState()).toBe('ready');
    expect(worker.requests[0]).toMatchObject({ kind: 'init', debugDelayMs: 0, failMode: 'none' });
    expect(worker.terminated).toBe(false);

    await pipeline.submit(ticket(1), { fakeVideo: true });
    await settle();

    expect(worker.frameMessages).toHaveLength(1);
    expect(worker.frameMessages[0]?.packet).toMatchObject({
      epoch: 0,
      frameSeq: 1,
      ptsMs: 200,
      width: 640,
      height: 360,
      timestampSource: 'mediaTime',
    });
    expect(worker.frameMessages[0]?.packet.bitmap).toBe(bitmaps[0]);
    expect(worker.transferCounts[worker.transferCounts.length - 1]).toBe(1);
    expect(bitmaps[0]!.closed).toBe(1);

    const stats = pipeline.getStats();
    expect(stats.state).toBe('ready');
    expect(stats.sampled).toBe(1);
    expect(stats.captured).toBe(1);
    expect(stats.sent).toBe(1);
    expect(stats.acked).toBe(1);
    expect(stats.inFlight).toBe(0);
    expect(stats.pendingLatest).toBe(0);
    expect(stats.queueDepth).toBe(0);
    expect(stats.bitmapsCreated).toBe(1);
    expect(stats.bitmapsClosedMain).toBe(0);
    expect(stats.bitmapsClosedWorker).toBe(1);
    expect(stats.bitmapsInDoubt).toBe(0);
    expect(stats.lastAck?.frameSeq).toBe(1);
    expect(stats.lastAck?.bitmapClosed).toBe(true);
    expect(stats.latency.workerRoundTripMs.count).toBe(1);
    expect(stats.latency.samplingWorkMs.count).toBe(1);
  });

  it('drops stale epoch tickets before capture and ignores stale-epoch acknowledgements', async () => {
    const { pipeline, worker, bitmaps } = setup({ autoAck: false });
    await pipeline.init();

    await pipeline.submit(ticket(1, 0), {});
    await settle();
    expect(worker.held).toHaveLength(1);

    pipeline.setEpoch(1);
    // Old epoch ticket must not capture or send.
    await pipeline.submit(ticket(2, 0), {});
    expect(bitmaps).toHaveLength(1);
    expect(pipeline.getStats().droppedStale).toBe(1);

    // New epoch frame arrives while the old worker request is still in flight.
    await pipeline.submit(ticket(3, 1, 450), {});
    await settle();
    expect(pipeline.getStats().inFlight).toBe(1);
    expect(pipeline.getStats().pendingLatest).toBe(1);
    expect(worker.held).toHaveLength(1);

    worker.ackNext(); // old epoch ack: dropped, bitmap was closed by worker
    await settle();
    expect(pipeline.getStats().droppedStale).toBe(2);
    expect(pipeline.getStats().acked).toBe(0);
    expect(pipeline.getStats().pendingLatest).toBe(0);
    expect(pipeline.getStats().inFlight).toBe(1);
    // Latest pending (epoch 1) was pumped after the stale ack.
    expect(worker.held).toHaveLength(1);
    expect(worker.held[0]?.packet).toMatchObject({ epoch: 1, frameSeq: 3, ptsMs: 450 });

    worker.ackNext();
    await settle();
    const stats = pipeline.getStats();
    expect(stats.acked).toBe(1);
    expect(stats.inFlight).toBe(0);
    expect(stats.queueDepth).toBe(0);
    expect(stats.bitmapsCreated).toBe(2);
    expect(stats.bitmapsClosedWorker).toBe(2);
    expect(stats.bitmapsClosedMain).toBe(0);
    expect(stats.lastAck?.epoch).toBe(1);
    expect(stats.lastAck?.frameSeq).toBe(3);
  });

  it('closes pending frames from the old epoch when setEpoch is called', async () => {
    const { pipeline, worker, bitmaps } = setup({ autoAck: false });
    await pipeline.init();
    await pipeline.submit(ticket(1), {});
    await settle();
    await pipeline.submit(ticket(2), {});
    await settle();
    expect(pipeline.getStats().pendingLatest).toBe(1);
    expect(bitmaps[1]!.closed).toBe(0);

    pipeline.setEpoch(1);
    expect(bitmaps[1]!.closed).toBe(1);
    expect(pipeline.getStats().pendingLatest).toBe(0);
    expect(pipeline.getStats().droppedStale).toBe(1);
    expect(pipeline.getStats().bitmapsClosedMain).toBe(1);

    worker.ackNext(); // old in-flight ack
    await settle();
    expect(pipeline.getStats().inFlight).toBe(0);
    expect(pipeline.getStats().droppedStale).toBe(2);
    expect(pipeline.getStats().acked).toBe(0);
  });

  it('drops a capture that completes after its epoch became stale and closes its bitmap', async () => {
    const worker = new FakeWorker();
    worker.autoAck = false;
    let resolveCapture: ((bitmap: ImageBitmap) => void) | null = null;
    const bitmap = new FakeBitmap(1);
    const pipeline = new FramePipeline({
      sessionId: 'session-test',
      createWorker: () => worker,
      capture: () =>
        new Promise<ImageBitmap>((resolve) => {
          resolveCapture = resolve;
        }),
      debug: { timeoutMs: 1000 },
    });
    await pipeline.init();
    const pending = pipeline.submit(ticket(1, 0), {});
    await settle();
    expect(resolveCapture).not.toBeNull();
    pipeline.setEpoch(1);
    (resolveCapture as ((bitmap: ImageBitmap) => void) | null)?.(bitmap as unknown as ImageBitmap);
    await pending;
    await settle(2);
    expect(bitmap.closed).toBe(1);
    expect(worker.frameMessages).toHaveLength(0);
    expect(pipeline.getStats().droppedStale).toBe(1);
    expect(pipeline.getStats().bitmapsCreated).toBe(1);
    expect(pipeline.getStats().bitmapsClosedMain).toBe(1);
    expect(pipeline.getStats().inFlight).toBe(0);
    expect(pipeline.getStats().pendingLatest).toBe(0);
    pipeline.dispose();
  });
});

describe('P1.1 FramePipeline: backpressure and queue bounds', () => {
  it('keeps one in-flight and one latest pending frame, closes replaced pending bitmaps and never grows an unbounded queue', async () => {
    const { pipeline, worker, bitmaps } = setup({ autoAck: false });
    await pipeline.init();

    await pipeline.submit(ticket(1), {});
    await settle();
    expect(pipeline.getStats()).toMatchObject({ inFlight: 1, pendingLatest: 0, queueDepth: 1 });

    await pipeline.submit(ticket(2), {});
    await settle();
    expect(pipeline.getStats()).toMatchObject({ inFlight: 1, pendingLatest: 1, queueDepth: 2 });
    expect(bitmaps[1]!.closed).toBe(0);

    // Third frame replaces the pending second (oldest pending dropped, latest kept).
    await pipeline.submit(ticket(3), {});
    await settle();
    const whileBusy = pipeline.getStats();
    expect(whileBusy.inFlight).toBe(1);
    expect(whileBusy.pendingLatest).toBe(1);
    expect(whileBusy.queueDepth).toBe(2);
    expect(whileBusy.captured).toBe(3);
    expect(whileBusy.sent).toBe(1);
    expect(whileBusy.droppedBusy).toBe(1);
    expect(whileBusy.bitmapsCreated).toBe(3);
    expect(whileBusy.bitmapsClosedMain).toBe(1);
    expect(bitmaps[1]!.closed).toBe(1);
    expect(bitmaps[2]!.closed).toBe(0);
    expect(worker.held).toHaveLength(1);
    expect(worker.held[0]?.packet.frameSeq).toBe(1);

    worker.ackNext(); // ack frame 1 → pumps frame 3 (not frame 2)
    await settle();
    expect(worker.held).toHaveLength(1);
    expect(worker.held[0]?.packet.frameSeq).toBe(3);
    expect(pipeline.getStats().acked).toBe(1);
    expect(pipeline.getStats().inFlight).toBe(1);
    expect(pipeline.getStats().pendingLatest).toBe(0);
    expect(pipeline.getStats().queueDepth).toBe(1);
    expect(bitmaps[2]!.closed).toBe(0);

    worker.ackNext(); // ack frame 3
    await settle();
    const done = pipeline.getStats();
    expect(done.acked).toBe(2);
    expect(done.inFlight).toBe(0);
    expect(done.pendingLatest).toBe(0);
    expect(done.queueDepth).toBe(0);
    expect(done.bitmapsCreated).toBe(3);
    expect(done.bitmapsClosedMain).toBe(1);
    expect(done.bitmapsClosedWorker).toBe(2);
    expect(done.bitmapsInDoubt).toBe(0);
    expect(bitmaps[2]!.closed).toBe(1);
    expect(done.sent).toBe(2); // frame 2 stayed pending and was superseded before ever being sent
    expect(done.acked).toBe(2);
  });

  it('waitForIdle resolves after the in-flight and pending frames are acknowledged', async () => {
    const { pipeline, worker } = setup({ autoAck: false });
    await pipeline.init();
    await pipeline.submit(ticket(1), {});
    await pipeline.submit(ticket(2), {});
    await settle();
    let resolved = false;
    const idle = pipeline.waitForIdle(500).then((value) => {
      resolved = true;
      return value;
    });
    await settle(2);
    expect(resolved).toBe(false);
    worker.ackNext();
    await settle();
    expect(resolved).toBe(false); // latest pending is still in flight
    worker.ackNext();
    await expect(idle).resolves.toBe(true);
    expect(pipeline.getStats().queueDepth).toBe(0);
  });
});

describe('P1.1 FramePipeline: failures, cleanup and resource accounting', () => {
  it('releases pending bitmaps and terminates the worker on dispose; transferred in-flight is counted in doubt', async () => {
    const { pipeline, worker, bitmaps } = setup({ autoAck: false });
    await pipeline.init();
    await pipeline.submit(ticket(1), {});
    await pipeline.submit(ticket(2), {});
    await settle();
    pipeline.dispose();

    const stats = pipeline.getStats();
    expect(stats.state).toBe('disposed');
    expect(worker.terminated).toBe(true);
    expect(stats.inFlight).toBe(0);
    expect(stats.pendingLatest).toBe(0);
    expect(stats.queueDepth).toBe(0);
    expect(bitmaps[1]!.closed).toBe(1); // local pending
    expect(bitmaps[0]!.closed).toBe(0); // already transferred; not double-closed by main
    expect(stats.bitmapsCreated).toBe(2);
    expect(stats.bitmapsClosedMain).toBe(1);
    expect(stats.bitmapsClosedWorker).toBe(0);
    expect(stats.bitmapsInDoubt).toBe(1);
    expect(worker.listeners.get('message')?.size ?? 0).toBe(0);
    await expect(pipeline.init()).rejects.toThrow('disposed');
  });

  it('rejects init on worker init failure, terminates and does not leave a worker alive', async () => {
    const { pipeline, worker, errors } = setup({ failInit: true });
    await expect(pipeline.init()).rejects.toThrow(/init/i);
    expect(pipeline.getState()).toBe('error');
    expect(worker.terminated).toBe(true);
    expect(pipeline.getStats().workerErrors).toBe(1);
    expect(errors).toHaveLength(0); // init failure is surfaced by rejection, not onError
  });

  it('turns a worker frame-error response into a clean error state and closes the bitmap', async () => {
    const { pipeline, worker, bitmaps, errors } = setup({ failFrame: true });
    await pipeline.init();
    await pipeline.submit(ticket(1), {});
    await settle();
    const stats = pipeline.getStats();
    expect(stats.state).toBe('error');
    expect(worker.terminated).toBe(true);
    expect(stats.workerErrors).toBe(1);
    expect(stats.inFlight).toBe(0);
    expect(stats.pendingLatest).toBe(0);
    expect(stats.bitmapsCreated).toBe(1);
    expect(stats.bitmapsClosedWorker).toBe(1);
    expect(stats.bitmapsInDoubt).toBe(0);
    expect(bitmaps[0]!.closed).toBe(1);
    expect(errors[0]).toContain('injected frame error');
  });

  it('handles a worker error event: clears queue, counts in-doubt transferred frame, terminates and reports', async () => {
    const { pipeline, worker, bitmaps, errors } = setup({ autoAck: false });
    await pipeline.init();
    await pipeline.submit(ticket(1), {});
    await pipeline.submit(ticket(2), {});
    await settle();
    worker.crashEvent('simulated worker crash');
    await settle();
    const stats = pipeline.getStats();
    expect(stats.state).toBe('error');
    expect(worker.terminated).toBe(true);
    expect(stats.workerErrors).toBe(1);
    expect(stats.workerErrors).toBe(1);
    expect(stats.inFlight).toBe(0);
    expect(stats.pendingLatest).toBe(0);
    expect(stats.queueDepth).toBe(0);
    expect(bitmaps[0]!.closed).toBe(0); // transferred to dead worker
    expect(bitmaps[1]!.closed).toBe(1); // closed locally while pending
    expect(stats.bitmapsCreated).toBe(2);
    expect(stats.bitmapsClosedMain).toBe(1);
    expect(stats.bitmapsClosedWorker).toBe(0);
    expect(stats.bitmapsInDoubt).toBe(1);
    expect(errors[0]).toContain('simulated worker crash');
  });

  it('times out a silent/crashed worker, terminates it and releases pending frames', async () => {
    // FramePipeline clamps the ack timeout to >= 100 ms; use a valid timeout
    // above that floor and wait comfortably longer than it. The previous
    // 35 ms/90 ms combination only passed by scheduler luck on slower hosts
    // and failed deterministically on fast CI runners.
    const { pipeline, worker, bitmaps, errors } = setup({ autoAck: false, timeoutMs: 120 });
    await pipeline.init();
    worker.crashFrames = true;
    await pipeline.submit(ticket(1), {});
    await pipeline.submit(ticket(2), {});
    await settle(2);
    expect(pipeline.getStats().inFlight).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 260));
    const stats = pipeline.getStats();
    expect(stats.state).toBe('error');
    expect(stats.timeouts).toBe(1);
    expect(stats.inFlight).toBe(0);
    expect(stats.pendingLatest).toBe(0);
    expect(stats.queueDepth).toBe(0);
    expect(stats.bitmapsInDoubt).toBe(1);
    expect(bitmaps[1]!.closed).toBe(1);
    expect(worker.terminated).toBe(true);
    expect(errors[0]).toMatch(/超时|timeout/i);
  });

  it('does not leak when capture fails and can still process a later frame', async () => {
    const { pipeline, worker, errors, setFailCapture } = setup({ failCapture: true });
    await pipeline.init();
    await pipeline.submit(ticket(1), {});
    await settle();
    expect(pipeline.getStats().droppedError).toBe(1);
    expect(pipeline.getStats().bitmapsCreated).toBe(0);
    expect(pipeline.getState()).toBe('ready');
    expect(errors[0]).toContain('injected capture failure');

    setFailCapture(false);
    await pipeline.submit(ticket(2), {});
    await settle();
    expect(pipeline.getStats().acked).toBe(1);
    expect(pipeline.getStats().bitmapsCreated).toBe(1);
    expect(pipeline.getStats().bitmapsClosedWorker).toBe(1);
    expect(worker.terminated).toBe(false);
  });

  it('drops frames before capture when the worker is not ready (no unbounded queue)', async () => {
    const worker = new FakeWorker();
    worker.autoReady = false;
    let captures = 0;
    const pipeline = new FramePipeline({
      sessionId: 'session-test',
      createWorker: () => worker,
      capture: async () => {
        captures += 1;
        return new FakeBitmap(captures) as unknown as ImageBitmap;
      },
      debug: { timeoutMs: 1000 },
    });
    const initPromise = pipeline.init();
    await pipeline.submit(ticket(1), {});
    expect(captures).toBe(0);
    expect(pipeline.getStats().droppedNotReady).toBe(1);
    expect(pipeline.getStats().queueDepth).toBe(0);
    worker.emitMessage({ kind: 'ready', backend: 'frame-transport', workerMs: 0 });
    await initPromise;
    expect(pipeline.getState()).toBe('ready');
    pipeline.dispose();
  });
});
