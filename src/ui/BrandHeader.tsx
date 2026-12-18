import { useButlerStore } from '../domain/store';
import { useUiStore } from '../store/ui';
import { BrandMark, Icon } from './icons';

export function BrandHeader() {
  const autoEnabled = useButlerStore((s) => s.autoEnabled);
  const ambient = useButlerStore((s) => s.ambient);
  const inputMode = useUiStore((s) => s.inputMode);
  const isVideo = inputMode === 'video';

  return (
    <div className="brand-card glass" data-testid="brand">
      <div className="brand-mark">
        <BrandMark size={46} />
      </div>
      <div className="brand-copy">
        <div className="brand-eyebrow">
          <span>RESIDENCE 01</span>
          <span className="brand-eyebrow-dot" />
          <span>SMART LIVING</span>
        </div>
        <h1 className="brand-name">
          AI Super Butler<span className="brand-period">.</span>
        </h1>
        <div className="brand-status">
          <span className="status-dot" />
          <span>系统在线</span>
          <span className="status-sep" />
          <span className="simulation-word" data-testid="source-mode-label">
            {isVideo ? 'LOCAL VIDEO' : 'SIMULATION'}
          </span>
          <span>{isVideo ? '本地视频' : '模拟环境'}</span>
          {autoEnabled && (
            <>
              <span className="status-sep" />
              <span className="brand-auto">
                <Icon name="auto" size={11} />
                AUTO 运行中
              </span>
            </>
          )}
          {!autoEnabled && ambient === 'night' && (
            <>
              <span className="status-sep" />
              <span>夜间模式</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
