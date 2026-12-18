import { butlerStore, useButlerStore } from '../domain/store';
import {
  PERSON_ACTIVITY_META,
  PERSON_ZONE_META,
  SCENE_META,
  type PersonActivity,
} from '../domain/types';
import { overrideNames } from '../domain/scenes';
import { createControlEventId, useUiStore } from '../store/ui';
import { Icon, type IconName } from './icons';
import { formatClock, sourceAccent, sourceChip } from './format';

const PRESENCE_LABEL = {
  present: '在场',
  lost: '信号暂失',
  away: '已离开',
} as const;

const ACTIVITY_ICON: Record<PersonActivity, IconName> = {
  standing: 'stand',
  walking: 'walk',
  sitting: 'sit',
  standing_up: 'stand',
  away: 'leave',
};

const SCENE_ICON: Record<string, IconName> = {
  home: 'home',
  relax: 'relax',
  sleep: 'sleep',
  away: 'leave',
};

export function AssistantPanel() {
  const timeline = useButlerStore((s) => s.timeline);
  const activeScene = useButlerStore((s) => s.activeScene);
  const autoEnabled = useButlerStore((s) => s.autoEnabled);
  const overrides = useButlerStore((s) => s.manualOverrides);
  const person = useButlerStore((s) => s.person);
  const inputMode = useUiStore((s) => s.inputMode);
  const isVideo = inputMode === 'video';

  const decision = timeline[0];
  const previous = timeline.slice(1, 4);
  const scene = activeScene ? SCENE_META[activeScene] : null;
  const activity = PERSON_ACTIVITY_META[person.activity];
  const zone = PERSON_ZONE_META[person.zone];
  const gracePct = Math.max(0, Math.min(100, (person.lostGraceRemaining / 6) * 100));
  // The initial G1 record was created in simulation mode. When the user
  // explicitly enters video mode before any new decision, present it as the
  // current input-mode context instead of showing stale "simulation" copy.
  const initialOnly = isVideo && decision?.id === 'rec-0';
  const displayTitle = initialOnly ? '本地视频输入模式 · 待采样' : decision?.title;
  const displayReason = initialOnly
    ? '当前为本地视频输入模式；设备状态沿用 G1 既有设置，未被输入源切换重置。默认仅做本地采样传输；开启 AUTO 或点击“启用 AI 感知”后，才在本机加载真实模型并识别人体/行为，AUTO 不会被自动开启。'
    : decision?.reason;
  const displaySource = initialOnly
    ? '本地视频 · 当前模式'
    : decision
      ? sourceChip(decision)
      : '';
  const displayAccent = initialOnly ? 'video' : decision ? sourceAccent(decision) : 'system';

  const handBack = () => {
    butlerStore.getState().dispatch({
      id: createControlEventId('override'),
      type: 'override.clear',
      source: 'user',
      inputMode: useUiStore.getState().inputMode,
    });
  };

  return (
    <aside
      className="assistant-panel glass"
      aria-label="AI 管家简报"
      data-testid="assistant-panel"
      data-auto={autoEnabled ? 'true' : 'false'}
      data-scene={activeScene ?? ''}
      data-overrides={overrides.join(',')}
    >
      <div className="assistant-topline">
        <div className="eyebrow">
          <span className="eyebrow-dot eyebrow-dot--gold" />
          BUTLER BRIEF
          <span className="eyebrow-cn">管家简报</span>
        </div>
        <div className={`engine-pill ${autoEnabled ? 'is-auto' : ''}`} data-testid="engine-state">
          <span className="engine-dot" />
          {autoEnabled ? 'AUTO 主动管家运行中' : '手动 / 场景控制'}
        </div>
      </div>

      <div className="scene-hero">
        <div className="scene-orb">
          <Icon name={scene ? SCENE_ICON[scene.id] ?? 'home' : 'home'} size={24} />
        </div>
        <div className="scene-hero-copy">
          <div className="section-kicker">CURRENT SCENE · 当前场景</div>
          <div className="scene-name-row">
            <h2 className="scene-name" data-testid="scene-name">
              {scene ? `${scene.label}模式` : '场景待定'}
            </h2>
            {overrides.length > 0 && (
              <span className="manual-chip" data-testid="manual-chip">
                <Icon name="lock" size={11} />
                手动微调 ×{overrides.length}
              </span>
            )}
          </div>
          <div className="scene-english">
            {scene ? scene.english : 'STANDBY'}
            <span className="scene-english-sep">/</span>
            {scene ? scene.summary : '等待场景'}
          </div>
        </div>
      </div>

      <div className={`person-card ${person.presence === 'lost' ? 'is-lost' : ''}`}>
        <div className="person-head">
          <div className="person-avatar">
            <Icon name={ACTIVITY_ICON[person.activity]} size={19} />
          </div>
          <div className="person-id">
            <div className="person-name-row">
              <span className="person-name">Person 01</span>
              <span className={`tag-sim ${isVideo ? 'tag-sim--video' : ''}`} data-testid="person-source-tag">
                <span className="tag-sim-dot" />
                {isVideo ? 'LOCAL VIDEO · 本地视频' : 'SIMULATION · 模拟'}
              </span>
            </div>
            <div className="person-sub" data-testid="person-source-sub">
              {isVideo ? '本地 MP4 分析 · 不上传、不保存帧' : '模拟感知对象 · 非真实摄像头输入'}
            </div>
          </div>
          <span className={`presence-badge presence-${person.presence}`} data-testid="person-presence">
            <span className="presence-dot" />
            {PRESENCE_LABEL[person.presence]}
          </span>
        </div>
        <div className="person-metrics">
          <div className="person-metric">
            <span className="metric-label">活动状态</span>
            <span className="metric-value" data-testid="person-activity">
              {activity.label}
              <span className="metric-english">{activity.english}</span>
            </span>
          </div>
          <div className="person-metric">
            <span className="metric-label">活动区域</span>
            <span className="metric-value" data-testid="person-zone">
              {zone.label}
              <span className="metric-english">{zone.english}</span>
            </span>
          </div>
        </div>
        {person.presence === 'lost' && (
          <div className="grace-box" data-testid="grace-box">
            <div className="grace-copy">
              <span>短暂丢失 · 暂不离家</span>
              <strong>{person.lostGraceRemaining.toFixed(1)}s</strong>
            </div>
            <div className="grace-track">
              <div className="grace-fill" style={{ width: `${gracePct}%` }} />
            </div>
          </div>
        )}
      </div>

      {decision && (
        <div className="decision-block">
          <div className="section-head">
            <span className="section-label">AI 决策与执行</span>
            <span className={`source-pill source-${displayAccent}`} data-testid="decision-source">
              {displaySource}
            </span>
          </div>
          <div className="decision-title" data-testid="decision-title">
            {displayTitle}
          </div>
          <p className="decision-reason" data-testid="decision-reason">
            {displayReason}
          </p>
          <div className="execution-block">
            <div className="execution-head">
              <span>设备执行结果</span>
              <span className="execution-count">
                {decision.applied.length > 0 ? `${decision.applied.length} 项已执行` : '无设备动作'}
              </span>
            </div>
            {decision.applied.length > 0 ? (
              <div className="applied-chips" data-testid="decision-applied">
                {decision.applied.map((line) => (
                  <span className="applied-chip" key={line}>
                    <Icon name="check" size={11} />
                    {line}
                  </span>
                ))}
              </div>
            ) : (
              <div className="applied-empty" data-testid="decision-applied-empty">
                <span className="empty-dash" />
                保持现有设备状态
              </div>
            )}
            {decision.preserved.length > 0 && (
              <div className="preserved-row" data-testid="decision-preserved">
                <span className="preserved-label">
                  <Icon name="lock" size={12} />
                  保留手动设定
                </span>
                {decision.preserved.map((name) => (
                  <span className="preserved-chip" key={name}>
                    {name}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {overrides.length > 0 && (
        <div className="override-strip" data-testid="override-strip">
          <div className="override-copy">
            <Icon name="lock" size={14} />
            <div>
              <strong>手动优先已生效</strong>
              <span>已锁定：{overrideNames(overrides).join('、')}</span>
            </div>
          </div>
          <button
            type="button"
            className="override-action"
            data-testid="hand-back-auto"
            onClick={handBack}
          >
            {autoEnabled ? '交还 AUTO' : '恢复场景'}
            <Icon name="chevronRight" size={13} />
          </button>
        </div>
      )}

      {previous.length > 0 && (
        <div className="event-stream" data-testid="event-stream">
          <div className="section-head">
            <span className="section-label">EVENT STREAM · 事件流</span>
            <span className="stream-count">{timeline.length} 条记录</span>
          </div>
          <div className="stream-rows">
            {previous.map((record) => (
              <div className="stream-row" key={record.id}>
                <span className={`stream-dot stream-dot--${sourceAccent(record)}`} />
                <span className="stream-time">{formatClock(record.at)}</span>
                <span className="stream-title">{record.title}</span>
                <span className="stream-meta">
                  {record.applied.length > 0 ? `${record.applied.length} 项` : '无动作'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
