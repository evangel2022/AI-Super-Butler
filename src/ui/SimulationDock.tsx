import { butlerStore, useButlerStore } from '../domain/store';
import { createControlEventId, useUiStore } from '../store/ui';
import { Icon, type IconName } from './icons';

const SIM_EVENTS: Array<{
  type: 'person.entered' | 'person.sitting' | 'person.stand_up' | 'person.walking' | 'person.left' | 'person.lost';
  label: string;
  icon: IconName;
  testId: string;
}> = [
  { type: 'person.entered', label: '进入', icon: 'enter', testId: 'sim-entered' },
  { type: 'person.sitting', label: '坐下', icon: 'sit', testId: 'sim-sitting' },
  { type: 'person.stand_up', label: '起身', icon: 'stand', testId: 'sim-stand-up' },
  { type: 'person.walking', label: '行走', icon: 'walk', testId: 'sim-walking' },
  { type: 'person.left', label: '离开', icon: 'leave', testId: 'sim-left' },
  { type: 'person.lost', label: '短暂丢失', icon: 'lost', testId: 'sim-lost' },
];

export function SimulationDock() {
  const person = useButlerStore((s) => s.person);
  const autoEnabled = useButlerStore((s) => s.autoEnabled);

  const emit = (type: (typeof SIM_EVENTS)[number]['type']) => {
    butlerStore.getState().dispatch({
      id: createControlEventId('sim'),
      type,
      source: 'simulation',
      inputMode: useUiStore.getState().inputMode,
    });
  };

  const disabled = (type: (typeof SIM_EVENTS)[number]['type']): boolean => {
    if (type === 'person.stand_up') return person.activity !== 'sitting';
    if (type === 'person.left') return person.presence === 'away';
    if (type === 'person.lost') return person.presence !== 'present';
    return false;
  };

  return (
    <section className="simulation-dock glass" aria-label="模拟人物事件" data-testid="simulation-dock">
      <div className="sim-head">
        <div className="sim-head-copy">
          <div className="eyebrow">
            <span className="eyebrow-dot eyebrow-dot--amber" />
            SIMULATION
            <span className="eyebrow-cn">模拟输入</span>
          </div>
          <h2 className="sim-title">模拟人物事件</h2>
        </div>
        <div className={`sim-live-tag ${autoEnabled ? 'is-auto' : ''}`}>
          <span className="sim-live-dot" />
          {autoEnabled ? 'AUTO 监听中' : '仅感知更新'}
        </div>
      </div>
      <div className="sim-grid">
        {SIM_EVENTS.map((item) => (
          <button
            key={item.type}
            type="button"
            className="sim-button"
            data-testid={item.testId}
            onClick={() => emit(item.type)}
            disabled={disabled(item.type)}
            title={item.type === 'person.lost' ? '人物短暂丢失 · 6 秒宽限，不立即离家' : undefined}
          >
            <Icon name={item.icon} size={17} />
            <span>{item.label}</span>
          </button>
        ))}
      </div>
      <div className="sim-foot">
        {person.presence === 'lost' ? (
          <span className="sim-countdown">
            <span className="countdown-dot" />
            信号暂失 · 宽限 <strong>{person.lostGraceRemaining.toFixed(1)}s</strong>
            <span className="sim-countdown-hint">暂不执行离家</span>
          </span>
        ) : autoEnabled ? (
          <span>事件将进入本地确定性规则；同一事件重复到达不会重复执行。</span>
        ) : (
          <span>所有感知均为模拟标记；启用 AUTO 后由事件触发主动管家。</span>
        )}
      </div>
    </section>
  );
}
