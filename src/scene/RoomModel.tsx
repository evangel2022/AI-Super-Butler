import { useEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { useUiStore } from '../store/ui';
import { roomRefs } from './assetRefs';
import { createTvMaterial } from './tvShader';

export const ROOM_URL = import.meta.env.VITE_ROOM_URL || '/assets/room/living-room.glb';

function materialName(material: THREE.Material): string {
  return material.name || '';
}

/**
 * Loads the authored Blender living-room GLB, wires shadows/PBR settings and
 * publishes key material references for the runtime lighting & TV shader.
 */
export function RoomModel() {
  const loaded = useGLTF(ROOM_URL);
  const gltf = (Array.isArray(loaded) ? loaded[0] : loaded) as unknown as {
    scene: THREE.Group;
    animations: THREE.AnimationClip[];
  };
  const tvMaterial = useMemo(() => createTvMaterial(), []);

  const room = useMemo(() => {
    const clone = gltf.scene.clone(true);
    clone.name = 'Room_Root';
    return clone;
  }, [gltf.scene]);

  useEffect(() => {
    const mainGlow: THREE.MeshStandardMaterial[] = [];
    const floorGlow: THREE.MeshStandardMaterial[] = [];
    const seenMain = new Set<string>();
    const seenFloor = new Set<string>();
    let tvMesh: THREE.Mesh | null = null;
    let meshCount = 0;
    let glowMeshCount = 0;

    room.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      meshCount += 1;

      const original = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const mats = original.filter(Boolean) as THREE.Material[];
      let hasGlow = false;

      for (const mat of mats) {
        const name = materialName(mat);
        const standard = mat as THREE.MeshStandardMaterial;

        if (name.startsWith('M_MainLightGlow')) {
          hasGlow = true;
          if (standard.emissive) {
            standard.emissive.set('#ffd0a0');
            standard.emissiveIntensity = 0.08;
          } else {
            standard.emissive = new THREE.Color('#ffd0a0');
            standard.emissiveIntensity = 0.08;
          }
          standard.toneMapped = true;
          if (!seenMain.has(mat.uuid)) {
            seenMain.add(mat.uuid);
            mainGlow.push(standard);
          }
        } else if (name.startsWith('M_FloorLampGlow')) {
          hasGlow = true;
          if (standard.emissive) {
            standard.emissive.set('#ffc88a');
            standard.emissiveIntensity = 0.05;
          } else {
            standard.emissive = new THREE.Color('#ffc88a');
            standard.emissiveIntensity = 0.05;
          }
          standard.toneMapped = true;
          if (!seenFloor.has(mat.uuid)) {
            seenFloor.add(mat.uuid);
            floorGlow.push(standard);
          }
        } else if (name.startsWith('M_TV_Screen') || mesh.name === 'Device_TV_Screen') {
          if (!Array.isArray(mesh.material)) {
            mesh.material = tvMaterial;
            tvMesh = mesh;
          } else {
            mesh.material = mesh.material.map((entry) =>
              entry && materialName(entry).startsWith('M_TV_Screen') ? tvMaterial : entry,
            );
            tvMesh = mesh;
          }
        }

        // Improve texture filtering and keep PBR materials responsive to HDRI.
        if (standard.isMeshStandardMaterial) {
          standard.envMapIntensity = standard.envMapIntensity ?? 1;
          for (const texture of [standard.map, standard.normalMap, standard.roughnessMap, standard.metalnessMap, standard.aoMap]) {
            if (texture) {
              texture.anisotropy = Math.max(texture.anisotropy, 8);
            }
          }
          const lower = name.toLowerCase();
          if (lower.includes('glass') || lower.includes('sheer')) {
            standard.transparent = true;
            standard.depthWrite = false;
            standard.roughness = Math.min(standard.roughness, 0.12);
          }
        }
      }

      if (hasGlow) glowMeshCount += 1;
      const isTransparent = mats.some((m) => m.transparent);
      const baseName = mesh.name.split('_')[0] ?? '';
      const noShadow = isTransparent || mesh === tvMesh || baseName === 'TV' || mesh.name.includes('TV_Screen');
      mesh.castShadow = !noShadow;
      mesh.receiveShadow = true;
    });

    roomRefs.root = room;
    roomRefs.mainGlow = mainGlow;
    roomRefs.floorGlow = floorGlow;
    roomRefs.tvMesh = tvMesh;
    roomRefs.tvMaterial = tvMaterial;
    roomRefs.curtainLeft = room.getObjectByName('Curtain_Left') ?? null;
    roomRefs.curtainRight = room.getObjectByName('Curtain_Right') ?? null;
    roomRefs.meshCount = meshCount;
    roomRefs.glowMeshCount = glowMeshCount;
    roomRefs.hasMainLightNode = Boolean(room.getObjectByName('Device_CeilingLight'));
    roomRefs.hasFloorLampNode = Boolean(room.getObjectByName('Device_FloorLamp'));
    roomRefs.hasAcNode = Boolean(room.getObjectByName('Device_AC'));
    roomRefs.hasCurtainLeft = Boolean(room.getObjectByName('Curtain_Left'));
    roomRefs.hasCurtainRight = Boolean(room.getObjectByName('Curtain_Right'));
    roomRefs.hasTvNode = Boolean(room.getObjectByName('Device_TV_Screen'));

    console.info(
      `[ASB] Room ready · ${meshCount} meshes · ${mainGlow.length} main glow mats · ${floorGlow.length} floor glow mats · ` +
        `nodes main=${roomRefs.hasMainLightNode} floor=${roomRefs.hasFloorLampNode} ac=${roomRefs.hasAcNode} ` +
        `curtainL=${roomRefs.hasCurtainLeft} curtainR=${roomRefs.hasCurtainRight} tv=${roomRefs.hasTvNode}`,
    );

    useUiStore.getState().setSceneStatus('ready');

    return () => {
      roomRefs.root = null;
      roomRefs.mainGlow = [];
      roomRefs.floorGlow = [];
      roomRefs.tvMesh = null;
      roomRefs.tvMaterial = null;
      roomRefs.curtainLeft = null;
      roomRefs.curtainRight = null;
    };
  }, [room, tvMaterial]);

  useEffect(() => {
    return () => {
      tvMaterial.dispose();
    };
  }, [tvMaterial]);

  return <primitive object={room} />;
}

export function RoomFallback() {
  return (
    <>
      <color attach="background" args={['#141510']} />
      <ambientLight intensity={0.35} />
    </>
  );
}
