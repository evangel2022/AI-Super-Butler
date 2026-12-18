import type * as THREE from 'three';

export interface RoomAssetRefs {
  root: THREE.Group | THREE.Object3D | null;
  mainGlow: THREE.MeshStandardMaterial[];
  floorGlow: THREE.MeshStandardMaterial[];
  tvMesh: THREE.Mesh | null;
  tvMaterial: THREE.ShaderMaterial | null;
  curtainLeft: THREE.Object3D | null;
  curtainRight: THREE.Object3D | null;
  meshCount: number;
  glowMeshCount: number;
  hasMainLightNode: boolean;
  hasFloorLampNode: boolean;
  hasAcNode: boolean;
  hasCurtainLeft: boolean;
  hasCurtainRight: boolean;
  hasTvNode: boolean;
}

export const roomRefs: RoomAssetRefs = {
  root: null,
  mainGlow: [],
  floorGlow: [],
  tvMesh: null,
  tvMaterial: null,
  curtainLeft: null,
  curtainRight: null,
  meshCount: 0,
  glowMeshCount: 0,
  hasMainLightNode: false,
  hasFloorLampNode: false,
  hasAcNode: false,
  hasCurtainLeft: false,
  hasCurtainRight: false,
  hasTvNode: false,
};
