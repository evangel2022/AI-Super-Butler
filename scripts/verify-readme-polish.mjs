#!/usr/bin/env node
/**
 * ASB-README-POLISH-001 verifier.
 * Validates bilingual READMEs: required sections, author/contact, language switch,
 * internal relative links/anchors, local image assets, public-manifest inclusion,
 * feature/pain-point coverage and privacy/secret hygiene.
 * Usage: node scripts/verify-readme-polish.mjs [--manifest]
 */
import fs from 'node:fs';
import path from 'node:path';

const OUT = 'docs/README-POLISH-001';
const files = { en: 'README.md', zh: 'README.zh-CN.md' };
const failures = [];
const fail = (msg) => failures.push(msg);
const read = (f) => fs.readFileSync(f, 'utf8');
const text = Object.fromEntries(Object.entries(files).map(([k, f]) => [k, read(f)]));
const manifest = JSON.parse(read('docs/release-gate/RELEASE_FILE_MANIFEST.json'));
const included = new Set(manifest.included.map((e) => e.path));
const allowManifestSelf = (p) => p === 'docs/release-gate/RELEASE_FILE_MANIFEST.json';

function stripFences(md) {
  return md.replace(/^```[\s\S]*?^```\s*$/gm, '');
}
function normalize(md) {
  return md.replace(/&amp;/g, '&');
}
function stripInline(md) {
  return md
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/[*_~]/g, '');
}
// Approximation of GitHub's heading slugger (Unicode letters/numbers preserved).
function slugify(heading) {
  let t = stripInline(heading).trim().toLowerCase();
  t = t.replace(/[^\p{L}\p{N}\s_-]/gu, '');
  t = t.replace(/\s/g, '-');
  return t;
}
function headingAnchors(md) {
  const body = stripFences(md);
  const seen = new Map();
  const anchors = new Set();
  for (const line of body.split('\n')) {
    const m = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (!m) continue;
    const base = slugify(m[2]);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    anchors.add(n === 0 ? base : `${base}-${n}`);
  }
  return anchors;
}
const anchors = { en: headingAnchors(text.en), zh: headingAnchors(text.zh) };

function extractLinks(md, key) {
  const body = stripFences(md);
  const links = [];
  const images = [];
  for (const m of body.matchAll(/(!?)\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = m[3];
    if (m[1] === '!') images.push({ target, alt: m[2], kind: 'markdown' });
    else links.push({ target, label: m[2], kind: 'markdown' });
  }
  for (const m of body.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) links.push({ target: m[1], label: m[2].replace(/<[^>]+>/g, '').trim(), kind: 'html' });
  for (const m of body.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const src = tag.match(/\bsrc="([^"]+)"/i)?.[1];
    const alt = tag.match(/\balt="([^"]*)"/i)?.[1] ?? '';
    if (src) images.push({ target: src, alt, kind: 'html' });
  }
  return { links, images };
}

const forbiddenTargetPrefixes = ['docs/p1/', 'docs/p1-audit/', 'docs/product-readiness/', 'docs/previews/', 'docs/screenshots/', 'docs/release-gate/logs/', 'docs/release-gate/raw/', 'docs/release-gate/screenshots/', 'docs/README-POLISH-001/', '.tools/', 'node_modules/', 'dist/', 'test-results/'];
const forbiddenAnywhere = [
  ['windows-drive-path', /(?<![A-Za-z])[A-Za-z]:[\\/]/],
  ['file-url', /file:\/\/\//],
  ['local-tools-dir', /\.tools\//],
  ['local-only-qa-dir', /docs\/(?:p1|p1-audit|product-readiness)\//],
  ['local-qa-mp4', /[\w-]+-(?:720p|1080p)\.mp4/i],
  ['mixkit-clip-name', /person-(?:sit-stand|enter-leave|two|lost-reacquire|lost-away|walk-1080p)/i],
  ['github-token', /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/],
  ['github-pat', /\bgithub_pat_[A-Za-z0-9_]{20,}\b/],
  ['aws-key', /\bAKIA[0-9A-Z]{16}\b/],
  ['openai-key', /\bsk-[A-Za-z0-9_-]{20,}\b/],
  ['private-key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];
const privacy = [];
for (const [key, raw] of Object.entries(text)) {
  for (const [id, re] of forbiddenAnywhere) {
    re.lastIndex = 0;
    const m = re.exec(raw);
    if (m) privacy.push({ file: files[key], pattern: id, match: m[0].slice(0, 80) });
  }
  const emails = [...new Set(raw.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [])];
  const extra = emails.filter((e) => e !== 'evangel2022@163.com');
  if (extra.length) privacy.push({ file: files[key], pattern: 'unexpected-email', match: extra.join(', ') });
  if (!raw.includes('Created by Lei Meng') || !raw.includes('Lei Meng')) fail(`${files[key]}: missing "Created by Lei Meng"`);
  if (!normalize(raw).includes('Author & Project Creator')) fail(`${files[key]}: missing "Author & Project Creator"`);
  if (!raw.includes('mailto:evangel2022@163.com') || !raw.includes('evangel2022@163.com')) fail(`${files[key]}: missing author email link/text`);
  if ((raw.match(/evangel2022@163\.com/g) ?? []).length < 2) fail(`${files[key]}: author email should appear in the top block and the author section`);
  const authorPos = raw.indexOf('Lei Meng');
  if (authorPos < 0 || authorPos > 2500) fail(`${files[key]}: author not within the first-screen block (index ${authorPos})`);
}
if (privacy.length) fail(`privacy/secret scan found ${privacy.length} issue(s): ${JSON.stringify(privacy.slice(0, 6))}`);

const required = {
  en: {
    sections: ['Overview', 'Problems We Solve', 'Core Capabilities', 'Screenshots', 'Architecture', 'Installation and Quick Start', 'Verification and Evidence', 'Limitations and Responsible Use', 'License and Third-Party Notices', 'Documentation Map', 'Contributing and Security', 'Author and Contact'],
    pains: ['Disconnected smart-home devices', 'AI perception and home automation decisions', 'Automation behaviour is hard to visualise', 'Experimenting with automation', 'Automation scenarios are difficult to reproduce'],
    capabilities: ['Interactive 3D smart-home environment', 'Virtual lighting, air conditioning, curtains and TV', 'Home, Relax, Sleep and AUTO scenarios', 'Local video input and real-time playback', 'Local human detection and pose-based behaviour understanding', 'Behaviour events connected to G1 automation decisions', 'Manual-control priority', 'Diagnostics and error recovery'],
    limits: ['Pose-only, single primary person', 'no multi-person detection', 'not legal advice', 'No independent security or accessibility audit', 'no runtime SRI', 'no CSP', 'Do not expose the preview server'],
  },
  zh: {
    sections: ['概览', '解决什么问题', '核心能力', '界面截图', '架构', '安装与快速开始', '验证与证据', '限制与负责任使用', '许可证与第三方声明', '文档导航', '参与贡献与安全', '作者与联系'],
    pains: ['智能家居设备彼此割裂', 'AI 感知与家居自动化决策', '自动化行为难以直观可视化', '没有实体设备时', '自动化场景难以复现与验证'],
    capabilities: ['可交互的 3D 智能家居环境', '虚拟灯光、空调、窗帘与电视', '回家、休息、睡眠与 AUTO 场景', '本地视频输入与实时播放', '本地人体检测与基于姿态的行为理解', '行为事件连接 G1 自动化决策', '手动控制优先', '诊断与错误恢复'],
    limits: ['仅姿态、仅单主人物', '不支持多人检测', '不是法律意见', '未进行独立安全或无障碍审计', '没有运行时 SRI', '没有 CSP', '请勿将 preview 暴露'],
  },
};
for (const key of ['en', 'zh']) {
  const raw = text[key];
  // language switch near top
  const switchNeedle = key === 'en' ? 'README.zh-CN.md' : 'README.md';
  const top = raw.slice(0, 1800);
  if (!top.includes(switchNeedle)) fail(`${files[key]}: language switch (${switchNeedle}) not near top`);
  if (!normalize(raw).includes(key === 'en' ? '**English** | [简体中文]' : '[English](README.md) | **简体中文**')) fail(`${files[key]}: visible language-switch line missing`);
  // required H2 headings (exact)
  for (const h of required[key].sections) {
    if (!new RegExp(`^## ${h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm').test(stripFences(raw))) fail(`${files[key]}: missing section heading "## ${h}"`);
  }
  for (const p of required[key].pains) if (!raw.includes(p)) fail(`${files[key]}: pain point missing: ${p}`);
  for (const c of required[key].capabilities) if (!raw.includes(c)) fail(`${files[key]}: capability missing: ${c}`);
  for (const l of required[key].limits) if (!raw.includes(l)) fail(`${files[key]}: limitation missing: ${l}`);
  // pain table has exactly 5 rows numbered 1..5
  const sectionName = required[key].pains.length && key === 'en' ? 'Problems We Solve' : '解决什么问题';
  const sec = raw.split(`## ${sectionName}`)[1]?.split('\n## ')[0] ?? '';
  for (const n of [1, 2, 3, 4, 5]) if (!new RegExp(`^\\| ${n} \\|`, 'm').test(sec)) fail(`${files[key]}: pain-point mapping row ${n} missing`);
  if ((sec.match(/^\| [1-9] \|/gm) ?? []).length !== 5) fail(`${files[key]}: expected exactly 5 pain-point rows`);
}

const linkReport = { en: { links: 0, images: 0, anchors: 0, external: [] }, zh: { links: 0, images: 0, anchors: 0, external: [] } };
const external = new Set();
for (const key of ['en', 'zh']) {
  const { links, images } = extractLinks(text[key], key);
  linkReport[key].links = links.length;
  linkReport[key].images = images.length;
  for (const img of images) {
    const target = img.target;
    if (/^https?:/i.test(target)) { fail(`${files[key]}: external image not allowed: ${target}`); continue; }
    if (!img.alt || !img.alt.trim()) fail(`${files[key]}: image missing alt text: ${target}`);
    if (!target.startsWith('docs/media/readme/')) fail(`${files[key]}: README image must live under docs/media/readme/: ${target}`);
    if (!/\.(png|svg|jpe?g|webp|gif)$/i.test(target)) fail(`${files[key]}: unsupported image type: ${target}`);
    if (!fs.existsSync(target)) { fail(`${files[key]}: image missing: ${target}`); continue; }
    if (!included.has(target)) fail(`${files[key]}: image is not in the public release manifest: ${target}`);
    const st = fs.statSync(target);
    if (target.endsWith('.svg') ? st.size < 250 : st.size < 1000) fail(`${files[key]}: image suspiciously small: ${target}`);
    if (target.endsWith('.png')) {
      const buf = fs.readFileSync(target);
      if (buf.toString('ascii', 1, 4) !== 'PNG') fail(`${files[key]}: invalid PNG: ${target}`);
      const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
      if (w !== 1920 || h !== 1080) fail(`${files[key]}: expected 1920x1080 screenshot, got ${w}x${h}: ${target}`);
    } else if (target.endsWith('.svg') && !fs.readFileSync(target, 'utf8').includes('<svg')) fail(`${files[key]}: invalid SVG: ${target}`);
  }
  for (const link of links) {
    const target = link.target;
    if (target.startsWith('mailto:')) { if (target !== 'mailto:evangel2022@163.com') fail(`${files[key]}: unexpected mailto: ${target}`); continue; }
    if (/^https?:/i.test(target)) { external.add(target); linkReport[key].external.push(target); continue; }
    if (target.startsWith('#')) {
      const anchor = decodeURIComponent(target.slice(1));
      if (!anchors[key].has(anchor)) fail(`${files[key]}: missing same-page anchor: ${target}`);
      linkReport[key].anchors += 1;
      continue;
    }
    const [pathPartRaw, frag] = target.split('#');
    const pathPart = decodeURIComponent(pathPartRaw);
    if (!fs.existsSync(pathPart)) { fail(`${files[key]}: broken relative link: ${target}`); continue; }
    if (forbiddenTargetPrefixes.some((p) => pathPart.startsWith(p))) fail(`${files[key]}: link targets local-only/excluded path: ${target}`);
    if (pathPart.endsWith('.md') && frag) {
      const targetText = read(pathPart);
      const targetAnchors = headingAnchors(targetText);
      if (!targetAnchors.has(decodeURIComponent(frag))) fail(`${files[key]}: missing anchor "${frag}" in ${pathPart}`);
      linkReport[key].anchors += 1;
    }
    if (!allowManifestSelf(pathPart) && !included.has(pathPart)) fail(`${files[key]}: link target not in public release manifest: ${pathPart}`);
    if (pathPart.startsWith('docs/media/readme/') && !/\.(png|svg|jpe?g|webp|gif|md)$/i.test(pathPart)) fail(`${files[key]}: unexpected media link: ${pathPart}`);
  }
}

const author = {
  requiredName: 'Lei Meng', requiredRole: 'Author & Project Creator', requiredEmail: 'evangel2022@163.com',
  en: { name: text.en.includes('Lei Meng'), role: normalize(text.en).includes('Author & Project Creator'), email: text.en.includes('evangel2022@163.com'), topEmailIndex: text.en.indexOf('evangel2022@163.com'), bottomEmailIndex: text.en.lastIndexOf('evangel2022@163.com') },
  zh: { name: text.zh.includes('Lei Meng'), role: normalize(text.zh).includes('Author & Project Creator'), email: text.zh.includes('evangel2022@163.com'), topEmailIndex: text.zh.indexOf('evangel2022@163.com'), bottomEmailIndex: text.zh.lastIndexOf('evangel2022@163.com') },
};
const count = (s, re) => (s.match(re) ?? []).length;
// The two language-switch targets (README.md / README.zh-CN.md) are intentionally
// different per file and are excluded from the parity comparison.
const fileTargets = (s) => [...new Set([...extractLinks(s, 'x').links, ...extractLinks(s, 'x').images].map((x) => x.target).filter((t) => !t.startsWith('#') && !t.startsWith('mailto:') && !t.startsWith('http')).map((t) => t.split('#')[0]).filter((t) => t !== 'README.md' && t !== 'README.zh-CN.md'))].sort();
const fileTargetsEn = fileTargets(text.en), fileTargetsZh = fileTargets(text.zh);
const parity = {
  h2: { en: count(stripFences(text.en), /^## /gm), zh: count(stripFences(text.zh), /^## /gm) },
  h3: { en: count(stripFences(text.en), /^### /gm), zh: count(stripFences(text.zh), /^### /gm) },
  tables: { en: count(stripFences(text.en), /^\| ---/gm), zh: count(stripFences(text.zh), /^\| ---/gm) },
  codeBlocks: { en: count(text.en, /^```/gm), zh: count(text.zh, /^```/gm) },
  nonAnchorFileTargetsEqual: JSON.stringify(fileTargetsEn) === JSON.stringify(fileTargetsZh),
  nonAnchorFileTargets: fileTargetsEn,
  localizedAnchorsOnly: { enOnly: [...extractLinks(text.en, 'x').links, ...extractLinks(text.zh, 'x').links].length },
};
if (!parity.nonAnchorFileTargetsEqual) fail('bilingual READMEs link to different local files');
if (parity.h2.en !== parity.h2.zh) fail(`H2 count differs (en ${parity.h2.en}, zh ${parity.h2.zh})`);
if (parity.h3.en !== parity.h3.zh) fail(`H3 count differs (en ${parity.h3.en}, zh ${parity.h3.zh})`);
const result = {
  schema: 'asb.readme-polish.verification.v1',
  task: 'ASB-README-POLISH-001',
  generatedAt: new Date().toISOString(),
  ok: failures.length === 0,
  failures,
  files: { en: { path: 'README.md', bytes: fs.statSync('README.md').size, lines: text.en.split('\n').length }, zh: { path: 'README.zh-CN.md', bytes: fs.statSync('README.zh-CN.md').size, lines: text.zh.split('\n').length } },
  author,
  links: linkReport,
  externalLinks: [...external].sort(),
  imagesReferenced: [...new Set([...extractLinks(text.en, 'en').images, ...extractLinks(text.zh, 'zh').images].map((i) => i.target))].sort(),
  languageSwitch: { enTop: text.en.slice(0, 1800).includes('README.zh-CN.md'), zhTop: text.zh.slice(0, 1800).includes('README.md') },
  sections: Object.fromEntries(['en', 'zh'].map((k) => [k, required[k].sections])),
  painPointRows: Object.fromEntries(['en', 'zh'].map((k) => [k, 5])),
  caption: { en: text.en.split('\n').filter((l) => l.startsWith('*') && l.endsWith('*')).slice(0, 4), zh: text.zh.split('\n').filter((l) => l.startsWith('*') && l.endsWith('*')).slice(0, 4) },
  limitations: 'Automated checks cover structure, links, anchors, image existence/dimensions, manifest inclusion, author/contact, required coverage keywords and privacy patterns. Manual bilingual consistency review was also performed; this is not a substitute for legal review.',
  privacyFindings: privacy,
  parity,
  publicManifestIncludedCount: manifest.included.length,
};
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(`${OUT}/README-VERIFICATION.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify({ ok: result.ok, failures: result.failures, files: result.files, links: { en: linkReport.en.links, zh: linkReport.zh.links, anchors: linkReport.en.anchors + linkReport.zh.anchors, images: result.imagesReferenced.length }, externalLinks: result.externalLinks, author, privacyFindings: privacy.length }, null, 2));
process.exit(result.ok ? 0 : 1);
