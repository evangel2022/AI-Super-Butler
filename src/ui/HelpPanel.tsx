import { useCallback, useEffect, useRef, useState } from 'react';
import { useUiStore } from '../store/ui';
import {
  PRODUCT_STAGE,
  collectProductDiagnostics,
  type DiagnosticCheck,
  type DiagnosticReport,
} from '../product/diagnostics';
import { Icon } from './icons';

const STATUS_LABEL: Record<DiagnosticCheck['status'], string> = {
  pass: '通过',
  warn: '注意',
  fail: '未通过',
  info: '信息',
};

function statusIcon(status: DiagnosticCheck['status']) {
  if (status === 'pass') return 'check';
  if (status === 'fail' || status === 'warn') return 'alert';
  return 'info';
}

function QuickStartContent() {
  return (
    <div className="help-quickstart" data-testid="help-quickstart">
      <section className="help-section">
        <div className="help-step-index">01</div>
        <div>
          <h3>模拟客厅 · 不加载模型</h3>
          <p>
            直接打开页面即可旋转视角、点击主灯/落地灯/空调/窗帘/电视，或使用底部“回家 / 休息 / 睡眠”。开启
            <strong> AUTO</strong> 后，点击左下模拟人物事件可观察主动管家：进入→回家、坐下→休息、行走→恢复回家、离开→离家、短暂丢失 6 秒宽限。手动改设备后，AUTO 会保留该设定，直到“交还 AUTO”或切换场景。
          </p>
        </div>
      </section>
      <section className="help-section">
        <div className="help-step-index">02</div>
        <div>
          <h3>本地视频 · 真实模型闭环</h3>
          <ol className="help-list">
            <li>左下切到 <strong>本地视频</strong>，选择 H.264 MP4（也支持拖放；建议 1280×720 以上、短片段）。</li>
            <li>
              要驱动设备：先点底部 <strong>AUTO</strong>；只想观察识别：点视频面板里的 <strong>启用 AI 感知</strong>。二者都会在本机加载真实模型，默认视频输入不会自动加载模型。
            </li>
            <li>等待 AI 感知显示 <strong>运行中</strong>（冷启动约 6–10 秒，取决于机器；加载不阻塞视频播放），再点播放。提前播放时，模型就绪前的帧不会参与感知。</li>
            <li>
              观察叠加层中的主人物框（由真实 33 点姿态推导）/ 33 点骨架、当前人物状态、视觉事件与 G1 决策。只开 AUTO 才会把事件映射到场景与设备；只启用感知时仅更新人物/3D 与事件日志。
            </li>
          </ol>
          <p className="help-note">
            真实演示素材（Mixkit 片段及派生片段）仅保留在本机 <code>tests/fixtures/p1/real/</code>，<strong>不随公开发布包分发</strong>；清单与许可见 SOURCES.md。公开包默认使用姿态模型（PoseLandmarker Lite）与您自己的本地 MP4；EfficientDet-Lite0 检测器已因许可证据不足移除，当前仅做单主人物姿态/活动识别。
          </p>
        </div>
      </section>
      <section className="help-section">
        <div className="help-step-index">03</div>
        <div>
          <h3>故障与隐私</h3>
          <p>
            模型加载/推理/Worker 失败时，只有 AI 感知显示异常，视频采样、视频播放与 G1/3D 继续可用；可点“重试模型”或更换视频。受控降级采样（无 rVFC）不启动模型。视频与模型推理都在本机浏览器内完成，不上传、不保存帧；没有真实摄像头或真实家电。
          </p>
        </div>
      </section>
      <section className="help-section help-section--limits">
        <div className="help-step-index">!</div>
        <div>
          <h3>能力边界（请先阅读）</h3>
          <p>
            当前是 <strong>参考布局 + 本地真实素材调参</strong> 的产品化原型：仅单主人物驱动 G1、不识别身份、不构成通用行为识别准确率承诺，也不替代医疗/安防设备。EfficientDet-Lite0 已移除，公开运行时为仅姿态（单人物）；多人识别能力不在当前范围。完整限制见 <code>docs/release-gate/</code>。
          </p>
        </div>
      </section>
    </div>
  );
}

function DiagnosticsContent() {
  const [report, setReport] = useState<DiagnosticReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const next = await collectProductDiagnostics();
      if (mounted.current) setReport(next);
    } catch (caught) {
      if (mounted.current) setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!report && !loading) void refresh();
    // Run once when the diagnostics tab mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const download = () => {
    if (!report) return;
    try {
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const stamp = report.generatedAt.replace(/[:.]/g, '-');
      anchor.href = url;
      anchor.download = `asb-diagnostics-${stamp}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage('诊断 JSON 已在本机生成并下载（不含视频帧/关键点坐标）。');
    } catch (caught) {
      setMessage(`下载失败：${caught instanceof Error ? caught.message : String(caught)}`);
    }
  };

  const copy = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      setMessage('诊断 JSON 已复制到剪贴板。');
    } catch {
      setMessage('剪贴板不可用（需要浏览器权限）；请使用“下载诊断 JSON”。');
    }
  };

  return (
    <div className="help-diagnostics" data-testid="help-diagnostics">
      <div className="help-diag-toolbar">
        <div>
          <strong>环境与诊断</strong>
          <span>只读本地检查 · 不上传、不含视频帧</span>
        </div>
        <div className="help-diag-actions">
          <button
            type="button"
            className="help-action"
            data-testid="diagnostics-refresh"
            onClick={() => void refresh()}
            disabled={loading}
          >
            {loading ? '检查中…' : '重新检查'}
          </button>
          <button
            type="button"
            className="help-action"
            data-testid="diagnostics-download"
            onClick={download}
            disabled={!report || loading}
          >
            下载诊断 JSON
          </button>
          <button
            type="button"
            className="help-action"
            data-testid="diagnostics-copy"
            onClick={() => void copy()}
            disabled={!report || loading}
          >
            复制
          </button>
        </div>
      </div>

      {error && (
        <div className="vision-banner vision-banner--error" data-testid="diagnostics-error" role="alert">
          <Icon name="alert" size={15} />
          <div>
            <strong>诊断收集失败</strong>
            <span>{error}</span>
          </div>
        </div>
      )}
      {message && (
        <div className="help-message" data-testid="diagnostics-message" role="status">
          {message}
        </div>
      )}

      {!report && loading && (
        <div className="help-diag-loading" data-testid="diagnostics-loading">
          <span className="vision-ai-spinner" /> 正在检查浏览器能力、本地模型资产与当前状态…
        </div>
      )}

      {report && (
        <>
          <div className="help-diag-rollup">
            <span className={`help-rollup-badge help-rollup-badge--${report.rollup.overall.toLowerCase()}`} data-testid="diagnostics-rollup" data-overall={report.rollup.overall}>
              {report.rollup.overall}
            </span>
            <span className="help-rollup-counts" data-testid="diagnostics-counts">
              通过 {report.rollup.pass} · 注意 {report.rollup.warn} · 未通过 {report.rollup.fail} · 信息 {report.rollup.info}
            </span>
            <span className="help-rollup-time">检查于 {new Date(report.generatedAt).toLocaleTimeString()}</span>
          </div>

          <div className="help-check-list" data-testid="diagnostics-checks">
            {report.checks.map((check) => (
              <div
                className={`help-check help-check--${check.status}`}
                key={check.id}
                data-testid={`diagnostics-check-${check.id}`}
                data-status={check.status}
              >
                <span className="help-check-icon">
                  <Icon name={statusIcon(check.status)} size={13} />
                </span>
                <div className="help-check-copy">
                  <div className="help-check-title">
                    <strong>{check.label}</strong>
                    <span>{STATUS_LABEL[check.status]}</span>
                  </div>
                  <div className="help-check-detail">{check.detail}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="help-env-grid">
            <div>
              <span>应用</span>
              <strong>{report.appVersion} · {PRODUCT_STAGE}</strong>
            </div>
            <div>
              <span>视口 / DPR</span>
              <strong>{report.environment.viewport} · DPR {report.environment.dpr}</strong>
            </div>
            <div>
              <span>GPU</span>
              <strong>{report.environment.webglRenderer ?? '未知'}</strong>
            </div>
            <div>
              <span>CPU 线程 / 设备内存</span>
              <strong>
                {report.environment.hardwareConcurrency ?? '—'} 线程 · {report.environment.deviceMemoryGB ?? '—'} GB
              </strong>
            </div>
            <div>
              <span>视频会话</span>
              <strong>
                {report.vision.phase} · {report.vision.perceptionStatus ?? '—'} · {report.vision.fileName ?? '无文件'}
              </strong>
            </div>
            <div>
              <span>当前 G1</span>
              <strong>
                {report.g1.activeScene ?? '—'} · {report.g1.person.presence}/{report.g1.person.activity} ·
                AUTO {report.g1.autoEnabled ? '开' : '关'}
              </strong>
            </div>
            <div>
              <span>模型资产</span>
              <strong>
                {report.assets.manifestOk
                  ? `${report.assets.entries.filter((entry) => entry.status === 'ok').length}/${report.assets.entries.length} 可达`
                  : '清单不可用'}
              </strong>
            </div>
            <div>
              <span>错误状态</span>
              <strong>
                worker {report.errors.transportWorkerState ?? '—'} · perception {report.errors.perceptionStatus ?? '—'}
              </strong>
            </div>
          </div>
          <p className="help-note">
            环境检查只验证能力与资产可达性；模型准确率/性能请参考 <code>docs/product-readiness/</code> 的测试与长时报告。诊断报告不含视频帧、完整关键点或个人信息。
          </p>
        </>
      )}
    </div>
  );
}

export function HelpPanel() {
  const open = useUiStore((s) => s.helpOpen);
  const tab = useUiStore((s) => s.helpTab);
  const openHelp = useUiStore((s) => s.openHelp);
  const closeHelp = useUiStore((s) => s.closeHelp);
  const setHelpTab = useUiStore((s) => s.setHelpTab);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeHelp();
      if (event.key !== 'Tab') return;
      const panel = panelRef.current;
      if (!panel) return;
      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.getClientRects().length > 0 || el === document.activeElement);
      if (focusable.length === 0) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !panel.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !panel.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    const timer = setTimeout(() => closeRef.current?.focus(), 30);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearTimeout(timer);
      // Restore focus to the trigger after the dialog closes (keyboard users
      // must not be dropped back at document.body).
      const target = previousFocus.current;
      previousFocus.current = null;
      if (target && target.isConnected) setTimeout(() => target.focus(), 0);
    };
  }, [open, closeHelp]);

  if (!open) return null;

  return (
    <div
      className="help-backdrop"
      data-testid="help-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeHelp();
      }}
    >
      <section
        ref={panelRef}
        className="help-panel glass"
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-title"
        data-testid="help-panel"
      >
        <header className="help-head">
          <div>
            <div className="eyebrow">
              <span className="eyebrow-dot eyebrow-dot--gold" />
              PRODUCT GUIDE &amp; DIAGNOSTICS
              <span className="eyebrow-cn">帮助与环境诊断</span>
            </div>
            <h2 id="help-title">快速开始 · 环境检查 · 诊断</h2>
            <p>本地优先 · 不上传 · 无真实摄像头/家电 · 目标桌面 Chrome / Edge</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="help-close"
            data-testid="help-close"
            aria-label="关闭帮助与诊断"
            onClick={closeHelp}
          >
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="help-tabs" role="tablist" aria-label="帮助与诊断内容">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'quickstart'}
            className={`help-tab ${tab === 'quickstart' ? 'is-active' : ''}`}
            data-testid="help-tab-quickstart"
            onClick={() => setHelpTab('quickstart')}
          >
            <Icon name="info" size={13} /> 快速开始
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'diagnostics'}
            className={`help-tab ${tab === 'diagnostics' ? 'is-active' : ''}`}
            data-testid="help-tab-diagnostics"
            onClick={() => setHelpTab('diagnostics')}
          >
            <Icon name="shield" size={13} /> 环境与诊断
          </button>
        </div>
        <div className="help-body" role="tabpanel">
          {tab === 'quickstart' ? <QuickStartContent /> : <DiagnosticsContent />}
        </div>
        <footer className="help-foot">
          <span>公开发布门槛 · ASB-RELEASE-GATE-001</span>
          <button type="button" className="help-action" onClick={() => openHelp('quickstart')}>
            返回快速开始
          </button>
        </footer>
      </section>
    </div>
  );
}
