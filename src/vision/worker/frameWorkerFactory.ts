import type { WorkerLike } from './framePipeline';

/**
 * Creates the dedicated module worker. Kept separate from FramePipeline so the
 * pipeline remains testable in Node without browser Worker/import.meta support.
 */
export function createBrowserFrameWorker(): WorkerLike {
  const worker = new Worker(new URL('./videoFrame.worker.ts', import.meta.url), {
    type: 'module',
    name: 'p1.1-video-frame-worker',
  });
  return worker as unknown as WorkerLike;
}
