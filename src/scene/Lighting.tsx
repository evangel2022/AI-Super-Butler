import { useEffect, useMemo, useRef } from 'react';
import { Environment } from '@react-three/drei';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { butlerStore, useButlerStore } from '../domain/store';
import { roomRefs } from './assetRefs';
import { visualDebug } from './visualDebug';

RectAreaLightUniformsLib.init();

const DAY_HDRI = '/assets/hdri/day.hdr';
const NIGHT_HDRI = '/assets/hdri/night.hdr';

const COLOR_MAIN = new THREE.Color('#ffd2a1');
const COLOR_FLOOR = new THREE.Color('#ffc383');
const COLOR_SUNSET = new THREE.Color('#ff9a62');
const COLOR_AURORA = new THREE.Color('#63b9ff');
const COLOR_DAY_SUN = new THREE.Color('#fff0dc');
const COLOR_NIGHT_MOON = new THREE.Color('#a5b8e8');

export function SceneAtmosphere() {
  const ambient = useButlerStore((s) => s.ambient);
  const hdri = useLoader(HDRLoader, [DAY_HDRI, NIGHT_HDRI]) as THREE.Texture[];

  useMemo(() => {
    for (const texture of hdri) {
      texture.mapping = THREE.EquirectangularReflectionMapping;
      texture.needsUpdate = true;
    }
  }, [hdri]);

  const dayMap = hdri[0];
  const nightMap = hdri[1];
  const activeMap = ambient === 'day' ? dayMap : nightMap;

  return (
    <>
      <Environment
        key={ambient}
        map={activeMap}
        background
        backgroundIntensity={ambient === 'day' ? 0.9 : 0.26}
        backgroundRotation={[0, ambient === 'day' ? 0.72 : 0.3, 0]}
        environmentRotation={[0, ambient === 'day' ? 0.72 : 0.3, 0]}
        environmentIntensity={ambient === 'day' ? 0.64 : 0.12}
      />
      <DynamicLighting />
    </>
  );
}

interface SmoothState {
  env: number;
  bg: number;
  sun: number;
  rect: number;
  main: number;
  floor: number;
  tv: number;
  hall: number;
  hemi: number;
  glowMain: number;
  glowFloor: number;
  screenOn: number;
  screenContent: number;
  screenBrightness: number;
  time: number;
}

function DynamicLighting() {
  const scene = useThree((state) => state.scene);
  const sunRef = useRef<THREE.DirectionalLight>(null);
  const rectRef = useRef<THREE.RectAreaLight>(null);
  const mainRef = useRef<THREE.PointLight>(null);
  const floorRef = useRef<THREE.PointLight>(null);
  const tvRef = useRef<THREE.PointLight>(null);
  const hallRef = useRef<THREE.PointLight>(null);
  const hemiRef = useRef<THREE.HemisphereLight>(null);
  const tvColor = useRef(new THREE.Color('#ff9a62'));
  const ready = useRef(false);

  const smooth = useRef<SmoothState>({
    env: 0.64,
    bg: 0.9,
    sun: 2.6,
    rect: 5.2,
    main: 0,
    floor: 0,
    tv: 0,
    hall: 1.2,
    hemi: 0.22,
    glowMain: 0.08,
    glowFloor: 0.05,
    screenOn: 0,
    screenContent: 1,
    screenBrightness: 0.72,
    time: 0,
  });

  useEffect(() => {
    return () => {
      ready.current = false;
    };
  }, []);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.08);
    if (!(delta > 0)) return;
    const s = butlerStore.getState();
    const day = s.ambient === 'day';
    const { light_main, light_floor, ac_main, curtain_left, curtain_right, tv_main } = s.devices;
    const avgOpen = (curtain_left.open + curtain_right.open) / 2;
    const transmit = 0.13 + 0.87 * Math.pow(avgOpen, 0.92);

    const mainLevel = light_main.enabled ? light_main.brightness / 100 : 0;
    const floorLevel = light_floor.enabled ? light_floor.brightness / 100 : 0;

    const target = {
      env: day ? 0.36 + 0.28 * transmit : 0.105 + 0.06 * transmit,
      bg: day ? 0.9 : 0.26,
      sun: day ? 2.9 * (0.12 + 0.88 * Math.pow(transmit, 1.1)) : 0.38 * transmit,
      rect: day ? 5.2 * transmit : 0.52 * transmit,
      main: light_main.enabled
        ? (day ? 2.4 : 3.2) + (day ? 13.5 : 20.5) * Math.pow(mainLevel, 1.35)
        : 0,
      floor: light_floor.enabled
        ? (day ? 1.4 : 2.4) + (day ? 8.0 : 14.5) * Math.pow(floorLevel, 1.3)
        : 0,
      tv: tv_main.enabled ? 0.9 + 2.6 * (tv_main.brightness / 100) : 0,
      hall: day ? 0.8 : 2.8,
      hemi: day ? 0.22 : 0.105,
      glowMain: light_main.enabled ? 0.28 + 2.5 * Math.pow(mainLevel, 1.55) : 0.012,
      glowFloor: light_floor.enabled ? 0.2 + 1.9 * Math.pow(floorLevel, 1.45) : 0.008,
      screenContent: tv_main.content === 'sunset' ? 1 : 0,
      screenBrightness: tv_main.enabled ? tv_main.brightness / 100 : 0.3,
    };
    const targetTvColor = tv_main.content === 'sunset' ? COLOR_SUNSET : COLOR_AURORA;

    if (!ready.current) {
      const c = smooth.current;
      c.env = target.env;
      c.bg = target.bg;
      c.sun = target.sun;
      c.rect = target.rect;
      c.main = target.main;
      c.floor = target.floor;
      c.tv = target.tv;
      c.hall = target.hall;
      c.hemi = target.hemi;
      c.glowMain = target.glowMain;
      c.glowFloor = target.glowFloor;
      c.screenContent = target.screenContent;
      c.screenBrightness = target.screenBrightness;
      tvColor.current.copy(targetTvColor);
      ready.current = true;
    }

    const c = smooth.current;
    const d = (current: number, goal: number, lambda = 4.2) =>
      THREE.MathUtils.damp(current, goal, lambda, delta);
    c.env = d(c.env, target.env);
    c.bg = d(c.bg, target.bg);
    c.sun = d(c.sun, target.sun);
    c.rect = d(c.rect, target.rect);
    c.main = d(c.main, target.main);
    c.floor = d(c.floor, target.floor);
    c.tv = d(c.tv, target.tv);
    c.hall = d(c.hall, target.hall);
    c.hemi = d(c.hemi, target.hemi);
    c.glowMain = d(c.glowMain, target.glowMain, 5);
    c.glowFloor = d(c.glowFloor, target.glowFloor, 5);
    c.screenContent = d(c.screenContent, target.screenContent, 3.2);
    c.screenBrightness = d(c.screenBrightness, target.screenBrightness, 4);
    c.time += delta;

    scene.environmentIntensity = c.env;
    scene.backgroundIntensity = c.bg;

    if (sunRef.current) {
      sunRef.current.intensity = c.sun;
      sunRef.current.color.lerp(day ? COLOR_DAY_SUN : COLOR_NIGHT_MOON, 1 - Math.exp(-3.5 * delta));
    }
    if (rectRef.current) rectRef.current.intensity = c.rect;
    if (mainRef.current) {
      mainRef.current.intensity = c.main;
      mainRef.current.color.copy(COLOR_MAIN);
    }
    if (floorRef.current) {
      floorRef.current.intensity = c.floor;
      floorRef.current.color.copy(COLOR_FLOOR);
    }
    if (tvRef.current) {
      tvRef.current.intensity = c.tv;
      tvColor.current.lerp(targetTvColor, 1 - Math.exp(-3.2 * delta));
      tvRef.current.color.copy(tvColor.current);
    }
    if (hallRef.current) hallRef.current.intensity = c.hall;
    if (hemiRef.current) hemiRef.current.intensity = c.hemi;

    for (const material of roomRefs.mainGlow) {
      material.emissiveIntensity = c.glowMain;
      material.emissive.copy(COLOR_MAIN);
    }
    for (const material of roomRefs.floorGlow) {
      material.emissiveIntensity = c.glowFloor;
      material.emissive.copy(COLOR_FLOOR);
    }

    // Curtains gather toward their fixed outer pivots while opening. The GLB
    // authors each drape with its pivot at the outer edge and extends inward.
    if (roomRefs.curtainLeft) {
      roomRefs.curtainLeft.scale.z = 0.18 + 0.82 * (1 - curtain_left.open);
    }
    if (roomRefs.curtainRight) {
      roomRefs.curtainRight.scale.z = 0.18 + 0.82 * (1 - curtain_right.open);
    }

    visualDebug.mainLight = c.main;
    visualDebug.floorLight = c.floor;
    visualDebug.tvLight = c.tv;
    visualDebug.mainGlow = c.glowMain;
    visualDebug.floorGlow = c.glowFloor;
    visualDebug.envIntensity = c.env;
    visualDebug.sunIntensity = c.sun;
    visualDebug.tvEnabled = tv_main.enabled;
    visualDebug.tvBrightness = c.screenBrightness;
    visualDebug.tvContent = c.screenContent;
    visualDebug.curtainLeftScale = roomRefs.curtainLeft?.scale.z ?? 1;
    visualDebug.curtainRightScale = roomRefs.curtainRight?.scale.z ?? 1;

    const tvMat = roomRefs.tvMaterial;
    if (tvMat) {
      tvMat.uniforms.uTime.value = c.time;
      tvMat.uniforms.uEnabled.value = tv_main.enabled ? 1 : 0;
      tvMat.uniforms.uBrightness.value = c.screenBrightness;
      tvMat.uniforms.uContent.value = c.screenContent;
    }
  });

  return (
    <>
      <hemisphereLight ref={hemiRef} args={['#fff4e8', '#3e3228', 0.26]} />
      <directionalLight
        ref={sunRef}
        position={[-7.4, 5.6, 2.3]}
        intensity={2.2}
        color="#fff0dc"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-7}
        shadow-camera-right={7}
        shadow-camera-top={7}
        shadow-camera-bottom={-6.5}
        shadow-camera-near={0.5}
        shadow-camera-far={24}
        shadow-bias={-0.00035}
        shadow-normalBias={0.028}
        shadow-radius={3}
      />
      <rectAreaLight
        ref={rectRef}
        position={[-3.54, 1.78, -1.1]}
        rotation={[0, -Math.PI / 2, 0]}
        width={3.5}
        height={2.5}
        intensity={5}
        color="#fff1df"
      />
      <pointLight
        ref={mainRef}
        position={[-0.65, 2.15, -0.85]}
        color="#ffd2a1"
        intensity={0}
        distance={7.5}
        decay={2}
      />
      <pointLight
        ref={floorRef}
        position={[-2.72, 1.66, 0.42]}
        color="#ffc383"
        intensity={0}
        distance={6}
        decay={2}
      />
      <pointLight
        ref={tvRef}
        position={[-0.55, 1.55, -2.62]}
        color="#ff9a62"
        intensity={0}
        distance={4}
        decay={2}
      />
      <pointLight
        ref={hallRef}
        position={[-4.48, 1.85, 2.35]}
        color="#ffd6a6"
        intensity={1.2}
        distance={4.5}
        decay={2}
      />
    </>
  );
}
