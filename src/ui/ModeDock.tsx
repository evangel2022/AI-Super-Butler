import { Fragment } from 'react';
import { butlerStore, useButlerStore } from '../domain/store';
import type { SceneMode } from '../domain/types';
import { createControlEventId, useUiStore } from '../store/ui';
import { Icon, type IconName } from './icons';

const MODES: Array<{
  id: SceneMode | 'auto';
  label: string;
  english: string;
  icon: IconName;
  testId: string;
}> = [
  { id: 'home', label: '回家', english: 'ARRIVE HOME', icon: 'home', testId: 'mode-home' },
  { id: 'relax', label: '休息', english: 'UNWIND', icon: 'relax', testId: 'mode-relax' },
  { id: 'sleep', label: '睡眠', english: 'SLEEP', icon: 'sleep', testId: 'mode-sleep' },
  { id: 'auto', label: 'AUTO', english: 'PROACTIVE', icon: 'auto', testId: 'mode-auto' },
];

export function ModeDock() {
  const autoEnabled = useButlerStore((s) => s.autoEnabled);
  const activeScene = useButlerStore((s) => s.activeScene);

  const activateScene = (scene: SceneMode) => {
    butlerStore.getState().dispatch({
      id: createControlEventId('scene'),
      type: 'scene.activate',
      scene,
      source: 'user',
      inputMode: useUiStore.getState().inputMode,
    });
  };

  const toggleAuto = () => {
    butlerStore.getState().dispatch({
      id: createControlEventId('auto'),
      type: 'auto.set',
      enabled: !autoEnabled,
      source: 'user',
      inputMode: useUiStore.getState().inputMode,
    });
  };

  return (
    <nav className="mode-dock glass" aria-label="场景模式" data-testid="mode-dock">
      {MODES.map((mode) => {
        const isAuto = mode.id === 'auto';
        const active = isAuto ? autoEnabled : !autoEnabled && activeScene === mode.id;
        return (
          <Fragment key={mode.id}>
            {isAuto && <span className="mode-divider" aria-hidden="true" />}
            <button
              type="button"
              className={`mode-button ${active ? 'is-active' : ''} ${isAuto ? 'mode-button--auto' : ''}`}
              data-testid={mode.testId}
              aria-pressed={active}
              title={
                isAuto
                  ? autoEnabled
                    ? '关闭 AUTO 主动管家'
                    : '启用 AUTO 主动管家'
                  : `${mode.label}模式`
              }
              onClick={() => (isAuto ? toggleAuto() : activateScene(mode.id as SceneMode))}
            >
              <span className="mode-icon-wrap">
                <Icon name={mode.icon} size={20} />
                {!isAuto && autoEnabled && activeScene === mode.id && (
                  <span className="mode-scene-dot" aria-hidden="true" />
                )}
              </span>
              <span className="mode-copy">
                <span className="mode-label">
                  {mode.label}
                  {isAuto && autoEnabled && <span className="auto-on-chip">ON</span>}
                </span>
                <span className="mode-english">{mode.english}</span>
              </span>
            </button>
          </Fragment>
        );
      })}
    </nav>
  );
}
