import { useEffect, useRef, useState } from 'react';
import { Billboard, Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { DEVICE_IDS, type DeviceId } from '../domain/types';
import { DevicePopover } from '../ui/DevicePopover';
import { useUiStore } from '../store/ui';
import { DEVICE_ANCHORS, type PickShape } from './anchors';

function PickProxy({
  id,
  onHover,
}: {
  id: DeviceId;
  onHover: (id: DeviceId | null) => void;
}) {
  const selectDevice = useUiStore((state) => state.selectDevice);
  const pick: PickShape = DEVICE_ANCHORS[id].pick;

  return (
    <mesh
      position={pick.position}
      onClick={(event) => {
        event.stopPropagation();
        selectDevice(id);
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        onHover(id);
      }}
      onPointerOut={(event) => {
        event.stopPropagation();
        onHover(null);
      }}
      renderOrder={2}
    >
      {pick.kind === 'sphere' ? (
        <sphereGeometry args={[pick.radius ?? 0.55, 18, 12]} />
      ) : (
        <boxGeometry args={pick.size ?? [1, 1, 1]} />
      )}
      <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
    </mesh>
  );
}

function DeviceMarker({ id, selected }: { id: DeviceId; selected: boolean }) {
  const ringRef = useRef<THREE.Mesh>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const anchor = DEVICE_ANCHORS[id];

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (ringRef.current) {
      const pulse = selected ? 1 + 0.07 * Math.sin(t * 3.4) : 1;
      ringRef.current.scale.setScalar(pulse);
    }
    if (haloRef.current) {
      haloRef.current.scale.setScalar(selected ? 1 + 0.35 * (0.5 + 0.5 * Math.sin(t * 2.2)) : 1);
      (haloRef.current.material as THREE.MeshBasicMaterial).opacity = selected ? 0.16 : 0.1;
    }
  });

  return (
    <Billboard position={anchor.focus} follow>
      <mesh ref={haloRef} renderOrder={7}>
        <ringGeometry args={[0.1, 0.19, 48]} />
        <meshBasicMaterial
          color="#fff4dd"
          transparent
          opacity={selected ? 0.16 : 0.1}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={ringRef} renderOrder={8}>
        <ringGeometry args={[0.058, 0.075, 48]} />
        <meshBasicMaterial
          color="#fff5e2"
          transparent
          opacity={selected ? 0.96 : 0.8}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh renderOrder={9}>
        <circleGeometry args={[0.015, 20]} />
        <meshBasicMaterial
          color="#ffe7be"
          transparent
          opacity={selected ? 1 : 0.86}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </Billboard>
  );
}

export function DeviceInteractions() {
  const selected = useUiStore((state) => state.selectedDevice);
  const [hovered, setHovered] = useState<DeviceId | null>(null);

  useEffect(() => {
    document.body.style.cursor = hovered ? 'pointer' : '';
    return () => {
      document.body.style.cursor = '';
    };
  }, [hovered]);

  const popoverAnchor = selected ? DEVICE_ANCHORS[selected] : null;

  return (
    <>
      {DEVICE_IDS.map((id) => (
        <PickProxy key={id} id={id} onHover={setHovered} />
      ))}
      {DEVICE_IDS.filter((id) => id === selected || id === hovered).map((id) => (
        <DeviceMarker key={id} id={id} selected={id === selected} />
      ))}
      {selected && popoverAnchor && (
        <Html
          position={popoverAnchor.popover}
          zIndexRange={[46, 20]}
          style={{ pointerEvents: 'none' }}
          wrapperClass="device-popover-wrapper"
        >
          <div className={`device-popover-anchor device-popover-anchor--${popoverAnchor.side}`}>
            <DevicePopover />
          </div>
        </Html>
      )}
    </>
  );
}
