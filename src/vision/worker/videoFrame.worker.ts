import type {
  WorkerErrorResponse,
  WorkerRequest,
  WorkerResponse,
  WorkerAckResponse,
} from '../types';

/**
 * P1.1 frame worker: owns transferred ImageBitmaps, validates/acknowledges the
 * frame packet and closes the bitmap. It intentionally performs NO detection,
 * pose or model inference in P1.1.
 *
 * The debug delay/failure modes are inert unless explicitly passed by the
 * controller from diagnostic query parameters; they exist to exercise
 * backpressure and failure cleanup deterministically in tests.
 */
interface WorkerScope {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse, transfer?: Transferable[]) => void;
  close: () => void;
}

const scope = self as unknown as WorkerScope;
let debugDelayMs = 0;
let failMode: 'none' | 'init-error' | 'frame-error' | 'crash' = 'none';
let crashArmed = false;

function post(message: WorkerResponse): void {
  scope.postMessage(message);
}

function postError(
  code: WorkerErrorResponse['code'],
  message: string,
  extra: Partial<WorkerErrorResponse> = {},
): void {
  post({ kind: 'error', code, message, ...extra });
}

function safeClose(bitmap: ImageBitmap | undefined): boolean {
  try {
    bitmap?.close();
    return Boolean(bitmap);
  } catch {
    return false;
  }
}

scope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  if (!message || typeof message !== 'object') return;

  if (message.kind === 'init') {
    debugDelayMs = Math.max(0, Math.min(5000, Number(message.debugDelayMs) || 0));
    failMode = message.failMode ?? 'none';
    crashArmed = failMode === 'crash';
    if (failMode === 'init-error') {
      postError('init_failed', '注入的帧 Worker 初始化失败（诊断模式）。');
      return;
    }
    post({ kind: 'ready', backend: 'frame-transport', workerMs: 0 });
    return;
  }

  if (message.kind === 'dispose') {
    post({ kind: 'disposed' });
    return;
  }

  if (message.kind !== 'frame') return;

  void (async () => {
    const startedAt = performance.now();
    const { requestId, packet } = message;
    try {
      if (failMode === 'crash' && crashArmed) {
        crashArmed = false;
        safeClose(packet?.bitmap);
        // Simulates an unexpected worker exit without a response; the
        // controller detects it via the acknowledgement timeout.
        scope.close();
        return;
      }

      if (debugDelayMs > 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, debugDelayMs));
      }

      const bitmap = packet?.bitmap;
      const valid =
        bitmap &&
        typeof bitmap.close === 'function' &&
        typeof packet?.ptsMs === 'number' &&
        Number.isFinite(packet.ptsMs) &&
        packet.ptsMs >= 0 &&
        Number.isFinite(packet.epoch) &&
        Number.isFinite(packet.frameSeq) &&
        Number.isFinite(packet.width) &&
        Number.isFinite(packet.height);

      if (!valid) {
        const closed = safeClose(bitmap);
        postError('invalid_packet', '帧数据包无效或 ImageBitmap 缺失。', {
          requestId,
          epoch: packet?.epoch,
          frameSeq: packet?.frameSeq,
          bitmapClosed: closed,
        });
        return;
      }

      if (failMode === 'frame-error') {
        const closed = safeClose(bitmap);
        postError('frame_failed', '注入的帧 Worker 处理失败（诊断模式）。', {
          requestId,
          epoch: packet.epoch,
          frameSeq: packet.frameSeq,
          bitmapClosed: closed,
        });
        return;
      }

      const workerMs = performance.now() - startedAt;
      bitmap.close();
      const ack: WorkerAckResponse = {
        kind: 'ack',
        requestId,
        epoch: packet.epoch,
        frameSeq: packet.frameSeq,
        ptsMs: packet.ptsMs,
        width: packet.width,
        height: packet.height,
        timestampSource: packet.timestampSource,
        workerMs,
        bitmapClosed: true,
      };
      post(ack);
    } catch (error) {
      const closed = safeClose(packet?.bitmap);
      postError('frame_failed', error instanceof Error ? error.message : String(error), {
        requestId,
        epoch: packet?.epoch,
        frameSeq: packet?.frameSeq,
        bitmapClosed: closed,
      });
    }
  })();
};
