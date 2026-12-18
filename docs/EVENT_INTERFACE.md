# 统一事件与控制接口（G1）

> 实现位置：`src/domain/types.ts`、`src/domain/scenes.ts`、`src/domain/store.ts`。  
> 所有 UI 操作、模拟人物事件、场景预设与 AUTO 规则均通过同一个 Zustand store 与统一事件入口 `dispatch(event)` 进入；3D 场景只读取状态并播放表现，不直接修改设备状态。

## 1. 设计原则

1. **单一状态源**：设备状态、人物状态、AUTO 状态、场景判断、手动覆盖与决策时间线都在 `ButlerStore` 中。
2. **控制与渲染分离**：`src/domain/**` 不依赖 React / Three.js；`src/scene/**` 通过 `useButlerStore` 或 `store.getState()` 读取状态。未来视觉感知只需产出同样的事件，无需改动 3D 组件。
3. **统一入口**：`light.set` / `ac.set` / `curtain.set` / `tv.set` / `scene.activate` / `auto.set` / `ambient.set` / `override.clear` / `person.*` 全部由 `dispatch` 处理，并写入带来源的决策记录。
4. **确定性**：G1 的 AUTO 是本地确定性规则状态机，不调用云端/本地大模型，不引入多 Agent 编排。
5. **模拟透明**：G1 人物事件来自 UI 模拟按钮（`source: 'simulation'`）；界面所有人物卡片均标注 `SIMULATION · 模拟` 与“非真实摄像头输入”。

## 2. 状态结构（节选）

```ts
interface ButlerState {
  devices: {
    light_main: { enabled: boolean; brightness: number };        // 0–100
    light_floor: { enabled: boolean; brightness: number };
    ac_main: { enabled: boolean; temperature: number;             // 设定 16–30°C
               currentTemperature: number; mode: 'cool' | 'night' };
    curtain_left: { open: number; targetOpen: number };           // 0 关 – 1 开
    curtain_right: { open: number; targetOpen: number };
    tv_main: { enabled: boolean; brightness: number;             // 15–100
               content: 'aurora' | 'sunset' };
  };
  ambient: 'day' | 'night';
  autoEnabled: boolean;
  activeScene: 'home' | 'relax' | 'sleep' | 'away' | null;        // 最近一次场景判断/应用目标
  manualOverrides: DeviceId[];                                    // 手动控制优先锁
  person: {
    id: 'person_01'; name: 'Person 01';
    presence: 'present' | 'lost' | 'away';
    activity: 'standing' | 'walking' | 'sitting' | 'standing_up' | 'away';
zone: 'entry' | 'living' | 'window' | 'sofa' | 'away';
    lostGraceRemaining: number;                                   // 秒
  };
  timeline: ButlerRecord[];                                       // 最新在前，最多 12 条
  seenEventIds: string[];                                         // 最近 100 个事件 ID
}
```

`ButlerRecord` 包含 `source`、`kind`、`title`、`reason`、`scene`、`applied[]`（实际执行的设备动作）、`preserved[]`（因手动优先而保留的设备）以及可选 `personEvent`。

## 3. 事件协议

```ts
type ControlEvent =
  | { id?: string; type: 'light.set'; deviceId: 'light_main' | 'light_floor';
      enabled?: boolean; brightness?: number; source?: EventSource }
  | { id?: string; type: 'ac.set'; enabled?: boolean; temperature?: number; source?: EventSource }
  | { id?: string; type: 'curtain.set'; deviceId: 'curtain_left' | 'curtain_right';
      opened?: boolean; position?: number; source?: EventSource }
  | { id?: string; type: 'tv.set'; enabled?: boolean; brightness?: number;
      content?: 'aurora' | 'sunset'; source?: EventSource }
  | { id?: string; type: 'scene.activate'; scene: 'home' | 'relax' | 'sleep'; source?: EventSource }
  | { id?: string; type: 'auto.set'; enabled: boolean; source?: EventSource }
  | { id?: string; type: 'ambient.set'; ambient: 'day' | 'night'; source?: EventSource }
  | { id?: string; type: 'override.clear'; source?: EventSource }
  | { id?: string; type: 'person.entered' | 'person.sitting' | 'person.walking'
        | 'person.left' | 'person.lost' | 'person.stand_up'; source?: EventSource };

type EventSource = 'user' | 'simulation' | 'auto' | 'vision' | 'scene' | 'system';
```

> 未来视觉感知：识别层输出 `person.entered` / `person.sitting` / `person.walking` / `person.left` / `person.lost`（可附唯一 `id` 与 `source: 'vision'`）即可接入现有规则、UI 与 3D 人物动画。G1 **未实现**任何真实视频/人体/行为识别。

### 3.1 设备事件语义

| 事件 | 行为 |
|---|---|
| `light.set` | `enabled` 开关；`brightness` 0–100。仅给 `brightness` 时，>0 自动点亮、=0 自动关闭；点亮且亮度为 0 时默认 80%。重复同值不产生动作、不新增手动锁。 |
| `ac.set` | `enabled` 开关；`temperature` 限制在 16–30°C 并取整。开启后 `currentTemperature` 以 0.55°C/s 向设定值趋近；关闭后保持当前读数。`mode` 由场景决定（回家/休息为 `cool`，睡眠为 `night`）。 |
| `curtain.set` | 左/右帘独立；`opened: true/false` 等价 `position: 1/0`，`position` 为 0–1 目标开度。更新 `targetOpen`，`open` 在 `tick` 中连续靠近目标；中途改目标立即反向，无跳变。 |
| `tv.set` | `enabled` 开关、`brightness` 15–100、`content` 为 `aurora`（极光氛围）或 `sunset`（日落影院）。关闭时屏幕 shader 输出黑屏；设置保留。 |
| `scene.activate` | 只接受 `home` / `relax` / `sleep`；清除全部手动覆盖、关闭 AUTO、以预设覆盖所有设备（窗帘为连续目标）。相同场景且无变化时幂等忽略。 |
| `auto.set` | 开启/关闭 AUTO；**不立即改动任何设备，也不清除手动覆盖**；重复设为当前值被忽略。 |
| `ambient.set` | 仅切换日/夜 HDRI、环境光与灯光基线；不改变任何设备状态，不覆盖 AI 决策时间线。 |
| `override.clear` | “交还 AUTO / 恢复场景”：清空手动锁并按当前 `activeScene` 重新应用预设；AUTO 状态保持不变。 |

### 3.2 场景预设

| 设备 | 回家 Home | 休息 Relax | 睡眠 Sleep | 离家 Away（仅 AUTO） |
|---|---|---|---|---|
| 主灯 | 开 88% | 开 26% | 关 | 关 |
| 落地灯 | 开 62% | 开 88% | 关 | 关 |
| 空调 | 开 24°C · 制冷 | 开 25°C · 制冷 | 开 26°C · 夜间静音 | 关 |
| 左/右帘 | 100% 全开 | 42% | 0% 闭合 | 0% 闭合 |
| 电视 | 关 | 开 · 日落影院 72% | 关 | 关 |

日/夜环境由 `ambient` 单独控制；默认启动为日间 + 回家模式 + AUTO 关闭。

## 4. 手动优先（Manual Priority）

- 任何有效的手动设备改动都会把对应设备加入 `manualOverrides`（`light_main` / `light_floor` / `ac_main` / `curtain_left` / `curtain_right` / `tv_main`）。窗帘按左右独立锁定。
- AUTO 规则应用场景时，对已锁定设备：若预设会改动它，则**跳过**并在决策记录的 `preserved[]` 与界面“保留手动设定”中列出，不写入 `applied[]`；未锁定设备继续跟随场景。
- 手动锁不会因后续 AUTO 事件被清除。显式点击场景按钮（回家/休息/睡眠）或“交还 AUTO / 恢复场景”才清除。
- 没有实际状态变化的手动请求不会新增锁定（例如对已关闭的电视再次发送关闭）。
- 在 AUTO 中点击场景按钮：关闭 AUTO、清空手动锁、应用该场景。手动模式中手动调整同样会记录锁定，之后开启 AUTO 也会继续尊重这些锁定，直到交还。

## 5. AUTO 确定性规则

| 人物事件 | 场景动作 | 说明 |
|---|---|---|
| `person.entered` | `home` | 从离家/丢失中恢复；若原本在家则通常被幂等或目标已满足，不会重复副作用。 |
| `person.sitting` | `relax` | 坐下 → 主灯调暗、落地灯、电视与半开窗帘。 |
| `person.walking` | `home`（若当前已是 home 则保持） | 从 relax/sleep/away 恢复回家模式；在 home 下不重复执行。 |
| `person.stand_up` | 保持当前场景 | 起身本身不切换；随后的 `walking`/`left` 决定场景。 |
| `person.left` | `away` | 关闭灯光/电视/空调，合上窗帘。 |
| `person.lost` | **不立即更改场景** | 进入 6 秒宽限；宽限内恢复 → 取消丢失判断；宽限结束 → 进入 `away`。 |

### 5.1 短暂丢失宽限

- `person.lost` 时：`presence = 'lost'`，`lostGraceRemaining = 6`；若 AUTO 开，场景与设备保持原状；界面显示倒计时进度。
- 在 6 秒内收到人物重新出现事件（`entered` / `walking` / `sitting`）：清除丢失状态，按新事件正常执行 AUTO 规则；决策原因含“已取消丢失宽限”。
- 持续丢失超过 6 秒：`presence/activity/zone = away`。AUTO 开时应用 `away`；AUTO 关时仅更新人物状态，不改设备，并记录“AUTO 未启用”。
- `person.lost` 重复到达不会重置倒计时（语义幂等）。
- 宽限计时由 `store.tick(dt)` 推进；3D 渲染循环每帧调用，测试可直接调用（单元测试 `tick(6.1)` / E2E `__ASB__.advance()`）。

### 5.2 幂等与重复事件

1. **事件 ID 幂等**：若事件带 `id`，处理后加入 `seenEventIds`；同 ID 再次到达直接返回 `kind: 'ignored'`，不改设备、不重置宽限、不移动人物，只追加一条“重复事件已忽略”记录。
2. **语义幂等**：无 ID 的重复人物状态同样被保护：
   - `entered` 且人物已在玄关站立/行走；
   - `sitting` 且已坐姿；
   - `walking` 且已在行走；
   - `stand_up` 且正在起身或并非坐姿（后者提示“无需起身”）；
   - `left` 且已离家；
   - `lost` 且已丢失（或已离家时忽略）。
3. **场景/设备幂等**：重复场景应用、无变化的设备设置、重复 AUTO 开关均不产生设备副作用，只记录 `ignored`。
4. **防串状态**：快速连续切换场景只保留最后一个目标；窗帘/空调基于目标值收敛，不会因旧补间回写而错乱。

## 6. 连续动画与 `tick`

- `tick(dt)` 由渲染循环（`Person`/状态驱动）每帧调用，只负责时间推进；无变化时不 `set` 状态。
- 窗帘：`open` 以 `dt / 1.4` 的步长向 `targetOpen` 线性移动，到目标精确对齐；全行程 1.4 秒。动画中目标可随时改写 → 自然反向。UI 同时显示实际开度与目标开度；场景光照按 `open` 平均值连续变化。
- 空调：开启时 `currentTemperature` 以 0.55°C/s 向 `temperature` 收敛（0.1°C 精度）；关闭时保持不变。
- 丢失宽限倒计时：见 §5.1。
- 3D 的灯光亮度、灯罩 emissive、TV shader 亮度/内容、环境光与窗帘透光均基于状态在 `useFrame` 中阻尼平滑；状态仍是唯一来源。
- 人物动画：`Person` 组件监听状态变化，使用 `AnimationMixer` 播放 `Idle` / `Walk` / `Sit` / `SitIdle` / `StandUp`；到达沙发前缘后切到坐姿根节点并调用 `settlePerson` 写回站立状态，确保 UI 与动画一致。

## 7. 代码示例

```ts
// 用户手动调暗主灯（UI 或测试）：
dispatch({ id: createEventId('ui'), type: 'light.set', deviceId: 'light_main', brightness: 40, source: 'user' });

// 未来视觉感知层（当前 G1 仅模拟按钮）：
dispatch({ id: frameEventId, type: 'person.sitting', source: 'vision' });

// 重复事件（同 ID）不会再次执行：
dispatch({ id: 'evt-1', type: 'person.sitting' }); // executed
dispatch({ id: 'evt-1', type: 'person.sitting' }); // ignored
```

其中 `zone` 的 `window` 为内部枚举名，界面显示为“阅读角 / Reading Nook”（人物初始站位 `(1.55, 0, -0.55)`）；`living` 在界面显示为“客厅中央 / Living Area”。

浏览器调试桥（仅用于自动化验收与性能测量）：`window.__ASB__` 提供 `snapshot()`、`dispatch(event)`、`advance(seconds)`、`getDevicePoint(id)`、`getPersonRuntime()`、`getRendererInfo()`、`getVisualState()`、`getCameraPosition()`、`getAssetInfo()`、`measureFps()`。生产 UI 不依赖这些调试方法。

## 8. 未来视觉感知接入清单（P1 预留，不在 G1 实现）

- 感知层把跟踪/行为结果映射为 `person.*` 事件；使用稳定跟踪 ID → 事件 ID，避免同一帧重复执行。
- 短暂遮挡/丢帧映射为 `person.lost`，连续 6 秒无观测才判定离开；明确区分“短暂丢失”和“确认离开”。
- 无需修改 `light.set` / `scene.*` / 3D 设备组件；人物动画与 AI 卡片已按状态驱动。
- 接入前需在 P1 完成：真实视频/人体检测/跟踪/行为识别的精度评估、隐私与清晰模拟标识策略（真实模式需去掉 SIMULATION 标记并单独评审）。
