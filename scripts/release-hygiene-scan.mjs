#!/usr/bin/env node
/**
 * ASB-RELEASE-GATE-001 secret / private-path / local-data scan.
 * Usage: node scripts/release-hygiene-scan.mjs [targetDir] [--out file]
 * Default target: . (repo); for the public package use the staged dir.
 * This is a pattern scan, not a substitute for independent security review.
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const targetArg = args.find((a) => !a.startsWith('--')) ?? '.';
const outArgIndex = args.indexOf('--out');
const outFile = outArgIndex >= 0 ? args[outArgIndex + 1] : 'docs/release-gate/raw/hygiene-scan.json';
const target = path.resolve(targetArg);
const IGNORE_DIRS = new Set(['node_modules', '.git', 'dist', '.tools', 'test-results', 'playwright-report', '.playwright', '.pnpm-store']);
// When scanning the working repo (not the staged package), local-only audit
// evidence is excluded from the public-package hygiene result; the staging
// scan is authoritative for the published surface.
const LOCAL_EVIDENCE = ['docs/p1', 'docs/p1-audit', 'docs/product-readiness', 'docs/previews', 'docs/screenshots', 'docs/release-gate/logs', 'docs/release-gate/raw', 'docs/release-gate/screenshots'];
const TEXT_EXT = new Set(['.md', '.txt', '.json', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.html', '.css', '.yml', '.yaml', '.svg', '.xml', '.toml', '.env', '.example', '.gitignore']);
const patterns = [
  { id: 'windows-user-path', re: /[A-Za-z]:[\\/]Users[\\/][^\\/\s"'`]+/g },
  { id: 'project-absolute-path', re: /[A-Za-z]:[\\/]AI-Apps[\\/][^\s"'`]+/g },
  { id: 'unix-user-path', re: /\/(?:Users|home)\/[A-Za-z0-9._-]+\//g },
  { id: 'private-key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { id: 'github-token', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g },
  { id: 'github-pat', re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g },
  { id: 'aws-access-key', re: /\bAKIA[0-9A-Z]{16}\b/g },
  { id: 'openai-key', re: /\bsk-[A-Za-z0-9_-]{20,}\b/g },
  { id: 'slack-token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { id: 'bearer-token', re: /Authorization\s*[:=]\s*["']?Bearer\s+[A-Za-z0-9._-]{12,}/gi },
  { id: 'hardcoded-secret', re: /\b(?:api[_-]?key|client[_-]?secret|access[_-]?token|password)\s*[:=]\s*["'][^"'\s]{12,}["']/gi },
  { id: 'local-file-url', re: /file:\/\/\/[A-Za-z]:/g },
];
const findings = [];
let scannedFiles = 0;
let scannedBytes = 0;
const skippedLarge = [];
function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const r = path.relative(target, full).replaceAll('\\', '/');
    if (fs.statSync(full).isDirectory()) {
      if (IGNORE_DIRS.has(name)) continue;
      if (target === path.resolve('.') && LOCAL_EVIDENCE.some((p) => r === p || r.startsWith(`${p}/`))) continue;
      walk(full);
    } else {
      const ext = path.extname(name).toLowerCase();
      if (!TEXT_EXT.has(ext) && name !== '.gitignore') continue;
      const size = fs.statSync(full).size;
      if (size > 3 * 1024 * 1024) {
        skippedLarge.push(r);
        continue;
      }
      const text = fs.readFileSync(full, 'utf8');
      scannedFiles += 1;
      scannedBytes += size;
      // License/notice corpus is third-party text (may legitimately mention
      // generic tokens in examples); still scan it, but only for private paths/keys.
      const isLicenseText = r.startsWith('docs/release-gate/licenses/') || r.startsWith('docs/release-gate/raw/') || r.startsWith('tools/');
      for (const p of patterns) {
        if (isLicenseText && ['hardcoded-secret', 'github-token', 'github-pat', 'aws-access-key', 'openai-key', 'slack-token', 'bearer-token'].includes(p.id)) continue;
        p.re.lastIndex = 0;
        let m;
        while ((m = p.re.exec(text))) {
          const line = text.slice(0, m.index).split('\n').length;
          findings.push({ file: r, line, pattern: p.id, match: m[0].slice(0, 80) });
          if (findings.length > 200) break;
        }
      }
    }
  }
}
if (!fs.existsSync(target)) throw new Error(`scan target not found: ${target}`);
walk(target);
const result = {
  schema: 'asb.release-gate.hygiene-scan.v1',
  generatedAt: new Date().toISOString(),
  task: 'ASB-RELEASE-GATE-001',
  target: targetArg,
  scannedFiles,
  scannedBytes,
  skippedLarge,
  patterns: patterns.map((p) => p.id),
  findings,
  ok: findings.length === 0,
  limitations: 'Pattern-based scan of text files <=3MB; not an independent audit, cannot prove absence of secrets or private data in binaries/history.',
};
if (outFile) {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(result, null, 2));
}
console.log(JSON.stringify({ target: targetArg, scannedFiles, findings: findings.length, ok: result.ok, sample: findings.slice(0, 8) }, null, 2));
process.exit(findings.length === 0 ? 0 : 1);
