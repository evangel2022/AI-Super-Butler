#!/usr/bin/env node
/**
 * Validates the public model/WASM manifest (pose-only after
 * ASB-RELEASE-GATE-001): presence, byte size, SHA-256 and the license-closure
 * guardrails (detector excluded from public models; Mixkit fixtures local-only,
 * never in the public manifest). Optionally verifies local-only fixtures when
 * they are present, without ever requiring or redistributing them. No network.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const manifestPath = path.join(root, 'public/models/p1/manifest.json');
const failures = [];
const checked = [];

function sha256(file) {
  const hash = createHash('sha256');
  hash.update(readFileSync(file));
  return hash.digest('hex');
}

function verify(entry, label) {
  const full = path.join(root, entry.file);
  if (!existsSync(full)) {
    failures.push(`${label}: missing ${entry.file}`);
    return;
  }
  const size = statSync(full).size;
  if (size !== entry.bytes) {
    failures.push(`${label}: size ${size} != manifest ${entry.bytes} (${entry.file})`);
  }
  const digest = sha256(full);
  if (digest.toLowerCase() !== String(entry.sha256).toLowerCase()) {
    failures.push(`${label}: sha256 ${digest} != manifest ${entry.sha256} (${entry.file})`);
  }
  checked.push({ label, file: entry.file, bytes: size, sha256: digest, ok: size === entry.bytes && digest.toLowerCase() === String(entry.sha256).toLowerCase() });
}

if (!existsSync(manifestPath)) {
  console.error('manifest missing:', manifestPath);
  process.exit(1);
}
let manifest;
try {
  manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
} catch (error) {
  console.error('manifest is not valid JSON:', error instanceof Error ? error.message : error);
  process.exit(1);
}

for (const [key, entry] of Object.entries(manifest.models ?? {})) {
  verify(entry, `model:${key}`);
  if (entry.license !== 'Apache-2.0') failures.push(`model:${key}: unexpected license ${entry.license}`);
  if (!/^https:\/\/storage\.googleapis\.com\/mediapipe-models\//.test(entry.sourceUrl ?? '')) {
    failures.push(`model:${key}: sourceUrl not an official MediaPipe artifact URL`);
  }
}
if (manifest.models?.detector || manifest.models?.efficientdet_lite0) {
  failures.push('license guard: detector weight must not be in the public model manifest (EfficientDet-Lite0 removed)');
}
if (!Array.isArray(manifest.excludedAssets) || !manifest.excludedAssets.some((entry) => entry.id === 'efficientdet_lite0')) {
  failures.push('license guard: excludedAssets must record the removed EfficientDet-Lite0 weight');
}
if ((manifest.fixtures?.files ?? []).length > 0) {
  failures.push('license guard: Mixkit fixtures must not be listed as public manifest files');
}
const localOnlyFixtures = manifest.localOnlyExcludedFixtures ?? [];
if (manifest.fixtures?.publicRelease !== 'excluded' || localOnlyFixtures.length !== 6) {
  failures.push('license guard: local-only Mixkit fixtures must be explicitly excluded (6 entries)');
}
for (const entry of manifest.wasm?.files ?? []) verify(entry, 'wasm');
// Local-only fixtures: verify hashes when present (local QA), never require them.
let localOnlyFixturesPresent = 0;
for (const entry of localOnlyFixtures) {
  const full = path.join(root, entry.file);
  if (!existsSync(full)) continue;
  localOnlyFixturesPresent += 1;
  const size = statSync(full).size;
  const digest = sha256(full);
  if (size !== entry.bytes || digest.toLowerCase() !== String(entry.sha256).toLowerCase()) {
    failures.push(`local-only fixture: size/hash mismatch for ${entry.file}`);
  }
}

for (const rel of [
  'docs/release-gate/licenses/Apache-2.0.txt',
  'docs/release-gate/licenses/Model-Card-BlazePose-GHUM-3D.pdf',
  'tests/fixtures/p1/real/SOURCES.md',
]) {
  if (!existsSync(path.join(root, rel))) failures.push(`required license/source doc missing: ${rel}`);
}

let pkg = null;
try {
  pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
} catch {
  failures.push('package.json unreadable');
}
if (pkg && pkg.dependencies?.['@mediapipe/tasks-vision'] !== '0.10.17') {
  failures.push('package.json must pin @mediapipe/tasks-vision@0.10.17');
}

const summary = {
  schema: manifest.schema,
  runtime: manifest.runtime,
  manifest: 'public/models/p1/manifest.json',
  checked: checked.length,
  localOnlyFixturesPresent,
  publicModelCount: Object.keys(manifest.models ?? {}).length,
  ok: failures.length === 0,
  failures,
  entries: checked,
};
console.log(JSON.stringify(summary, null, 2));
process.exit(failures.length === 0 ? 0 : 1);
