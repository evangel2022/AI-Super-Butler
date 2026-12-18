import { butlerStore } from './domain/store';
import type { ButlerRecord, ButlerState, ControlEvent, DeviceId, InputMode } from './domain/types';
import { DEVICE_IDS } from './domain/types';
import { getCameraPosition, getRendererInfo, projectDevicePoint } from './scene/sceneBridge';
import { roomRefs } from './scene/assetRefs';
import { personRuntimeDebug, type PersonRuntimeDebug } from './scene/personDebug';
import { visualDebug, type VisualState } from './scene/visualDebug';
import { useUiStore } from './store/ui';
import { getVisionDebugSnapshot } from './vision/visionDebug';
import type { VisionSnapshot } from './vision/types';
import { collectProductDiagnostics, type DiagnosticReport } from './product/diagnostics';

export interface AsbSnapshot {
  devices: ButlerState['devices'];
  ambient: ButlerState['ambient'];
  inputMode: InputMode;
  autoEnabled: boolean;
  activeScene: ButlerState['activeScene'];
  manualOverrides: ButlerState['manualOverrides'];
  person: ButlerState['person'];
  decision: ButlerRecord;
  timelineLength: number;
}

export interface AsbDebugBridge {
  snapshot: () => AsbSnapshot;
  dispatch: (event: ControlEvent) => ButlerRecord;
  advance: (seconds: number) => AsbSnapshot;
  getDevicePoint: (id: DeviceId) => { x: number; y: number } | null;
  getCameraPosition: () => [number, number, number] | null;
  selectDevice: (id: DeviceId | null) => void;
  getSceneStatus: () => string;
  getPersonStatus: () => string;
  getAssetInfo: () => Record<string, unknown>;
  getPersonRuntime: () => PersonRuntimeDebug;
  getRendererInfo: () => ReturnType<typeof getRendererInfo>;
  getVisualState: () => VisualState;
  getVisionState: () => VisionSnapshot | null;
  getDiagnostics: () => Promise<DiagnosticReport>;
  measureFps: (durationMs?: number) => Promise<{
    fps: number;
    frames: number;
    durationMs: number;
    p50FrameMs: number;
    p95FrameMs: number;
    maxFrameMs: number;
    dpr: number;
    resolution: string;
  }>;
}

declare global {
  interface Window {
    __ASB__?: AsbDebugBridge;
  }
}

function snapshot(): AsbSnapshot {
  const s = butlerStore.getState();
  return {
    devices: s.devices,
    ambient: s.ambient,
    inputMode: useUiStore.getState().inputMode,
    autoEnabled: s.autoEnabled,
    activeScene: s.activeScene,
    manualOverrides: s.manualOverrides,
    person: s.person,
    decision: s.timeline[0],
    timelineLength: s.timeline.length,
  };
}

export function installDebugBridge(): () => void {
  const bridge: AsbDebugBridge = {
    snapshot,
    dispatch: (event) => {
      const inputMode =
        event.inputMode ?? (event.source === 'vision' ? 'video' : useUiStore.getState().inputMode);
      return butlerStore.getState().dispatch({ ...event, inputMode });
    },
    advance: (seconds) => {
      let remaining = Math.max(0, seconds);
      while (remaining > 1e-6) {
        const step = Math.min(0.05, remaining);
        butlerStore.getState().tick(step);
        remaining -= step;
      }
      return snapshot();
    },
    getDevicePoint: (id) => {
      if (!DEVICE_IDS.includes(id)) return null;
      return projectDevicePoint(id);
    },
    getCameraPosition: () => getCameraPosition(),
    selectDevice: (id) => {
      if (id === null) useUiStore.getState().closeDevice();
      else useUiStore.getState().selectDevice(id);
    },
    getSceneStatus: () => useUiStore.getState().sceneStatus,
    getPersonStatus: () => useUiStore.getState().personStatus,
    getAssetInfo: () => ({
      meshCount: roomRefs.meshCount,
      glowMeshCount: roomRefs.glowMeshCount,
      mainGlowMaterials: roomRefs.mainGlow.length,
      floorGlowMaterials: roomRefs.floorGlow.length,
      nodes: {
        main: roomRefs.hasMainLightNode,
        floor: roomRefs.hasFloorLampNode,
        ac: roomRefs.hasAcNode,
        curtainLeft: roomRefs.hasCurtainLeft,
        curtainRight: roomRefs.hasCurtainRight,
        tv: roomRefs.hasTvNode,
      },
    }),
    getPersonRuntime: () => ({ ...personRuntimeDebug, position: [...personRuntimeDebug.position] }),
    getRendererInfo: () => getRendererInfo(),
    getVisualState: () => ({ ...visualDebug }),
    getVisionState: () => getVisionDebugSnapshot(),
    getDiagnostics: () => collectProductDiagnostics(),
    measureFps: (durationMs = 4000) =>
      new Promise((resolve) => {
        const frameTimes: number[] = [];
        let last = performance.now();
        const start = last;
        const tick = (now: number) => {
          frameTimes.push(now - last);
          last = now;
          if (now - start < durationMs) {
            requestAnimationFrame(tick);
          } else {
            const sorted = [...frameTimes].sort((a, b) => a - b);
            const sum = frameTimes.reduce((acc, v) => acc + v, 0);
            const canvas = document.querySelector('canvas');
            const rect = canvas?.getBoundingClientRect();
            resolve({
              fps: frameTimes.length > 0 ? (frameTimes.length / sum) * 1000 : 0,
              frames: frameTimes.length,
              durationMs: sum,
              p50FrameMs: sorted[Math.floor(sorted.length * 0.5)] ?? 0,
              p95FrameMs: sorted[Math.floor(sorted.length * 0.95)] ?? 0,
              maxFrameMs: sorted[sorted.length - 1] ?? 0,
              dpr: window.devicePixelRatio,
              resolution: rect ? `${Math.round(rect.width)}×${Math.round(rect.height)}` : 'unknown',
            });
          }
        };
        requestAnimationFrame(tick);
      }),
  };
  window.__ASB__ = bridge;
  return () => {
    if (window.__ASB__ === bridge) delete window.__ASB__;
  };
}
