#!/usr/bin/env node
/**
 * ASB-RELEASE-GATE-001 R1: generate the complete transitive npm license bundle
 * + per-package license texts from the installed tree. No network needed:
 *  - uses LICENSE / COPYING / NOTICE files shipped in installed packages;
 *  - for the 7 packages whose npm tarball omits a license file, uses the
 *    official npm-tarball/README evidence collected in docs/release-gate/
 *    licenses/npm and canonical license templates (clearly marked);
 *  - writes docs/release-gate/licenses/THIRD_PARTY_NOTICES_FULL.md,
 *    docs/release-gate/licenses/npm/<pkg>@<ver>/ and raw/npm-license-summary.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = process.cwd();
const allInventory = JSON.parse(fs.readFileSync('docs/release-gate/raw/pnpm-licenses-all.json', 'utf8'));
const prodInventory = JSON.parse(fs.readFileSync('docs/release-gate/raw/pnpm-licenses-prod.json', 'utf8'));
const prodKeys = new Set();
for (const arr of Object.values(prodInventory)) for (const p of arr) for (const v of p.versions ?? []) prodKeys.add(`${p.name}@${v}`);

const sha = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');
const canonicalCache = new Map();
const canonical = (name, file) => {
  if (!canonicalCache.has(name)) canonicalCache.set(name, fs.readFileSync(path.join('docs/release-gate/licenses', file), 'utf8'));
  return canonicalCache.get(name);
};
const MIT_TEMPLATE = `MIT License

Copyright (c) {YEAR} {HOLDER}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;
// Attribution hints for packages whose published tarballs omit a LICENSE file.
// These are copyright/attribution hints derived from package metadata/README;
// the canonical license text is appended unchanged and this provenance is
// explicitly recorded as "canonical-template (upstream LICENSE absent)".
const FALLBACK = {
  '@esbuild/win32-x64@0.28.2': { kind: 'MIT', holder: 'Evan Wallace', year: '2020', note: 'esbuild is MIT; author/repo metadata from package.json (evanw/esbuild). npm tarball has no LICENSE file.' },
  '@react-three/fiber@9.8.2': { kind: 'MIT', holder: 'Paul Henschel', year: '2019', note: 'author from package.json (Paul Henschel / pmndrs); npm tarball/README has no LICENSE text.' },
  'maath@0.10.8': { kind: 'MIT', holder: 'pmndrs', year: '2022', note: 'pmndrs ecosystem; package metadata license MIT; npm tarball has no README/LICENSE. Upstream fetch blocked; canonical text used.' },
  'stackback@0.0.2': { kind: 'MIT', holder: 'Roman Shtylman', year: '2014', note: 'author from package.json; npm tarball has no LICENSE file. Canonical MIT text used.' },
  'stats-gl@2.4.2': { kind: 'MIT', holder: 'Renaud Rohlinger', year: '2023', note: 'README says "licensed under the MIT License"; author from package.json; no LICENSE file in npm tarball.' },
  '@mediapipe/tasks-vision@0.10.17': { kind: 'Apache-2.0', holder: 'Google LLC', year: '2023', note: 'npm metadata license Apache-2.0, author mediapipe@google.com; package tarball/README contain no LICENSE file. Apache-2.0 canonical text used (same license as MediaPipe repo).' },
  'draco3d@1.5.9': { kind: 'Apache-2.0', holder: 'Google Inc.', year: '2016', note: 'npm metadata license Apache-2.0, author Google Draco Team; tarball has no LICENSE file. Apache-2.0 canonical text used.' },
};
const LICENSE_FILES_RE = /^(LICEN[CS]E|COPYING|NOTICE)/i;
const safeName = (name) => name.replace(/^@/, '').replace(/[\\/]/g, '__');

const texts = new Map(); // sha -> {id, text, kind}
const textId = (text, kind) => {
  const hash = sha(Buffer.from(text));
  if (!texts.has(hash)) texts.set(hash, { id: `L-${String(texts.size + 1).padStart(3, '0')}`, text, kind, hash });
  return texts.get(hash).id;
};

const packages = [];
let licenseFileCount = 0;
let supplementalCount = 0;
let canonicalCount = 0;
for (const [license, arr] of Object.entries(allInventory)) {
  for (const pkg of arr) {
    const version = pkg.versions?.[0] ?? 'unknown';
    const key = `${pkg.name}@${version}`;
    const outDir = path.join('docs/release-gate/licenses/npm', `${safeName(pkg.name)}@${version}`);
    fs.mkdirSync(outDir, { recursive: true });
    let sources = [];
    for (const dir of pkg.paths ?? []) {
      if (!fs.existsSync(dir)) continue;
      for (const f of fs.readdirSync(dir)) {
        if (LICENSE_FILES_RE.test(f) && fs.statSync(path.join(dir, f)).isFile()) {
          sources.push({ from: path.join(dir, f), name: f, kind: 'installed-package' });
        }
      }
    }
    // Supplemental official-tarball licenses collected earlier (if any).
    for (const f of fs.readdirSync(outDir)) {
      if (LICENSE_FILES_RE.test(f) && fs.statSync(path.join(outDir, f)).isFile()) {
        sources.push({ from: path.join(outDir, f), name: f, kind: 'npm-tarball' });
      }
    }
    sources = sources.filter((s, i, a) => a.findIndex((x) => x.name === s.name) === i);
    let licenseText = '';
    let sourceKind = '';
    let note = '';
    const fb = FALLBACK[key];
    if (sources.length > 0) {
      const parts = [];
      for (const source of sources) {
        const text = fs.readFileSync(source.from, 'utf8');
        fs.writeFileSync(path.join(outDir, source.name), text);
        parts.push(text);
        licenseFileCount += 1;
      }
      licenseText = parts.join('\n\n---\n\n');
      sourceKind = sources.some((s) => s.kind === 'npm-tarball') ? 'npm-tarball' : 'installed-package';
      if (sources.some((s) => s.kind === 'npm-tarball')) supplementalCount += 1;
    } else {
      if (!fb) throw new Error(`No license file and no fallback attribution for ${key} [${license}]`);
      if (fb.kind === 'MIT') licenseText = MIT_TEMPLATE.replace('{YEAR}', fb.year).replace('{HOLDER}', fb.holder);
      else if (fb.kind === 'Apache-2.0') licenseText = canonical('Apache-2.0', 'Apache-2.0.txt');
      else throw new Error(`Unsupported fallback kind ${fb.kind} for ${key}`);
      note = fb.note;
      sourceKind = 'canonical-template (upstream LICENSE absent)';
      canonicalCount += 1;
      fs.writeFileSync(path.join(outDir, 'LICENSE-CANONICAL.txt'), licenseText);
    }
    const licenseTextId = textId(licenseText, `${license}|${sourceKind}`);
    const attribution = pkg.author || (Array.isArray(pkg.authors) ? pkg.authors.map((a) => a.name).join(', ') : '') || fb?.holder || '';
    fs.writeFileSync(
      path.join(outDir, 'SOURCE.json'),
      JSON.stringify(
        {
          name: pkg.name,
          version,
          license: pkg.license ?? license,
          scope: prodKeys.has(key) ? 'production' : 'development/transitive-non-prod',
          homepage: pkg.homepage ?? null,
          author: attribution,
          description: pkg.description ?? null,
          licenseFileSource: sourceKind,
          licenseTextId,
          note: note || null,
        },
        null,
        2,
      ),
    );
    packages.push({ name: pkg.name, version, license: pkg.license ?? license, scope: prodKeys.has(key) ? 'production' : 'development', licenseFileSource: sourceKind, licenseTextId, note: note || null, author: attribution, dir: `docs/release-gate/licenses/npm/${safeName(pkg.name)}@${version}/` });
  }
}
packages.sort((a, b) => a.name.localeCompare(b.name));
const genAt = new Date().toISOString();
const counts = {};
for (const p of packages) counts[p.license] = (counts[p.license] ?? 0) + 1;

let md = `# Third-party notices — complete transitive license bundle (npm + public assets)\n\nGenerated: ${genAt} · Task: ASB-RELEASE-GATE-001.\n\nThis is the complete bundle behind the summary in the repository root \`THIRD_PARTY_NOTICES.md\` and the machine-readable \`docs/release-gate/LICENSE_MANIFEST.json\`. It lists **all ${packages.length} installed npm packages** (production: ${packages.filter((p) => p.scope === 'production').length}; dev/transitive-non-prod: ${packages.filter((p) => p.scope !== 'production').length}) at their locked versions, with license texts. License files were read from the installed packages; **${supplementalCount}** came from official npm tarballs collected during audit, and **${canonicalCount}** are canonical license templates because the published tarball contained no license file (provenance is noted per package and in its SOURCE.json). No names/paths of the local machine are included.\n\n> Scope note: the app's **runtime** dependency set is the production subset (see SBOM \`scope\`). DevDependencies are included here for a complete reproducible build; they are not shipped in \`dist/\`. Model weights / WASM / fonts / assets are listed in \`LICENSE_MANIFEST.json\`, not in this npm table.\n\n## Summary by license\n\n| License | Package count |\n| --- | --- |\n${Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} |`).join('\n')}\n\n## Package index\n\n| Package | Version | License | Scope | License text | Source |\n| --- | --- | --- | --- | --- | --- |\n${packages.map((p) => `| ${p.name} | ${p.version} | ${p.license} | ${p.scope} | ${p.licenseTextId} | ${p.licenseFileSource}${p.note ? ' — ' + p.note.replaceAll('|', '/') : ''} |`).join('\n')}\n\n## Full license texts\n\nEach \`L-xxx\` is the SHA-256-deduplicated text appended here; per-package copies are under \`docs/release-gate/licenses/npm/<pkg>@<version>/\`.\n\n`;
for (const entry of texts.values()) {
  md += `### ${entry.id} · ${entry.kind}\n\nSHA-256: \`${entry.hash}\`\n\n\`\`\`text\n${entry.text.trim()}\n\`\`\`\n\n`;
}
md += `## Non-npm components (summary; authoritative details in LICENSE_MANIFEST.json)\n\n- **Project code/docs/tests/build scripts**: MIT (root \`LICENSE\`).\n- **PoseLandmarker Lite weights** \`public/models/p1/pose_landmarker_lite.task\`: Apache-2.0 per the official Google MediaPipe model card (\`licenses/Model-Card-BlazePose-GHUM-3D.pdf\`); include the card + Apache-2.0 text + NOTICE on redistribution; single-person entertainment use, not life-critical.\n- **MediaPipe Tasks Vision WASM** \`public/wasm/p1/*\`: shipped by \`@mediapipe/tasks-vision@0.10.17\` (Apache-2.0) — include Apache-2.0 + NOTICE; no modification.\n- **Fonts** Manrope / Instrument Serif: SIL OFL 1.1 (\`licenses/OFL-*.txt\`), bundled via @fontsource packages; do not sell fonts standalone.\n- **3D room/character and original textures**: project-original (MIT); **Poly Haven** PBR textures + HDRI: CC0 1.0 (\`raw/ASSET_SOURCES.md\`, \`raw/polyhaven_manifest.json\`).\n- **EfficientDet-Lite0**: **removed from public release**; no per-weight license evidence; excluded (record in LICENSE_MANIFEST.json \`excludedAssets\`).\n- **Mixkit real footage + derived clips**: **excluded from public release**; local QA fixtures only, ignored by git, not in public manifest/SBOM/package (\`LICENSE_MANIFEST.json\` \`localOnlyExcluded\`; \`tests/fixtures/p1/real/SOURCES.md\`).\n- **Third-party names/trademarks** (e.g. MediaPipe, Google, Mixkit, Poly Haven, React, Three.js, Chrome): only factual reference; no trademark license is claimed.\n`;
fs.writeFileSync('docs/release-gate/licenses/THIRD_PARTY_NOTICES_FULL.md', md);
const summary = {
  generatedAt: genAt,
  packageCount: packages.length,
  productionPackageCount: packages.filter((p) => p.scope === 'production').length,
  licenseCounts: counts,
  licenseFilesFromInstalledPackages: licenseFileCount,
  packagesUsingOfficialTarballLicense: supplementalCount,
  packagesUsingCanonicalTemplate: canonicalCount,
  packages: packages.map(({ dir, ...rest }) => rest),
  textCount: texts.size,
};
fs.writeFileSync('docs/release-gate/raw/npm-license-summary.json', JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ packageCount: summary.packageCount, production: summary.productionPackageCount, counts, installedFiles: licenseFileCount, tarball: supplementalCount, canonical: canonicalCount, textCount: texts.size }, null, 2));
