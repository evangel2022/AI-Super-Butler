#!/usr/bin/env node
/** Build the public release staging directory from RELEASE_FILE_MANIFEST.json.
 * Never publishes; writes only under .tools/release-package (gitignored/local). */
import fs from 'node:fs';
import path from 'node:path';

const manifest = JSON.parse(fs.readFileSync('docs/release-gate/RELEASE_FILE_MANIFEST.json', 'utf8'));
const stage = path.resolve('.tools/release-package');
const allowedRoot = path.resolve('.tools');
if (!stage.startsWith(allowedRoot + path.sep)) throw new Error('refusing unexpected staging path');
fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });
let copied = 0;
let bytes = 0;
for (const entry of manifest.included) {
  const src = path.resolve(entry.path);
  if (!src.startsWith(process.cwd() + path.sep)) throw new Error(`included path escapes repo: ${entry.path}`);
  const dest = path.join(stage, entry.path);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  copied += 1;
  bytes += entry.bytes;
}
// Copy the manifest itself (not self-hashed) and a short public-release pointer.
// Also place a copy at its canonical docs path so README links to
// docs/release-gate/RELEASE_FILE_MANIFEST.json resolve inside the public package.
fs.copyFileSync('docs/release-gate/RELEASE_FILE_MANIFEST.json', path.join(stage, 'RELEASE_FILE_MANIFEST.json'));
fs.mkdirSync(path.join(stage, 'docs/release-gate'), { recursive: true });
fs.copyFileSync('docs/release-gate/RELEASE_FILE_MANIFEST.json', path.join(stage, 'docs/release-gate/RELEASE_FILE_MANIFEST.json'));
const forbidden = [
  'public/models/p1/efficientdet_lite0.tflite',
  'tests/fixtures/p1/real/person-sit-stand-720p.mp4',
  'tests/fixtures/p1/real/person-two-720p.mp4',
  'tests/fixtures/p1/real/person-lost-reacquire-720p.mp4',
  'tests/fixtures/p1/real/person-lost-away-720p.mp4',
  'docs/p1',
  'docs/product-readiness',
];
const violations = forbidden.filter((f) => fs.existsSync(path.join(stage, f)));
if (violations.length) {
  console.error('STAGING VIOLATION:', violations);
  process.exit(1);
}
const realMp4 = fs.existsSync(path.join(stage, 'tests/fixtures/p1/real')) ? fs.readdirSync(path.join(stage, 'tests/fixtures/p1/real')).filter((f) => f.endsWith('.mp4')) : [];
if (realMp4.length) { console.error('STAGING VIOLATION: real mp4 present:', realMp4); process.exit(1); }
fs.writeFileSync(path.join(stage, 'PUBLIC_RELEASE_SCOPE.md'), `# Public release package scope\n\nGenerated from RELEASE_FILE_MANIFEST.json (ASB-RELEASE-GATE-001).\n\n- ${copied} files, ${(bytes / 1024 / 1024).toFixed(1)} MiB.\n- Included: source, public assets (PoseLandmarker Lite + WASM + original/CC0 3D assets), public tests (real Mixkit-clip tests skip without local fixtures), public docs, license bundle, SBOM, CI, manifests.\n- Excluded: EfficientDet-Lite0 weight (removed), Mixkit real/derived videos and stock-frame screenshots, local audit evidence/raw logs/fingerprints, build caches, node_modules/dist.\n- Real-model/real-clip tests and the 33-min soak require locally obtained fixtures (not in this package); see tests/fixtures/p1/real/SOURCES.md and docs/release-gate/LONG_DURATION_TEST_REPORT.md.\n- No Git operations / publishing were performed by the staging script.\n`);
console.log(JSON.stringify({ stagingDir: '.tools/release-package', copiedFiles: copied, bytes, forbiddenAbsent: violations.length === 0, realMp4Absent: realMp4.length === 0 }, null, 2));
