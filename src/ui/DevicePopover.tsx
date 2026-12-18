import { useEffect, type CSSProperties } from 'react';
import { butlerStore, useButlerStore } from '../domain/store';
import {
  DEVICE_META,
  SCENE_META,
  type CurtainId,
  type DeviceId,
  type LightId,
  type TvContent,
} from '../domain/types';
import { AC_MODE_LABEL, clamp, percent, TV_CONTENT_LABEL } from '../domain/scenes';
import { createControlEventId, useUiStore } from '../store/ui';
import { Icon, type IconName } from './icons';

const DEVICE_ICON: Record<DeviceId, IconName> = {
  light_main: 'pendant',
  light_floor: 'lamp',
  ac_main: 'ac',
  curtain_left: 'curtain',
  curtain_right: 'curtain',
  tv_main: 'tv',
};

interface PowerSwitchProps {
  on: boolean;
  onChange: (next: boolean) => void;
  label: string;
  testId: string;
}

function PowerSwitch({ on, onChange, label, testId }: PowerSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      data-testid={testId}
      className={`power-switch ${on ? 'is-on' : ''}`}
      onClick={() => onChange(!on)}
    >
      <span className="power-switch-knob">
        <Icon name="power" size={11} />
      </span>
    </button>
  );
}

interface RangeRowProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  display: string;
  testId: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}

function RangeRow({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  display,
  testId,
  disabled,
  onChange,
}: RangeRowProps) {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  return (
    <div className={`range-block ${disabled ? 'is-disabled' : ''}`}>
      <div className="range-head">
        <label htmlFor={id}>{label}</label>
        <span className="range-value" data-testid={`${testId}-value`}>
          {display}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        data-testid={testId}
        aria-label={label}
        style={{ '--fill': `${pct}%` } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

function PanelHeader({ deviceId, onClose }: { deviceId: DeviceId; onClose: () => void }) {
  const meta = DEVICE_META[deviceId];
  return (
    <div className="popover-head">
      <div className="popover-icon">
        <Icon name={DEVICE_ICON[deviceId]} size={21} />
      </div>
      <div className="popover-title-group">
        <div className="popover-kicker">SMART DEVICE · 智能设备</div>
        <div className="popover-title-row">
          <h3>{meta.label}</h3>
          <span>{meta.english}</span>
        </div>
      </div>
      <button
        type="button"
        className="popover-close"
        data-testid="device-popover-close"
        onClick={onClose}
        aria-label="关闭设备控制"
      >
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}

export function DevicePopover() {
  const selected = useUiStore((s) => s.selectedDevice);
  const closeDevice = useUiStore((s) => s.closeDevice);
  const devices = useButlerStore((s) => s.devices);
  const autoEnabled = useButlerStore((s) => s.autoEnabled);
  const activeScene = useButlerStore((s) => s.activeScene);

  useEffect(() => {
    if (!selected) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeDevice();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, closeDevice]);

  if (!selected) return null;
  const meta = DEVICE_META[selected];
  const id = (prefix: string) => createControlEventId(prefix);

  const lightIds: LightId[] = ['light_main', 'light_floor'];
  const curtainIds: CurtainId[] = ['curtain_left', 'curtain_right'];

  const setLight = (deviceId: LightId, patch: { enabled?: boolean; brightness?: number }) => {
    butlerStore.getState().dispatch({
      id: id('light'),
      type: 'light.set',
      deviceId,
      ...patch,
      source: 'user',
      inputMode: useUiStore.getState().inputMode,
    });
  };

  const setTv = (patch: { enabled?: boolean; brightness?: number; content?: TvContent }) => {
    butlerStore.getState().dispatch({
      id: id('tv'),
      type: 'tv.set',
      ...patch,
      source: 'user',
      inputMode: useUiStore.getState().inputMode,
    });
  };

  const setCurtain = (deviceId: CurtainId, patch: { opened?: boolean; position?: number }) => {
    butlerStore.getState().dispatch({
      id: id('curtain'),
      type: 'curtain.set',
      deviceId,
      ...patch,
      source: 'user',
      inputMode: useUiStore.getState().inputMode,
    });
  };

  const setAc = (patch: { enabled?: boolean; temperature?: number }) => {
    butlerStore.getState().dispatch({
      id: id('ac'),
      type: 'ac.set',
      ...patch,
      source: 'user',
      inputMode: useUiStore.getState().inputMode,
    });
  };

  let body: React.ReactNode = null;

  if (selected === 'light_main' || selected === 'light_floor') {
    const deviceId = selected;
    const light = devices[deviceId];
    const isMain = deviceId === 'light_main';
    body = (
      <>
        <div className="power-row">
          <div>
            <div className="control-label">照明电源</div>
            <div className="control-sub">
              {light.enabled ? `已点亮 · 亮度 ${light.brightness}%` : '已关闭 · 场景光同步熄灭'}
            </div>
          </div>
          <PowerSwitch
            on={light.enabled}
            label={`${meta.label}电源`}
            testId={isMain ? 'light-main-power' : 'light-floor-power'}
            onChange={(next) => setLight(deviceId, { enabled: next })}
          />
        </div>
        <RangeRow
          id={`${deviceId}-brightness`}
          label="亮度"
          value={light.brightness}
          min={0}
          max={100}
          display={`${light.brightness}%`}
          testId={isMain ? 'light-main-brightness' : 'light-floor-brightness'}
          disabled={!light.enabled}
          onChange={(value) => setLight(deviceId, { brightness: value })}
        />
        <div className="range-ticks">
          <span>柔光</span>
          <span>明亮</span>
        </div>
        <div className="device-note">
          <Icon name="sparkle" size={13} />
          <span>
            {isMain
              ? '暖白乳白玻璃主灯 · 与 3D 场景光照、灯罩辉光同步变化'
              : '亚麻灯罩落地灯 · 与 3D 场景光照、灯罩辉光同步变化'}
          </span>
        </div>
      </>
    );
  } else if (selected === 'ac_main') {
    const ac = devices.ac_main;
    const status = ac.enabled
      ? ac.mode === 'night'
        ? '夜间静音运行'
        : '制冷运行中'
      : '已关闭 · 待机';
    body = (
      <>
        <div className="power-row">
          <div>
            <div className="control-label">空调电源</div>
            <div className="control-sub" data-testid="ac-status">
              {status}
            </div>
          </div>
          <PowerSwitch
            on={ac.enabled}
            label="空调电源"
            testId="ac-power"
            onChange={(next) => setAc({ enabled: next })}
          />
        </div>
        <div className="ac-readout">
          <div className="ac-temp-block">
            <div className="ac-temp-label">室温 · CURRENT</div>
            <div className="ac-temp-big" data-testid="ac-current-temp">
              {ac.currentTemperature.toFixed(1)}
              <span>°C</span>
            </div>
            <div className="ac-temp-sub">
              {ac.enabled && Math.abs(ac.currentTemperature - ac.temperature) > 0.06
                ? '正在趋近设定温度'
                : ac.enabled
                  ? '已达到设定温度'
                  : '当前以关闭状态显示'}
            </div>
          </div>
          <div className="ac-temp-divider" />
          <div className="ac-temp-block ac-temp-block--target">
            <div className="ac-temp-label">设定 · TARGET</div>
            <div className="ac-target-row">
              <button
                type="button"
                className="stepper-button"
                data-testid="ac-temp-minus"
                aria-label="降低设定温度"
                onClick={() => setAc({ temperature: ac.temperature - 1 })}
              >
                <Icon name="minus" size={15} />
              </button>
              <div className="ac-target-value" data-testid="ac-target-temp">
                {ac.temperature}
                <span>°C</span>
              </div>
              <button
                type="button"
                className="stepper-button"
                data-testid="ac-temp-plus"
                aria-label="升高设定温度"
                onClick={() => setAc({ temperature: ac.temperature + 1 })}
              >
                <Icon name="plus" size={15} />
              </button>
            </div>
            <div className="ac-mode-line">
              <span className={`ac-mode-chip ac-mode-chip--${ac.mode}`}>
                {AC_MODE_LABEL[ac.mode]}
              </span>
              <span>{ac.enabled ? '运行中' : '待机'}</span>
            </div>
          </div>
        </div>
        <RangeRow
          id="ac-temperature"
          label="目标温度"
          value={ac.temperature}
          min={16}
          max={30}
          display={`${ac.temperature}°C`}
          testId="ac-temperature"
          onChange={(value) => setAc({ temperature: clamp(Math.round(value), 16, 30) })}
        />
        <div className="range-ticks">
          <span>16°C</span>
          <span>30°C</span>
        </div>
        <div className="device-note">
          <Icon name="ac" size={14} />
          <span>
            {ac.mode === 'night'
              ? '夜间设置 26°C · 低风速静音；睡眠场景自动启用'
              : '制冷模式 · 房间温度模拟趋近设定温度，不连接真实设备'}
          </span>
        </div>
      </>
    );
  } else if (selected === 'curtain_left' || selected === 'curtain_right') {
    const sideHint: Record<CurtainId, string> = {
      curtain_left: '电视侧',
      curtain_right: '玄关侧',
    };
    body = (
      <>
        <div className="curtain-hint-line">
          <span>左右帘独立控制</span>
          <span>开合中可随时反向</span>
        </div>
        {curtainIds.map((deviceId) => {
          const cur = devices[deviceId];
          const actualPct = Math.round(cur.open * 100);
          const targetPct = percent(cur.targetOpen);
          const moving = Math.abs(cur.open - cur.targetOpen) > 0.004;
          const short = deviceId === 'curtain_left' ? 'left' : 'right';
          return (
            <div className="curtain-control" key={deviceId}>
              <div className="curtain-row-head">
                <div className="curtain-name">
                  <span className="curtain-name-main">
                    {deviceId === 'curtain_left' ? '左帘' : '右帘'}
                  </span>
                  <span className="curtain-name-sub">{sideHint[deviceId]}</span>
                </div>
                <div className="curtain-percent" data-testid={`curtain-${short}-percent`}>
                  {actualPct}%
                  <span>{moving ? '开合中' : actualPct === 0 ? '已闭合' : actualPct >= 100 ? '全开' : '已停留'}</span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={targetPct}
                aria-label={`${deviceId === 'curtain_left' ? '左帘' : '右帘'}开合目标`}
                data-testid={`curtain-${short}-slider`}
                style={{ '--fill': `${targetPct}%` } as CSSProperties}
                onChange={(e) => setCurtain(deviceId, { position: Number(e.target.value) / 100 })}
              />
              <div className="curtain-foot-row">
                <div className="curtain-quick">
                  <button
                    type="button"
                    className={cur.targetOpen >= 0.995 ? 'is-active' : ''}
                    data-testid={`curtain-${short}-open`}
                    onClick={() => setCurtain(deviceId, { opened: true })}
                  >
                    开启
                  </button>
                  <button
                    type="button"
                    className={cur.targetOpen <= 0.005 ? 'is-active' : ''}
                    data-testid={`curtain-${short}-close`}
                    onClick={() => setCurtain(deviceId, { opened: false })}
                  >
                    关闭
                  </button>
                </div>
                <div className="curtain-target-note">
                  {moving ? `实际 ${actualPct}% → 目标 ${targetPct}%` : `目标 ${targetPct}%`}
                </div>
              </div>
            </div>
          );
        })}
        <div className="device-note">
          <Icon name="curtain" size={14} />
          <span>连续开合 1.4 秒；自然光随开合程度实时变化，中途改变目标可平滑反向。</span>
        </div>
      </>
    );
  } else {
    const tv = devices.tv_main;
    body = (
      <>
        <div className="power-row">
          <div>
            <div className="control-label">电视电源</div>
            <div className="control-sub" data-testid="tv-status">
              {tv.enabled ? `正在播放 · ${TV_CONTENT_LABEL[tv.content]}` : '已关闭 · 屏幕黑屏'}
            </div>
          </div>
          <PowerSwitch
            on={tv.enabled}
            label="电视电源"
            testId="tv-power"
            onChange={(next) => setTv({ enabled: next })}
          />
        </div>
        <div className="content-block">
          <div className="range-head">
            <span className="control-label">播放内容</span>
            <span className="range-value">{TV_CONTENT_LABEL[tv.content]}</span>
          </div>
          <div className="content-switch" role="group" aria-label="电视播放内容">
            <button
              type="button"
              data-testid="tv-content-aurora"
              className={tv.content === 'aurora' ? 'is-active' : ''}
              aria-pressed={tv.content === 'aurora'}
              onClick={() => setTv({ content: 'aurora' })}
            >
              <span className="content-swatch content-swatch--aurora" />
              <span>
                <strong>极光氛围</strong>
                <small>AURORA LOOP</small>
              </span>
            </button>
            <button
              type="button"
              data-testid="tv-content-sunset"
              className={tv.content === 'sunset' ? 'is-active' : ''}
              aria-pressed={tv.content === 'sunset'}
              onClick={() => setTv({ content: 'sunset' })}
            >
              <span className="content-swatch content-swatch--sunset" />
              <span>
                <strong>日落影院</strong>
                <small>SUNSET CINEMA</small>
              </span>
            </button>
          </div>
        </div>
        <RangeRow
          id="tv-brightness"
          label="屏幕亮度"
          value={tv.brightness}
          min={15}
          max={100}
          display={`${tv.brightness}%`}
          testId="tv-brightness"
          disabled={!tv.enabled}
          onChange={(value) => setTv({ brightness: value })}
        />
        <div className="device-note">
          <Icon name="tv" size={14} />
          <span>动态氛围画面与屏幕辉光同步；关闭时屏幕完全熄灭为黑屏待机。</span>
        </div>
      </>
    );
  }

  return (
    <div
      className="device-popover"
      data-testid="device-popover"
      data-device={selected}
      role="dialog"
      aria-label={`${meta.label}控制`}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <PanelHeader deviceId={selected} onClose={closeDevice} />
      <div className="popover-body">{body}</div>
      <div className="popover-footer">
        <span className="popover-room">
          <span className="popover-room-dot" />
          {meta.room}
        </span>
        <span className="popover-priority">
          <Icon name="lock" size={11} />
          {autoEnabled
            ? `手动优先 · 不覆盖${activeScene ? SCENE_META[activeScene].label : ''}场景`
            : '手动控制优先 · 即时生效'}
        </span>
      </div>
    </div>
  );
}
