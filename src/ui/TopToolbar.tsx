import { butlerStore, useButlerStore } from '../domain/store';
import { useUiStore } from '../store/ui';
import { Icon } from './icons';

export function TopToolbar() {
  const ambient = useButlerStore((s) => s.ambient);
  const sceneStatus = useUiStore((s) => s.sceneStatus);
  const resetCamera = useUiStore((s) => s.resetCamera);
  const openHelp = useUiStore((s) => s.openHelp);

  const setAmbient = (next: 'day' | 'night') => {
    if (next !== ambient) {
      butlerStore.getState().dispatch({
        type: 'ambient.set',
        ambient: next,
        source: 'user',
        inputMode: useUiStore.getState().inputMode,
      });
    }
  };

  return (
    <div className="top-toolbar glass" role="toolbar" aria-label="环境与视角">
      <div className="theme-switch" role="group" aria-label="环境光照">
        <button
          type="button"
          data-testid="ambient-day"
          className={`theme-option ${ambient === 'day' ? 'is-active' : ''}`}
          aria-pressed={ambient === 'day'}
          onClick={() => setAmbient('day')}
        >
          <Icon name="sun" size={15} />
          <span>日间</span>
        </button>
        <button
          type="button"
          data-testid="ambient-night"
          className={`theme-option ${ambient === 'night' ? 'is-active' : ''}`}
          aria-pressed={ambient === 'night'}
          onClick={() => setAmbient('night')}
        >
          <Icon name="moon" size={14} />
          <span>夜间</span>
        </button>
      </div>
      <span className="toolbar-divider" />
      <button
        type="button"
        className="toolbar-button"
        data-testid="reset-view"
        onClick={resetCamera}
        disabled={sceneStatus !== 'ready'}
        title="返回默认客厅视角"
      >
        <Icon name="reset" size={15} />
        <span>复位视角</span>
      </button>
      <span className="toolbar-divider" />
      <button
        type="button"
        className="toolbar-button"
        data-testid="help-open"
        onClick={() => openHelp('quickstart')}
        aria-haspopup="dialog"
        title="快速开始、环境检查与诊断"
      >
        <Icon name="info" size={15} />
        <span>帮助与诊断</span>
      </button>
      <span className="toolbar-divider" />
      <span className="toolbar-hint">
        拖动旋转 <span>·</span> 滚轮缩放 <span>·</span> 点击设备
      </span>
    </div>
  );
}
