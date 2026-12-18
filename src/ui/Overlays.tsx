import { useProgress } from '@react-three/drei';
import { useUiStore } from '../store/ui';
import { BrandMark, Icon } from './icons';

export function LoadingOverlay() {
  const sceneStatus = useUiStore((s) => s.sceneStatus);
  const personStatus = useUiStore((s) => s.personStatus);
  const inputMode = useUiStore((s) => s.inputMode);
  const { progress, item } = useProgress();

  const waitingForRoom = sceneStatus === 'loading';
  const waitingForPerson = sceneStatus === 'ready' && personStatus === 'loading';
  const visible = sceneStatus !== 'error' && (waitingForRoom || waitingForPerson);

  if (!visible) return null;

  const pct = Math.round(Math.max(4, Math.min(100, progress)));
  const detail = waitingForRoom
    ? item?.includes('living-room')
      ? '正在细调灯光、材质与家具资产'
      : '正在构建 3D 客厅与 PBR 材质'
    : '正在载入人物骨骼与动作';

  return (
    <div className="loading-overlay" data-testid="loading-overlay" role="status" aria-live="polite">
      <div className="loading-atmosphere" />
      <div className="loading-content">
        <div className="loading-mark">
          <BrandMark size={58} />
        </div>
        <div className="loading-eyebrow">
          <span className="eyebrow-dot eyebrow-dot--gold" />
          AI SUPER BUTLER · RESIDENCE 01
        </div>
        <h2 className="loading-title">Preparing your living room</h2>
        <p className="loading-sub">正在构建你的智能客厅与主动管家场景</p>
        <div className="loading-bar-wrap">
          <div className="loading-bar">
            <div className="loading-bar-fill" style={{ width: `${pct}%` }} />
          </div>
          <div className="loading-meta">
            <span>{detail}</span>
            <span className="loading-pct">{pct}%</span>
          </div>
        </div>
        <div className="loading-foot">
          <span className="loading-foot-dot" />
          {inputMode === 'video'
            ? '本地实时渲染 · 本地视频输入（不上传、不保存帧）'
            : '本地实时渲染 · 所有人物与感知数据均为模拟'}
        </div>
      </div>
    </div>
  );
}

export function SceneErrorOverlay() {
  const sceneStatus = useUiStore((s) => s.sceneStatus);
  const errorMessage = useUiStore((s) => s.errorMessage);

  if (sceneStatus !== 'error') return null;

  return (
    <div className="error-overlay" data-testid="scene-error" role="alert">
      <div className="error-card glass">
        <div className="error-icon">
          <Icon name="alert" size={26} />
        </div>
        <div className="error-eyebrow">SCENE LOAD ERROR · 场景加载异常</div>
        <h2 className="error-title">无法加载 3D 客厅</h2>
        <p className="error-desc">
          房间模型加载失败，应用其余界面仍可正常使用。请检查模型文件是否可访问，或重新加载场景。
        </p>
        <div className="error-detail">
          <span>错误详情</span>
          <code>{errorMessage || 'GLB 模型请求失败或解析异常'}</code>
        </div>
        <div className="error-actions">
          <button type="button" className="error-primary" onClick={() => window.location.reload()}>
            <Icon name="reset" size={15} />
            重新加载场景
          </button>
          <span className="error-path">/assets/room/living-room.glb</span>
        </div>
        <div className="error-hint">
          <Icon name="info" size={13} />
          请确认已执行构建，且 <code>public/assets/room/living-room.glb</code> 存在并可被静态服务器读取。
        </div>
      </div>
    </div>
  );
}

export function PersonErrorNotice() {
  const sceneStatus = useUiStore((s) => s.sceneStatus);
  const personStatus = useUiStore((s) => s.personStatus);
  if (sceneStatus !== 'ready' || personStatus !== 'error') return null;
  return (
    <div className="person-error-notice glass" data-testid="person-error-notice" role="status">
      <Icon name="alert" size={14} />
      人物模型未能加载，客厅与设备控制仍可正常使用。
    </div>
  );
}
