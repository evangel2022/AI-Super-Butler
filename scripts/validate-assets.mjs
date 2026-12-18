/**
 * Structural validation for the two G1 GLB assets. Parses the GLB JSON chunk
 * without a browser and writes docs/asset-validation.json.
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const checks = [];
function check(scope, name, condition, detail = '') {
  checks.push({ scope, name, passed: Boolean(condition), detail });
  if (!condition) console.error(`✗ [${scope}] ${name}${detail ? ` — ${detail}` : ''}`);
  else console.log(`✓ [${scope}] ${name}${detail ? ` — ${detail}` : ''}`);
}

async function readGlb(file) {
  const buf = await fs.readFile(file);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error(`${file}: not a GLB file`);
  const version = buf.readUInt32LE(4);
  const totalLength = buf.readUInt32LE(8);
  const jsonLength = buf.readUInt32LE(12);
  const jsonType = buf.readUInt32LE(16);
  if (jsonType !== 0x4e4f534a) throw new Error(`${file}: first chunk is not JSON`);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLength).toString('utf8'));
  const binStart = 20 + jsonLength;
  let binLength = 0;
  if (binStart + 8 <= buf.length) {
    const chunkLen = buf.readUInt32LE(binStart);
    const chunkType = buf.readUInt32LE(binStart + 4);
    if (chunkType === 0x004e4942) binLength = chunkLen;
  }
  return { buf, json, version, totalLength, binLength };
}

function countTriangles(json) {
  let tris = 0;
  let verts = 0;
  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      if (prim.indices !== undefined) {
        const acc = json.accessors[prim.indices];
        tris += (acc.count ?? 0) / 3;
      } else {
        const pos = json.accessors[prim.attributes?.POSITION];
        tris += (pos?.count ?? 0) / 3;
      }
      const pos = json.accessors[prim.attributes?.POSITION];
      verts += pos?.count ?? 0;
    }
  }
  return { tris: Math.round(tris), verts };
}

function animationDurations(json) {
  const result = {};
  for (const anim of json.animations ?? []) {
    let max = 0;
    for (const sampler of anim.samplers ?? []) {
      const acc = json.accessors[sampler.input];
      if (acc?.max?.[0] !== undefined) max = Math.max(max, acc.max[0]);
    }
    result[anim.name ?? '<unnamed>'] = Number(max.toFixed(3));
  }
  return result;
}

function materialNames(json) {
  return (json.materials ?? []).map((m) => m.name);
}

function embeddedImages(json) {
  return (json.images ?? []).every((img) => img.uri === undefined && img.bufferView !== undefined);
}

async function validateRoom() {
  const file = 'public/assets/room/living-room.glb';
  const stat = await fs.stat(file);
  const { json, version, totalLength, binLength } = await readGlb(file);
  const nodes = json.nodes ?? [];
  const names = new Set(nodes.map((n) => n.name));
  const mats = materialNames(json);
  const matSet = new Set(mats);
  const stats = countTriangles(json);
  console.log(`\n── Room GLB: ${(stat.size / 1024 / 1024).toFixed(2)} MB, ${stats.tris.toLocaleString()} triangles, ${stats.verts.toLocaleString()} vertices ──`);
  check('room', 'valid glTF 2.0 GLB header', version === 2 && totalLength === stat.size, `version=${version}, length=${totalLength}, file=${stat.size}`);
  check('room', 'binary chunk present', binLength > 0, `${(binLength / 1024 / 1024).toFixed(2)} MB`);
  check('room', 'no external texture URIs', embeddedImages(json), `${json.images?.length ?? 0} images embedded`);
  check('room', 'no Draco compression', !(json.extensionsRequired ?? []).includes('KHR_draco_mesh_compression'));
  check('room', 'no cameras or lights exported', (json.cameras?.length ?? 0) === 0 && Object.values(json.extensions ?? {}).every((v) => !v?.lights), `cameras=${json.cameras?.length ?? 0}`);
  for (const name of ['Device_CeilingLight', 'Device_FloorLamp', 'Device_AC', 'Device_TV_Screen', 'Curtain_Left', 'Curtain_Right']) {
    check('room', `node ${name}`, names.has(name));
  }
  for (const name of ['M_MainLightGlow', 'M_FloorLampGlow', 'M_TV_Screen']) {
    check('room', `material ${name}`, matSet.has(name));
  }
  check('room', 'reasonable material count', mats.length >= 10 && mats.length <= 80, `${mats.length} materials`);
  check('room', 'triangle budget within 150k–900k', stats.tris >= 150_000 && stats.tris <= 900_000, `${stats.tris.toLocaleString()}`);
  check('room', 'scene size within 60 MB budget', stat.size <= 60 * 1024 * 1024, `${(stat.size / 1024 / 1024).toFixed(2)} MB`);
  return {
    file,
    bytes: stat.size,
    mb: Number((stat.size / 1024 / 1024).toFixed(2)),
    meshes: json.meshes?.length ?? 0,
    nodes: nodes.length,
    materials: mats,
    images: json.images?.length ?? 0,
    animations: json.animations?.length ?? 0,
    triangles: stats.tris,
    vertices: stats.verts,
    requiredNodes: ['Device_CeilingLight', 'Device_FloorLamp', 'Device_AC', 'Device_TV_Screen', 'Curtain_Left', 'Curtain_Right'].reduce(
      (acc, name) => ({ ...acc, [name]: names.has(name) }),
      {},
    ),
    materialChecks: ['M_MainLightGlow', 'M_FloorLampGlow', 'M_TV_Screen'].reduce(
      (acc, name) => ({ ...acc, [name]: matSet.has(name) }),
      {},
    ),
  };
}

async function validatePerson() {
  const file = 'public/assets/character/person.glb';
  const stat = await fs.stat(file);
  const { json } = await readGlb(file);
  const nodes = json.nodes ?? [];
  const names = new Set(nodes.map((n) => n.name));
  const mats = materialNames(json);
  const stats = countTriangles(json);
  const durations = animationDurations(json);
  const roots = (json.scenes?.[0]?.nodes ?? []).map((i) => nodes[i]?.name);
  console.log(`\n── Person GLB: ${(stat.size / 1024 / 1024).toFixed(2)} MB, ${stats.tris.toLocaleString()} triangles, ${json.skins?.[0]?.joints?.length ?? 0} joints ──`);
  check('person', 'root Person_Main', roots.includes('Person_Main'), `roots=${roots.join(', ')}`);
  check('person', 'skin with joints present', (json.skins?.length ?? 0) >= 1 && (json.skins?.[0]?.joints?.length ?? 0) >= 15, `${json.skins?.length ?? 0} skin(s), ${json.skins?.[0]?.joints?.length ?? 0} joints`);
  for (const clip of ['Idle', 'Walk', 'Sit', 'StandUp']) {
    check('person', `animation ${clip}`, Boolean(durations[clip]), `${durations[clip] ?? 0}s`);
  }
  check('person', 'optional SitIdle animation', Boolean(durations.SitIdle), `${durations.SitIdle ?? 0}s`);
  check('person', 'no external texture URIs', embeddedImages(json), `${json.images?.length ?? 0} images embedded`);
  check('person', 'no Draco compression', !(json.extensionsRequired ?? []).includes('KHR_draco_mesh_compression'));
  check('person', 'triangle budget within 10k–80k', stats.tris >= 10_000 && stats.tris <= 80_000, `${stats.tris.toLocaleString()}`);
  check('person', 'size within 12 MB budget', stat.size <= 12 * 1024 * 1024, `${(stat.size / 1024 / 1024).toFixed(2)} MB`);
  check('person', 'multiple material regions', mats.length >= 4, `${mats.length} materials`);
  return {
    file,
    bytes: stat.size,
    mb: Number((stat.size / 1024 / 1024).toFixed(2)),
    root: roots,
    joints: json.skins?.[0]?.joints?.length ?? 0,
    meshes: json.meshes?.length ?? 0,
    materials: mats,
    images: json.images?.length ?? 0,
    triangles: stats.tris,
    vertices: stats.verts,
    animations: durations,
  };
}

async function main() {
  const room = await validateRoom();
  const person = await validatePerson();
  const failed = checks.filter((c) => !c.passed);
  const result = {
    validatedAt: new Date().toISOString(),
    passed: failed.length === 0,
    failedCount: failed.length,
    totalChecks: checks.length,
    checks,
    room,
    person,
  };
  await fs.mkdir('docs', { recursive: true });
  await fs.writeFile('docs/asset-validation.json', JSON.stringify(result, null, 2), 'utf8');
  console.log(`\n${failed.length === 0 ? 'ALL ASSET CHECKS PASSED' : `${failed.length} ASSET CHECK(S) FAILED`} · ${checks.length} checks`);
  if (failed.length) process.exitCode = 1;
}

await main();
