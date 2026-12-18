import { useUiStore } from '../store/ui';
import type { InputMode } from '../domain/types';
import { Icon } from './icons';

/**
 * Explicit input-source choice. Switching modes never resets G1 devices/person
 * state and never toggles AUTO; video mode simply stops rendering simulation
 * controls and mounts the local-video panel.
 */
export function InputSourceSwitch() {
  const inputMode = useUiStore((s) => s.inputMode);
  const setInputMode = useUiStore((s) => s.setInputMode);

  const choose = (mode: InputMode) => {
    if (mode === inputMode) return;
    if (mode === 'video') useUiStore.getState().closeDevice();
    setInputMode(mode);
  };

  return (
    <div className="input-source glass" data-testid="input-source-switch" role="group" aria-label="输入源">
      <span className="input-source-label">
        <Icon name="signal" size={12} />
        输入源
      </span>
      <div className="input-source-options">
        <button
          type="button"
          className={`input-source-button ${inputMode === 'simulation' ? 'is-active' : ''}`}
          data-testid="input-source-simulation"
          aria-pressed={inputMode === 'simulation'}
          onClick={() => choose('simulation')}
          title="G1 模拟输入：保留全部原有模拟人物操作"
        >
          <Icon name="sparkle" size={12} />
          模拟
        </button>
        <button
          type="button"
          className={`input-source-button ${inputMode === 'video' ? 'is-active' : ''}`}
          data-testid="input-source-video"
          aria-pressed={inputMode === 'video'}
          onClick={() => choose('video')}
          title="本地 MP4 输入：仅在本机浏览器处理，不上传、不持久化"
        >
          <Icon name="video" size={13} />
          本地视频
        </button>
      </div>
    </div>
  );
}
