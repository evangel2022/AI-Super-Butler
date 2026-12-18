#!/usr/bin/env node
/**
 * Computes the P1.2–P1.4 final fingerprint + diff against the P1.1 final
 * fingerprint baseline. No Git operations. Excludes generated/runtime dirs and
 * the P1.2–P1.4 self-referential evidence files (same convention as P1.1).
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const baselineFile = 'docs/p1/P1.1_FINAL_FINGERPRINT.json';
const finalFile = 'docs/p1/P1.2_P1.4_FINAL_FINGERPRINT.json';
const changedFile = 'docs/p1/P1.2_P1.4_CHANGED_FILES.json';
const excludedDirs = new Set(['.tools', 'node_modules', 'dist', 'test-results', 'playwright-report', '.playwright', '.git']);
const excludedFiles = new Set([
  finalFile,
  changedFile,
  'docs/p1/P1.2_P1.4_EVIDENCE.json',
]);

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

function sha256(abs) {
  return createHash('sha256').update(readFileSync(abs)).digest('hex');
}

const baseline = JSON.parse(readFileSync(baselineFile, 'utf8'));
const baselineMap = new Map(baseline.entries.map((e) => [e.path, e]));
const files = walk(root)
  .map((abs) => path.relative(root, abs).replaceAll('\\', '/'))
  .filter((rel) => !excludedFiles.has(rel))
  .sort();
const currentMap = new Map();
const entries = [];
let totalBytes = 0;
for (const rel of files) {
  const abs = path.join(root, rel);
  const bytes = statSync(abs).size;
  const hash = sha256(abs);
  entries.push({ path: rel, bytes, sha256: hash });
  currentMap.set(rel, { path: rel, bytes, sha256: hash });
  totalBytes += bytes;
}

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
  'docs/p1/performance-p1.1.json',
];
const protectedChanges = [...changed, ...removed].filter((e) => protectedPrefixes.some((p) => e.path.startsWith(p) || e.path === p));
const protectedAdded = added.filter((e) => protectedPrefixes.some((p) => e.path.startsWith(p) || e.path === p));
const baselineExcludedExisting = [
  'docs/p1/P1.1_EVIDENCE.json',
  'docs/p1/P1.1_FINAL_FINGERPRINT.json',
].filter((p) => added.some((e) => e.path === p));
// P1.1_EVIDENCE.json and P1.1_FINAL_FINGERPRINT.json existed before this round
// but were deliberately excluded from the P1.1 baseline fingerprint itself;
// they are not P1.2–P1.4 additions. Keep them out of the protected-add list.
const protectedAddedExcludingBaselineExclusions = protectedAdded.filter(
  (e) => !baselineExcludedExisting.includes(e.path),
);

const finalDoc = {
  generatedAt: new Date().toISOString(),
  phase: 'P1.2–P1.4 final (before evidence JSON)',
  baseline: baselineFile,
  baselineFileCount: baseline.fileCount,
  baselineTotalBytes: baseline.totalBytes,
  scope:
    'All project files excluding .tools, node_modules, dist, test-results, playwright-report, .playwright, .git; excludes P1.2_P1.4_FINAL_FINGERPRINT.json, P1.2_P1.4_CHANGED_FILES.json and P1.2_P1.4_EVIDENCE.json',
  fileCount: entries.length,
  totalBytes,
  gitRepositoryPresent: false,
  entries,
};
writeFileSync(finalFile, JSON.stringify(finalDoc, null, 2));

const changedDoc = {
  generatedAt: finalDoc.generatedAt,
  baseline: baselineFile,
  final: finalFile,
  baselineFileCount: baseline.fileCount,
  finalFileCount: entries.length,
  addedCount: added.length,
  changedCount: changed.length,
  removedCount: removed.length,
  protectedFilesChangedOrRemoved: protectedChanges,
  protectedFilesAdded: protectedAddedExcludingBaselineExclusions,
  baselineExcludedExisting,
  changed,
  added,
  removed,
};
writeFileSync(changedFile, JSON.stringify(changedDoc, null, 2));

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
      protectedFilesAdded: protectedAddedExcludingBaselineExclusions.map((e) => e.path),
      baselineExcludedExisting,
    },
    null,
    2,
  ),
);
