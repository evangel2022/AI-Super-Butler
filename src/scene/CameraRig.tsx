import { useEffect, useRef, type ComponentRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useUiStore } from '../store/ui';
import { ROOM_CAMERA } from './anchors';
import { registerCamera, registerRendererInfo } from './sceneBridge';

export function CameraRig() {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const camera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const size = useThree((state) => state.size);
  const resetNonce = useUiStore((state) => state.cameraResetNonce);

  useEffect(() => {
    registerCamera(camera);
    return () => {
      registerCamera(null);
      registerRendererInfo(null);
    };
  }, [camera]);

  useFrame(() => {
    registerRendererInfo({
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      geometries: gl.info.memory.geometries,
      textures: gl.info.memory.textures,
      programs: gl.info.programs?.length ?? 0,
      size: [size.width, size.height],
      dpr: gl.getPixelRatio(),
    });
  });

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    camera.position.set(...ROOM_CAMERA.position);
    controls.target.set(...ROOM_CAMERA.target);
    controls.update();
  }, [resetNonce, camera]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      target={ROOM_CAMERA.target}
      enableDamping
      dampingFactor={0.07}
      enablePan={false}
      rotateSpeed={0.55}
      zoomSpeed={0.72}
      minDistance={3.15}
      maxDistance={5.95}
      minPolarAngle={0.82}
      maxPolarAngle={1.52}
      minAzimuthAngle={-0.5}
      maxAzimuthAngle={0.92}
      mouseButtons={{ LEFT: 0, MIDDLE: 1, RIGHT: 2 }}
    />
  );
}
