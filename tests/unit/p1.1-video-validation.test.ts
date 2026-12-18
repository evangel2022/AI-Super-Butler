import { describe, expect, it } from 'vitest';
import {
  clampSampleFps,
  DEFAULT_WORKER_TIMEOUT_MS,
  MAX_SAMPLE_FPS,
  MIN_SAMPLE_FPS,
  readVisionDebugConfig,
  sampleIntervalMs,
  DEFAULT_SAMPLE_FPS,
} from '../../src/vision/config';
import {
  formatBytes,
  formatTimeMs,
  isMp4File,
  mapMediaError,
  mapPlayRejection,
  validateVideoFile,
} from '../../src/vision/video/validation';

describe('P1.1 video file validation', () => {
  it('accepts MP4/M4V by extension or MIME type', () => {
    expect(isMp4File({ name: 'clip.mp4', type: 'video/mp4', size: 10 })).toBe(true);
    expect(isMp4File({ name: 'CLIP.MP4', type: '', size: 10 })).toBe(true);
    expect(isMp4File({ name: 'clip.m4v', type: 'video/x-m4v', size: 10 })).toBe(true);
    expect(isMp4File({ name: 'clip', type: 'video/mp4', size: 10 })).toBe(true);
    expect(validateVideoFile({ name: 'video-a.mp4', type: 'video/mp4', size: 1024 })).toEqual({ ok: true });
  });

  it('rejects non-MP4 files, empty files and oversized files with explicit codes', () => {
    const wrong = validateVideoFile({ name: 'notes.txt', type: 'text/plain', size: 10 });
    expect(wrong.ok).toBe(false);
    if (!wrong.ok) {
      expect(wrong.error.code).toBe('unsupported_type');
      expect(wrong.error.message).toContain('MP4');
    }
    const webm = validateVideoFile({ name: 'clip.webm', type: 'video/webm', size: 10 });
    expect(webm.ok).toBe(false);
    if (!webm.ok) expect(webm.error.code).toBe('unsupported_type');

    const empty = validateVideoFile({ name: 'empty.mp4', type: 'video/mp4', size: 0 });
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error.code).toBe('empty_file');

    const huge = validateVideoFile({ name: 'huge.mp4', type: 'video/mp4', size: 500 * 1024 * 1024 + 1 });
    expect(huge.ok).toBe(false);
    if (!huge.ok) expect(huge.error.code).toBe('too_large');
  });

  it('maps browser MediaError codes to actionable Chinese messages', () => {
    expect(mapMediaError({ code: 4, message: '' }).code).toBe('unsupported_codec');
    expect(mapMediaError({ code: 3, message: 'decode' }).code).toBe('decode_error');
    expect(mapMediaError(null).code).toBe('decode_error');
    expect(mapMediaError({ code: 4, message: 'src not supported' }).message).toContain('H.264');
    expect(mapPlayRejection(new Error('NotAllowedError')).code).toBe('play_rejected');
    expect(mapPlayRejection(new Error('NotAllowedError')).detail).toContain('NotAllowedError');
  });

  it('formats durations and byte counts for the UI', () => {
    expect(formatTimeMs(0)).toBe('0:00.0');
    expect(formatTimeMs(4987)).toBe('0:04.9');
    expect(formatTimeMs(65_432)).toBe('1:05.4');
    expect(formatTimeMs(Number.NaN)).toBe('0:00.0');
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(207_971)).toBe('203 KB');
    expect(formatBytes(2 * 1024 * 1024)).toBe('2.0 MB');
  });
});

describe('P1.1 sampling/timing configuration and diagnostic knobs', () => {
  it('defaults to 5 FPS, clamps to 2–10 and computes intervals', () => {
    expect(DEFAULT_SAMPLE_FPS).toBe(5);
    expect(MIN_SAMPLE_FPS).toBe(2);
    expect(MAX_SAMPLE_FPS).toBe(10);
    expect(clampSampleFps(5)).toBe(5);
    expect(clampSampleFps(-4)).toBe(2);
    expect(clampSampleFps(1000)).toBe(10);
    expect(clampSampleFps(Number.POSITIVE_INFINITY)).toBe(5);
    expect(sampleIntervalMs(2)).toBe(500);
    expect(sampleIntervalMs(10)).toBe(100);
    expect(sampleIntervalMs(99)).toBe(100);
  });

  it('leaves all diagnostic knobs inert by default', () => {
    expect(readVisionDebugConfig('')).toEqual({
      forceFallback: false,
      disableRvfc: false,
      workerDelayMs: 0,
      workerFailMode: 'none',
      workerTimeoutMs: DEFAULT_WORKER_TIMEOUT_MS,
    });
  });

  it('parses explicit diagnostic knobs with safe bounds', () => {
    const cfg = readVisionDebugConfig(
      '?p1Fallback=1&p1WorkerDelayMs=400&p1WorkerFail=crash&p1WorkerTimeoutMs=500',
    );
    expect(cfg).toEqual({
      forceFallback: true,
      disableRvfc: false,
      workerDelayMs: 400,
      workerFailMode: 'crash',
      workerTimeoutMs: 500,
    });
    expect(readVisionDebugConfig('?p1WorkerDelayMs=-50&p1WorkerFail=nope&p1WorkerTimeoutMs=1')).toEqual({
      forceFallback: false,
      disableRvfc: false,
      workerDelayMs: 0,
      workerFailMode: 'none',
      workerTimeoutMs: 200,
    });
    expect(readVisionDebugConfig('?p1WorkerDelayMs=99999').workerDelayMs).toBe(5000);
  });
});
