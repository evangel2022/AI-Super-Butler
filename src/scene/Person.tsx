import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useAnimations, useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { butlerStore, useButlerStore } from '../domain/store';
import type { PersonState, PersonZone } from '../domain/types';
import { useUiStore } from '../store/ui';
import { SceneErrorBoundary } from './SceneErrorBoundary';
import { personRuntimeDebug } from './personDebug';

export const PERSON_URL = '/assets/character/person.glb';

type NodeKey =
  | 'DOOR_OUT'
  | 'DOOR_IN'
  | 'ENTRY'
  | 'BEHIND_L'
  | 'BEHIND_R'
  | 'LIVING'
  | 'FRONT_R'
  | 'P_FRONT'
  | 'WINDOW'
  | 'SIT';

const NODES: Record<NodeKey, [number, number]> = {
  DOOR_OUT: [-4.88, 2.34],
  DOOR_IN: [-3.58, 2.34],
  ENTRY: [-2.58, 1.72],
  BEHIND_L: [-2.45, 1.95],
  BEHIND_R: [1.45, 1.95],
  LIVING: [1.28, -2.02],
  FRONT_R: [1.55, 0.3],
  P_FRONT: [-0.65, 0.3],
  WINDOW: [1.55, -0.55],
  SIT: [-0.65, 0.88],
};

const NODE_YAW: Record<NodeKey, number> = {
  DOOR_OUT: -Math.PI / 2,
  DOOR_IN: 2.15,
  ENTRY: 2.05,
  BEHIND_L: Math.PI / 2,
  BEHIND_R: -2.74,
  LIVING: -0.86,
  FRONT_R: Math.PI,
  P_FRONT: Math.PI,
  WINDOW: -0.6,
  SIT: Math.PI,
};

const EDGES: Array<[NodeKey, NodeKey]> = [
  ['DOOR_OUT', 'DOOR_IN'],
  ['DOOR_IN', 'ENTRY'],
  ['ENTRY', 'BEHIND_L'],
  ['BEHIND_L', 'BEHIND_R'],
  ['BEHIND_R', 'FRONT_R'],
  ['FRONT_R', 'LIVING'],
  ['LIVING', 'WINDOW'],
  ['FRONT_R', 'P_FRONT'],
  ['P_FRONT', 'SIT'],
  ['FRONT_R', 'WINDOW'],
];

const ADJACENCY: Record<NodeKey, NodeKey[]> = (() => {
  const map = Object.fromEntries(Object.keys(NODES).map((key) => [key, [] as NodeKey[]])) as Record<
    NodeKey,
    NodeKey[]
  >;
  for (const [a, b] of EDGES) {
    map[a].push(b);
    map[b].push(a);
  }
  return map;
})();

const WALK_SPEED = 1.52;
const INITIAL_NODE: NodeKey = 'WINDOW';
const INITIAL_YAW = -0.6;
const INITIAL_KEY = 'present|standing|window';

function shortestNodePath(from: NodeKey, to: NodeKey): NodeKey[] {
  if (from === to) return [from];
  const previous = new Map<NodeKey, NodeKey | null>();
  const queue: NodeKey[] = [from];
  previous.set(from, null);
  while (queue.length > 0) {
    const node = queue.shift() as NodeKey;
    for (const next of ADJACENCY[node]) {
      if (previous.has(next)) continue;
      previous.set(next, node);
      if (next === to) {
        const path: NodeKey[] = [to];
        let cursor: NodeKey | null = node;
        while (cursor) {
          path.unshift(cursor);
          cursor = previous.get(cursor) ?? null;
        }
        return path;
      }
      queue.push(next);
    }
  }
  return [from, to];
}

function routeCoords(from: NodeKey, to: NodeKey): Array<[number, number]> {
  const keys = shortestNodePath(from, to);
  return keys.slice(1).map((key) => [NODES[key][0], NODES[key][1]] as [number, number]);
}

function nearestNode(x: number, z: number): NodeKey {
  let best: NodeKey = 'BEHIND_R';
  let bestDist = Number.POSITIVE_INFINITY;
  for (const [key, [nx, nz]] of Object.entries(NODES) as Array<[NodeKey, [number, number]]>) {
    if (key === 'SIT') continue;
    const d = (nx - x) ** 2 + (nz - z) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = key;
    }
  }
  return best;
}

function nodeForZone(zone: PersonZone): NodeKey {
  switch (zone) {
    case 'entry':
      return 'ENTRY';
    case 'window':
      return 'WINDOW';
    case 'living':
      return 'LIVING';
    case 'sofa':
      return 'P_FRONT';
    case 'away':
      return 'DOOR_OUT';
  }
}

function approachAngle(current: number, target: number, factor: number): number {
  const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + diff * Math.min(1, factor);
}

type MoveMode = 'normal' | 'sit' | 'exit';

interface MoveIntent {
  target: NodeKey;
  mode: MoveMode;
  settleOnArrive: boolean;
}

type PendingStand =
  | { kind: 'settle' }
  | { kind: 'exit' }
  | { kind: 'move'; move: MoveIntent };

type Phase = 'idle' | 'moving' | 'sitting' | 'standing_up' | 'hidden';

interface Controller {
  phase: Phase;
  pendingStand: PendingStand | null;
  move: MoveIntent | null;
  path: Array<[number, number]>;
  pathIndex: number;
  pos: THREE.Vector2;
  yaw: number;
  targetYaw: number;
  node: NodeKey;
  activeClip: string | null;
}

function baseClipName(name: string): string {
  const parts = name.split('|');
  return parts[parts.length - 1] ?? name;
}

function makeBlobTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(20,14,10,0.62)');
    g.addColorStop(0.45, 'rgba(20,14,10,0.34)');
    g.addColorStop(1, 'rgba(20,14,10,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function PersonModel() {
  const gltf = useGLTF(PERSON_URL);
  const groupRef = useRef<THREE.Group>(null);
  const { actions, mixer } = useAnimations(gltf.animations, groupRef);
  const person = useButlerStore((s) => s.person);
  const blobTexture = useMemo(makeBlobTexture, []);

  const actionsRef = useRef<Record<string, THREE.AnimationAction>>({});
  const [actionsReady, setActionsReady] = useState(false);

  const ctrl = useRef<Controller>({
    phase: 'idle',
    pendingStand: null,
    move: null,
    path: [],
    pathIndex: 0,
    pos: new THREE.Vector2(NODES[INITIAL_NODE][0], NODES[INITIAL_NODE][1]),
    yaw: INITIAL_YAW,
    targetYaw: INITIAL_YAW,
    node: INITIAL_NODE,
    activeClip: null,
  });
  const initialized = useRef(false);
  const lastKey = useRef('');

  function playClip(name: string, restart = false): void {
    const c = ctrl.current;
    let targetName = name;
    if (name === 'SitIdle' && !actionsRef.current.SitIdle) {
      // Without a dedicated seated loop, the clamped Sit end pose is the loop.
      c.activeClip = 'Sit';
      return;
    }
    const next = actionsRef.current[targetName];
    if (!next) return;
    if (c.activeClip === targetName && !restart) return;
    const prevName = c.activeClip;
    const prev = prevName ? actionsRef.current[prevName] : null;
    if (prev && prev !== next) prev.fadeOut(0.22);
    next.reset();
    next.enabled = true;
    // Person GLB Walk covers 0.74 m per 1.0 s cycle. Scale the cycle so foot
    // contact stays matched to the runtime travel speed (1.52 m/s).
    next.setEffectiveTimeScale(targetName === 'Walk' ? WALK_SPEED / 0.74 : 1);
    next.setEffectiveWeight(1);
    next.fadeIn(prev && prev !== next ? 0.22 : 0.08);
    next.play();
    c.activeClip = targetName;
    personRuntimeDebug.clip = targetName;
  }

  function applyRoot(node: NodeKey, yaw: number): void {
    const c = ctrl.current;
    c.node = node;
    c.pos.set(NODES[node][0], NODES[node][1]);
    c.yaw = yaw;
    c.targetYaw = yaw;
    const g = groupRef.current;
    if (g) {
      g.position.set(c.pos.x, 0, c.pos.y);
      g.rotation.y = c.yaw;
    }
  }

  function spawnAtDoor(): void {
    const c = ctrl.current;
    c.phase = 'idle';
    c.move = null;
    c.path = [];
    c.pathIndex = 0;
    c.pendingStand = null;
    applyRoot('DOOR_OUT', NODE_YAW.DOOR_OUT);
    if (groupRef.current) groupRef.current.visible = true;
  }

  function startStandUp(pending: PendingStand): void {
    const c = ctrl.current;
    c.phase = 'standing_up';
    c.pendingStand = pending;
    c.move = null;
    c.path = [];
    c.pathIndex = 0;
    applyRoot('SIT', Math.PI);
    if (groupRef.current) groupRef.current.visible = true;
    playClip('StandUp', true);
  }

  function startMove(move: MoveIntent): void {
    const c = ctrl.current;
    c.move = move;
    c.phase = 'moving';
    c.pendingStand = null;
    if (groupRef.current) groupRef.current.visible = true;
    c.path = routeCoords(c.node, move.target);
    c.pathIndex = 0;
    if (c.path.length === 0) {
      handleArrival();
      return;
    }
    playClip('Walk');
  }

  function enterSit(): void {
    const c = ctrl.current;
    c.phase = 'sitting';
    c.move = null;
    c.path = [];
    c.pathIndex = 0;
    c.pendingStand = null;
    applyRoot('SIT', Math.PI);
    if (groupRef.current) groupRef.current.visible = true;
    playClip('Sit', true);
  }

  function handleArrival(): void {
    const c = ctrl.current;
    const move = c.move;
    if (!move) return;
    c.move = null;
    c.path = [];
    c.pathIndex = 0;

    if (move.mode === 'sit') {
      enterSit();
      return;
    }
    if (move.mode === 'exit') {
      c.phase = 'hidden';
      applyRoot('DOOR_OUT', NODE_YAW.DOOR_OUT);
      if (groupRef.current) groupRef.current.visible = false;
      playClip('Idle');
      return;
    }
    c.phase = 'idle';
    applyRoot(move.target, NODE_YAW[move.target]);
    playClip('Idle');
    if (move.settleOnArrive) {
      const zone: PersonZone = move.target === 'WINDOW' ? 'window' : 'living';
      butlerStore.getState().settlePerson(zone);
    }
  }

  function finishStandUp(): void {
    const c = ctrl.current;
    if (c.phase !== 'standing_up') return;
    const pending = c.pendingStand;
    c.pendingStand = null;
    applyRoot('P_FRONT', Math.PI);
    if (!pending) {
      c.phase = 'idle';
      playClip('Idle');
      return;
    }
    if (pending.kind === 'settle') {
      c.phase = 'idle';
      playClip('Idle');
      butlerStore.getState().settlePerson('sofa');
      return;
    }
    c.phase = 'idle';
    if (pending.kind === 'exit') {
      startMove({ target: 'DOOR_OUT', mode: 'exit', settleOnArrive: false });
    } else {
      startMove(pending.move);
    }
  }

  function applyPersonState(nextPerson: PersonState): void {
    const c = ctrl.current;
    const { presence, activity, zone } = nextPerson;

    if (presence === 'lost') {
      if (c.phase === 'standing_up') {
        c.pendingStand = null;
      }
      if (c.phase === 'moving') {
        c.node = nearestNode(c.pos.x, c.pos.y);
      }
      c.move = null;
      c.path = [];
      c.pathIndex = 0;
      c.phase = 'idle';
      if (c.node === 'SIT' && activity === 'sitting') {
        c.phase = 'sitting';
        playClip(actionsRef.current.SitIdle ? 'SitIdle' : 'Sit');
      } else {
        playClip('Idle');
      }
      return;
    }

    if (presence === 'away') {
      if (c.phase === 'hidden') return;
      if (c.move?.mode === 'exit' || (c.phase === 'standing_up' && c.pendingStand?.kind === 'exit')) {
        return;
      }
      if (c.node === 'SIT') {
        startStandUp({ kind: 'exit' });
      } else {
        c.phase = 'idle';
        startMove({ target: 'DOOR_OUT', mode: 'exit', settleOnArrive: false });
      }
      return;
    }

    // Presence is present (or returned). If the previous state ended in exit,
    // respawn at the doorway and walk in from there.
    if (c.phase === 'hidden' || (c.move && c.move.mode === 'exit')) {
      spawnAtDoor();
    }

    if (activity === 'sitting') {
      if (c.node === 'SIT') {
        c.phase = 'sitting';
        c.targetYaw = Math.PI;
        playClip(actionsRef.current.SitIdle ? 'SitIdle' : 'Sit');
        return;
      }
      if (c.node === 'P_FRONT') {
        enterSit();
        return;
      }
      startMove({ target: 'P_FRONT', mode: 'sit', settleOnArrive: false });
      return;
    }

    if (activity === 'standing_up') {
      if (c.node === 'SIT') {
        startStandUp({ kind: 'settle' });
      } else {
        c.phase = 'idle';
        playClip('Idle');
      }
      return;
    }

    if (activity === 'walking') {
      if (c.node === 'SIT') {
        startStandUp({
          kind: 'move',
          move: { target: 'LIVING', mode: 'normal', settleOnArrive: true },
        });
        return;
      }
      let target: NodeKey;
      let nextZone: PersonZone = 'living';
      if (c.node === 'LIVING') {
        target = 'WINDOW';
        nextZone = 'window';
      } else {
        target = 'LIVING';
      }
      if (c.node === target) {
        c.phase = 'idle';
        playClip('Idle');
        butlerStore.getState().settlePerson(nextZone);
        return;
      }
      startMove({ target, mode: 'normal', settleOnArrive: true });
      return;
    }

    // Standing.
    if (c.node === 'SIT') {
      startStandUp({
        kind: 'move',
        move: { target: nodeForZone(zone), mode: 'normal', settleOnArrive: false },
      });
      return;
    }
    const target = nodeForZone(zone);
    if (c.node === target) {
      c.phase = 'idle';
      c.targetYaw = NODE_YAW[target];
      playClip('Idle');
      return;
    }
    startMove({ target, mode: 'normal', settleOnArrive: false });
  }

  // Drei's actions are lazy getters over the mounted root; resolve them after
  // the group ref exists, then configure loop settings.
  useEffect(() => {
    const map: Record<string, THREE.AnimationAction> = {};
    for (const key of Object.keys(actions)) {
      const action = actions[key];
      if (action) map[baseClipName(key)] = action;
    }
    actionsRef.current = map;
    const idle = map.Idle;
    const walk = map.Walk;
    const sit = map.Sit;
    const stand = map.StandUp;
    const sitIdle = map.SitIdle;
    if (idle) {
      idle.setLoop(THREE.LoopRepeat, Infinity);
      idle.clampWhenFinished = false;
    }
    if (walk) {
      walk.setLoop(THREE.LoopRepeat, Infinity);
      walk.clampWhenFinished = false;
    }
    if (sit) {
      sit.setLoop(THREE.LoopOnce, 1);
      sit.clampWhenFinished = true;
    }
    if (stand) {
      stand.setLoop(THREE.LoopOnce, 1);
      stand.clampWhenFinished = true;
    }
    if (sitIdle) {
      sitIdle.setLoop(THREE.LoopRepeat, Infinity);
      sitIdle.clampWhenFinished = false;
    }
    console.info(
      `[ASB] Person ready · clips: ${Object.keys(map).join(', ') || 'none'} · ${gltf.animations.length} animation clips`,
    );
    useUiStore.getState().setPersonStatus('ready');
    setActionsReady(true);
  }, [actions, gltf.animations.length]);

  // Update the simulated person's pose whenever the domain state changes.
  useEffect(() => {
    if (!actionsReady || !actionsRef.current.Idle) return;
    const key = `${person.presence}|${person.activity}|${person.zone}`;
    if (!initialized.current) {
      initialized.current = true;
      lastKey.current = INITIAL_KEY;
      applyRoot(INITIAL_NODE, INITIAL_YAW);
      playClip('Idle');
    }
    if (key === lastKey.current) return;
    lastKey.current = key;
    applyPersonState(person);
  }, [actionsReady, person.presence, person.activity, person.zone]);

  useEffect(() => {
    if (!mixer) return;
    const onFinished = (event: { action: THREE.AnimationAction }) => {
      const name = baseClipName(event.action.getClip().name);
      const c = ctrl.current;
      // Ignore stale `finished` events from clips that were already interrupted
      // and faded out (e.g. Sit finishing after the user asked to stand up).
      if (name === 'StandUp' && c.activeClip === 'StandUp' && c.phase === 'standing_up') {
        finishStandUp();
      }
      if (name === 'Sit' && c.activeClip === 'Sit' && c.phase === 'sitting') {
        if (actionsRef.current.SitIdle) playClip('SitIdle');
      }
    };
    mixer.addEventListener('finished', onFinished as never);
    return () => mixer.removeEventListener('finished', onFinished as never);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mixer]);

  useEffect(() => {
    gltf.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat) continue;
        const standard = mat as THREE.MeshStandardMaterial;
        if (standard.isMeshStandardMaterial) {
          standard.envMapIntensity = standard.envMapIntensity ?? 1;
          for (const texture of [standard.map, standard.normalMap, standard.roughnessMap]) {
            if (texture) texture.anisotropy = Math.max(texture.anisotropy, 8);
          }
        }
      }
    });
  }, [gltf.scene]);

  useEffect(() => {
    return () => blobTexture.dispose();
  }, [blobTexture]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    if (!(delta > 0)) return;
    const c = ctrl.current;
    const g = groupRef.current;
    if (!g) return;
    personRuntimeDebug.clip = c.activeClip ?? 'Idle';
    personRuntimeDebug.phase = c.phase;
    personRuntimeDebug.node = c.node;
    personRuntimeDebug.position = [g.position.x, g.position.y, g.position.z];
    personRuntimeDebug.visible = g.visible;

    if (c.phase === 'moving') {
      let remaining = WALK_SPEED * delta;
      while (remaining > 0 && c.pathIndex < c.path.length) {
        const [tx, tz] = c.path[c.pathIndex];
        const dx = tx - c.pos.x;
        const dz = tz - c.pos.y;
        const dist = Math.hypot(dx, dz);
        if (dist <= remaining + 1e-5) {
          c.pos.set(tx, tz);
          remaining -= dist;
          c.pathIndex += 1;
        } else {
          c.pos.x += (dx / dist) * remaining;
          c.pos.y += (dz / dist) * remaining;
          c.targetYaw = Math.atan2(dx, dz);
          remaining = 0;
        }
      }
      if (c.pathIndex < c.path.length) {
        const [tx, tz] = c.path[c.pathIndex];
        const isLast = c.pathIndex === c.path.length - 1;
        c.targetYaw =
          isLast && c.move
            ? NODE_YAW[c.move.target]
            : Math.atan2(tx - c.pos.x, tz - c.pos.y);
      } else if (c.move) {
        c.targetYaw = NODE_YAW[c.move.target];
      }
      c.yaw = approachAngle(c.yaw, c.targetYaw, delta * 11);
      g.position.set(c.pos.x, 0, c.pos.y);
      g.rotation.y = c.yaw;
      if (c.pathIndex >= c.path.length) {
        handleArrival();
      }
      return;
    }

    c.yaw = approachAngle(c.yaw, c.targetYaw, delta * 8);
    g.position.set(c.pos.x, 0, c.pos.y);
    g.rotation.y = c.yaw;
  });

  return (
    <group
      ref={groupRef}
      name="Person_RuntimeRoot"
      position={[NODES[INITIAL_NODE][0], 0, NODES[INITIAL_NODE][1]]}
      rotation={[0, INITIAL_YAW, 0]}
    >
      <primitive object={gltf.scene} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0.04]} renderOrder={2}>
        <planeGeometry args={[0.95, 0.95]} />
        <meshBasicMaterial
          map={blobTexture}
          transparent
          opacity={0.7}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function PersonLoadingFallback() {
  return null;
}

/**
 * Person loading is isolated in its own Suspense/ErrorBoundary so a missing
 * character asset can never blank out the living room or device controls.
 */
export function Person() {
  return (
    <SceneErrorBoundary
      fallback={<PersonLoadingFallback />}
      onError={() => useUiStore.getState().setPersonStatus('error')}
    >
      <Suspense fallback={<PersonLoadingFallback />}>
        <PersonModel />
      </Suspense>
    </SceneErrorBoundary>
  );
}
