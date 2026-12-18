import type { DeviceId } from '../domain/types';

export type PopoverSide = 'left' | 'right' | 'below';

export interface PickShape {
  kind: 'box' | 'sphere';
  position: [number, number, number];
  size?: [number, number, number];
  radius?: number;
}

export interface DeviceAnchor {
  /** Point used for the selection ring, hover cue and automated click tests. */
  focus: [number, number, number];
  /** Point where the DOM popover is anchored. */
  popover: [number, number, number];
  side: PopoverSide;
  pick: PickShape;
}

/**
 * World-space anchors for room devices. Values follow docs/ASSET_SPEC.md and
 * are reconciled with the exported GLB during integration.
 */
export const DEVICE_ANCHORS: Record<DeviceId, DeviceAnchor> = {
  light_main: {
    focus: [-0.65, 2.42, -0.85],
    popover: [-0.65, 2.42, -0.85],
    side: 'right',
    pick: { kind: 'sphere', position: [-0.65, 2.4, -0.85], radius: 0.62 },
  },
  light_floor: {
    focus: [-2.78, 1.52, 0.42],
    popover: [-2.78, 1.52, 0.42],
    side: 'right',
    pick: { kind: 'sphere', position: [-2.78, 1.58, 0.42], radius: 0.43 },
  },
  ac_main: {
    focus: [0.95, 2.64, -3.24],
    popover: [0.95, 2.64, -3.24],
    side: 'left',
    pick: { kind: 'box', position: [0.95, 2.64, -3.22], size: [1.32, 0.6, 0.42] },
  },
  tv_main: {
    focus: [-0.55, 1.66, -3.19],
    popover: [-0.55, 1.2, -3.15],
    side: 'right',
    pick: { kind: 'box', position: [-0.55, 1.66, -3.17], size: [1.98, 1.22, 0.42] },
  },
  curtain_left: {
    focus: [-3.52, 1.55, -2.2],
    popover: [-3.52, 1.55, -2.2],
    side: 'right',
    pick: { kind: 'box', position: [-3.58, 1.55, -2.2], size: [0.62, 2.9, 1.95] },
  },
  curtain_right: {
    focus: [-3.52, 1.55, 0.65],
    popover: [-3.52, 1.55, 0.65],
    side: 'right',
    pick: { kind: 'box', position: [-3.58, 1.55, -0.14], size: [0.62, 2.9, 1.95] },
  },
};

export const ROOM_CAMERA = {
  position: [3.1, 2.0, 3.35] as [number, number, number],
  target: [0.05, 1.05, -0.9] as [number, number, number],
  fov: 45,
};
