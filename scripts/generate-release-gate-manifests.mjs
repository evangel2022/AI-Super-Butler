#!/usr/bin/env node
/**
 * ASB-RELEASE-GATE-001: builds LICENSE_MANIFEST.json, CycloneDX SBOM and
 * RELEASE_FILE_MANIFEST.json from actual files/inventory (no network).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = process.cwd();
const OUT = 'docs/release-gate';
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const md5b64 = (file) => crypto.createHash('md5').update(fs.readFileSync(file)).digest('base64');
const size = (file) => fs.statSync(file).size;
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const walk = (dir, out = []) => {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
};
const rel = (file) => file.replaceAll('\\', '/');
const now = new Date().toISOString();
const npmSummary = readJson(`${OUT}/raw/npm-license-summary.json`);
const npmAll = readJson(`${OUT}/raw/pnpm-licenses-all.json`);
const npmProd = readJson(`${OUT}/raw/pnpm-licenses-prod.json`);
const manifest = readJson('public/models/p1/manifest.json');
const poseMeta = readJson(`${OUT}/raw/gcs-pose-metadata.json`).items[0];
const detMeta = readJson(`${OUT}/raw/gcs-efficientdet-metadata.json`).items[0];
const gcsCards = readJson(`${OUT}/raw/gcs-mediapipe-assets-models.json`).items.map((i) => i.name);

// ---------- asset inventory ----------
const publicAssets = walk('public').map((f) => rel(f)).sort();
const assetComponents = [];
for (const file of publicAssets) {
  if (file === 'public/models/p1/manifest.json') continue;
  const entry = { path: file, bytes: size(file), sha256: sha256(file) };
  if (file.startsWith('public/models/p1/')) {
    Object.assign(entry, {
      type: 'model-weight',
      id: 'pose_landmarker_lite',
      version: 'float16/latest (official MediaPipe asset; file generation 1682624738331272)',
      license: 'Apache-2.0',
      sourceUrl: manifest.models.pose.sourceUrl,
      evidence: ['docs/release-gate/licenses/Model-Card-BlazePose-GHUM-3D.pdf', 'docs/release-gate/licenses/BlazePose-model-card-extract.txt', 'docs/release-gate/licenses/Apache-2.0.txt', `${OUT}/raw/gcs-pose-metadata.json`],
      evidenceUrls: ['https://storage.googleapis.com/mediapipe-assets/Model%20Card%20BlazePose%20GHUM%203D.pdf', 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task'],
      redistributionConditions: 'Apache-2.0: retain copyright/license/NOTICE; include official model card + Apache text; state modifications (none; MD5 matches official GCS object). Model card: single-person, entertainment-oriented, not life-critical; do not claim medical/safety use.',
      modifications: 'none; byte-identical to official GCS object (MD5 check)',
      provenanceCheck: { localMd5Base64: md5b64(file), officialGcsMd5Base64: poseMeta.md5Hash, match: md5b64(file) === poseMeta.md5Hash },
    });
  } else if (file.startsWith('public/wasm/p1/')) {
    Object.assign(entry, {
      type: 'wasm-runtime',
      id: path.basename(file),
      version: '@mediapipe/tasks-vision@0.10.17',
      license: 'Apache-2.0',
      sourceUrl: 'npm @mediapipe/tasks-vision@0.10.17 package (wasm/ directory)',
      evidence: ['docs/release-gate/licenses/npm/mediapipe__tasks-vision@0.10.17/SOURCE.json', 'docs/release-gate/licenses/Apache-2.0.txt'],
      redistributionConditions: 'Apache-2.0; include Apache-2.0 text + NOTICE; unmodified copy from official npm package.',
      modifications: 'none; byte-identical to node_modules/@mediapipe/tasks-vision/wasm copy',
      provenanceCheck: { matchesNpmPackage: fs.existsSync(`node_modules/@mediapipe/tasks-vision/wasm/${path.basename(file)}`) && sha256(file) === sha256(`node_modules/@mediapipe/tasks-vision/wasm/${path.basename(file)}`) },
    });
  } else if (file.startsWith('public/assets/hdri/')) {
    Object.assign(entry, {
      type: 'hdri',
      license: 'CC0-1.0',
      source: file.includes('day') ? 'Poly Haven garden_nook (Dimitrios Savva / Jarod Guest)' : 'Poly Haven rogland_clear_night (Greg Zaal)',
      evidence: ['docs/ASSET_SOURCES.md', `${OUT}/raw/ASSET_SOURCES.md`, `${OUT}/raw/polyhaven_manifest.json`],
      evidenceUrls: [file.includes('day') ? 'https://polyhaven.com/a/garden_nook' : 'https://polyhaven.com/a/rogland_clear_night', 'https://polyhaven.com/license'],
      redistributionConditions: 'CC0 1.0: no attribution required; provenance recorded; original HDRI file.',
    });
  } else if (file.startsWith('public/assets/')) {
    Object.assign(entry, {
      type: '3d-asset-or-texture',
      license: 'Project MIT (original geometry/textures) or CC0-1.0 (Poly Haven-derived textures); see docs/ASSET_SOURCES.md',
      source: 'Project-original Blender procedural models/textures; Poly Haven CC0 source textures recolored/composited (manifest in raw/polyhaven_manifest.json)',
      evidence: ['docs/ASSET_SOURCES.md', `${OUT}/raw/ASSET_SOURCES.md`, `${OUT}/raw/ASSETS_ROOM.md`, `${OUT}/raw/ASSETS_PERSON.md`, `${OUT}/raw/polyhaven_manifest.json`],
      evidenceUrls: ['https://polyhaven.com/license'],
      redistributionConditions: 'Project MIT for original parts; CC0 1.0 for Poly Haven-derived parts (no attribution required; sources recorded). No external paid/stock 3D models.',
    });
  } else {
    Object.assign(entry, { type: 'favicon', license: 'Project MIT', source: 'project-original SVG', evidence: ['LICENSE'] });
  }
  assetComponents.push(entry);
}

// ---------- LICENSE_MANIFEST ----------
const licenseManifest = {
  schema: 'asb.release-gate.license-manifest.v1',
  task: 'ASB-RELEASE-GATE-001',
  generatedAt: now,
  project: { name: 'AI Super Butler', license: 'MIT', licenseFile: 'LICENSE', repository: 'https://github.com/evangel2022/AI-Super-Butler.git', note: 'Repository URL supplied by user; no Git remote/push was performed.' },
  policy: 'Public release package contains only assets with clear redistribution terms. Unconfirmed per-weight detector evidence -> removed. Mixkit stock footage -> excluded from public package, local QA only.',
  summary: {
    npmPackages: npmSummary.packageCount,
    npmProductionPackages: npmSummary.productionPackageCount,
    npmLicenseCounts: npmSummary.licenseCounts,
    npmCanonicalTemplateFallbacks: npmSummary.packagesUsingCanonicalTemplate,
    publicModelWeights: 1,
    publicWasmFiles: 4,
    publicAssetFilesIncludingModelWasm: assetComponents.length,
    excludedAssets: 1,
    localOnlyFixtures: 6,
    fullNoticeBundle: 'docs/release-gate/licenses/THIRD_PARTY_NOTICES_FULL.md',
    fullNoticeBundleBytes: size('docs/release-gate/licenses/THIRD_PARTY_NOTICES_FULL.md'),
  },
  projectLicense: { spdx: 'MIT', file: 'LICENSE', sha256: sha256('LICENSE'), redistribution: 'MIT: retain copyright + permission notice; no trademark grant.' },
  npm: {
    inventory: { all: `${OUT}/raw/pnpm-licenses-all.json`, production: `${OUT}/raw/pnpm-licenses-prod.json`, summary: `${OUT}/raw/npm-license-summary.json` },
    completeNoticeBundle: 'docs/release-gate/licenses/THIRD_PARTY_NOTICES_FULL.md',
    perPackageDir: 'docs/release-gate/licenses/npm/<pkg>@<version>/',
    note: 'All 160 installed packages have a license text in the bundle. 157 license files came from installed packages, 1 from an official npm tarball, 6 are canonical license templates because the published tarball contains no LICENSE file (provenance and attribution recorded per package; Apache-2.0 text for @mediapipe/tasks-vision + draco3d; MIT for the 4 MIT packages).',
    packages: npmSummary.packages,
  },
  fonts: [
    { package: '@fontsource-variable/manrope', version: '5.3.2', license: 'OFL-1.1', evidence: ['docs/release-gate/licenses/OFL-Manrope.txt'], redistribution: 'SIL OFL 1.1; bundled via @fontsource; do not sell fonts standalone.' },
    { package: '@fontsource/instrument-serif', version: '5.3.1', license: 'OFL-1.1', evidence: ['docs/release-gate/licenses/OFL-InstrumentSerif.txt'], redistribution: 'SIL OFL 1.1; bundled via @fontsource; do not sell fonts standalone.' },
  ],
  publicAssets: assetComponents,
  excludedAssets: [
    {
      id: 'efficientdet_lite0',
      bytes: detMeta.size ? Number(detMeta.size) : 7254339,
      sha256: sha256('.tools/release-excluded/efficientdet_lite0.tflite'),
      md5Base64: md5b64('.tools/release-excluded/efficientdet_lite0.tflite'),
      officialGcsMd5Base64: detMeta.md5Hash,
      provenanceMatch: md5b64('.tools/release-excluded/efficientdet_lite0.tflite') === detMeta.md5Hash,
      sourceUrl: manifest.excludedAssets?.[0]?.sourceUrl ?? 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/latest/efficientdet_lite0.tflite',
      evidence: [`${OUT}/raw/gcs-efficientdet-metadata.json`, `${OUT}/raw/gcs-mediapipe-assets-models.json`, `${OUT}/raw/google-object-detector-doc.txt`],
      finding: 'No standalone EfficientDet-Lite model card exists in the official mediapipe-assets bucket (9 cards listed, none for EfficientDet); official Google object-detector docs describe the model but state no weight license; GCS object metadata has no license field; npm package license is not a weight license. Secondary redistributors claim Apache-2.0 but that is not sufficient primary evidence. Therefore the weight was removed from the public release and the app made pose-only.',
      action: 'Deleted from public/models/p1 (moved to .tools/release-excluded/, excluded from fingerprint/package); manifest.models no longer contains detector; worker no longer imports ObjectDetector; PRD-02/1080p E2E and manifest tests updated; full regression run.',
      localIsolatedPath: '.tools/release-excluded/efficientdet_lite0.tflite (not distributed, excluded from release staging)',
      redistributionAllowedInPublicPackage: false,
    },
  ],
  localOnlyExcluded: {
    reason: 'Mixkit Stock Video Free License permits project use/distribution but not standalone/stock redistribution; public-repo inclusion is legally ambiguous without counsel. Conservative release decision: exclude all six clips and all derived clips/screenshots from public package and git; keep only on this local machine for QA.',
    licenseEvidence: ['docs/release-gate/licenses/Mixkit-Stock-Video-Free-License.html', 'docs/release-gate/licenses/Mixkit-User-Terms.txt', 'tests/fixtures/p1/real/SOURCES.md'],
    files: (manifest.localOnlyExcludedFixtures ?? []).map((f) => ({ ...f, localOnly: true, publicRelease: false })),
    screenshotsExcluded: ['docs/p1/screenshots/p1.2-1.4/**', 'docs/product-readiness/screenshots/**', 'docs/release-gate/screenshots/**', 'docs/p1/screenshots/** (any stock-frame view)'],
    note: 'Real-clip E2E/perf/soak scripts skip or are documented as local-only in a clean public checkout; synthetic P1.1 fixtures and unit tests remain public.',
  },
  trademarkAndBrand: {
    status: 'factual review only; no trademark search/registration/clearance was performed; no license or endorsement implied',
    observations: ['"AI Super Butler" is used as the project name; no claim of registered trademark.', 'MediaPipe, Google, Chrome, Mixkit, Poly Haven, React, Three.js and other names are third-party marks used only factually.', 'No use of logos/endorsements; README does not claim partnership.', 'A qualified trademark search/opinion is recommended before commercial launch.'],
    action: 'Recorded as non-blocking release risk in reports; no branding change requested; no trademark license claimed.',
  },
  residualLicenseQuestions: [],
  notes: ['No open unconfirmed license item remains in the public release package; EfficientDet removed, Mixkit excluded.', 'Canonical license templates for 6 npm packages are provenance-marked; legal teams may request upstream license files for those packages (links/provenance in each SOURCE.json).', 'This is an engineering audit, not legal advice; counsel review is recommended before commercial launch.'],
};
fs.writeFileSync(`${OUT}/LICENSE_MANIFEST.json`, JSON.stringify(licenseManifest, null, 2));

// ---------- SBOM (CycloneDX 1.5 component inventory) ----------
const npmComponents = [];
for (const [license, arr] of Object.entries(npmAll)) {
  for (const pkg of arr) {
    const ver = pkg.versions?.[0] ?? '0.0.0';
    const key = `${pkg.name}@${ver}`;
    const isProd = Object.values(npmProd).flat().some((p) => p.name === pkg.name && p.versions?.includes(ver));
    npmComponents.push({
      type: 'library',
      'bom-ref': `npm:${key}`,
      name: pkg.name,
      version: ver,
      scope: isProd ? 'required' : 'optional',
      licenses: [{ expression: pkg.license ?? license }],
      purl: `pkg:npm/${encodeURIComponent(pkg.name)}@${ver}`,
      properties: [{ name: 'asb:dependencyScope', value: isProd ? 'production' : 'development/transitive-non-prod' }, { name: 'asb:licenseEvidence', value: `docs/release-gate/licenses/npm/${pkg.name.replace(/^@/, '').replace(/[\\/]/g, '__')}@${ver}/SOURCE.json` }],
    });
  }
}
const publicAssetComponents = assetComponents.map((a) => ({
  type: a.type === 'model-weight' ? 'machine-learning-model' : a.type === 'wasm-runtime' ? 'library' : 'file',
  'bom-ref': `asset:${a.path}`,
  name: path.basename(a.path),
  version: a.version ?? 'n/a',
  licenses: [{ expression: a.license.startsWith('Project MIT') ? 'MIT' : a.license.startsWith('Apache') ? 'Apache-2.0' : a.license.startsWith('CC0') ? 'CC0-1.0' : 'MIT OR CC0-1.0' }],
  hashes: [{ alg: 'SHA-256', content: a.sha256 }],
  properties: [{ name: 'asb:path', value: a.path }, { name: 'asb:redistribution', value: a.redistributionConditions ?? '' }],
}));
const sbom = {
  bomFormat: 'CycloneDX',
  specVersion: '1.5',
  serialNumber: `urn:uuid:${crypto.randomUUID()}`,
  version: 1,
  metadata: {
    timestamp: now,
    tools: [{ vendor: 'ASB-RELEASE-GATE-001', name: 'scripts/generate-release-gate-manifests.mjs', version: '1.0.0' }],
    component: { type: 'application', 'bom-ref': 'asb-app', name: 'AI Super Butler', version: '1.0.0-release-gate', licenses: [{ expression: 'MIT' }], properties: [{ name: 'asb:task', value: 'ASB-RELEASE-GATE-001' }] },
    properties: [
      { name: 'asb:scope', value: 'Release component inventory for public package: 160 npm packages (65 production, 95 dev/transitive-non-prod), 1 pose model, 4 WASM files, fonts via @fontsource, original/CC0 assets. EfficientDet-Lite0 and Mixkit clips excluded (see LICENSE_MANIFEST.json).' },
      { name: 'asb:note', value: 'Component inventory SBOM (CycloneDX 1.5). Dependency edges are direct production dependencies only; full npm package lock is pnpm-lock.yaml. Dev/transitive-non-prod components are marked scope=optional. No excluded asset is listed.' },
    ],
  },
  components: [
    ...npmComponents,
    ...publicAssetComponents,
    { type: 'file', 'bom-ref': 'asset:public/models/p1/manifest.json', name: 'manifest.json', version: 'n/a', licenses: [{ expression: 'MIT' }], hashes: [{ alg: 'SHA-256', content: sha256('public/models/p1/manifest.json') }], properties: [{ name: 'asb:path', value: 'public/models/p1/manifest.json' }] },
  ],
  dependencies: [
    { ref: 'asb-app', dependsOn: npmComponents.filter((c) => c.scope === 'required').map((c) => c['bom-ref']) },
  ],
};
fs.mkdirSync(`${OUT}/sbom`, { recursive: true });
fs.writeFileSync(`${OUT}/sbom/asb-release-sbom.cdx.json`, JSON.stringify(sbom, null, 2));

// ---------- RELEASE_FILE_MANIFEST ----------
const ALWAYS_EXCLUDE_DIRS = ['.tools', 'node_modules', 'dist', 'test-results', 'playwright-report', '.playwright', '.git'];
const exclusions = [];
const included = [];
function classify(relPath) {
  if (relPath === `${OUT}/RELEASE_FILE_MANIFEST.json`) return { include: false, category: 'manifest-self', reason: 'manifest itself; copied verbatim into staging but not self-hashed' };
  if (ALWAYS_EXCLUDE_DIRS.some((d) => relPath === d || relPath.startsWith(`${d}/`))) return { include: false, category: 'build/local-cache', reason: 'local cache, build output or test artifact; never published' };
  if (relPath.startsWith('docs/p1/') || relPath.startsWith('docs/p1-audit/')) return { include: false, category: 'local-audit-evidence', reason: 'historical stage evidence/stock screenshots/logs; kept local; not part of public release package' };
  if (relPath.startsWith('docs/product-readiness/')) return { include: false, category: 'local-audit-evidence', reason: 'previous stage evidence incl. stock-frame screenshots; kept local; not part of public release package' };
  if (relPath.startsWith('docs/README-POLISH-001/')) return { include: false, category: 'local-milestone-evidence', reason: 'README polish milestone report and before/after fingerprints are local evidence; public README landing pages and docs/media/readme are included' };
  if (relPath.startsWith('docs/PUBLIC-RELEASE-001/')) return { include: false, category: 'local-milestone-evidence', reason: 'public release milestone report, release manifest, checksums and verification records are local evidence; not part of the source package' };
  if (relPath.startsWith('docs/previews/') || relPath.startsWith('docs/screenshots/')) return { include: false, category: 'local-audit-evidence', reason: 'local render/runtime screenshots retained for local audit only' };
  if (relPath.startsWith(`${OUT}/logs/`) || relPath.startsWith(`${OUT}/raw/`) || relPath.startsWith(`${OUT}/screenshots/`)) return { include: false, category: 'local-audit-evidence', reason: 'raw logs/evidence/screenshots may contain local environment or stock frames; kept local (published reports summarize them)' };
  if (relPath === `${OUT}/BASELINE_FINGERPRINT.json` || relPath === `${OUT}/FINAL_FINGERPRINT.json` || relPath === `${OUT}/CHANGED_FILES.json` || relPath === `${OUT}/FINAL_RELEASE_GATE.json` || relPath === `${OUT}/EVIDENCE_INDEX.json` || relPath === `${OUT}/EVIDENCE.json` || relPath === `${OUT}/LONG_DURATION_TEST.json` || relPath === `${OUT}/LONG_DURATION_POSTFIX.json`) return { include: false, category: 'local-audit-evidence', reason: 'machine-readable audit evidence/fingerprints kept in the local audit bundle; summary is in published reports (no private data included, but not needed in public source package)' };
  if (relPath === `${OUT}/CHANGED_FILES.md` || relPath === `${OUT}/EVIDENCE_INDEX.md`) return { include: false, category: 'local-audit-evidence', reason: 'milestone evidence index / change ledger references local-only raw evidence; kept local (published reports and README document the public package)' };
  if (relPath.startsWith('docs/release-gate/licenses/npm/')) return { include: true, category: 'license-bundle', reason: 'complete npm license texts bundle' };
  if (/^tests\/fixtures\/p1\/real\/.*\.mp4$/.test(relPath)) return { include: false, category: 'local-only-fixture', reason: 'Mixkit real/derived footage; excluded from public release per R1 (keep local QA only)' };
  if (relPath.startsWith('tools/blender/room/sources/') && !relPath.endsWith('.json')) return { include: false, category: 'local-cache', reason: 'downloaded Poly Haven source cache; CC0 but large & reproducible via scripts; manifest retained' };
  if (relPath.endsWith('.log') || relPath.endsWith('.err')) return { include: false, category: 'local-log', reason: 'local logs are evidence only; not part of public package' };
  return { include: true, category: 'public', reason: 'source, tests, public assets, public docs, license bundle, CI or manifests' };
}
for (const file of walk('.').map(rel).sort()) {
  const decision = classify(file);
  if (decision.include) {
    included.push({ path: file, bytes: size(file), sha256: sha256(file) });
  } else {
    exclusions.push({ path: file, category: decision.category, reason: decision.reason });
  }
}
const byCategory = {};
for (const e of exclusions) byCategory[e.category] = (byCategory[e.category] ?? 0) + 1;
const releaseManifest = {
  schema: 'asb.release-gate.release-file-manifest.v1',
  task: 'ASB-RELEASE-GATE-001',
  generatedAt: now,
  publicRelease: {
    stagingDirSuggested: '.tools/release-package (not distributed)',
    includeCount: included.length,
    includeBytes: included.reduce((s, e) => s + e.bytes, 0),
    excludedCount: exclusions.length,
    exclusionsByCategory: byCategory,
    policy: 'Public package = source + public assets (pose model, WASM, original/CC0 3D assets, favicon) + tests (real Mixkit clips excluded; real-clip tests skip) + public docs/reports + license bundle + SBOM/CI. Local audit evidence, raw logs, stock screenshots, Mixkit clips, EfficientDet weight and local caches are excluded.',
  },
  included,
  excluded: exclusions,
  requiredExclusions: [
    { path: 'public/models/p1/efficientdet_lite0.tflite', present: fs.existsSync('public/models/p1/efficientdet_lite0.tflite'), expected: false, note: 'moved to .tools/release-excluded' },
    { path: 'tests/fixtures/p1/real/*.mp4', present: fs.readdirSync('tests/fixtures/p1/real').filter((f) => f.endsWith('.mp4')).length, expected: 'excluded from public manifest' },
  ],
};
fs.writeFileSync(`${OUT}/RELEASE_FILE_MANIFEST.json`, JSON.stringify(releaseManifest, null, 2));

// provenance verification record
fs.writeFileSync(
  `${OUT}/raw/asset-provenance-verification.json`,
  JSON.stringify(
    {
      generatedAt: now,
      pose: { file: 'public/models/p1/pose_landmarker_lite.task', sha256: sha256('public/models/p1/pose_landmarker_lite.task'), md5Base64: md5b64('public/models/p1/pose_landmarker_lite.task'), officialGcsMd5Base64: poseMeta.md5Hash, officialGcsSize: Number(poseMeta.size), match: md5b64('public/models/p1/pose_landmarker_lite.task') === poseMeta.md5Hash },
      efficientdetArchived: { file: '.tools/release-excluded/efficientdet_lite0.tflite', sha256: sha256('.tools/release-excluded/efficientdet_lite0.tflite'), md5Base64: md5b64('.tools/release-excluded/efficientdet_lite0.tflite'), officialGcsMd5Base64: detMeta.md5Hash, match: md5b64('.tools/release-excluded/efficientdet_lite0.tflite') === detMeta.md5Hash, publicPresent: fs.existsSync('public/models/p1/efficientdet_lite0.tflite') },
      wasm: fs.readdirSync('public/wasm/p1').map((f) => ({ file: `public/wasm/p1/${f}`, sha256: sha256(`public/wasm/p1/${f}`), matchesNpmPackage: fs.existsSync(`node_modules/@mediapipe/tasks-vision/wasm/${f}`) && sha256(`public/wasm/p1/${f}`) === sha256(`node_modules/@mediapipe/tasks-vision/wasm/${f}`) })),
      officialModelCardBucketListing: gcsCards,
    },
    null,
    2,
  ),
);
console.log(JSON.stringify({ licenseManifestBytes: size(`${OUT}/LICENSE_MANIFEST.json`), sbomComponents: sbom.components.length, sbomBytes: size(`${OUT}/sbom/asb-release-sbom.cdx.json`), included: included.length, includeBytes: releaseManifest.publicRelease.includeBytes, excluded: exclusions.length, byCategory }, null, 2));
