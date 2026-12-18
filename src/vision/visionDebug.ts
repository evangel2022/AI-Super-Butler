import type { VisionSnapshot } from './types';

type Provider = () => VisionSnapshot | null;

let provider: Provider | null = null;

/** Registered by the mounted VisionDock; used only by the read-only debug bridge. */
export function registerVisionDebugProvider(next: Provider): () => void {
  provider = next;
  return () => {
    if (provider === next) provider = null;
  };
}

export function getVisionDebugSnapshot(): VisionSnapshot | null {
  if (!provider) return null;
  try {
    return provider();
  } catch {
    return null;
  }
}
