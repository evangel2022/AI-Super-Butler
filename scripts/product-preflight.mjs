#!/usr/bin/env node
/**
 * ASB-PRODUCT-READINESS-001 · local environment preflight.
 * Read-only checks for installing/running/diagnosing the product. No network
 * uploads, no Git writes, no system configuration changes.
 *
 *   node scripts/product-preflight.mjs
 * Writes docs/product-readiness/ENVIRONMENT_CHECK.json
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = process.cwd();
const outFile = 'docs/product-readiness/ENVIRONMENT_CHECK.json';
const checks = [];
const add = (id, label, status, detail) => checks.push({ id, label, status, detail });
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', timeout: 30000, ...opts });
const round = (v, d = 2) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : v);

// --- Runtime ---
const nodeMajor = Number(process.versions.node.split('.')[0]);
add('node', 'Node.js ≥ 20', nodeMajor >= 20 ? 'pass' : 'fail', `v${process.versions.node} (${process.execPath})`);
const pnpmVersion = run('pnpm', ['--version'], { shell: true });
add(
  'pnpm',
  'pnpm ≥ 10（实测 12.9.1）',
  pnpmVersion.status === 0 ? 'pass' : 'warn',
  pnpmVersion.status === 0 ? `v${pnpmVersion.stdout.trim()}` : 'pnpm 未在 PATH 中；请安装 pnpm 或使用 corepack',
);
add('os', 'Windows 桌面环境', process.platform === 'win32' ? 'pass' : 'info', `${os.type()} ${os.release()} · ${os.arch()}`);
add('cpu', 'CPU 线程', (os.cpus()?.length ?? 0) >= 4 ? 'pass' : 'warn', `${os.cpus()?.[0]?.model ?? 'unknown'} · ${os.cpus()?.length ?? 0} 线程`);
const totalGB = os.totalmem() / 1024 ** 3;
add('memory', '系统内存', totalGB >= 8 ? 'pass' : 'warn', `${round(totalGB)} GB total · ${round(os.freemem() / 1024 ** 3)} GB available`);

// --- GPU ---
let gpu = null;
try {
  const out = execFileSync(
    'nvidia-smi',
    ['--query-gpu=name,memory.total,memory.used,driver_version,temperature.gpu,utilization.gpu', '--format=csv,noheader,nounits'],
    { timeout: 8000, encoding: 'utf8' },
  ).trim();
  const [name, memoryTotal, memoryUsed, driver, temperature, util] = out.split(',').map((s) => s.trim());
  gpu = { name, memoryTotalMiB: Number(memoryTotal), memoryUsedMiB: Number(memoryUsed), driver, temperatureC: Number(temperature), utilizationPct: Number(util) };
  add('gpu', 'NVIDIA GPU / 驱动', Number(memoryTotal) >= 4096 ? 'pass' : 'warn', `${name} · ${memoryTotal} MiB total (${memoryUsed} MiB used) · driver ${driver}`);
} catch {
  add('gpu', 'NVIDIA GPU / 驱动', 'info', 'nvidia-smi 不可用（可能是非 NVIDIA 设备或 WSL/容器）；本机性能数据不适用于该环境。');
}

// --- Browser / Playwright / Chrome ---
let chromeVersion = null;
try {
  const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', "(Get-Item 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' -ErrorAction SilentlyContinue).VersionInfo.ProductVersion"], { timeout: 10000, encoding: 'utf8' }).trim();
  if (out) chromeVersion = out.split(/\r?\n/)[0].trim();
} catch {
  // fall through
}
add('chrome', '系统 Chrome（E2E/perf 使用 channel=chrome）', chromeVersion ? 'pass' : 'warn', chromeVersion ? `Chrome ${chromeVersion} (${path.join('C:', 'Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe')})` : '未找到系统 Chrome；Playwright 可改用自带 Chromium，但当前 E2E 脚本固定 channel=chrome');
const playwright = (() => {
  try {
    const pkg = JSON.parse(fs.readFileSync('node_modules/@playwright/test/package.json', 'utf8'));
    return pkg.version;
  } catch {
    return null;
  }
})();
add('playwright', 'Playwright 测试工具', playwright ? 'pass' : 'fail', playwright ? `@playwright/test ${playwright}` : '未安装 @playwright/test');
add('ffmpeg', 'ffmpeg（可选：夹具派生/媒体检查）', run('ffmpeg', ['-version']).status === 0 ? 'pass' : 'info', '非运行必需；派生真实片段由 scripts/generate-product-fixtures.mjs 使用浏览器 canvas/MediaRecorder 生成');

// --- Port / preview ---
const port = process.env.P1_PORT || '4173';
let preview = { listening: false, status: null, error: null };
try {
  const res = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(3000) });
  preview = { listening: true, status: res.status, error: null };
} catch (error) {
  preview = { listening: false, status: null, error: String(error?.message ?? error) };
}
add('preview', `本地预览服务 127.0.0.1:${port}`, preview.listening ? 'pass' : 'info', preview.listening ? `HTTP ${preview.status}（E2E/性能/长测需要；未运行请先 pnpm build && pnpm preview）` : '当前未运行；测试脚本会按需启动，截图/性能/长测前请先 pnpm preview');

// --- Repo / dependency health ---
add('git', '无 Git 仓库/无提交（本轮约束）', fs.existsSync('.git') ? 'warn' : 'pass', fs.existsSync('.git') ? '.git 存在（本轮不应初始化 Git）' : '无 .git；未执行 init/add/commit/push/tag');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const lockExists = fs.existsSync('pnpm-lock.yaml');
add('deps', '依赖锁文件与 MediaPipe 版本锁定', lockExists && pkg.dependencies?.['@mediapipe/tasks-vision'] === '0.10.17' ? 'pass' : 'fail', lockExists ? `pnpm-lock.yaml；@mediapipe/tasks-vision=${pkg.dependencies?.['@mediapipe/tasks-vision']}` : 'pnpm-lock.yaml 缺失');
add('node_modules', '依赖已安装', fs.existsSync('node_modules/@mediapipe/tasks-vision') && fs.existsSync('node_modules/react') ? 'pass' : 'fail', 'node_modules 存在关键依赖（@mediapipe/tasks-vision、react）');
const distExists = fs.existsSync('dist/index.html');
add('build', '生产构建产物 dist/', distExists ? 'pass' : 'warn', distExists ? 'dist/index.html 存在；修改代码后需重新 pnpm build' : '尚未构建；请 pnpm build');

// --- Model / fixture validation ---
let manifest = null;
let manifestExit = null;
try {
  const out = execFileSync(process.execPath, ['scripts/validate-p1-models.mjs'], { encoding: 'utf8', timeout: 30000 });
  manifest = JSON.parse(out);
  manifestExit = 0;
} catch (error) {
  manifestExit = error?.status ?? 1;
  try {
    manifest = JSON.parse(error?.stdout ?? '{}');
  } catch {
    manifest = { ok: false, failures: [String(error?.message ?? error)] };
  }
}
add('model-manifest', '模型 / WASM / 真实夹具清单与 SHA-256', manifest?.ok ? 'pass' : 'fail', manifest?.ok ? `${manifest.checked} 项校验通过；${manifest.runtime?.package}@${manifest.runtime?.version}` : `校验失败：${(manifest?.failures ?? []).join('; ') || 'unknown'}`);
for (const rel of ['docs/p1/licenses/Apache-2.0.txt', 'docs/p1/licenses/Model-Card-BlazePose-GHUM-3D.pdf', 'tests/fixtures/p1/real/SOURCES.md', 'THIRD_PARTY_NOTICES.md']) {
  add(`doc:${rel}`, `许可/来源文档 ${rel}`, fs.existsSync(rel) ? 'pass' : 'warn', fs.existsSync(rel) ? '存在' : '缺失（开源/许可发布前应补齐）');
}
let assetValidation = null;
try {
  const out = spawnSync(process.execPath, ['scripts/validate-assets.mjs'], { encoding: 'utf8', timeout: 60000 });
  assetValidation = out.status === 0 ? out.stdout : null;
} catch {
  assetValidation = null;
}
add('asset-validation', 'G1 资产结构校验（GLB/贴图/清单）', assetValidation ? 'pass' : 'warn', assetValidation ? `validate-assets.mjs 通过（退出码 0）；详见 docs/asset-validation.json` : 'validate-assets.mjs 未通过；请检查资产');

// --- Disk ---
try {
  const st = fs.statfsSync(root);
  const freeGB = (st.bavail * st.bsize) / 1024 ** 3;
  add('disk', '可用磁盘空间', freeGB >= 2 ? 'pass' : 'warn', `${round(freeGB)} GB 可用（项目 + 依赖 + 真实素材 + 日志）`);
} catch {
  add('disk', '可用磁盘空间', 'info', '无法读取磁盘空间');
}

// --- Summary / artifacts ---
const counts = checks.reduce((acc, c) => ({ ...acc, [c.status]: (acc[c.status] ?? 0) + 1 }), {});
const overall = counts.fail > 0 ? 'FAIL' : counts.warn > 0 ? 'PASS_WITH_RESERVATIONS' : 'PASS';
const report = {
  schema: 'asb.product-readiness.environment.v1',
  task: 'ASB-PRODUCT-READINESS-001',
  generatedAt: new Date().toISOString(),
  overall,
  counts,
  checks,
  preview,
  gpu,
  versions: { node: process.version, pnpm: pnpmVersion.status === 0 ? pnpmVersion.stdout.trim() : null, chrome: chromeVersion, playwright },
  manifestValidation: manifest ? { ok: manifest.ok, checked: manifest.checked, failures: manifest.failures, runtime: manifest.runtime } : { ok: manifestExit === 0 },
  assetValidationAvailable: Boolean(assetValidation),
  nextSteps: [
    'pnpm install',
    'pnpm build',
    'pnpm preview  # http://127.0.0.1:4173',
    'pnpm validate:models && pnpm test && pnpm test:e2e',
    '若环境检查有 fail：先修复依赖/模型/浏览器问题；warn 项按报告建议确认。',
  ],
  note: '本检查只读取本机信息/本地资产，不上传、不修改系统配置、不执行 Git 写操作。GPU/节点/浏览器版本来自本机；不保证其他环境同等性能。',
};
fs.mkdirSync('docs/product-readiness', { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ wrote: outFile, overall, counts, gpu: gpu ?? null, checks: checks.map((c) => ({ id: c.id, status: c.status, detail: c.detail })) }, null, 2));
process.exit(counts.fail > 0 ? 2 : 0);
