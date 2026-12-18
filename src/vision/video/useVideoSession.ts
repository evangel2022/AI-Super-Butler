import { useEffect, useRef, useState, type RefObject } from 'react';
import type { VisionSnapshot } from '../types';
import { registerVisionDebugProvider } from '../visionDebug';
import { VideoSessionController } from './sessionController';

export interface VideoSessionBinding {
  controller: VideoSessionController;
  snapshot: VisionSnapshot;
  videoRef: RefObject<HTMLVideoElement | null>;
}

/**
 * React binding for the local-video session. The video element is owned by
 * VisionDock; the controller is attached via ref and fully disposed on unmount
 * (including StrictMode's effect cleanup/re-run).
 */
export function useVideoSession(): VideoSessionBinding {
  const controllerRef = useRef<VideoSessionController | null>(null);
  if (!controllerRef.current) controllerRef.current = new VideoSessionController();
  const controller = controllerRef.current;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [snapshot, setSnapshot] = useState<VisionSnapshot>(() => controller.getSnapshot());

  useEffect(() => {
    controller.reactivate();
    controller.attachVideo(videoRef.current);
    const unsubscribe = controller.subscribe(setSnapshot);
    const unregister = registerVisionDebugProvider(() => controller.getSnapshot());
    setSnapshot(controller.getSnapshot());
    return () => {
      unregister();
      unsubscribe();
      controller.dispose();
    };
  }, [controller]);

  return { controller, snapshot, videoRef };
}
