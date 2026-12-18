#!/usr/bin/env node
/**
 * ASB-README-POLISH-001 before/after fingerprint.
 * Scope excludes caches/local tools and docs/README-POLISH-001/** (this milestone's
 * own report/evidence), matching the baseline captured before any edit.
 * Usage: baseline (only if absent) | final.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const OUT = 'docs/README-POLISH-001';
const mode = process.argv[2] === 'baseline' ? 'baseline' : 'final';
const IGNORE = new Set(['.tools', 'node_modules', 'dist', 'test-results', 'playwright-report', '.playwright', '.git']);
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const walk = (dir, out = []) => {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name).replaceAll('\\', '/');
    if (fs.statSync(full).isDirectory()) { if (!IGNORE.has(name)) walk(full, out); }
    else out.push(full.replace(/^\.\//, ''));
  }
  return out;
};
const snap = () => {
  const entries = walk('.').filter((p) => !p.startsWith(`${OUT}/`)).sort().map((p) => ({ path: p, bytes: fs.statSync(p).size, sha256: sha(p) }));
  return { fileCount: entries.length, totalBytes: entries.reduce((s, e) => s + e.bytes, 0), entries };
};
if (mode === 'baseline') {
  const out = `${OUT}/BASELINE_FINGERPRINT.json`;
  if (fs.existsSync(out)) throw new Error('baseline exists; refusing to overwrite');
  fs.writeFileSync(out, JSON.stringify({ schema: 'asb.readme-polish.fingerprint.v1', task: 'ASB-README-POLISH-001', kind: 'baseline', generatedAt: new Date().toISOString(), ...snap() }, null, 2));
  process.exit(0);
}
const before = JSON.parse(fs.readFileSync(`${OUT}/BASELINE_FINGERPRINT.json`, 'utf8'));
const after = snap();
const a = new Map(before.entries.map((e) => [e.path, e]));
const b = new Map(after.entries.map((e) => [e.path, e]));
const changed = [], added = [], removed = [];
for (const [p, e] of b) {
  if (!a.has(p)) added.push({ path: p, bytes: e.bytes, sha256: e.sha256 });
  else if (a.get(p).sha256 !== e.sha256) changed.push({ path: p, bytesBefore: a.get(p).bytes, bytesAfter: e.bytes, sha256Before: a.get(p).sha256, sha256After: e.sha256 });
}
for (const [p, e] of a) if (!b.has(p)) removed.push({ path: p, bytes: e.bytes, sha256: e.sha256 });
const prefixes = ['src/', 'public/', 'tests/', 'package.json', 'pnpm-lock.yaml', 'index.html', 'vite.config.ts', 'vitest.config.ts', 'playwright.config.ts', 'tsconfig.json'];
const protectedTouched = [...changed, ...added, ...removed].filter((e) => prefixes.some((p) => e.path === p || e.path.startsWith(p))).map((e) => e.path);
const protectedUnchanged = protectedTouched.length === 0;
const group = (arr) => arr.reduce((acc, e) => {
  const p = e.path;
  const k = p.startsWith('README') ? 'README' : p.startsWith('docs/media/readme/') ? 'README media' : p.startsWith('scripts/') ? 'tooling scripts' : p.startsWith('docs/release-gate/') ? 'release-gate generated artifacts/logs' : p.startsWith('docs/README-POLISH-001/') ? 'milestone evidence' : 'other';
  (acc[k] ??= []).push(p);
  return acc;
}, {});
const finalDoc = {
  schema: 'asb.readme-polish.fingerprint.v1', task: 'ASB-README-POLISH-001', kind: 'final', generatedAt: new Date().toISOString(),
  scope: 'All project files excluding .tools, node_modules, dist, test-results, playwright-report, .playwright, .git and docs/README-POLISH-001/** (milestone report/evidence). Same scope as baseline.',
  before: { fileCount: before.fileCount, totalBytes: before.totalBytes, readme: before.entries.find((e) => e.path === 'README.md'), readmeZhExists: before.entries.some((e) => e.path === 'README.zh-CN.md') },
  after: { fileCount: after.fileCount, totalBytes: after.totalBytes, readme: after.entries.find((e) => e.path === 'README.md'), readmeZh: after.entries.find((e) => e.path === 'README.zh-CN.md') },
  diff: { changedCount: changed.length, addedCount: added.length, removedCount: removed.length, changed, added, removed },
  protected: { prefixes, touched: protectedTouched, unchanged: protectedUnchanged },
  gitRepositoryPresent: fs.existsSync('.git'),
  entries: after.entries,
};
fs.writeFileSync(`${OUT}/FINAL_FINGERPRINT.json`, JSON.stringify(finalDoc, null, 2));
const changedDoc = {
  schema: 'asb.readme-polish.changed-files.v1', task: 'ASB-README-POLISH-001', generatedAt: finalDoc.generatedAt,
  baseline: { fileCount: before.fileCount, totalBytes: before.totalBytes },
  final: { fileCount: after.fileCount, totalBytes: after.totalBytes },
  changed, added, removed,
  changedByCategory: group(changed), addedByCategory: group(added),
  protectedUnchanged,
  expectedChanges: [
    'README.md — replaced with English default landing page',
    'README.zh-CN.md — new Simplified Chinese README',
    'docs/media/readme/** — 3 verified project-owned G1 screenshots (copies), 3 local SVG badges, provenance README',
    'scripts/verify-readme-polish.mjs, scripts/fingerprint-readme-polish.mjs — new documentation verification/tooling',
    'scripts/generate-release-gate-manifests.mjs — excludes docs/README-POLISH-001 milestone evidence from public manifest',
    'docs/release-gate/RELEASE_FILE_MANIFEST.json, LICENSE_MANIFEST.json, sbom/asb-release-sbom.cdx.json, raw/asset-provenance-verification.json — regenerated by documented sbom:release tooling to include README media; no verdict/license/asset changes',
    'docs/release-gate/logs/manifest-generation.log (and hygiene/runtime logs refreshed during verification) — tooling output',
  ],
  notes: ['docs/README-POLISH-001/** is milestone-local evidence, excluded from fingerprint scope and from the public release manifest.', 'No application source, runtime config, public asset, test, dependency or package manifest file changed.'],
};
fs.writeFileSync(`${OUT}/CHANGED_FILES.json`, JSON.stringify(changedDoc, null, 2));
const md = `# ASB-README-POLISH-001 — fingerprint comparison (before / after)\n\nScope: project files excluding build caches and \`docs/README-POLISH-001/**\` (milestone report/evidence). Baseline captured before any README edit.\n\n| | Files | Bytes | README.md | README.zh-CN.md |\n| --- | --- | --- | --- | --- |\n| Before | ${before.fileCount} | ${before.totalBytes.toLocaleString('en-US')} | ${before.entries.find((e) => e.path === 'README.md')?.bytes ?? 0} B · \`${before.entries.find((e) => e.path === 'README.md')?.sha256 ?? ''}\` | absent |\n| After | ${after.fileCount} | ${after.totalBytes.toLocaleString('en-US')} | ${after.entries.find((e) => e.path === 'README.md')?.bytes ?? 0} B · \`${after.entries.find((e) => e.path === 'README.md')?.sha256 ?? ''}\` | ${after.entries.find((e) => e.path === 'README.zh-CN.md')?.bytes ?? 0} B · \`${after.entries.find((e) => e.path === 'README.zh-CN.md')?.sha256 ?? ''}\` |\n\n- Diff: **changed ${changed.length} / added ${added.length} / removed ${removed.length}**\n- Protected application source/tests/config/public assets unchanged: **${protectedUnchanged}**${protectedTouched.length ? ` (touched: ${protectedTouched.join(', ')})` : ''}\n\n## Changed (${changed.length})\n\n${changed.map((e) => `- \`${e.path}\` — ${e.bytesBefore} → ${e.bytesAfter} B`).join('\n')}\n\n## Added (${added.length})\n\n${added.map((e) => `- \`${e.path}\` — ${e.bytes} B`).join('\n')}\n\n## Removed (${removed.length})\n\n${removed.map((e) => `- \`${e.path}\``).join('\n') || '- none'}\n\n## Expected-change notes\n\n${changedDoc.expectedChanges.map((x) => `- ${x}`).join('\n')}\n\n${changedDoc.notes.map((x) => `- ${x}`).join('\n')}\n`;
fs.writeFileSync(`${OUT}/CHANGED_FILES.md`, md);
console.log(JSON.stringify({ before: { files: before.fileCount, bytes: before.totalBytes }, after: { files: after.fileCount, bytes: after.totalBytes }, diff: { changed: changed.length, added: added.length, removed: removed.length }, changedPaths: changed.map((e) => e.path), addedPaths: added.map((e) => e.path), removedPaths: removed.map((e) => e.path), protectedUnchanged, protectedTouched }, null, 2));
