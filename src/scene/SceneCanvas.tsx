import { Suspense, useEffect } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { butlerStore } from '../domain/store';
import { useUiStore } from '../store/ui';
import { ROOM_CAMERA } from './anchors';
import { CameraRig } from './CameraRig';
import { DeviceInteractions } from './DeviceInteractions';
import { SceneAtmosphere } from './Lighting';
import { Person } from './Person';
import { RoomFallback, RoomModel } from './RoomModel';
import { SceneErrorBoundary } from './SceneErrorBoundary';

function WebglFallback() {
  useEffect(() => {
    useUiStore
      .getState()
      .setSceneStatus('error', '当前浏览器或显卡无法创建 WebGL 上下文，无法渲染实时 3D 场景。');
  }, []);
  return (
    <div className="webgl-fallback">
      <div>WebGL 不可用</div>
      <p>请启用硬件加速或使用最新版 Chrome / Edge 打开本应用。</p>
    </div>
  );
}

/**
 * One simulation clock for all time-driven domain state: curtain travel,
 * climate convergence and the signal-loss grace window. 3D/UI just render it.
 */
function SimulationClock() {
  useFrame((_, delta) => {
    butlerStore.getState().tick(Math.min(delta, 0.1));
  });
  return null;
}

export function SceneCanvas() {
  return (
    <Canvas
      className="scene-canvas"
      shadows="percentage"
      dpr={[1, 2]}
      frameloop="always"
      camera={{
        position: ROOM_CAMERA.position,
        fov: ROOM_CAMERA.fov,
        near: 0.08,
        far: 80,
      }}
      gl={{
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
        stencil: false,
      }}
      fallback={<WebglFallback />}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.03;
        gl.shadowMap.enabled = true;
        gl.shadowMap.type = THREE.PCFShadowMap;
        gl.domElement.setAttribute('aria-label', 'AI Super Butler 实时 3D 智能客厅');
        gl.domElement.setAttribute('role', 'img');
      }}
      onPointerMissed={() => useUiStore.getState().closeDevice()}
    >
      <SimulationClock />
      <CameraRig />
      <SceneErrorBoundary
        fallback={<RoomFallback />}
        onError={(error) =>
          useUiStore
            .getState()
            .setSceneStatus('error', error.message || '客厅 GLB 模型加载失败')
        }
      >
        <Suspense fallback={null}>
          <RoomModel />
          <SceneAtmosphere />
        </Suspense>
      </SceneErrorBoundary>
      <Person />
      <DeviceInteractions />
    </Canvas>
  );
}
