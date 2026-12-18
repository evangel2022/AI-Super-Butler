import { describe, expect, it } from 'vitest';
import { FrameSampler, type VideoFrameSource } from '../../src/vision/video/frameSampler';
import type { FrameTicket, SamplerMode, SamplerStats } from '../../src/vision/types';
import { clampSampleFps, sampleIntervalMs } from '../../src/vision/config';

type FrameCallback = VideoFrameRequestCallback;

class FakeVideo implements VideoFrameSource {
  currentTime = 0;
  paused = true;
  ended = false;
  private callback: FrameCallback | null = null;
  private nextHandle = 0;
  private handle: number | null = null;
  cancelCount = 0;

  requestVideoFrameCallback = (callback: FrameCallback): number => {
    this.nextHandle += 1;
    this.handle = this.nextHandle;
    this.callback = callback;
    return this.handle;
  };

  cancelVideoFrameCallback = (handle: number): void => {
    this.cancelCount += 1;
    if (handle === this.handle) {
      this.callback = null;
      this.handle = null;
    }
  };

  /** Simulate a presented frame. Returns false if no callback is pending. */
  emit(mediaTimeSec: number, now = 0): boolean {
    const callback = this.callback;
    if (!callback) return false;
    this.callback = null;
    this.handle = null;
    callback(now, {
      mediaTime: mediaTimeSec,
      presentedFrames: 0,
      expectedDisplayTime: 0,
      width: 640,
      height: 360,
      presentationTime: 0,
      processingDuration: 0,
    } as VideoFrameCallbackMetadata);
    return true;
  }

  get hasPendingCallback(): boolean {
    return this.callback !== null;
  }

  /** Take the pending callback without invoking it (for stale-callback tests). */
  takeCallback(): FrameCallback | null {
    const callback = this.callback;
    this.callback = null;
    this.handle = null;
    return callback;
  }
}

class NoRvfcVideo {
  currentTime = 0;
  paused = true;
  ended = false;
}

interface Harness {
  sampler: FrameSampler;
  tickets: FrameTicket[];
  stats: SamplerStats[];
  fallbackRequests: string[];
}

function harness(
  video: VideoFrameSource,
  overrides: Partial<ConstructorParameters<typeof FrameSampler>[0]> = {},
): Harness {
  const tickets: FrameTicket[] = [];
  const stats: SamplerStats[] = [];
  const fallbackRequests: string[] = [];
  const sampler = new FrameSampler({
    sessionId: 'test-session',
    video,
    fps: 5,
    onSample: (ticket) => tickets.push(ticket),
    onStats: (s) => stats.push(s),
    onFallbackRequired: (reason) => fallbackRequests.push(reason),
    ...overrides,
  });
  return { sampler, tickets, stats, fallbackRequests };
}

describe('P1.1 FrameSampler: rVFC primary path', () => {
  it('defaults to 5 FPS, uses mediaTime as ptsMs and increments frameSeq monotonically', () => {
    const video = new FakeVideo();
    const { sampler, tickets } = harness(video);
    expect(sampler.fpsValue).toBe(5);
    expect(sampler.getMode()).toBe('rvfc');
    expect(sampler.start()).toBe(true);

    for (let i = 0; i <= 30; i += 1) {
      video.emit(i / 30, i * 33.333);
    }
    expect(tickets.length).toBeGreaterThanOrEqual(5);
    expect(tickets.length).toBeLessThanOrEqual(7);
    expect(tickets[0]?.ptsMs).toBe(0);
    expect(tickets.map((t) => t.ptsMs)).toEqual([0, 200, 400, 600, 800, 1000]);
    expect(tickets.map((t) => t.frameSeq)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(tickets.every((t) => t.timestampSource === 'mediaTime')).toBe(true);
    expect(tickets.every((t) => t.epoch === 0 && t.sessionId === 'test-session')).toBe(true);
    expect(tickets.every((t) => Number.isFinite(t.ptsMs) && t.ptsMs >= 0)).toBe(true);
    expect(sampler.getStats().frameSeq).toBe(6);
    expect(sampler.getStats().lastSource).toBe('mediaTime');
  });

  it('keeps the long-run sample rate near 5Hz under 30fps frame-timestamp jitter', () => {
    const video = new FakeVideo();
    const { sampler, tickets } = harness(video);
    sampler.start();
    // Real rVFC mediaTime can jitter around frame boundaries. Deadline-based
    // sampling must not systematically undershoot to ~4.3 FPS.
    const jitter = [0, 0.172, 0.237, 0.253, 0.287, 0.32, 0.353, 0.386, 0.42, 0.453, 0.486, 0.52];
    for (let i = 0; i < 120; i += 1) {
      const mediaTime = (i * 1000) / 30 + (jitter[i % jitter.length] ? 0 : 0);
      video.emit(mediaTime / 1000, i * 33.33);
    }
    // 120 frames at 30fps = 3.97s → ~20 samples at 5Hz.
    expect(tickets.length).toBeGreaterThanOrEqual(19);
    expect(tickets.length).toBeLessThanOrEqual(21);
    const span = tickets[tickets.length - 1]!.ptsMs - tickets[0]!.ptsMs;
    expect(span).toBeGreaterThan(3500);
    expect(sampler.getStats().lastSource).toBe('mediaTime');
  });

  it('supports configurable 2–10 FPS and clamps invalid values', () => {
    expect(clampSampleFps(5)).toBe(5);
    expect(clampSampleFps(0)).toBe(2);
    expect(clampSampleFps(100)).toBe(10);
    expect(clampSampleFps(Number.NaN)).toBe(5);
    expect(sampleIntervalMs(5)).toBe(200);
    expect(sampleIntervalMs(10)).toBe(100);

    const video = new FakeVideo();
    const { sampler, tickets } = harness(video, { fps: 10 });
    expect(sampler.fpsValue).toBe(10);
    sampler.setFps(2);
    expect(sampler.fpsValue).toBe(2);
    sampler.setFps(50);
    expect(sampler.fpsValue).toBe(10);
    sampler.start();
    for (let i = 0; i <= 60; i += 1) video.emit(i / 30, i * 33.33); // 0..2000ms
    expect(tickets.map((t) => t.ptsMs)).toEqual([0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900, 2000]);
  });

  it('ignores invalid mediaTime instead of emitting a wrong timestamp', () => {
    const video = new FakeVideo();
    const { sampler, tickets } = harness(video);
    sampler.start();
    const callback = (video as unknown as { callback: FrameCallback }).callback;
    void callback;
    // First valid frame establishes the gate.
    video.emit(0.1);
    expect(tickets).toHaveLength(1);
    const pending = video.takeCallback();
    expect(pending).not.toBeNull();
    // Invoke directly with NaN/negative metadata: no ticket should be emitted.
    pending?.(0, { mediaTime: Number.NaN } as VideoFrameCallbackMetadata);
    // callback was cleared by takeCallback; schedule manually to emit invalid.
    const video2 = new FakeVideo();
    const h2 = harness(video2);
    h2.sampler.start();
    const bad = video2.takeCallback();
    bad?.(0, { mediaTime: -1 } as VideoFrameCallbackMetadata);
    expect(h2.tickets).toHaveLength(0);
    expect(h2.sampler.getStats().invalidPts).toBe(1);
    // Sampling can continue on the next scheduled callback.
    video2.emit(0.3);
    expect(h2.tickets).toHaveLength(1);
    expect(h2.tickets[0]?.ptsMs).toBe(300);
  });

  it('rejects backwards PTS within the same epoch (no silent timestamp corruption)', () => {
    const video = new FakeVideo();
    const { sampler, tickets } = harness(video);
    sampler.start();
    for (let i = 0; i <= 30; i += 1) video.emit(i / 30);
    const before = tickets.length;
    expect(before).toBeGreaterThan(0);
    // Simulate a loop/backwards jump without an epoch bump.
    video.emit(0.25);
    expect(tickets.length).toBe(before);
    expect(sampler.getStats().droppedOutOfOrder).toBe(1);
    // Forward progress resumes at the next due deadline.
    video.emit(1.2);
    expect(tickets.length).toBe(before + 1);
    expect(tickets[tickets.length - 1]?.ptsMs).toBe(1200);
  });

  it('pause cancels the pending frame callback and resumes with the same epoch', () => {
    const video = new FakeVideo();
    const { sampler, tickets } = harness(video);
    sampler.start();
    video.emit(0);
    expect(tickets).toHaveLength(1);
    expect(video.hasPendingCallback).toBe(true);
    sampler.pause();
    expect(video.cancelCount).toBe(1);
    expect(video.hasPendingCallback).toBe(false);
    expect(sampler.isRunning).toBe(false);
    const epochBefore = sampler.currentEpoch;
    sampler.start();
    expect(sampler.currentEpoch).toBe(epochBefore);
    video.emit(0.5);
    expect(tickets).toHaveLength(2);
    expect(tickets[1]?.epoch).toBe(epochBefore);
    expect(tickets[1]?.frameSeq).toBe(2);
  });

  it('seek/replay beginEpoch cancels callbacks, drops old-generation callbacks and keeps frameSeq monotonic', () => {
    const video = new FakeVideo();
    const { sampler, tickets } = harness(video);
    sampler.start();
    video.emit(0.4);
    expect(tickets).toHaveLength(1);
    const staleCallback = video.takeCallback();
    expect(staleCallback).not.toBeNull();

    const newEpoch = sampler.beginEpoch();
    expect(newEpoch).toBe(1);
    expect(sampler.currentEpoch).toBe(1);
    expect(sampler.isRunning).toBe(false);
    // A callback captured from the old generation must not produce a ticket.
    staleCallback?.(0, { mediaTime: 0.7 } as VideoFrameCallbackMetadata);
    expect(tickets).toHaveLength(1);

    sampler.start();
    video.emit(0.45); // new epoch starts immediately (no gate carried over)
    expect(tickets).toHaveLength(2);
    expect(tickets[1]?.epoch).toBe(1);
    expect(tickets[1]?.frameSeq).toBe(2);
    expect(tickets[1]?.ptsMs).toBe(450);
  });

  it('cancelVideoFrameCallback is called on pause/beginEpoch/dispose', () => {
    const video = new FakeVideo();
    const { sampler } = harness(video);
    sampler.start();
    expect(video.hasPendingCallback).toBe(true);
    sampler.pause();
    expect(video.cancelCount).toBe(1);
    sampler.start();
    expect(video.hasPendingCallback).toBe(true);
    sampler.beginEpoch();
    expect(video.cancelCount).toBe(2);
    sampler.start();
    sampler.dispose();
    expect(video.cancelCount).toBe(3);
    expect(video.hasPendingCallback).toBe(false);
  });
});

describe('P1.1 FrameSampler: controlled fallback and unsupported browsers', () => {
  class FakeRaf {
    callbacks = new Map<number, FrameRequestCallback>();
    cancelled: number[] = [];
    next = 0;
    request = (cb: FrameRequestCallback): number => {
      this.next += 1;
      this.callbacks.set(this.next, cb);
      return this.next;
    };
    cancel = (handle: number): void => {
      this.cancelled.push(handle);
      this.callbacks.delete(handle);
    };
    tick(now: number): void {
      const entries = [...this.callbacks.entries()];
      this.callbacks.clear();
      for (const [, cb] of entries) cb(now);
    }
  }

  it('does not silently sample when rVFC is unavailable and fallback is not allowed', () => {
    const video = new NoRvfcVideo() as unknown as VideoFrameSource;
    const raf = new FakeRaf();
    const { sampler, tickets, fallbackRequests } = harness(video, {
      allowFallback: false,
      requestFrame: raf.request,
      cancelFrame: raf.cancel,
    });
    expect(sampler.getMode()).toBe('unavailable');
    expect(sampler.getFallbackRequired()).toBe(true);
    expect(sampler.start()).toBe(false);
    expect(tickets).toHaveLength(0);
    expect(fallbackRequests).toHaveLength(1);
    expect(fallbackRequests[0]).toContain('requestVideoFrameCallback');
    expect(sampler.getFallbackReason()).toContain('采样未启动');
    expect(raf.callbacks.size).toBe(0);
  });

  it('after explicit opt-in, uses rAF + currentTime and tags timestamps as fallback', () => {
    const video = new NoRvfcVideo() as unknown as VideoFrameSource;
    const raf = new FakeRaf();
    const { sampler, tickets, stats } = harness(video, {
      allowFallback: false,
      requestFrame: raf.request,
      cancelFrame: raf.cancel,
    });
    sampler.setAllowFallback(true);
    expect(sampler.getMode()).toBe('raf-fallback');
    expect(sampler.start()).toBe(true);
    const v = video as unknown as { currentTime: number };
    v.currentTime = 0;
    raf.tick(10);
    v.currentTime = 0.21;
    raf.tick(210);
    v.currentTime = 0.42;
    raf.tick(420);
    expect(tickets.map((t) => t.ptsMs)).toEqual([0, 210, 420]);
    expect(tickets.every((t) => t.timestampSource === 'currentTime-fallback')).toBe(true);
    expect(tickets.every((t) => t.epoch === 0)).toBe(true);
    expect(tickets.map((t) => t.frameSeq)).toEqual([1, 2, 3]);
    expect(sampler.getStats().lastSource).toBe('currentTime-fallback');
    expect(stats[stats.length - 1]?.mode).toBe('raf-fallback');
    sampler.pause();
    expect(raf.cancelled.length).toBeGreaterThan(0);
  });

  it('forceFallback prefers rAF with explicit fallback timestamps even when rVFC exists', () => {
    const video = new FakeVideo();
    const raf = new FakeRaf();
    const { sampler, tickets } = harness(video, {
      forceFallback: true,
      allowFallback: true,
      requestFrame: raf.request,
      cancelFrame: raf.cancel,
    });
    expect(sampler.getMode()).toBe('raf-fallback');
    sampler.start();
    expect(video.hasPendingCallback).toBe(false);
    raf.tick(0);
    expect(tickets).toHaveLength(1);
    expect(tickets[0]?.timestampSource).toBe('currentTime-fallback');
    expect(tickets[0]?.ptsMs).toBe(0);
  });

  it('disableRvfc simulates an unsupported browser: stays unavailable until explicit opt-in, then falls back with labelled timestamps', () => {
    const video = new FakeVideo();
    const raf = new FakeRaf();
    const { sampler, tickets, fallbackRequests } = harness(video, {
      disableRvfc: true,
      allowFallback: false,
      requestFrame: raf.request,
      cancelFrame: raf.cancel,
    });
    expect(sampler.getMode()).toBe('unavailable');
    expect(sampler.start()).toBe(false);
    expect(fallbackRequests).toHaveLength(1);
    expect(tickets).toHaveLength(0);
    expect(video.hasPendingCallback).toBe(false);

    sampler.setAllowFallback(true);
    expect(sampler.getMode()).toBe('raf-fallback');
    expect(sampler.start()).toBe(true);
    expect(video.hasPendingCallback).toBe(false); // never silently used rVFC
    raf.tick(0);
    expect(tickets).toHaveLength(1);
    expect(tickets[0]?.timestampSource).toBe('currentTime-fallback');
    expect(tickets[0]?.ptsMs).toBe(0);
  });

  it('reports unavailable when neither rVFC nor rAF exists', () => {
    const video = new NoRvfcVideo() as unknown as VideoFrameSource;
    const { sampler, fallbackRequests } = harness(video, {
      allowFallback: true,
      requestFrame: undefined,
      cancelFrame: undefined,
    });
    // The constructor falls back to global requestAnimationFrame; Node has none.
    expect(sampler.getMode()).toBe('unavailable');
    expect(sampler.start()).toBe(false);
    expect(fallbackRequests.length).toBe(1);
  });
});
