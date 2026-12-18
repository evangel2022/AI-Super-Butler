#!/usr/bin/env node
/**
 * ASB-RELEASE-GATE-001 fingerprint + change control.
 * Modes: baseline (refuse overwrite; only for a future stage) | final (default).
 * Compares against:
 *   - docs/release-gate/BASELINE_FINGERPRINT.json (state at start of this stage)
 *   - docs/product-readiness/BASELINE_FINGERPRINT.json (317-entry pre-product-readiness baseline, per R5)
 * Excludes local caches/evidence that are not part of the distributed tree and
 * self-referential final evidence files. No git is used.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const mode = process.argv[2] === 'baseline' ? 'baseline' : 'final';
const OUT_DIR = 'docs/release-gate';
const IGNORE = new Set(['.tools', 'node_modules', 'dist', 'test-results', 'playwright-report', '.playwright', '.git']);
const FINAL_SELF = new Set([
  `${OUT_DIR}/FINAL_FINGERPRINT.json`,
  `${OUT_DIR}/CHANGED_FILES.json`,
  `${OUT_DIR}/CHANGED_FILES.md`,
  `${OUT_DIR}/EVIDENCE.json`,
  `${OUT_DIR}/EVIDENCE_INDEX.json`,
  `${OUT_DIR}/EVIDENCE_INDEX.md`,
  `${OUT_DIR}/FINAL_RELEASE_GATE.json`,
  `${OUT_DIR}/RELEASE_FILE_MANIFEST.json`, // hash includes itself impossible; is regenerated separately
]);
// Core protected G1/P1.1/P1.2 accepted assets that must not change in this stage.
const CORE_PROTECTED = [
  'src/domain/',
  'src/scene/',
  'public/assets/',
  'public/wasm/p1/',
  'public/models/p1/pose_landmarker_lite.task',
  'tests/unit/butler-store.test.ts',
  'tests/unit/p1.1-',
  'tests/e2e/butler.spec.ts',
  'tests/e2e/p1.1-video.spec.ts',
  'src/vision/worker/frameWorker.ts',
  'src/vision/worker/framePipeline.ts',
  'src/vision/video/frameSampler.ts',
  'docs/p1/',
];
const walk = (dir, out = []) => {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) {
      if (!IGNORE.has(name)) walk(full, out);
    } else out.push(full.replaceAll('\\', '/').replace(/^\.\//, ''));
  }
  return out;
};
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const snapshot = () => {
  const files = walk('.').filter((f) => !FINAL_SELF.has(f) && !(mode === 'baseline' && f.startsWith(`${OUT_DIR}/`))).sort();
  const entries = files.map((f) => ({ path: f, bytes: fs.statSync(f).size, sha256: sha(f) }));
  return { fileCount: entries.length, totalBytes: entries.reduce((s, e) => s + e.bytes, 0), entries };
};
const mapOf = (entries) => new Map(entries.map((e) => [e.path, e]));
const diff = (before, after) => {
  const a = mapOf(before), b = mapOf(after);
  const changed = [], added = [], removed = [];
  for (const [p, e] of b) {
    if (!a.has(p)) added.push({ path: p, bytes: e.bytes });
    else if (a.get(p).sha256 !== e.sha256 || a.get(p).bytes !== e.bytes) changed.push({ path: p, bytesBefore: a.get(p).bytes, bytesAfter: e.bytes, sha256Before: a.get(p).sha256, sha256After: e.sha256 });
  }
  for (const [p, e] of a) if (!b.has(p)) removed.push({ path: p, bytes: e.bytes });
  return { changed, added, removed };
};
const now = new Date().toISOString();
if (mode === 'baseline') {
  const out = `${OUT_DIR}/BASELINE_FINGERPRINT.json`;
  if (fs.existsSync(out)) throw new Error('baseline exists; refusing to overwrite');
  const snap = snapshot();
  fs.writeFileSync(out, JSON.stringify({ generatedAt: now, phase: 'ASB-RELEASE-GATE-001 start', ...snap, gitRepositoryPresent: false }, null, 2));
  console.log(JSON.stringify({ fileCount: snap.fileCount, totalBytes: snap.totalBytes, baseline: out }));
  process.exit(0);
}
const finalSnap = snapshot();
const stageBase = JSON.parse(fs.readFileSync(`${OUT_DIR}/BASELINE_FINGERPRINT.json`, 'utf8'));
const old317 = JSON.parse(fs.readFileSync('docs/product-readiness/BASELINE_FINGERPRINT.json', 'utf8'));
const stageDiff = diff(stageBase.entries, finalSnap.entries);
const oldDiff = diff(old317.entries, finalSnap.entries);
const protectedHits = [];
for (const p of CORE_PROTECTED) {
  const before = mapOf(old317.entries).get(p);
  const after = mapOf(finalSnap.entries).get(p);
  if (before && after && before.sha256 === after.sha256) continue;
  // prefix rules
  const beforeIn = old317.entries.filter((e) => e.path.startsWith(p));
  const afterIn = finalSnap.entries.filter((e) => e.path.startsWith(p));
  const d = diff(beforeIn, afterIn);
  if (d.changed.length || d.added.length || d.removed.length) protectedHits.push({ prefix: p, changed: d.changed.map((x) => x.path), added: d.added.map((x) => x.path), removed: d.removed.map((x) => x.path) });
}
const authorizedProtected = protectedHits.filter((h) => h.prefix === 'docs/p1/' || h.prefix === 'tests/unit/p1.1-' || h.prefix === 'tests/e2e/p1.1-video.spec.ts');
const unexpectedProtected = protectedHits.filter((h) => !authorizedProtected.includes(h));
const finalDoc = {
  schema: 'asb.release-gate.fingerprint.v1',
  task: 'ASB-RELEASE-GATE-001',
  generatedAt: now,
  scope: 'All project files excluding .tools, node_modules, dist, test-results, playwright-report, .playwright, .git and self-referential evidence files (FINAL_FINGERPRINT, CHANGED_FILES, EVIDENCE, EVIDENCE_INDEX, RELEASE_FILE_MANIFEST). No git used.',
  fileCount: finalSnap.fileCount,
  totalBytes: finalSnap.totalBytes,
  gitRepositoryPresent: fs.existsSync('.git'),
  entries: finalSnap.entries,
  baselines: {
    stageStart: { file: `${OUT_DIR}/BASELINE_FINGERPRINT.json`, fileCount: stageBase.fileCount, totalBytes: stageBase.totalBytes },
    preProductReadiness317: { file: 'docs/product-readiness/BASELINE_FINGERPRINT.json', fileCount: old317.fileCount, totalBytes: old317.totalBytes },
  },
  diffVsStageStart: { changedCount: stageDiff.changed.length, addedCount: stageDiff.added.length, removedCount: stageDiff.removed.length },
  diffVs317: { changedCount: oldDiff.changed.length, addedCount: oldDiff.added.length, removedCount: oldDiff.removed.length },
  coreProtected: { prefixes: CORE_PROTECTED, hits: protectedHits, unexpected: unexpectedProtected },
};
fs.writeFileSync(`${OUT_DIR}/FINAL_FINGERPRINT.json`, JSON.stringify(finalDoc, null, 2));
const summarizeStage = (e) => {
  const p = e.path;
  if (p === 'tests/fixtures/p1/real/SOURCES.md' || p.startsWith('tests/fixtures/p1/real/')) return 'local-only-real-fixture-docs';
  if (p.startsWith('tests/')) return 'tests';
  if (p.startsWith('src/')) return 'source';
  if (p.startsWith('scripts/') || p.startsWith('.github/')) return 'scripts/ci';
  if (p.startsWith('public/')) return 'public-assets';
  if (p.startsWith('docs/release-gate/')) return 'release-gate-evidence-docs';
  if (p.startsWith('docs/')) return 'docs';
  if (p.startsWith('tools/')) return 'asset-generation-tools';
  return 'root-config/docs';
};
const group = (arr) => arr.reduce((acc, e) => { const k = summarizeStage(e); (acc[k] ??= []).push(e.path); return acc; }, {});
const changedDoc = {
  schema: 'asb.release-gate.changed-files.v1',
  task: 'ASB-RELEASE-GATE-001',
  generatedAt: now,
  baseline: { stageStart: { fileCount: stageBase.fileCount, totalBytes: stageBase.totalBytes }, preProductReadiness317: { fileCount: old317.fileCount, totalBytes: old317.totalBytes } },
  final: { fileCount: finalSnap.fileCount, totalBytes: finalSnap.totalBytes },
  vsStageStart: { changedCount: stageDiff.changed.length, addedCount: stageDiff.added.length, removedCount: stageDiff.removed.length, changed: stageDiff.changed, added: stageDiff.added, removed: stageDiff.removed },
  vs317: { changedCount: oldDiff.changed.length, addedCount: oldDiff.added.length, removedCount: oldDiff.removed.length, changed: oldDiff.changed, addedCountByCategory: Object.fromEntries(Object.entries(group(oldDiff.added)).map(([k, v]) => [k, v.length])), removed: oldDiff.removed },
  protected: { hits: protectedHits, unexpected: unexpectedProtected, authorizedPrior: authorizedProtected },
  intendedRemovals: [
    { path: 'public/models/p1/efficientdet_lite0.tflite', reason: 'License closure: removed from public release; archived at .tools/release-excluded (excluded from fingerprint). Source code no longer imports ObjectDetector.' },
    { path: 'public/models/p1/manifest.json (modified)', reason: 'pose-only model list + excludedAssets + localOnlyExcludedFixtures metadata.' },
  ],
  notes: [
    'vs317 includes all ASB-PRODUCT-READINESS-001 + ASB-RELEASE-GATE-001 changes (the 317 baseline predates both stages); vsStageStart isolates this stage.',
    'docs/release-gate evidence logs/raw/screenshots are local-only and excluded from public package by design; they are present in the local fingerprint/evidence bundle.',
    'No file was removed except the EfficientDet weight (moved out of public assets) and any temporary/debug files; see removed list.',
  ],
};
fs.writeFileSync(`${OUT_DIR}/CHANGED_FILES.json`, JSON.stringify(changedDoc, null, 2));
// Human-readable summary
const md = `# CHANGED_FILES — ASB-RELEASE-GATE-001\n\nGenerated: ${now}. Full machine-readable lists: \`CHANGED_FILES.json\`; hashes: \`FINAL_FINGERPRINT.json\`.\n\n## Snapshot\n\n| Snapshot | Files | Bytes |\n| --- | --- | --- |\n| Pre-product-readiness 317 baseline | ${old317.fileCount} | ${old317.totalBytes.toLocaleString('en-US')} |\n| Release-gate stage start | ${stageBase.fileCount} | ${stageBase.totalBytes.toLocaleString('en-US')} |\n| Release-gate final (local bundle) | ${finalSnap.fileCount} | ${finalSnap.totalBytes.toLocaleString('en-US')} |\n\n- vs stage start: **changed ${stageDiff.changed.length} / added ${stageDiff.added.length} / removed ${stageDiff.removed.length}**\n- vs 317 baseline: **changed ${oldDiff.changed.length} / added ${oldDiff.added.length} / removed ${oldDiff.removed.length}**\n- Core protected (src/domain, src/scene, public/assets, pose weight, public wasm, G1 tests, P1.1 unit/worker/sampler, docs/p1): **hits ${protectedHits.length} / unexpected ${unexpectedProtected.length}**\n\n## This stage changed files (${stageDiff.changed.length})\n\n${stageDiff.changed.map((e) => `- \`${e.path}\` (${e.bytesBefore} → ${e.bytesAfter} B)`).join('\n') || '- (none)'}\n\n## This stage removed (${stageDiff.removed.length})\n\n${stageDiff.removed.map((e) => `- \`${e.path}\` (${e.bytes} B)`).join('\n') || '- (none)'}\n\n## This stage added by category\n\n${Object.entries(group(stageDiff.added)).map(([k, v]) => `- **${k}**: ${v.length}`).join('\n')}\n\n## Notes\n\n${changedDoc.notes.map((n) => `- ${n}`).join('\n')}\n`;
fs.writeFileSync(`${OUT_DIR}/CHANGED_FILES.md`, md);
console.log(JSON.stringify({ final: { files: finalSnap.fileCount, bytes: finalSnap.totalBytes }, vsStage: { changed: stageDiff.changed.length, added: stageDiff.added.length, removed: stageDiff.removed.length }, vs317: { changed: oldDiff.changed.length, added: oldDiff.added.length, removed: oldDiff.removed.length }, protectedHits, unexpectedProtected, removed: stageDiff.removed.map((e) => e.path) }, null, 2));
