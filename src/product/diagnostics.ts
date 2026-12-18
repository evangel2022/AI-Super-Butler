import { butlerStore } from '../domain/store';
import { useUiStore } from '../store/ui';
import { getVisionDebugSnapshot } from '../vision/visionDebug';
import type { VisionSnapshot } from '../vision/types';

/**
 * Product-readiness diagnostics (ASB-PRODUCT-READINESS-001).
 *
 * 100% local/read-only: checks browser capabilities, fetches the local model
 * manifest and HEADs local assets. Nothing is uploaded or persisted. The report
 * intentionally excludes raw video frames and full landmark arrays.
 */
export type DiagnosticStatus = 'pass' | 'warn' | 'fail' | 'info';

export interface DiagnosticCheck {
  id: string;
  label: string;
  status: DiagnosticStatus;
  detail: string;
}

export interface DiagnosticEnvironment {
  userAgent: string;
  platform: string;
  language: string;
  online: boolean;
  origin: string;
  viewport: string;
  dpr: number;
  hardwareConcurrency: number | null;
  deviceMemoryGB: number | null;
  prefersReducedMotion: boolean;
  webgl2: boolean;
  webglRenderer: string | null;
  rvfc: boolean;
  classicWorker: boolean;
  offscreenCanvas: boolean;
  wasm: boolean;
}

export interface DiagnosticAssetEntry {
  id: string;
  file: string;
  url: string;
  status: 'ok' | 'missing' | 'error';
  bytes: number | null;
  detail: string;
}

export interface DiagnosticAssets {
  manifestUrl: string;
  manifestOk: boolean;
  schema: string | null;
  runtime: string | null;
  runtimeVersion: string | null;
  checkedAt: string;
  entries: DiagnosticAssetEntry[];
  error: string | null;
}

export interface DiagnosticG1Summary {
  activeScene: string | null;
  autoEnabled: boolean;
  inputMode: string;
  person: {
    presence: string;
    activity: string;
    zone: string;
    lostGraceRemaining: number | null;
  };
  devices: {
    light_main: { enabled: boolean; brightness: number };
    light_floor: { enabled: boolean; brightness: number };
    tv_main: { enabled: boolean; brightness: number };
    ac_main: { enabled: boolean; temperature: number };
    curtain_left: { targetOpen: number };
    curtain_right: { targetOpen: number };
  };
  manualOverrides: string[];
  timelineLength: number;
  decision: {
    title: string | null;
    kind: string | null;
    source: string | null;
    inputMode: string | null;
  };
}

export interface DiagnosticVisionSummary {
  phase: string;
  sessionId: string | null;
  epoch: number;
  fileName: string | null;
  samplerMode: string;
  workerState: string;
  workerError: string | null;
  videoError: string | null;
  perceptionEnabled: boolean;
  perceptionStatus: string | null;
  perceptionError: string | null;
  model: {
    delegate: string | null;
    detectorEnabled: boolean | null;
    initMs: number | null;
    poseModel: string | null;
    detectorModel: string | null;
  } | null;
  current: {
    presence: string;
    activity: string;
    activityConfidence: number;
    zone: string;
    exitCandidate: boolean;
    trackId: string | null;
    detectionScore: number | null;
    poseScore: number | null;
  } | null;
  framesProcessed: number;
  framesDropped: number;
  eventCount: number;
  trackerResets: number;
  inference: {
    poseMs: { count: number; p50: number; p95: number; max: number } | null;
    detectorMs: { count: number; p50: number; p95: number; max: number } | null;
    totalMs: { count: number; p50: number; p95: number; max: number } | null;
  } | null;
  transportPipeline: {
    state: string;
    sampled: number;
    acked: number;
    dropped: number;
    queueDepth: number;
    inFlight: number;
    bitmapsCreated: number;
    bitmapsClosedMain: number;
    bitmapsClosedWorker: number;
    bitmapsInDoubt: number;
  } | null;
  perceptionPipeline: {
    state: string;
    sampled: number;
    acked: number;
    dropped: number;
    queueDepth: number;
    inFlight: number;
    bitmapsCreated: number;
    bitmapsClosedMain: number;
    bitmapsClosedWorker: number;
    bitmapsInDoubt: number;
  } | null;
  sampler: {
    mode: string;
    samples: number;
    invalidPts: number;
    droppedOutOfOrder: number;
    callbackCount: number;
  } | null;
}

export interface DiagnosticErrors {
  workerError: string | null;
  videoError: string | null;
  perceptionError: string | null;
  perceptionStatus: string | null;
  transportWorkerState: string | null;
}

export interface DiagnosticReport {
  schema: 'asb.diagnostics.v1';
  generatedAt: string;
  appVersion: string;
  stage: string;
  localOnly: true;
  environment: DiagnosticEnvironment;
  checks: DiagnosticCheck[];
  rollup: {
    overall: 'PASS' | 'PASS_WITH_RESERVATIONS' | 'FAIL';
    pass: number;
    warn: number;
    fail: number;
    info: number;
  };
  assets: DiagnosticAssets;
  errors: DiagnosticErrors;
  g1: DiagnosticG1Summary;
  vision: DiagnosticVisionSummary;
  notes: string[];
}

export const APP_VERSION = '1.0.1';
export const PRODUCT_STAGE = 'G1 + P1.1 + P1.2–P1.4 · Product Readiness (ASB-PRODUCT-READINESS-001) · Public Release v1.0.1';
const MANIFEST_URL = '/models/p1/manifest.json';

export function rollupDiagnosticChecks(checks: readonly DiagnosticCheck[]): DiagnosticReport['rollup'] {
  const counts = { pass: 0, warn: 0, fail: 0, info: 0 };
  for (const check of checks) counts[check.status] += 1;
  return {
    overall: counts.fail > 0 ? 'FAIL' : counts.warn > 0 ? 'PASS_WITH_RESERVATIONS' : 'PASS',
    ...counts,
  };
}

function clampText(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function toLocalUrl(file: string): string {
  return `/${file.replace(/^public\//, '')}`;
}

async function fetchWithTimeout(input: string, init: RequestInit, timeoutMs = 5000): Promise<Response> {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return fetch(input, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function probeUrl(url: string): Promise<{ ok: boolean; bytes: number | null; detail: string }> {
  try {
    let response = await fetchWithTimeout(url, { method: 'HEAD', cache: 'no-store' });
    if (response.status === 405 || response.status === 501) {
      response = await fetchWithTimeout(url, { method: 'GET', cache: 'no-store', headers: { Range: 'bytes=0-0' } });
    }
    if (!response.ok) return { ok: false, bytes: null, detail: `HTTP ${response.status}` };
    const length = Number(response.headers.get('content-length') ?? '');
    return { ok: true, bytes: Number.isFinite(length) && length > 0 ? length : null, detail: `HTTP ${response.status}` };
  } catch (error) {
    return { ok: false, bytes: null, detail: clampText(errorText(error), 120) };
  }
}

export async function probeLocalAssets(now: Date = new Date()): Promise<DiagnosticAssets> {
  const result: DiagnosticAssets = {
    manifestUrl: MANIFEST_URL,
    manifestOk: false,
    schema: null,
    runtime: null,
    runtimeVersion: null,
    checkedAt: now.toISOString(),
    entries: [],
    error: null,
  };
  try {
    const response = await fetchWithTimeout(MANIFEST_URL, { cache: 'no-store' });
    if (!response.ok) throw new Error(`manifest HTTP ${response.status}`);
    const manifest = (await response.json()) as {
      schema?: string;
      runtime?: { package?: string; version?: string };
      models?: Record<string, { file?: string }>;
      wasm?: { files?: Array<{ file?: string }> };
    };
    if (!manifest || typeof manifest !== 'object' || !manifest.schema) {
      throw new Error('manifest schema missing');
    }
    result.manifestOk = true;
    result.schema = manifest.schema;
    result.runtime = manifest.runtime?.package ?? null;
    result.runtimeVersion = manifest.runtime?.version ?? null;
    const entries: Array<{ id: string; file: string }> = [];
    for (const [id, entry] of Object.entries(manifest.models ?? {})) {
      if (entry.file) entries.push({ id: `model:${id}`, file: entry.file });
    }
    for (const entry of manifest.wasm?.files ?? []) {
      if (entry.file) entries.push({ id: `wasm:${entry.file.split('/').pop() ?? entry.file}`, file: entry.file });
    }
    for (const entry of entries) {
      const url = toLocalUrl(entry.file);
      const probe = await probeUrl(url);
      result.entries.push({
        id: entry.id,
        file: entry.file,
        url,
        status: probe.ok ? 'ok' : probe.detail.startsWith('HTTP ') ? 'missing' : 'error',
        bytes: probe.bytes,
        detail: probe.detail,
      });
    }
  } catch (error) {
    result.error = clampText(errorText(error), 180);
  }
  return result;
}

export function collectEnvironment(): DiagnosticEnvironment {
  const nav = navigator as Navigator & { deviceMemory?: number };
  let webgl2 = false;
  let webglRenderer: string | null = null;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    webgl2 = Boolean(gl);
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      webglRenderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    // capability reported as false
  }
  const rvfc =
    typeof HTMLVideoElement !== 'undefined' &&
    typeof (HTMLVideoElement.prototype as HTMLVideoElement & { requestVideoFrameCallback?: unknown }).requestVideoFrameCallback === 'function';
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform ?? 'unknown',
    language: navigator.language ?? 'unknown',
    online: navigator.onLine,
    origin: window.location.origin,
    viewport: `${window.innerWidth}×${window.innerHeight}`,
    dpr: window.devicePixelRatio,
    hardwareConcurrency: typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : null,
    deviceMemoryGB: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    prefersReducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    webgl2,
    webglRenderer,
    rvfc,
    classicWorker: typeof Worker !== 'undefined',
    offscreenCanvas: typeof OffscreenCanvas !== 'undefined',
    wasm: typeof WebAssembly !== 'undefined',
  };
}

export function buildCapabilityChecks(env: DiagnosticEnvironment, assets: DiagnosticAssets): DiagnosticCheck[] {
  const checks: DiagnosticCheck[] = [];
  checks.push({
    id: 'webgl2',
    label: 'WebGL 2 · 3D 客厅渲染',
    status: env.webgl2 ? 'pass' : 'fail',
    detail: env.webgl2 ? env.webglRenderer ?? 'WebGL2 可用' : 'WebGL2 不可用；请启用硬件加速或更换桌面 Chrome/Edge。',
  });
  checks.push({
    id: 'gpu-renderer',
    label: 'GPU 渲染器',
    status: env.webglRenderer
      ? /SwiftShader|llvmpipe|Software/i.test(env.webglRenderer)
        ? 'warn'
        : 'pass'
      : 'info',
    detail: env.webglRenderer
      ? /SwiftShader|llvmpipe|Software/i.test(env.webglRenderer)
        ? `${env.webglRenderer}（软件渲染；模型与 3D 性能可能明显下降）`
        : env.webglRenderer
      : '未能读取 WebGL 渲染器名称',
  });
  checks.push({
    id: 'rvfc',
    label: 'requestVideoFrameCallback · 精确 PTS 采样',
    status: env.rvfc ? 'pass' : 'warn',
    detail: env.rvfc
      ? '可用；视频采样使用 mediaTime。本地 AI 感知依赖此路径。'
      : '不可用；只能显式启用受控降级采样（currentTime 估算），该模式不启动本地 AI 感知。',
  });
  checks.push({
    id: 'classic-worker',
    label: 'Web Worker · 本地模型推理线程',
    status: env.classicWorker ? 'pass' : 'fail',
    detail: env.classicWorker ? '可用；模型在独立 Worker 中运行，不阻塞主线程。' : 'Worker 不可用；本地 AI 感知无法运行。',
  });
  checks.push({
    id: 'offscreen-canvas',
    label: 'OffscreenCanvas · 模型 warm-up',
    status: env.offscreenCanvas ? 'pass' : 'warn',
    detail: env.offscreenCanvas ? '可用。' : '不可用；模型 warm-up 可能失败或变慢（推理主体仍可尝试）。',
  });
  checks.push({
    id: 'wasm',
    label: 'WebAssembly · MediaPipe 运行时',
    status: env.wasm ? 'pass' : 'fail',
    detail: env.wasm ? '可用。' : '不可用；本地模型无法加载。',
  });
  checks.push({
    id: 'local-origin',
    label: '本地/可信来源 · 数据边界',
    status: /^(localhost|127\.0\.0\.1|\[::1\]|::1)$/.test(window.location.hostname) || window.location.protocol === 'https:'
      ? 'pass'
      : 'warn',
    detail: `${env.origin} · 模型与视频仅在本机浏览器处理；不要把本地预览服务暴露到不可信网络。`,
  });
  checks.push({
    id: 'viewport',
    label: '桌面视口 · 1920×1080 设计基准',
    status: window.innerWidth >= 1280 && window.innerHeight >= 720 ? 'pass' : 'warn',
    detail: `${env.viewport} · DPR ${env.dpr} · 建议 ≥1280×720 桌面 Chrome/Edge 窗口。`,
  });
  checks.push({
    id: 'device-memory',
    label: '设备内存提示',
    status: env.deviceMemoryGB === null ? 'info' : env.deviceMemoryGB >= 4 ? 'pass' : 'warn',
    detail:
      env.deviceMemoryGB === null
        ? '浏览器未提供 deviceMemory；无法判断。'
        : `${env.deviceMemoryGB} GB（浏览器估算）；低内存设备上 1080p + 模型可能较慢。`,
  });
  checks.push({
    id: 'media-codec',
    label: '本地 MP4 解码支持（H.264/AAC）',
    status: (() => {
      try {
        const probe = document.createElement('video');
        return probe.canPlayType('video/mp4; codecs="avc1.42E01E"') ? 'pass' : 'warn';
      } catch {
        return 'warn';
      }
    })(),
    detail: '建议使用 H.264 编码的 MP4；其他编码取决于浏览器。',
  });
  checks.push({
    id: 'model-manifest',
    label: '本地模型清单',
    status: assets.manifestOk ? 'pass' : 'fail',
    detail: assets.manifestOk
      ? `${assets.schema} · ${assets.runtime ?? '?'}@${assets.runtimeVersion ?? '?'}`
      : `读取失败：${assets.error ?? '未知错误'}`,
  });
  const modelEntries = assets.entries.filter((entry) => entry.id.startsWith('model:'));
  for (const [id, label] of [['model:pose', '姿态模型 · PoseLandmarker Lite']] as const) {
    const entry = modelEntries.find((item) => item.id === id);
    checks.push({
      id: id.replace(':', '-'),
      label,
      status: entry?.status === 'ok' ? 'pass' : 'fail',
      detail: entry
        ? `${entry.url} · ${entry.detail}${entry.bytes ? ` · ${entry.bytes} B` : ''}`
        : `清单中未声明 ${id.replace('model:', '')} 模型`,
    });
  }
  const wasmEntries = assets.entries.filter((entry) => entry.id.startsWith('wasm:'));
  const wasmBad = wasmEntries.filter((entry) => entry.status !== 'ok');
  checks.push({
    id: 'wasm-binaries',
    label: 'Tasks Vision WASM 资产',
    status: wasmEntries.length > 0 && wasmBad.length === 0 ? 'pass' : 'fail',
    detail:
      wasmEntries.length > 0
        ? `${wasmEntries.length} 个文件 · ${wasmEntries.filter((entry) => entry.status === 'ok').length} 可达${wasmBad.length ? `；失败：${wasmBad.map((entry) => entry.id).join(', ')}` : ''}`
        : '未在清单中找到 WASM 文件',
  });
  return checks;
}

function summarizePipeline(pipeline: VisionSnapshot['pipeline'] | null | undefined): DiagnosticVisionSummary['transportPipeline'] {
  if (!pipeline) return null;
  return {
    state: pipeline.state,
    sampled: pipeline.sampled,
    acked: pipeline.acked,
    dropped:
      pipeline.droppedStale + pipeline.droppedBusy + pipeline.droppedNotReady + pipeline.droppedError,
    queueDepth: pipeline.queueDepth,
    inFlight: pipeline.inFlight,
    bitmapsCreated: pipeline.bitmapsCreated,
    bitmapsClosedMain: pipeline.bitmapsClosedMain,
    bitmapsClosedWorker: pipeline.bitmapsClosedWorker,
    bitmapsInDoubt: pipeline.bitmapsInDoubt,
  };
}

export function summarizeVision(vision: VisionSnapshot | null): DiagnosticVisionSummary {
  if (!vision) {
    return {
      phase: 'no-video-session',
      sessionId: null,
      epoch: 0,
      fileName: null,
      samplerMode: 'unavailable',
      workerState: 'idle',
      workerError: null,
      videoError: null,
      perceptionEnabled: false,
      perceptionStatus: null,
      perceptionError: null,
      model: null,
      current: null,
      framesProcessed: 0,
      framesDropped: 0,
      eventCount: 0,
      trackerResets: 0,
      inference: null,
      transportPipeline: null,
      perceptionPipeline: null,
      sampler: null,
    };
  }
  const per = vision.perception;
  const current = per?.current;
  return {
    phase: vision.phase,
      // Redacted: diagnostics are shareable support artifacts; do not include
      // local session identifiers or the user's video filename.
      sessionId: vision.sessionId ? '[session]' : null,
    epoch: vision.epoch,
    fileName: vision.fileName ? '[local-video]' : null,
    samplerMode: vision.samplerMode,
    workerState: vision.workerState,
    workerError: vision.workerError,
    videoError: vision.error?.message ?? null,
    perceptionEnabled: per?.enabled ?? false,
    perceptionStatus: per?.status ?? null,
    perceptionError: per?.error ?? null,
    model: per?.model
      ? {
          delegate: per.model.delegate,
          detectorEnabled: per.model.detectorEnabled,
          initMs: per.model.initMs ?? null,
          poseModel: per.model.poseModel,
          detectorModel: per.model.detectorModel,
        }
      : null,
    current: current
      ? {
          presence: current.presence,
          activity: current.activity,
          activityConfidence: current.activityConfidence,
          zone: current.zone,
          exitCandidate: current.exitCandidate,
          trackId: current.track?.trackId ?? null,
          detectionScore: current.track?.detectionScore ?? null,
          poseScore: current.track?.poseScore ?? null,
        }
      : null,
    framesProcessed: per?.framesProcessed ?? 0,
    framesDropped: per?.framesDropped ?? 0,
    eventCount: per?.eventCount ?? 0,
    trackerResets: per?.trackerResets ?? 0,
    inference: per?.inference
      ? {
          poseMs: per.inference.poseMs,
          detectorMs: per.inference.detectorMs,
          totalMs: per.inference.totalMs,
        }
      : null,
    transportPipeline: summarizePipeline(vision.pipeline),
    perceptionPipeline: summarizePipeline(per?.pipeline),
    sampler: vision.sampler
      ? {
          mode: vision.sampler.mode,
          samples: vision.sampler.samples,
          invalidPts: vision.sampler.invalidPts,
          droppedOutOfOrder: vision.sampler.droppedOutOfOrder,
          callbackCount: vision.sampler.callbackCount,
        }
      : null,
  };
}

export function summarizeG1(): DiagnosticG1Summary {
  const s = butlerStore.getState();
  const d = s.devices;
  const record = s.timeline[0];
  return {
    activeScene: s.activeScene,
    autoEnabled: s.autoEnabled,
    inputMode: useUiStore.getState().inputMode,
    person: {
      presence: s.person.presence,
      activity: s.person.activity,
      zone: s.person.zone,
      lostGraceRemaining: Number.isFinite(s.person.lostGraceRemaining) ? Math.round(s.person.lostGraceRemaining * 100) / 100 : null,
    },
    devices: {
      light_main: { enabled: d.light_main.enabled, brightness: d.light_main.brightness },
      light_floor: { enabled: d.light_floor.enabled, brightness: d.light_floor.brightness },
      tv_main: { enabled: d.tv_main.enabled, brightness: d.tv_main.brightness },
      ac_main: { enabled: d.ac_main.enabled, temperature: d.ac_main.temperature },
      curtain_left: { targetOpen: d.curtain_left.targetOpen },
      curtain_right: { targetOpen: d.curtain_right.targetOpen },
    },
    manualOverrides: [...s.manualOverrides],
    timelineLength: s.timeline.length,
    decision: record
      ? { title: record.title, kind: record.kind, source: record.source, inputMode: record.inputMode ?? null }
      : { title: null, kind: null, source: null, inputMode: null },
  };
}

export function buildDiagnosticsReport(input: {
  now?: Date;
  environment: DiagnosticEnvironment;
  checks: DiagnosticCheck[];
  assets: DiagnosticAssets;
  g1: DiagnosticG1Summary;
  vision: DiagnosticVisionSummary;
  errors: DiagnosticErrors;
}): DiagnosticReport {
  const now = input.now ?? new Date();
  return {
    schema: 'asb.diagnostics.v1',
    generatedAt: now.toISOString(),
    appVersion: APP_VERSION,
    stage: PRODUCT_STAGE,
    localOnly: true,
    environment: input.environment,
    checks: input.checks,
    rollup: rollupDiagnosticChecks(input.checks),
    assets: input.assets,
    errors: input.errors,
    g1: input.g1,
    vision: input.vision,
    notes: [
      '本报告仅在本机生成；不含视频帧、不含完整关键点坐标、不上传、不保存到服务端。',
      '模型可达性通过本地 HTTP HEAD/GET 检查；不构成模型推理正确性证明（推理正确性由测试与 E2E 覆盖）。',
      '环境检查通过不代表所有浏览器/硬件组合均受支持；目标环境为桌面 Chrome/Edge + rVFC。',
    ],
  };
}

/** Full browser collection for Help panel and debug bridge. */
export async function collectProductDiagnostics(now: Date = new Date()): Promise<DiagnosticReport> {
  const environment = collectEnvironment();
  const assets = await probeLocalAssets(now);
  const checks = buildCapabilityChecks(environment, assets);
  const vision = getVisionDebugSnapshot();
  const g1 = summarizeG1();
  const visionSummary = summarizeVision(vision);
  const errors: DiagnosticErrors = {
    workerError: vision?.workerError ?? null,
    videoError: vision?.error?.message ?? null,
    perceptionError: vision?.perception?.error ?? null,
    perceptionStatus: vision?.perception?.status ?? null,
    transportWorkerState: vision?.workerState ?? null,
  };
  return buildDiagnosticsReport({ now, environment, checks, assets, g1, vision: visionSummary, errors });
}
