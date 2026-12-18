#!/usr/bin/env node
/** ASB-RELEASE-GATE-001 R1/R4: validate complete npm license bundle, manifest, SBOM and release exclusions. */
import fs from 'node:fs';
import path from 'node:path';

const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };
const read = (f) => fs.readFileSync(f, 'utf8');
const readJson = (f) => JSON.parse(read(f));
const manifest = readJson('docs/release-gate/LICENSE_MANIFEST.json');
const summary = readJson('docs/release-gate/raw/npm-license-summary.json');
const notices = read('docs/release-gate/licenses/THIRD_PARTY_NOTICES_FULL.md');
const sbom = readJson('docs/release-gate/sbom/asb-release-sbom.cdx.json');
const release = readJson('docs/release-gate/RELEASE_FILE_MANIFEST.json');
const publicManifest = readJson('public/models/p1/manifest.json');

check(summary.packageCount === 160, `expected 160 npm packages in bundle, got ${summary.packageCount}`);
check(summary.packages.every((p) => p.licenseTextId && new RegExp(`### ${p.licenseTextId} ·`).test(notices)), 'every npm package must reference a full text present in the bundle');
check(summary.packages.every((p) => notices.includes(`| ${p.name} | ${p.version} |`)), 'every npm package must appear in the notice index');
for (const pkg of summary.packages) {
  const safe = pkg.name.replace(/^@/, '').replace(/[\\/]/g, '__');
  const dir = `docs/release-gate/licenses/npm/${safe}@${pkg.version}`;
  check(fs.existsSync(path.join(dir, 'SOURCE.json')), `missing SOURCE.json for ${pkg.name}@${pkg.version}`);
  check(fs.existsSync(dir) && fs.readdirSync(dir).some((f) => /licen[cs]e/i.test(f)), `missing license text file for ${pkg.name}@${pkg.version}`);
}
check(!publicManifest.models.detector && !publicManifest.models.efficientdet_lite0, 'public model manifest must not contain detector');
check(Object.keys(publicManifest.models).join(',') === 'pose', 'public model manifest must be pose-only');
check(publicManifest.excludedAssets?.some((e) => e.id === 'efficientdet_lite0'), 'excludedAssets must record removed EfficientDet');
check(!fs.existsSync('public/models/p1/efficientdet_lite0.tflite'), 'removed EfficientDet weight must not be present in public/models');
check(publicManifest.fixtures?.publicRelease === 'excluded' && !publicManifest.fixtures?.files, 'Mixkit fixtures must be excluded from public manifest');
check(Array.isArray(publicManifest.localOnlyExcludedFixtures) && publicManifest.localOnlyExcludedFixtures.length === 6, 'six local-only Mixkit fixtures must be recorded');
check(manifest.excludedAssets?.length === 1 && manifest.excludedAssets[0].id === 'efficientdet_lite0', 'LICENSE_MANIFEST excludedAssets must record EfficientDet');
check(manifest.excludedAssets?.[0]?.provenanceMatch === true, 'archived detector hash should match official GCS metadata');
check(manifest.publicAssets?.some((a) => a.path === 'public/models/p1/pose_landmarker_lite.task' && a.provenanceCheck?.match === true), 'pose weight must match official GCS MD5');
check(manifest.publicAssets?.filter((a) => a.type === 'wasm-runtime').length === 4, 'four WASM files expected in public assets');
check(manifest.publicAssets?.filter((a) => a.type === 'wasm-runtime').every((a) => a.provenanceCheck?.matchesNpmPackage === true), 'WASM must match @mediapipe/tasks-vision package');
check(!manifest.publicAssets?.some((a) => /efficientdet/i.test(a.path)), 'EfficientDet must not be a public asset');
check(sbom.bomFormat === 'CycloneDX' && sbom.specVersion === '1.5', 'SBOM must be CycloneDX 1.5');
check(sbom.components.length >= 200, `SBOM component count too low: ${sbom.components.length}`);
check(sbom.components.filter((c) => c['bom-ref']?.startsWith('npm:')).length === 160, 'SBOM must contain all 160 npm packages');
check(!sbom.components.some((c) => /efficientdet|person-sit-stand|person-two-720p/i.test(JSON.stringify(c))), 'SBOM components must not list excluded EfficientDet or Mixkit files');
check(release.included.length > 300, 'release include list unexpectedly small');
check(!release.included.some((e) => /efficientdet_lite0\.tflite$|tests\/fixtures\/p1\/real\/.*\.mp4$/.test(e.path)), 'release manifest must exclude EfficientDet and Mixkit MP4s');
check(!release.included.some((e) => e.path.startsWith('docs/p1/') || e.path.startsWith('docs/product-readiness/')), 'local audit evidence must be excluded from public package');
check(release.included.some((e) => e.path === 'THIRD_PARTY_NOTICES.md'), 'root THIRD_PARTY_NOTICES.md must be included');
check(release.included.some((e) => e.path === 'docs/release-gate/licenses/THIRD_PARTY_NOTICES_FULL.md'), 'full notice bundle must be included');
check(release.included.some((e) => e.path === '.github/workflows/ci.yml'), 'CI workflow must be included');
check(release.included.some((e) => e.path === 'docs/release-gate/sbom/asb-release-sbom.cdx.json'), 'SBOM must be included');
check(!release.included.some((e) => /(^|\/)(\.env|id_rsa|.*\.pem|.*\.key)$/.test(e.path)), 'secret-like files must not be included');
const out = { task: 'ASB-RELEASE-GATE-001', generatedAt: new Date().toISOString(), ok: failures.length === 0, failures, checks: { npmPackages: summary.packageCount, production: summary.productionPackageCount, licenseTexts: summary.textCount, canonicalTemplates: summary.packagesUsingCanonicalTemplate, sbomComponents: sbom.components.length, releaseIncluded: release.included.length, releaseExcluded: release.excluded.length } };
fs.mkdirSync('docs/release-gate/raw', { recursive: true });
fs.writeFileSync('docs/release-gate/raw/license-bundle-validation.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
process.exit(failures.length === 0 ? 0 : 1);
