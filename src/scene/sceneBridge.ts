import * as THREE from 'three';
import type { Camera } from 'three';
import type { DeviceId } from '../domain/types';
import { DEVICE_ANCHORS } from './anchors';

let activeCamera: Camera | null = null;
let rendererInfo: {
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  size: [number, number];
  dpr: number;
} | null = null;

export function registerRendererInfo(info: NonNullable<typeof rendererInfo> | null): void {
  rendererInfo = info;
}

export function getRendererInfo(): typeof rendererInfo {
  return rendererInfo;
}

export function registerCamera(camera: Camera | null): void {
  activeCamera = camera;
}

export function projectDevicePoint(id: DeviceId): { x: number; y: number } | null {
  if (!activeCamera) return null;
  const canvas = document.querySelector('canvas');
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  activeCamera.updateMatrixWorld();
  const v = new THREE.Vector3(...DEVICE_ANCHORS[id].focus).project(activeCamera);
  return {
    x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
    y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
  };
}

export function getCameraDebug(): {
  position: [number, number, number];
  target: [number, number, number];
} | null {
  if (!activeCamera) return null;
  return {
    position: [activeCamera.position.x, activeCamera.position.y, activeCamera.position.z],
    target: [0, 0, 0],
  };
}

export function getCameraPosition(): [number, number, number] | null {
  if (!activeCamera) return null;
  return [activeCamera.position.x, activeCamera.position.y, activeCamera.position.z];
}

export function projectWorldPoint(point: [number, number, number]): { x: number; y: number } | null {
  if (!activeCamera) return null;
  const canvas = document.querySelector('canvas');
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  activeCamera.updateMatrixWorld();
  const v = new THREE.Vector3(...point).project(activeCamera);
  return {
    x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
    y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
  };
}
