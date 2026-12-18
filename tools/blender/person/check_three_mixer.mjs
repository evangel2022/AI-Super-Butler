// Runtime contract check for person.glb using the actual Three.js GLTFLoader + AnimationMixer.
// Usage:  node tools/blender/person/check_three_mixer.mjs
// Textures are stubbed (no DOM in Node); geometry, skins, materials, clips and animation channels
// are loaded and played through the real Three.js code paths.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// GLTFLoader's embedded-image path references `self.URL`; provide the browser-like alias in Node.
globalThis.self = globalThis;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
const GLB = path.join(ROOT, 'public', 'assets', 'character', 'person.glb');
const OUT = path.join(HERE, 'person.three-check.json');

const buf = fs.readFileSync(GLB);
const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);

const loader = new GLTFLoader();
loader.textureLoader = {
  load(_url, onLoad) {
    const t = new THREE.Texture();
    t.needsUpdate = true;
    onLoad(t);
    return t;
  },
};
loader.manager.setURLModifier((u) => u);

function parseAsync() {
  return new Promise((resolve, reject) => loader.parse(ab, '', resolve, reject));
}

const test = async () => {
  const gltf = await parseAsync();
  const scene = gltf.scene;
  const report = { file: 'public/assets/character/person.glb', checks: {}, animations: {} };
  const chk = (name, cond, detail = '') => {
    report.checks[name] = { pass: !!cond, detail: String(detail) };
  };

  scene.updateMatrixWorld(true);
  const root = scene.getObjectByName('Person_Main');
  chk('root_Person_Main_found', !!root, root ? root.type : 'missing');
  chk('root_is_only_scene_child', scene.children.length === 1 && scene.children[0].name === 'Person_Main',
    scene.children.map((c) => c.name).join(','));
  chk('root_at_origin', !!root && root.position.length() < 1e-6, root ? root.position.toArray().join(',') : '');

  const meshes = [];
  scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const skinned = meshes.filter((m) => m.isSkinnedMesh);
  // GLTFLoader creates one SkinnedMesh per glTF primitive (19 materials -> 19 skinned meshes).
  chk('skinned_meshes_present', meshes.length >= 1 && skinned.length === meshes.length,
    `${skinned.length}/${meshes.length} meshes are SkinnedMesh`);
  const sm = skinned[0];
  chk('skeleton_exists', !!sm.skeleton && sm.skeleton.bones.length === 22, sm.skeleton ? sm.skeleton.bones.length : 0);
  chk('all_primitives_share_skeleton', skinned.every((m) => m.skeleton === sm.skeleton), '');
  chk('skin_weights_all_vertices', !!sm.geometry.attributes.skinWeight && sm.geometry.attributes.skinWeight.count === sm.geometry.attributes.position.count,
    sm.geometry.attributes.skinWeight ? sm.geometry.attributes.skinWeight.count : 0);
  let tri = 0;
  for (const m of meshes) {
    const g = m.geometry;
    tri += (g.index ? g.index.count : g.attributes.position.count) / 3;
  }
  chk('triangles_20k_60k', tri >= 20000 && tri <= 60000, tri);

  // bind-pose bounding box (root-local) -> skeleton transformed bbox
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  report.bindPoseBBox = { min: box.min.toArray().map((v) => +v.toFixed(4)), max: box.max.toArray().map((v) => +v.toFixed(4)), size: size.toArray().map((v) => +v.toFixed(4)) };
  chk('height_1.70_1.76', size.y >= 1.70 && size.y <= 1.76, size.y.toFixed(4));
  chk('feet_on_y0', Math.abs(box.min.y) < 0.002, box.min.y.toFixed(4));

  const clips = Object.fromEntries(gltf.animations.map((c) => [c.name, c]));
  const expected = { Idle: 3.0, Walk: 1.0, Sit: 1.2, StandUp: 0.9, SitIdle: 3.2 };
  chk('clip_names', Object.keys(clips).sort().join(',') === Object.keys(expected).sort().join(','), Object.keys(clips).join(','));
  for (const [name, dur] of Object.entries(expected)) {
    const c = clips[name];
    chk(`clip_${name}_duration`, !!c && Math.abs(c.duration - dur) <= 0.035, c ? c.duration.toFixed(4) : 'missing');
    chk(`clip_${name}_tracks`, !!c && c.tracks.length >= 44, c ? c.tracks.length : 0);
  }

  // play every clip with the real AnimationMixer
  const mixer = new THREE.AnimationMixer(scene);
  const boneNames = sm.skeleton.bones.map((b) => b.name);
  const readBones = () => {
    scene.updateMatrixWorld(true);
    const out = {};
    for (const b of sm.skeleton.bones) out[b.name] = b.getWorldPosition(new THREE.Vector3());
    return out;
  };
  const idle0 = (() => {
    const a = mixer.clipAction(clips.Idle);
    a.reset().play();
    mixer.setTime(0);
    const p = readBones();
    a.stop();
    return p;
  })();
  const sitEnd = (() => {
    const a = mixer.clipAction(clips.Sit);
    a.reset();
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    a.play();
    mixer.setTime(1.2);
    const p = readBones();
    a.stop();
    return p;
  })();

  const maxDelta = (a, b, skip = ['Root']) => {
    let m = 0;
    for (const k of Object.keys(a)) {
      if (skip.includes(k)) continue;
      m = Math.max(m, a[k].distanceTo(b[k]));
    }
    return m;
  };

  for (const [name, dur] of Object.entries(expected)) {
    const action = mixer.clipAction(clips[name]);
    action.reset();
    action.play();
    const isOnce = name === 'Sit' || name === 'StandUp';
    action.setLoop(isOnce ? THREE.LoopOnce : THREE.LoopRepeat, isOnce ? 1 : Infinity);
    action.clampWhenFinished = isOnce;
    const samples = [];
    let rootMax = 0;
    const baseRoot = idle0.Root.clone();
    for (let i = 0; i <= 12; i++) {
      const t = (dur * i) / 12;
      mixer.setTime(t);
      scene.updateMatrixWorld(true);
      const p = readBones();
      rootMax = Math.max(rootMax, p.Root.distanceTo(baseRoot));
      let minY = Infinity;
      sm.skeleton.update();
      // compute deformed bbox from the skeleton's actual skinning matrices for robustness
      sm.computeBoundingBox();
      if (sm.boundingBox) minY = sm.boundingBox.min.y;
      samples.push({ t: +t.toFixed(2), rootMove: +rootMax.toFixed(6), bboxMinY: +minY.toFixed(4) });
      // record selected frames for cross-clip comparisons
      if (name === 'Walk' && i === 0) report.animations.walkT0 = p;
      if (name === 'Sit' && i === 0) report.animations.sitT0 = p;
      if (name === 'Sit' && i === 12) report.animations.sitTEnd = p;
      if (name === 'SitIdle' && i === 0) report.animations.sitIdleT0 = p;
      if (name === 'StandUp' && i === 0) report.animations.standUpT0 = p;
      if (name === 'StandUp' && i === 12) report.animations.standUpTEnd = p;
    }
    action.stop();
    report.animations[name] = { duration: clips[name].duration, tracks: clips[name].tracks.length, rootMoveMax: +rootMax.toFixed(6) };
    chk(`clip_${name}_no_root_motion`, rootMax < 1e-4, rootMax.toFixed(6));
  }

  // loop seam identity for looping clips: bone world positions at t=0 vs t=duration
  for (const name of ['Idle', 'Walk', 'SitIdle']) {
    const action = mixer.clipAction(clips[name]);
    action.reset();
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.play();
    mixer.setTime(0);
    const a = readBones();
    mixer.setTime(expected[name]);
    const b = readBones();
    const err = maxDelta(a, b);
    action.stop();
    chk(`clip_${name}_loop_seam`, err < 1e-4, err.toExponential(2));
  }

  // cross-clip continuity
  const shift = new THREE.Vector3(0, 0, 0.58); // local +Z forward = 0.58 m
  const shiftedIdle0 = Object.fromEntries(Object.entries(idle0).map(([k, v]) => [k, v.clone().add(shift)]));
  const errSitStart = maxDelta(report.animations.sitT0, shiftedIdle0);
  const errSitIdle0 = maxDelta(sitEnd, report.animations.sitIdleT0);
  const errStandStart = maxDelta(sitEnd, report.animations.standUpT0);
  const errStandEnd = maxDelta(report.animations.standUpTEnd, shiftedIdle0);
  chk('Sit_start_matches_Idle0_shifted', errSitStart < 0.002, errSitStart.toExponential(2));
  chk('Sit_end_matches_SitIdle0', errSitIdle0 < 0.0005, errSitIdle0.toExponential(2));
  chk('Sit_end_matches_StandUp0', errStandStart < 0.0005, errStandStart.toExponential(2));
  chk('StandUp_end_matches_Idle0_shifted', errStandEnd < 0.002, errStandEnd.toExponential(2));
  report.continuity = {
    Sit_start_vs_Idle0_shifted_m: +errSitStart.toFixed(5),
    Sit_end_vs_SitIdle0_m: +errSitIdle0.toFixed(5),
    Sit_end_vs_StandUp0_m: +errStandStart.toFixed(5),
    StandUp_end_vs_Idle0_shifted_m: +errStandEnd.toFixed(5),
  };

  // seated pose anchors (root at S=(-0.65,0,0.88), yaw pi) using real mixer output
  const action = mixer.clipAction(clips.Sit);
  action.reset();
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  mixer.setTime(1.2);
  scene.updateMatrixWorld(true);
  sm.skeleton.update();
  const rootObj = root;
  rootObj.position.set(-0.65, 0, 0.88);
  rootObj.rotation.set(0, Math.PI, 0);
  scene.updateMatrixWorld(true);
  sm.skeleton.update();
  const worldPos = (name) => {
    // Three.js GLTFLoader sanitises bone node names: "Thigh.L" -> "ThighL"
    const clean = name.replace(/\./g, '');
    const b = sm.skeleton.bones.find((x) => x.name === clean || x.name === name);
    return b ? b.getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(3)) : null;
  };
  // Posed skinned bounds (union over all 19 material primitives): compute in each SkinnedMesh's
  // local (root-relative) space, then transform the eight corners by the root's world matrix.
  const bbox = new THREE.Box3();
  for (const mesh of skinned) {
    mesh.computeBoundingBox();
    const lb = mesh.boundingBox;
    for (const x of [lb.min.x, lb.max.x]) for (const y of [lb.min.y, lb.max.y]) for (const z of [lb.min.z, lb.max.z]) {
      bbox.expandByPoint(root.localToWorld(new THREE.Vector3(x, y, z)));
    }
  }
  report.seatedAtAnchorS = {
    root: [-0.65, 0, 0.88], yaw: 'PI (facing -Z)',
    worldBBox: { min: bbox.min.toArray().map((v) => +v.toFixed(3)), max: bbox.max.toArray().map((v) => +v.toFixed(3)) },
    hips: worldPos('Hips'), thighL: worldPos('Thigh.L'), kneeL: worldPos('Shin.L'),
    ankleL: worldPos('Foot.L'), toeL: worldPos('Toe.L'), head: worldPos('Head'),
  };
  action.stop();

  report.passed = Object.values(report.checks).filter((c) => c.pass).length;
  report.failed = Object.values(report.checks).filter((c) => !c.pass).length;
  report.allPassed = report.failed === 0;
  report.rootNodeType = root ? root.type : null;
  report.noteBoneNames = 'Three.js GLTFLoader strips dots: glTF "Thigh.L" becomes runtime bone "ThighL"';
  report.rootChildren = root ? root.children.map((c) => `${c.name}:${c.type}`) : [];
  report.skinnedMesh = sm.name;
  report.skeletonBones = boneNames;
  report.triangleCount = tri;
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ passed: report.passed, failed: report.failed, allPassed: report.allPassed, triangleCount: tri,
    bindPoseBBox: report.bindPoseBBox, continuity: report.continuity, seatedAtAnchorS: report.seatedAtAnchorS,
    failedChecks: Object.entries(report.checks).filter(([, v]) => !v.pass) }, null, 1));
  process.exit(report.allPassed ? 0 : 1);
};

test().catch((e) => { console.error('THREE CHECK ERROR', e); process.exit(2); });
