import type { WorkerLike } from './framePipeline';

/**
 * Real local-model perception worker. Deliberately a CLASSIC worker (no
 * `type: 'module'`): MediaPipe Tasks Vision's WASM loader uses importScripts(),
 * which module workers reject. Vite bundles this entry as an IIFE with the
 * MediaPipe runtime included; the WASM file and models are served locally from
 * `/wasm/p1` and `/models/p1`.
 */
export function createPerceptionWorker(): WorkerLike {
  const worker = new Worker(new URL('./perception.worker.ts', import.meta.url), {
    name: 'p1-perception-worker',
  });
  return worker as unknown as WorkerLike;
}
