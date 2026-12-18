import {
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { useButlerStore } from '../domain/store';
import { useUiStore } from '../store/ui';
import { SAMPLE_FPS_SELECT_OPTIONS } from '../vision/config';
import type { PerceptionRuntimeStatus, SamplerMode, VideoPhase } from '../vision/types';
import { useVideoSession } from '../vision/video/useVideoSession';
import { formatBytes, formatTimeMs } from '../vision/video/validation';
import { Icon } from './icons';
import { VisionOverlay } from './VisionOverlay';

const PHASE_LABEL: Record<VideoPhase, string> = {
  idle: '待机',
  loading: '读取中',
  ready: '就绪',
  playing: '播放 / 采样中',
  paused: '已暂停',
  ended: '已结束 · 资源已释放',
  error: '错误',
};

const SAMPLER_LABEL: Record<SamplerMode, string> = {
  rvfc: 'rVFC · mediaTime',
  'raf-fallback': '降级 rAF · currentTime',
  unavailable: '采样未启动',
};

const WORKER_LABEL: Record<string, string> = {
  idle: '待机',
  initializing: '初始化中',
  ready: '就绪',
  error: '异常',
  disposed: '已释放',
};

const PERCEPTION_STATUS_LABEL: Record<PerceptionRuntimeStatus, string> = {
  disabled: '未启用',
  idle: '待机',
  initializing: '模型加载中',
  ready: '运行中',
  error: '异常',
  stopped: '已停止',
};

const PRESENCE_CN: Record<string, string> = {
  present: '在场',
  missing: '信号暂失',
  unknown: '等待确认',
};

const ACTIVITY_CN: Record<string, string> = {
  sitting: '坐下',
  standing: '站立',
  walking: '行走',
  standing_up: '起身',
  unknown: '未知',
};

const ZONE_CN: Record<string, string> = {
  entry: '入口',
  sofa: '沙发/座椅',
  living: '客厅',
  window: '阅读角',
  away: '画面外',
  unknown: '未定',
};

const VISUAL_EVENT_CN: Record<string, string> = {
  'person.entered': '进入',
  'person.sitting': '坐下',
  'person.walking': '行走',
  'person.stand_up': '起身',
  'person.left': '离开',
  'person.lost': '短暂丢失',
};

function phaseLabel(snapshot: ReturnType<typeof useVideoSession>['snapshot']): string {
  if (snapshot.phase === 'ended') return PHASE_LABEL.ended;
  if (!snapshot.fileName && snapshot.phase === 'idle') return PHASE_LABEL.idle;
  if (snapshot.phase === 'playing' && snapshot.samplerMode === 'unavailable') {
    return '播放中 · 未采样';
  }
  if (snapshot.phase === 'playing' && snapshot.samplerMode === 'raf-fallback') {
    return '播放 / 降级采样中';
  }
  return PHASE_LABEL[snapshot.phase];
}

export function VisionDock() {
  const { controller, snapshot, videoRef } = useVideoSession();
  const autoEnabled = useButlerStore((s) => s.autoEnabled);
  const openHelp = useUiStore((s) => s.openHelp);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepth = useRef(0);
  const [dragActive, setDragActive] = useState(false);

  const hasFile = snapshot.fileName !== null;
  const pipeline = snapshot.pipeline;
  const sampler = snapshot.sampler;
  const perception = snapshot.perception;
  const droppedTotal = pipeline
    ? pipeline.droppedStale +
      pipeline.droppedBusy +
      pipeline.droppedNotReady +
      pipeline.droppedError
    : 0;
  const bitmapsClosed = pipeline
    ? pipeline.bitmapsClosedMain + pipeline.bitmapsClosedWorker
    : 0;
  const canSeek =
    hasFile &&
    (snapshot.phase === 'ready' || snapshot.phase === 'playing' || snapshot.phase === 'paused');
  const canPlay =
    hasFile && snapshot.phase !== 'loading' && snapshot.phase !== 'error';
  const isPlaying = snapshot.phase === 'playing';
  const playLabel = isPlaying
    ? '暂停'
    : snapshot.phase === 'paused'
      ? '继续'
      : snapshot.phase === 'ended'
        ? '重播'
        : '播放';

  let footNote: string;
  if (perception?.enabled) {
    if (perception.status === 'disabled') {
      footNote = autoEnabled
        ? 'AUTO 已开启；当前仅采样传输，请启用本地 AI 感知。'
        : 'AI 感知未启动：开启 AUTO 或点击“启用 AI 感知”；当前仅视频采样传输。';
    } else if (perception.status === 'initializing' || perception.status === 'idle') {
      footNote = '模型加载中：就绪后的视觉事件才会驱动场景；提前播放时早期帧不会参与感知。';
    } else if (perception.status === 'error') {
      footNote = 'AI 感知异常：视频采样、播放与手动控制仍可用；可重试模型或更换视频。';
    } else {
      footNote = autoEnabled
        ? 'AUTO 已开启：真实视觉事件经 G1 本地规则驱动场景；手动锁仍优先。'
        : 'AUTO 未开启：视觉事件仅更新人物/3D 状态；启用底部 AUTO 后驱动设备。';
    }
  } else {
    footNote = autoEnabled
      ? 'AUTO 已开启；当前仅采样传输，未启用本地 AI 感知。'
      : 'AUTO 未开启且不会被自动开启；当前仅采样传输，未启用本地 AI 感知。';
  }

  const chooseFile = (file: File | null | undefined) => {
    if (!file) return;
    void controller.selectFile(file);
  };

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    chooseFile(file);
    event.target.value = '';
  };

  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepth.current = 0;
    setDragActive(false);
    chooseFile(event.dataTransfer.files?.[0] ?? null);
  };

  const onDragEnter = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    dragDepth.current += 1;
    setDragActive(true);
  };

  const onDragLeave = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragActive(false);
  };

  const onDragOver = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    if (!dragActive) setDragActive(true);
  };

  return (
    <section
      className={`vision-dock glass ${dragActive ? 'is-dragging' : ''}`}
      aria-label="本地视频输入与帧采样"
      data-testid="vision-dock"
      data-phase={snapshot.phase}
      data-sampler-mode={snapshot.samplerMode}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className="vision-head">
        <div className="vision-head-copy">
          <div className="eyebrow">
            <span className="eyebrow-dot eyebrow-dot--cyan" />
            LOCAL VIDEO
            <span className="eyebrow-cn">本地视频</span>
          </div>
          <h2 className="vision-title">视频输入与帧采样</h2>
        </div>
        <span className={`vision-phase vision-phase--${snapshot.phase}`} data-testid="video-phase" aria-live="polite">
          <span className="vision-phase-dot" />
          {phaseLabel(snapshot)}
        </span>
      </div>

      <div className="vision-file-row">
        <input
          ref={fileInputRef}
          type="file"
          accept=".mp4,.m4v,video/mp4,video/x-m4v"
          className="vision-file-input"
          data-testid="video-file-input"
          aria-label="选择本地 MP4 视频"
          onChange={onPick}
        />
        <button
          type="button"
          className="vision-pick-button"
          onClick={() => fileInputRef.current?.click()}
        >
          <Icon name="upload" size={14} />
          选择 MP4
        </button>
        <div className="vision-file-copy">
          {hasFile ? (
            <>
              <span className="vision-file-name" data-testid="video-filename" title={snapshot.fileName ?? ''}>
                {snapshot.fileName}
              </span>
              <span className="vision-file-meta" data-testid="video-meta">
                {snapshot.width > 0
                  ? `${snapshot.width}×${snapshot.height}`
                  : snapshot.phase === 'error'
                    ? '未读取尺寸'
                    : '读取尺寸中'}
                {' · '}
                {formatBytes(snapshot.fileSize)}
              </span>
            </>
          ) : (
            <span className="vision-file-hint">本地 MP4 · 也可直接拖放到此面板</span>
          )}
        </div>
      </div>

      <div
        className={`vision-preview ${hasFile ? 'has-file' : 'is-empty'}`}
        data-testid="video-dropzone"
        data-empty={!hasFile ? 'true' : 'false'}
      >
        <video
          ref={videoRef}
          className="vision-video"
          data-testid="video-element"
          muted
          playsInline
          preload="metadata"
          aria-label="本地视频预览"
        />
        <VisionOverlay
          perception={perception}
          videoWidth={snapshot.width}
          videoHeight={snapshot.height}
        />
        {!hasFile && (
          <div className="vision-empty">
            <span className="vision-empty-icon">
              <Icon name="video" size={24} />
            </span>
            <strong>选择或拖放本地 MP4</strong>
            <span>视频仅作为感知输入，不替换 3D 客厅；不上传、不保存。</span>
            <span className="vision-empty-steps" data-testid="video-empty-steps">
              演示提示：开启 AUTO → 选择真实人物 MP4 → 等“AI 感知运行中”→ 播放
            </span>
          </div>
        )}
        {snapshot.phase === 'loading' && (
          <div className="vision-preview-state">正在读取本地视频元数据…</div>
        )}
        {snapshot.phase === 'ended' && (
          <div className="vision-preview-state vision-preview-state--ended" data-testid="video-ended-state">
            <Icon name="check" size={16} />
            <span>播放结束 · Worker/帧资源已释放</span>
            <button
              type="button"
              className="vision-replay-button"
              data-testid="video-replay"
              onClick={() => void controller.play()}
            >
              <Icon name="play" size={11} />
              重播
            </button>
          </div>
        )}
        {dragActive && (
          <div className="vision-drop-overlay" data-testid="video-drag-overlay">
            <Icon name="upload" size={20} />
            松开以导入本地 MP4
          </div>
        )}
      </div>

      <div className="vision-timeline">
        <input
          type="range"
          className="vision-seek"
          data-testid="video-seek"
          aria-label="视频进度"
          min={0}
          max={Math.max(1, Math.round(snapshot.durationMs))}
          step={10}
          value={Math.min(Math.max(0, Math.round(snapshot.currentTimeMs)), Math.max(1, Math.round(snapshot.durationMs)))}
          disabled={!canSeek}
          onChange={(event) => controller.seekTo(Number(event.target.value))}
        />
        <div className="vision-time-row">
          <span data-testid="video-current-time">{formatTimeMs(snapshot.currentTimeMs)}</span>
          <span className="vision-time-sep">/</span>
          <span data-testid="video-duration">{formatTimeMs(snapshot.durationMs)}</span>
          <span className="vision-time-source" data-testid="video-timestamp-source">
            {snapshot.timestampSource === 'mediaTime'
              ? 'PTS = mediaTime'
              : snapshot.timestampSource === 'currentTime-fallback'
                ? 'PTS = currentTime（估算）'
                : 'PTS 待采样'}
          </span>
        </div>
      </div>

      <div className="vision-controls">
        <button
          type="button"
          className="vision-play-button"
          data-testid="video-play"
          onClick={() => void controller.togglePlay()}
          disabled={!canPlay}
        >
          <Icon name={isPlaying ? 'pause' : 'play'} size={15} />
          {playLabel}
        </button>
        <button
          type="button"
          className="vision-control-button"
          data-testid="video-stop"
          onClick={() => controller.stop()}
          disabled={!hasFile || snapshot.phase === 'loading' || snapshot.phase === 'error' || snapshot.phase === 'ended'}
        >
          <Icon name="stop" size={13} />
          停止
        </button>
        <label className="vision-fps" htmlFor="vision-fps-select">
          <span>采样</span>
          <select
            id="vision-fps-select"
            data-testid="video-sampling-fps"
            value={snapshot.samplingFps}
            onChange={(event) => controller.setSamplingFps(Number(event.target.value))}
            disabled={snapshot.phase === 'loading' || snapshot.phase === 'error'}
          >
            {SAMPLE_FPS_SELECT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="vision-status-row">
        <span className="vision-chip" data-testid="video-sampler-mode">
          {snapshot.samplerMode === 'unavailable' && !hasFile
            ? '采样待机'
            : SAMPLER_LABEL[snapshot.samplerMode]}
        </span>
        <span
          className={`vision-chip ${snapshot.workerState === 'error' ? 'is-error' : ''}`}
          data-testid="video-worker-state"
        >
          Worker {WORKER_LABEL[snapshot.workerState] ?? snapshot.workerState}
        </span>
        <span className="vision-chip" data-testid="video-epoch">
          epoch {snapshot.epoch}
        </span>
        <span className="vision-chip" data-testid="video-frame-seq">
          seq {snapshot.lastFrameSeq}
        </span>
      </div>

      <div className="vision-stats-grid" data-testid="video-stats">
        <div className="vision-stat">
          <span>采样</span>
          <strong data-testid="video-sampled-count">{sampler?.samples ?? 0}</strong>
        </div>
        <div className="vision-stat">
          <span>已确认</span>
          <strong data-testid="video-ack-count">{pipeline?.acked ?? 0}</strong>
        </div>
        <div className="vision-stat">
          <span>丢弃</span>
          <strong data-testid="video-dropped-count">{droppedTotal}</strong>
        </div>
        <div className="vision-stat">
          <span>队列</span>
          <strong data-testid="video-queue-depth">{pipeline?.queueDepth ?? 0}</strong>
        </div>
      </div>

      <div className="vision-metrics" data-testid="video-metrics">
        <span data-testid="video-latency-stats">
          采样处理{' '}
          {pipeline && pipeline.latency.samplingWorkMs.count > 0
            ? `p50 ${pipeline.latency.samplingWorkMs.p50}ms / p95 ${pipeline.latency.samplingWorkMs.p95}ms`
            : '—'}
        </span>
        <span>
          Worker 往返{' '}
          {pipeline && pipeline.latency.workerRoundTripMs.count > 0
            ? `p50 ${pipeline.latency.workerRoundTripMs.p50}ms / p95 ${pipeline.latency.workerRoundTripMs.p95}ms`
            : '—'}
        </span>
      </div>

      <div className="vision-resource-row" data-testid="video-resource-stats">
        <span>
          帧位图 创建 {pipeline?.bitmapsCreated ?? 0} · 已释放 {bitmapsClosed}
          {pipeline && pipeline.bitmapsInDoubt > 0 ? ` · 终止时不确定 ${pipeline.bitmapsInDoubt}` : ''}
        </span>
        <span data-testid="video-last-pts">
          {snapshot.lastPtsMs !== null ? `PTS ${snapshot.lastPtsMs} ms` : 'PTS —'}
        </span>
      </div>

      {perception && (
        <div
          className="vision-ai-block"
          data-testid="perception-block"
          data-status={perception.status}
          data-enabled={perception.enabled ? 'true' : 'false'}
        >
          <div className="vision-ai-head">
            <div className="eyebrow">
              <span className="eyebrow-dot eyebrow-dot--cyan" />
              AI PERCEPTION
              <span className="eyebrow-cn">本地模型感知</span>
            </div>
            <span
              className={`vision-ai-status vision-ai-status--${perception.status}`}
              data-testid="perception-status"
              role="status"
              aria-live="polite"
            >
              <span className="vision-ai-status-dot" />
              {PERCEPTION_STATUS_LABEL[perception.status] ?? perception.status}
            </span>
          </div>

          {perception.status === 'initializing' && (
            <div className="vision-ai-loading" data-testid="perception-loading">
              <span className="vision-ai-spinner" />
              <span>正在加载本地模型：PoseLandmarker Lite（WASM / GPU）…</span>
              <span className="vision-ai-loading-note">冷启动约 6–10 秒（取决于机器）；可继续播放，但就绪前的帧不会参与感知。</span>
            </div>
          )}

          {perception.status === 'idle' && (
            <div className="vision-ai-loading">等待视频播放后开始真实模型推理…</div>
          )}

          {(perception.status === 'ready' || perception.status === 'stopped') && (
            <>
              <div className="vision-ai-model" data-testid="perception-model">
                <Icon name="video" size={12} />
                PoseLandmarker Lite
                {' · '}
                <strong>{perception.model?.delegate ?? perception.delegate ?? 'GPU'}</strong>
                {' · '}
                本地姿态推理（仅姿态，人体框由关键点推导）
                {perception.model?.initMs ? ` · 初始化 ${Math.round(perception.model.initMs)}ms` : ''}
              </div>
              <div className="vision-ai-current" data-testid="perception-current">
                {perception.current?.track ? (
                  <>
                    <span className={`vision-ai-dot vision-ai-dot--${perception.current.activity}`} />
                    <span>人物 {PRESENCE_CN[perception.current.presence] ?? perception.current.presence}</span>
                    <span className="vision-ai-sep">·</span>
                    <span data-testid="perception-activity">
                      {ACTIVITY_CN[perception.current.activity] ?? perception.current.activity}
                      {' '}
                      {Math.round(perception.current.activityConfidence * 100)}%
                    </span>
                    <span className="vision-ai-sep">·</span>
                    <span data-testid="perception-zone">
                      {ZONE_CN[perception.current.zone] ?? perception.current.zone}
                    </span>
                    <span className="vision-ai-sep">·</span>
                    <span>{perception.current.track.trackId}</span>
                  </>
                ) : (
                  <span>等待真实人物进入画面…</span>
                )}
              </div>
              <div className="vision-ai-events" data-testid="visual-event-log">
                {perception.events.length > 0 ? (
                  perception.events.slice(0, 4).map((event) => (
                    <div
                      className="vision-ai-event"
                      key={event.id}
                      data-testid="visual-event-row"
                      data-event-type={event.type}
                      data-event-id={event.id}
                    >
                      <span className="vision-ai-event-time">{formatTimeMs(event.ptsMs)}</span>
                      <span className="vision-ai-event-type">{VISUAL_EVENT_CN[event.type] ?? event.type}</span>
                      <span className="vision-ai-event-title" title={event.decision?.title ?? event.error ?? ''}>
                        {event.dispatched
                          ? event.decision?.title ?? '已派发'
                          : `派发失败${event.error ? `：${event.error}` : ''}`}
                      </span>
                    </div>
                  ))
                ) : (
                  <span className="vision-ai-events-empty">暂无视觉事件 · 时间窗口确认后才会派发 G1 person.* 事件</span>
                )}
              </div>
              <div className="vision-ai-metrics" data-testid="perception-inference">
                <span>
                  推理 p50/p95：姿态{' '}
                  {perception.inference.poseMs.count > 0
                    ? `${perception.inference.poseMs.p50}/${perception.inference.poseMs.p95}ms`
                    : '—'}
                </span>
                <span>
                  处理 {perception.framesProcessed} 帧 · 丢弃 {perception.framesDropped} · 事件 {perception.eventCount}
                </span>
              </div>
            </>
          )}

          {perception.status === 'error' && (
            <div className="vision-banner vision-banner--error" data-testid="perception-error" role="alert">
              <Icon name="alert" size={15} />
              <div>
                <strong>本地 AI 感知不可用</strong>
                <span>{perception.error ?? '模型 Worker 异常退出；视频输入与 G1 3D 仍可使用。'}</span>
                <span className="vision-ai-error-hint">视频采样与 G1 仍可用；可重试模型、更换视频，或切回模拟。</span>
              </div>
              <button
                type="button"
                className="vision-banner-action"
                data-testid="perception-retry"
                onClick={() => void controller.retryPerception()}
              >
                重试模型
              </button>
            </div>
          )}

          {perception.status === 'stopped' && (
            <div className="vision-ai-loading" data-testid="perception-stopped">
              视频结束 · AI 感知已停止并释放模型 Worker；视觉事件保留在 G1 时间线中。
            </div>
          )}

          {perception.status === 'disabled' && (
            <div className="vision-ai-loading vision-ai-loading--cta">
              {perception.enabled ? (
                <>
                  <span>
                    AI 感知未启动：开启 AUTO 或手动启用本地模型；当前仅视频采样传输。
                  </span>
                  {!snapshot.samplerMode || snapshot.samplerMode === 'rvfc' ? (
                    <button
                      type="button"
                      className="vision-banner-action"
                      data-testid="perception-enable"
                      onClick={() => controller.enablePerception()}
                    >
                      启用 AI 感知
                    </button>
                  ) : null}
                </>
              ) : (
                'AI 感知未启用（调试参数 p1Perception=0）；当前仅视频采样传输。'
              )}
            </div>
          )}
        </div>
      )}

      {snapshot.fallbackRequired && (
        <div className="vision-banner vision-banner--warn" data-testid="video-fallback-required" role="status">
          <div>
            <strong>当前浏览器不支持 requestVideoFrameCallback</strong>
            <span>采样未启动；不会静默生成时间戳。如确需继续，可显式启用受控降级采样（rAF + currentTime 估算）。</span>
          </div>
          <button
            type="button"
            className="vision-banner-action"
            data-testid="video-enable-fallback"
            onClick={() => controller.enableFallback()}
          >
            启用降级采样
          </button>
        </div>
      )}

      {snapshot.samplerMode === 'raf-fallback' && (
        <div className="vision-banner vision-banner--warn" data-testid="video-fallback-active" role="status">
          <Icon name="alert" size={14} />
          <div>
            <strong>受控降级采样中</strong>
            <span>时间戳来自 video.currentTime 估算（标记为 currentTime-fallback），不是精确呈现帧 mediaTime PTS。</span>
          </div>
        </div>
      )}

      {snapshot.error && (
        <div className="vision-banner vision-banner--error" data-testid="video-error" role="alert">
          <Icon name="alert" size={15} />
          <div>
            <strong>{snapshot.error.message}</strong>
            {snapshot.error.detail && <span>{snapshot.error.detail}</span>}
          </div>
        </div>
      )}

      {snapshot.workerError && (
        <div className="vision-banner vision-banner--error" data-testid="video-worker-error" role="alert">
          <Icon name="alert" size={15} />
          <div>
            <strong>帧 Worker 不可用</strong>
            <span>{snapshot.workerError}</span>
          </div>
          <button
            type="button"
            className="vision-banner-action"
            data-testid="video-retry-worker"
            onClick={() => void controller.retryWorker()}
          >
            重试 Worker
          </button>
        </div>
      )}

      <div className="vision-foot">
        <span className="vision-foot-privacy">
          <Icon name="shield" size={12} />
          本地处理 · 不上传 · 不保存帧
        </span>
        <span className="vision-foot-note">{footNote}</span>
        <button
          type="button"
          className="vision-foot-link"
          data-testid="vision-help"
          onClick={() => openHelp('quickstart')}
        >
          使用说明 / 环境检查
        </button>
      </div>
    </section>
  );
}
