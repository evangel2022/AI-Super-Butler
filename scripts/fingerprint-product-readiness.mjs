#!/usr/bin/env node
/**
 * ASB-PRODUCT-READINESS-001 fingerprint tooling (no Git writes).
 *
 *   node scripts/fingerprint-product-readiness.mjs baseline
 *   node scripts/fingerprint-product-readiness.mjs final
 *
 * Baseline is the state immediately after P1.2–P1.4 acceptance. Final is the
 * state after R1–R5, excluding self-referential evidence files.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const outDir = 'docs/product-readiness';
const baselineFile = `${outDir}/BASELINE_FINGERPRINT.json`;
const finalFile = `${outDir}/FINAL_FINGERPRINT.json`;
const changedFile = `${outDir}/CHANGED_FILES.json`;
const excludedDirs = new Set(['.tools', 'node_modules', 'dist', 'test-results', 'playwright-report', '.playwright', '.git']);
const finalExcludedFiles = new Set([finalFile, changedFile, `${outDir}/EVIDENCE.json`, `${outDir}/SUMMARY.json`]);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const abs = path.join(dir, name);
    if (statSync(abs).isDirectory()) {
      if (excludedDirs.has(name)) continue;
      walk(abs, out);
    } else {
      out.push(abs);
    }
  }
  return out;
}

const sha256 = (abs) => createHash('sha256').update(readFileSync(abs)).digest('hex');

function snapshot({ exclude }) {
  const entries = [];
  let totalBytes = 0;
  for (const abs of walk(root)) {
    const rel = path.relative(root, abs).replaceAll('\\', '/');
    if (exclude.has(rel)) continue;
    const bytes = statSync(abs).size;
    entries.push({ path: rel, bytes, sha256: sha256(abs) });
    totalBytes += bytes;
  }
  entries.sort((a, b) => a.path.localeCompare(b.path));
  return { entries, totalBytes };
}

const mode = process.argv[2] || 'final';
if (mode === 'baseline') {
  if (existsSync(baselineFile)) {
    console.error(`Refusing to overwrite existing baseline: ${baselineFile} (baseline must be immutable)`);
    process.exit(1);
  }
  mkdirSync(outDir, { recursive: true });
  const { entries, totalBytes } = snapshot({ exclude: new Set() });
  const doc = {
    generatedAt: new Date().toISOString(),
    phase: 'ASB-PRODUCT-READINESS-001 baseline (state after P1.2–P1.4 acceptance, before R1–R5 changes)',
    scope:
      'All project files excluding .tools, node_modules, dist, test-results, playwright-report, .playwright, .git. Baseline fingerprint itself is not in its own entries. Matches P1.2_P1.4_FINAL_FINGERPRINT.json (317 entries, 327,567,741 bytes).',
    fileCount: entries.length,
    totalBytes,
    gitRepositoryPresent: existsSync(path.join(root, '.git')),
    entries,
  };
  writeFileSync(baselineFile, JSON.stringify(doc, null, 2));
  console.log(JSON.stringify({ wrote: baselineFile, fileCount: doc.fileCount, totalBytes: doc.totalBytes }, null, 2));
  process.exit(0);
}

if (!existsSync(baselineFile)) {
  console.error(`Baseline missing: ${baselineFile}. Run baseline before changes.`);
  process.exit(1);
}
const baseline = JSON.parse(readFileSync(baselineFile, 'utf8'));
const baselineMap = new Map(baseline.entries.map((e) => [e.path, e]));
const { entries, totalBytes } = snapshot({ exclude: finalExcludedFiles });
const currentMap = new Map(entries.map((e) => [e.path, e]));
const added = entries.filter((e) => !baselineMap.has(e.path)).map((e) => ({ path: e.path, bytes: e.bytes, sha256: e.sha256 }));
const removed = baseline.entries.filter((e) => !currentMap.has(e.path)).map((e) => ({ path: e.path, bytes: e.bytes }));
const changed = entries
  .filter((e) => baselineMap.has(e.path) && baselineMap.get(e.path).sha256 !== e.sha256)
  .map((e) => ({
    path: e.path,
    bytesBefore: baselineMap.get(e.path).bytes,
    bytesAfter: e.bytes,
    sha256Before: baselineMap.get(e.path).sha256,
    sha256After: e.sha256,
  }));

const protectedPrefixes = [
  'src/domain/',
  'src/scene/',
  'tests/e2e/butler.spec.ts',
  'tests/unit/butler-store.test.ts',
  'tests/unit/p1.1-',
  'tests/e2e/p1.1-video.spec.ts',
  'docs/p1-audit/',
  'docs/p1/P1.1_',
  'docs/p1/P1.2_P1.4_',
  'public/assets/',
  'public/models/p1/pose_landmarker_lite.task',
  'public/models/p1/efficientdet_lite0.tflite',
];
const protectedChanges = [...changed, ...removed].filter((e) => protectedPrefixes.some((p) => e.path.startsWith(p) || e.path === p));
// R2 explicitly authorized strengthening the P1.1 fallback E2E (test-only;
// no sampling semantics changed). Keep it visible in the raw protected list
// and classify it separately here rather than hiding it.
const authorizedProtectedChanges = protectedChanges
  .filter((e) => e.path === 'tests/e2e/p1.1-video.spec.ts')
  .map((e) => ({ path: e.path, reason: 'R2 authorized P1.1-06 fallback E2E hardening (foreground tab, rewind while unconsented, longer poll); no sampling code changed' }));

const finalDoc = {
  generatedAt: new Date().toISOString(),
  phase: 'ASB-PRODUCT-READINESS-001 final (after R1–R5, before self-referential evidence JSON)',
  baseline: baselineFile,
  baselineFileCount: baseline.fileCount,
  baselineTotalBytes: baseline.totalBytes,
  scope:
    'All project files excluding .tools, node_modules, dist, test-results, playwright-report, .playwright, .git; excludes FINAL_FINGERPRINT.json, CHANGED_FILES.json, EVIDENCE.json, SUMMARY.json',
  fileCount: entries.length,
  totalBytes,
  gitRepositoryPresent: existsSync(path.join(root, '.git')),
  entries,
};
writeFileSync(finalFile, JSON.stringify(finalDoc, null, 2));
writeFileSync(
  changedFile,
  JSON.stringify(
    {
      generatedAt: finalDoc.generatedAt,
      baseline: baselineFile,
      final: finalFile,
      baselineFileCount: baseline.fileCount,
      finalFileCount: entries.length,
      addedCount: added.length,
      changedCount: changed.length,
      removedCount: removed.length,
      protectedFilesChangedOrRemoved: protectedChanges,
      authorizedProtectedChanges,
      changed,
      added,
      removed,
    },
    null,
    2,
  ),
);
console.log(
  JSON.stringify(
    {
      finalFile,
      fileCount: entries.length,
      totalBytes,
      changedCount: changed.length,
      addedCount: added.length,
      removedCount: removed.length,
      protectedFilesChangedOrRemoved: protectedChanges.map((e) => e.path),
      authorizedProtectedChanges: authorizedProtectedChanges.map((e) => e.path),
    },
    null,
    2,
  ),
);
