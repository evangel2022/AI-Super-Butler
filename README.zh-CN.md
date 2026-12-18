# AI Super Butler

### 你的 AI 智能家居，在 3D 中可视化。

[English](README.md) | **简体中文**

<p align="center">
  <strong>Created by Lei Meng</strong> · 由 Lei Meng 创建<br/>
  <strong>Author &amp; Project Creator</strong> · 作者与项目创建者<br/>
  Email / 邮箱：<a href="mailto:evangel2022@163.com">evangel2022@163.com</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="docs/media/readme/badge-license-mit.svg" alt="许可证：MIT" height="28"></a>
  <a href="docs/release-gate/FINAL_RELEASE_GATE_REPORT.md"><img src="docs/media/readme/badge-verification.svg" alt="本地验证：105 项单元测试、32 项端到端测试" height="28"></a>
  <a href="docs/release-gate/FINAL_RELEASE_GATE_REPORT.md"><img src="docs/media/readme/badge-release-gate.svg" alt="发布门槛：CONDITIONAL GO" height="28"></a>
</p>

**AI Super Butler** 是一个本地优先的智能家居仿真与数字孪生原型。它把 **本地视频输入 → 真实人体姿态理解 → 行为事件 → 自动化决策 → 虚拟设备 → 可交互的 3D 客厅**连成一条看得见的链路：每条规则为什么触发、当前人物在做什么、会控制哪些设备，都能在同一个界面里观察与验证——而且不需要接入任何真实硬件。

![AI Super Butler — 可交互 3D 客厅首屏（模拟模式）](docs/media/readme/hero-3d-living-room.png)

*3D 客厅首屏的原始运行截图（模拟模式，1920×1080）。项目自有素材，不含第三方视频画面。截图来源见 [README 媒体来源说明](docs/media/readme/README.md)。*

**快速导航：** [概览](#概览) · [解决什么问题](#解决什么问题) · [核心能力](#核心能力) · [界面截图](#界面截图) · [架构](#架构) · [安装与快速开始](#安装与快速开始) · [验证与证据](#验证与证据) · [限制与负责任使用](#限制与负责任使用) · [许可证与第三方声明](#许可证与第三方声明) · [文档导航](#文档导航) · [作者与联系](#作者与联系)

> **项目状态 — 公开发布源码包与本地桌面演示为 CONDITIONAL GO（有条件通过）。** 当前版本采用**仅姿态**运行时（PoseLandmarker Lite；EfficientDet-Lite0 检测器因权重许可证据不足已移除），且**不打包**演示/素材视频。本地视频、真实姿态推理、自动化与 3D 全部在浏览器内运行。精确范围与剩余条件见 [发布门槛最终报告](docs/release-gate/FINAL_RELEASE_GATE_REPORT.md) 与 [已知问题](docs/release-gate/KNOWN_ISSUES.md)。

---

## 概览

AI Super Butler 面向希望**理解、演示并安全试验智能家居自动化**的人：在触碰真实硬件之前，先把自动化看清楚、跑起来、验证好。下面列出的能力均已实现并可在桌面浏览器本地运行：

- **真实可漫游的 3D 客厅**——原创 Blender 场景、PBR 材质、日/夜 HDRI、带骨骼动画的原创角色，以及可直接点击交互的 3D 设备。
- **有真实反馈的虚拟设备**——吊灯、落地灯、空调、左右两幅窗帘和电视；操作会改变 3D 场景本身，而不仅是状态文字。
- **确定性的自动化**——回家 / 休息 / 睡眠 / AUTO；显式手动优先；人物丢失 6 秒宽限；语义幂等。
- **本地视觉**——使用你自己的 MP4 本地播放；真实 MediaPipe PoseLandmarker Lite 模型在本地 Worker 中运行（WebGL/GPU，支持 CPU 回退），输出 33 点姿态、单一主人物轨迹以及坐下 / 站立 / 行走 / 起身等观察。
- **可解释的决策链**——行为事件转为既有 G1 `person.*` 事件，并携带来源与原因；管家简报展示决策依据与设备执行结果。
- **诊断与恢复**——应用内环境检查、脱敏诊断导出、模型/Worker 故障隔离、重试与受控的无模型降级路径。

项目**没有后端、没有云端推理、不上传视频或人物数据、不接真实摄像头或 IoT、没有账号系统**。

| 一目了然 | |
| --- | --- |
| **许可证** | [MIT](LICENSE)（项目代码、原创 3D 资产与文档） |
| **运行时** | 本地桌面浏览器：Chrome / Edge，需 WebGL 2 与 rVFC；无后端、数据库或遥测 |
| **感知（当前版本）** | 仅 PoseLandmarker Lite——33 点姿态、单主人物；无独立目标检测器，不支持多人检测 |
| **自动化** | G1 确定性规则——回家 / 休息 / 睡眠 / AUTO，手动设备优先，人物丢失 6 秒宽限 |
| **验证** | 105 项单元测试；完整本地回归 32 项 E2E；33.31 分钟真实模型长跑（in-doubt 位图 0、错误 0）；29 项资产校验；5 项公开模型/WASM 校验 |
| **发布门槛** | 公开发布源码包 + 本地演示为 [CONDITIONAL GO](docs/release-gate/FINAL_RELEASE_GATE_REPORT.md)；条件见 [已知问题](docs/release-gate/KNOWN_ISSUES.md) |
| **作者** | **Lei Meng** — 作者与项目创建者 — [evangel2022@163.com](mailto:evangel2022@163.com) |

---

## 解决什么问题

| # | 问题 | AI Super Butler 如何应对 | 已验证能力与诚实边界 |
| --- | --- | --- | --- |
| 1 | **智能家居设备彼此割裂，自动化体验碎片化。** 规则、设备与看板常分散在不同系统里，很难把整个家看成统一的体验。 | 一个连贯的 3D 客厅容纳灯光（吊灯 + 落地灯）、空调、两幅独立窗帘与电视。场景与 AUTO 通过**同一套 G1 事件接口和领域状态**驱动它们，并在同一处展示决策与事件时间线。 | 已实现，但**仅限虚拟设备**。不包含真实智能家居硬件、品牌适配、MQTT、云端或 Matter 集成。 |
| 2 | **AI 感知与家居自动化决策相互割裂。** 视觉模型能看到人，但把观察变成设备动作的规则常常不可见，或在别处测试。 | 本地姿态观察经过跟踪器、姿态/活动分析、参考区域、时间防抖与视觉事件适配器；这些事件成为 G1 `person.*` 事件，与模拟事件遵循同一套规则。 | 真实本地 **PoseLandmarker Lite** 推理与真实视频闭环已针对参考布局素材验证。不做身份识别，不做通用准确率承诺；仅姿态、仅单主人物。 |
| 3 | **自动化行为难以直观可视化。** 一串状态日志既不解释房间为何变化，也无法让人确认结果看起来对不对。 | 3D 客厅实时响应每一次设备变化；管家简报展示当前场景、人物状态、决策原因、设备结果、保留的手动设定与事件流；叠加层展示姿态骨架与参考区域。 | 以原创资产的交互式 3D 实现。3D 是解释性视觉孪生，不是物理仿真，也不是对你真实房间的重建。 |
| 4 | **没有实体设备时，试验自动化有风险。** 在真实灯光、空调或窗帘上测试规则可能打扰他人，也难以恢复初始状态。 | 模拟事件、完整 3D 房间、虚拟设备、手动覆盖与显式交还，让你可以在**零硬件副作用**下试验各种场景（包括短暂丢失与持续离开）。本地视频可让真实素材回放到同一套规则上。 | 全部为模拟或本地处理；没有任何执行器输出离开浏览器。**请勿用于医疗、安全、安防或养老照护决策。** |
| 5 | **自动化场景难以复现与验证。** 临时演示很少留下行为、故障与资源使用的证据。 | 确定性场景/种子行为、稳定事件 ID 与幂等；并配套完整验证：单元测试、真实浏览器 E2E、模型/资产 SHA-256 校验、33 分钟长跑、诊断与发布门槛报告。 | 已在本文档所记录的本机环境与合成/参考素材上验证。结果是特定环境下的观察，**不是通用性能、准确率或可靠性保证**。 |

---

## 核心能力

### 可交互的 3D 智能家居环境

使用 React Three Fiber 构建的原创可漫游 3D 客厅：程序化家具、PBR 材质、47 张内嵌贴图、日/夜 HDRI，以及带骨骼动画的原创角色。可旋转、缩放、复位视角；直接点击房间里的设备进行控制。

### 虚拟灯光、空调、窗帘与电视

- **灯光**——吊灯与落地灯：开关与亮度，灯罩自发光与场景真实灯光同步变化。
- **空调**——开关与目标温度（16–30 °C）；室温逐步趋近设定值，睡眠场景使用夜间静音设定。
- **窗帘**——左右独立开合 + 位置滑杆，可中断动画，并真实改变透光与日光氛围。
- **电视**——开关、亮度与两套动态画面（极光 / 日落影院），并带动电视辉光。

### 回家、休息、睡眠与 AUTO 场景

预设场景会应用一致的设备状态。**AUTO 默认关闭，且绝不会自行开启**。开启后，G1 确定性规则响应事件：进入/行走 → 回家，坐下 → 休息，起身 → 保持，离开/持续未出现 → 离家。手动优先被尊重并展示；“交还 AUTO”会清除手动锁定。

### 本地视频输入与实时播放

选择或拖入本地 MP4，支持播放/暂停/跳转/重播/停止、采样 FPS（2–10，默认 5），并在视频上叠加可视化。视频帧留在浏览器内，不上传、不持久化。针对不支持 rVFC 的机器提供受控 rAF/currentTime 降级采样，界面明确标注，且降级模式**不运行模型**。

### 本地人体检测与基于姿态的行为理解

**PoseLandmarker Lite** 在经典 Worker 中运行，模型位于 `public/models/p1/pose_landmarker_lite.task`，WASM 同样本地提供。它输出真实的 33 点姿态（GPU，支持 CPU 回退），主线程跟踪器据此推导主人物框。可观察状态：坐下、站立、行走、起身（过渡）与未知。当前版本**没有独立目标检测器**，不支持多人检测（见 [限制与负责任使用](#限制与负责任使用)）。

### 行为事件连接 G1 自动化决策

视觉结果通过时间适配器转为 `person.entered`、`person.sitting`、`person.standing_up`、`person.walking`、`person.stand_up`、`person.left` 与 `person.lost` 事件。适配器处理首次确认、防抖、停止确认、重新捕获，以及 seek/重播后的 epoch 重置。事件进入既有 G1 领域状态；**只有 AUTO 开启时**，事件才会改变场景与设备。

### 手动控制优先与自动化行为

手动修改设备会为该设备建立手动覆盖。AUTO 继续控制其他设备，但不会覆盖已锁定的设备；界面展示保留的覆盖，并提供显式交还。预设场景按钮与交还操作会有意清除覆盖。重复事件 ID 与重复语义状态具备幂等性；人物丢失享有 6 秒宽限，期间返回会取消离家。

### 诊断与错误恢复

- **帮助与诊断**（顶部工具栏）：快速开始说明与真实本地检查——WebGL 2、GPU 渲染器、rVFC、Worker、OffscreenCanvas、WebAssembly、来源、视口、内存、MP4 编解码、模型清单、姿态模型与 WASM 资产——可下载/复制诊断报告。
- **隐私优先报告**：不含视频帧、关键点或原始检测框、事件列表、本地文件名或会话 ID（分别脱敏为 `[local-video]` / `[session]`）。
- **隔离与重试**：模型初始化/帧处理/崩溃错误只影响 AI 感知；视频传输、播放与 G1/3D 仍可用。推理 Worker 故障与媒体错误各有状态与重试动作；视频面板包裹在错误边界中。

---

## 界面截图

以下图片均为**项目自有的模拟层运行截图**（`docs/media/readme/`，MIT，不含第三方视频画面），展示 3D 客厅、虚拟设备、手动优先与 AUTO/模拟 UI。真实视频/感知截图未包含在内，因为其使用的授权测试素材属于本地 QA 资产、不随公开包分发。

| 交互式设备控制与手动优先 | AUTO 模式——坐下驱动休息场景 |
| --- | --- |
| ![吊灯亮度控制与手动优先提示](docs/media/readme/interactive-device-controls.png) | ![AUTO 模式下的休息场景：日落电视、调暗的灯光、窗帘与坐姿角色](docs/media/readme/auto-mode-relax.png) |

两图来源：原始 G1 运行截图 `04-light-interaction.png` 与 `11-auto-mode.png`；详见 [截图来源与哈希](docs/media/readme/README.md)。

要体验真实视频叠加与姿态模型，请使用**你自己的 MP4**，按[使用真实姿态模型的本地视频](#使用真实姿态模型的本地视频)操作。

---

## 架构

```mermaid
flowchart LR
  subgraph browser [本地浏览器 - 不上传]
    V[本地 MP4] --> S[rVFC 采样<br/>默认 5 FPS]
    S --> T[传输 Worker<br/>ack + 背压]
    S --> P[姿态 Worker<br/>PoseLandmarker Lite]
    P --> E[单主人物跟踪器<br/>姿态特征 + 行为]
    E --> A[视觉事件适配器<br/>防抖 + 6 秒丢失宽限]
    A -->|person.* 事件| G[G1 领域<br/>场景 / 设备 / AUTO / 手动优先]
    T --> M[视频面板指标]
    G --> D[虚拟设备<br/>灯光 / 空调 / 窗帘 / 电视]
    G --> R[3D 客厅<br/>角色 + 场景反馈]
    D --> R
    H[帮助与诊断] -.-> T
    H -.-> P
    H -.-> G
  end
```

- **G1 是唯一权威。** 单一 Zustand 领域状态拥有场景、设备、AUTO、手动覆盖、人物状态、丢失宽限与幂等性。视觉模块从不直接修改设备或 3D：唯一写入路径是通过适配器派发既有 `person.*` 事件。
- **两个独立 Worker。** 传输 Worker 负责采样/确认与位图生命周期；独立的经典 Worker 承载 MediaPipe。感知为显式启用：**开启 AUTO** 或 **“启用 AI 感知”**；默认视频模式仅传输。重播会等待新的模型 Worker 就绪后再播放，避免漏掉开头动作。
- **有界、可记账的资源。** 每条管线保持 1 个在途帧 + 1 个最新待处理帧；seek/重播后的旧 epoch 被丢弃；ImageBitmap 由 Worker/主线程路径关闭并计数。clip 结束会先排空在途感知帧，再释放 Worker。
- **构造上即本地优先。** 模型与 WASM 从本地 `/models`、`/wasm` 提供；页面运行时不发起外部请求。`?p1Perception=0` 可全局禁用感知；缺少 rVFC 时使用受控降级采样。

**技术栈：** React 19 · TypeScript · Vite · Three.js / React Three Fiber 9 / Drei · Zustand · MediaPipe Tasks Vision 0.10.17（本地）· Playwright · Vitest。

**仓库结构（节选）：**

```text
src/
  domain/          G1 状态、场景、设备、规则、优先级、宽限
  scene/           Three.js 客厅、角色与设备视觉
  vision/          采样器、传输/感知 Worker、跟踪器、行为、事件适配器
  product/         诊断（本地检查 + 脱敏报告）
  ui/              管家简报、设备控制、视频面板、帮助与诊断
public/
  assets/          原创 3D 客厅/角色 + CC0 HDRI/贴图
  models/p1/       PoseLandmarker Lite + 公开清单
  wasm/p1/         MediaPipe Tasks Vision WASM
tests/             单元测试 + 真实浏览器 E2E（真实素材用例需本地夹具）
docs/              安装指南、架构、发布门槛报告、许可证包
```

更多：[产品架构](docs/PRODUCT_ARCHITECTURE.md) · [事件接口](docs/EVENT_INTERFACE.md)。

---

## 安装与快速开始

**环境要求：** Node.js ≥ 20（实测 v26.13.0）· pnpm 12+（实测 12.9.1）· 支持 WebGL 2 与 `requestVideoFrameCallback` 的桌面 Chrome/Edge（实测 Chrome 160、RTX 5050；支持 CPU delegate 回退）。运行应用无需单独安装 Blender。

```bash
# 在仓库根目录
pnpm install
pnpm dev
# 打开 http://127.0.0.1:4173
```

生产构建与本地预览：

```bash
pnpm build
pnpm preview
# http://127.0.0.1:4173
```

> 公开源码包**不包含**本地构建缓存、本地审计证据、素材视频或被移除的检测器权重。请在干净 checkout 中执行 `pnpm install && pnpm build`。

### 体验模拟场景

1. 打开应用——3D 客厅就是界面本身；AUTO 初始为关闭。
2. 直接点击房间里的吊灯、落地灯、空调、窗帘或电视，或使用底部 **回家 / 休息 / 睡眠** 场景。
3. 开启 **AUTO**，再使用左下角**模拟事件**（进入、坐下、起身、行走、离开、短暂丢失），观察决策链、设备变化、3D 角色与 6 秒丢失宽限。
4. AUTO 开启时手动调整设备，观察手动优先；使用 **“交还 AUTO”** 清除覆盖。

### 使用真实姿态模型的本地视频

1. 将输入源（左下角）切到**本地视频**。
2. 选择**你自己的本地 MP4**（建议 H.264/AAC）。公开包不附带演示视频；任意一段单人室内短片都可用于体验。
3. 开启底部 **AUTO**（让事件驱动设备），或点击 **“启用 AI 感知”**（只观察，设备不变）。等待 **AI 感知：运行中**——冷启动约 6–10 秒，取决于机器。模型加载不阻塞视频播放；就绪前的帧不参与推理。
4. 点击播放。叠加层显示由真实姿态推导的主人物框、33 点骨架与参考区域；面板显示模型/delegate、当前人物状态、事件、推理耗时与帧计数。
5. 重播会等待新的模型 Worker 就绪后再自动播放。可在“帮助与诊断”中检查本机环境或导出脱敏诊断 JSON。

> 真实视频验证需要本地夹具：项目 QA 使用的素材视频属于 local-only 资产，已被排除出公开包。缺少这些文件时，真实素材用例会**带明确原因 skip**；路径、来源、许可条款与哈希记录在 [夹具来源说明](tests/fixtures/p1/real/SOURCES.md)。

### 验证命令

```bash
pnpm typecheck                 # TypeScript 严格检查
pnpm test                      # 105 项单元测试（Vitest）
pnpm build                     # tsc + Vite 生产构建
pnpm exec playwright test      # 完整本地回归 32 项 E2E；无本地夹具时真实素材用例 skip

pnpm validate:models           # 公开模型/WASM 清单：5 项 + 许可证护栏
pnpm validate:assets           # G1 3D/HDRI 资产完整性：29 项
pnpm test:e2e:release-gate     # 本地网络、诊断脱敏、键盘/焦点、ARIA、错误状态
pnpm longrun:release           # ≥32 分钟真实模型长跑（需本地夹具）
pnpm perf:release              # 真实模型性能测量（需本地夹具）
pnpm sbom:release              # 重新生成许可、LICENSE_MANIFEST、SBOM 与发布清单
pnpm release:staging           # 在本地暂存目录构建公开发布 staging（gitignored）
node scripts/release-hygiene-scan.mjs .   # 扫描 checkout/目录树中的密钥与私人路径
```

**常见问题**
- **AI 区域一直显示“未启用”**——开启 AUTO 或点击“启用 AI 感知”。降级采样不会加载模型。
- **首次播放没有事件**——等“运行中”后再点播放，然后重播；就绪前的帧不参与推理。
- **FPS 偏低**——使用开启硬件加速的桌面 Chrome，关闭其他占用 GPU 的应用，优先 720p 再试 1080p。外部 GPU 负载会影响测量。
- **模型错误**——只有 AI 感知受影响，视频与 G1 仍可用。点击“重试模型”或换一个视频；用“帮助与诊断”检查资产/WebGL/Worker。
- 更多：[安装与快速开始指南](docs/INSTALL_AND_QUICKSTART.md)。

---

## 验证与证据

最新发布门槛验证在最终构建上执行（2026-12-18，Asia/Shanghai；Windows 11、Chrome 160、RTX 5050）。完整本地套件与干净公开包运行分别报告：

| 检查 | 结果 | 详情 |
| --- | --- | --- |
| TypeScript（`pnpm typecheck`） | PASS | [最终报告](docs/release-gate/FINAL_RELEASE_GATE_REPORT.md) |
| 单元测试（`pnpm test`） | **105 / 105** | [最终报告](docs/release-gate/FINAL_RELEASE_GATE_REPORT.md) |
| 完整本地 E2E | **32 / 32**（G1 9、P1.1 7、真实模型闭环 5、产品化 7、发布门槛 4） | [最终报告](docs/release-gate/FINAL_RELEASE_GATE_REPORT.md) |
| 干净公开包 E2E（无真实素材夹具） | **21 通过 / 11 跳过 / 0 失败**；真实素材用例显式 skip | [干净安装报告](docs/release-gate/CLEAN_INSTALL_REPORT.md) |
| 公开模型/WASM 清单 | 5 项校验通过（1 姿态模型 + 4 WASM），0 失败；本机夹具存在时哈希 6/6 | [最终报告](docs/release-gate/FINAL_RELEASE_GATE_REPORT.md) |
| G1 资产完整性 | 29 / 29 项通过 | [最终报告](docs/release-gate/FINAL_RELEASE_GATE_REPORT.md) |
| 真实模型长跑 | **33.31 分钟**、125 cycles、8,714 帧、374 事件；pause/resume 47、seek 31、replay 32；**in-doubt 位图 0**、错误 0、队列有界 | [长跑报告](docs/release-gate/LONG_DURATION_TEST_REPORT.md) · [资源生命周期](docs/release-gate/RESOURCE_LIFECYCLE_REPORT.md) |
| 依赖审计 | 记录时点的 npm 官方 advisory 快照：0 个已知漏洞 | [依赖风险报告](docs/release-gate/DEPENDENCY_RISK_REPORT.md) |
| 卫生扫描（密钥/私人路径） | 公开 staging 包 0 findings | [干净安装报告](docs/release-gate/CLEAN_INSTALL_REPORT.md) |
| 性能（本地、真实姿态模型） | 720p ≈59.8 FPS，1080p ≈60.1 FPS；姿态推理 p50：720p 30.5 ms / 1080p 33 ms——特定环境观察，非保证值 | [性能测量](docs/release-gate/PERFORMANCE_MEASUREMENTS.json) |

**诚实说明：** 长跑中有 1 个 3 秒 FPS 窗口为 3.98（p95 帧间隔 16.8 ms；其余 24 个窗口≈60 FPS，中位 60.16），当时共享 GPU 正被外部任务占用；原始数据保留且 `allChecksPassed=false`。33 分钟 JS heap 增长（+23.9 MB）仅为观察，不用于断言存在或不存在泄漏。完整说明见 [长跑报告](docs/release-gate/LONG_DURATION_TEST_REPORT.md)。

---

## 限制与负责任使用

AI Super Butler 是一个**本地参考原型**与可视化沙盒——不是生产级智能家居中枢、医疗/养老监测、安防产品，也不是通用行为识别系统。

**感知与准确率**
- **仅姿态、仅单主人物。** 没有独立人物检测器，**不支持多人检测/跟踪**；真实双人测试素材只产生一个主人物姿态/轨迹，绝不会生成第二个 G1 人物。不做身份或人脸识别。
- 行为词汇仅限坐下、站立、行走、起身与未知。不做跌倒检测、进食/阅读识别，不宣称医疗或安防能力。
- 区域/阈值基于少量参考素材调参；不同摄像头、布局、光照与遮挡可能导致失败或区域误判。不提供通用准确率/F1/基准承诺。
- 真实 lost/reacquire 与宽限到期测试使用**派生的真实素材片段**（带真实空场景间隙的剪辑拼接），不是自然单镜头遮挡。重负载下较短 pre-gap 可能需要在 E2E 中 replay 重试一次；lost/宽限/重获断言未改变。

**产品与环境**
- 桌面 Chrome/Edge，需 WebGL 2 + rVFC；按 1920×1080 设计；不支持移动端/触控、国际化、持久化历史/设置、账号或多用户。
- 模型冷启动约 6–10 秒；就绪前的帧不参与推理。每次切换/重播会重建模型 Worker。
- 感知已启动后关闭 AUTO 不会停止已运行的模型（事件只更新人物/3D，不改设备）；没有“停止模型”按钮。结束/切换/卸载时停止；`?p1Perception=0` 全局禁用。
- 受控 rAF/currentTime 降级采样**不运行模型**。P1.1 降级采样 E2E 在负载高的机器上仍对时序敏感；若偶发，请单独运行套件并保留日志。
- 不附带演示/素材视频：**请使用你自己的本地 MP4**。公开包排除 stock QA 素材；缺少本地夹具时真实素材测试 skip。
- 不接真实摄像头、麦克风、IoT、MQTT、Matter、云、后端、数据库或遥测；不上传，不持久化帧。

**可靠性与部署**
- 33.31 分钟长跑覆盖单页面下的 pause/resume、seek、replay、clip 结束、多 epoch 与文件切换——不是单段未剪辑 30 分钟视频，不是多小时运行，也不是无泄漏证明。JS heap 与（受外部负载污染的）GPU/CPU 数据仅为观察。
- 未进行独立安全或无障碍审计；包含自动键盘/焦点/ARIA/对比度检查与卫生扫描，但不构成 WCAG 认证。已知次要事项：缺少 `<main>` 地标、少量 7–9 px 标签、背景未设 `inert`、无屏幕阅读器人工会话。
- 资源完整性在构建/测试时校验（SHA-256 + 来源）；**没有运行时 SRI/哈希**，Vite preview 也没有 CSP/安全响应头。QA/调试桥（`window.__ASB__`、`?p1ModelFail` 等）为本地诊断开启。**请勿将 preview 暴露到不可信网络**；任何托管部署前请添加认证、CSP、资产完整性并移除/隔离 QA 开关。
- CI 配置存在于 `.github/workflows/ci.yml`，已用本地等效命令验证；**尚未推送或远程运行**。未创建公开 GitHub Release。干净安装检查使用本机 pnpm store 缓存（非冷/离线安装）。
- 不适用于安全、安防、医疗或养老照护决策；自动化是模拟的确定性规则，不是学习型策略。

**发布条件（来自发布门槛）**
- 公开发布源码包 + 本地桌面演示为 **CONDITIONAL GO**。非阻塞条件：商业发布前建议完成商标/品牌检索与法律意见；6 个 npm 包发布物未带 LICENSE 文件，已使用规范文本并记录归属（`@esbuild` 由其 npm tarball 补齐）；尚无远程 CI 运行或独立审计；公网托管前需要加固。
- **EfficientDet-Lite0 已移除**（无充分逐权重许可证据）；**Mixkit 视频与 stock 画面截图已排除**出公开包。完整证据：[许可证审计](docs/release-gate/LICENSE_AUDIT_REPORT.md) · [资产排除记录](docs/release-gate/ASSET_EXCLUSION_RECORD.md) · [已知问题](docs/release-gate/KNOWN_ISSUES.md)。

---

## 许可证与第三方声明

- **项目代码、原创 3D 模型、贴图、文档与 README 截图：** [MIT](LICENSE)。
- **PoseLandmarker Lite**（`public/models/p1/pose_landmarker_lite.task`）：**Apache-2.0**，依据 Google MediaPipe 官方 **BlazePose GHUM 3D 模型卡**；本地权重 MD5 与官方 GCS 对象一致。再分发需保留模型卡、Apache-2.0 文本与 NOTICE；单人、娱乐导向、非生命关键用途。
- **MediaPipe Tasks Vision** 运行时与 **WASM**（4 个文件）：**Apache-2.0**；WASM 与锁定版本 `@mediapipe/tasks-vision@0.10.17` 的包内文件逐字节一致。
- **字体：** Manrope 与 Instrument Serif — **SIL OFL 1.1**（经 Fontsource 本地打包；不得单独出售字体）。
- **3D 环境与角色：** 项目原创（MIT）；**Poly Haven** HDRI 与源 PBR 贴图 — **CC0 1.0**；来源见 [资产来源](docs/ASSET_SOURCES.md)。
- **EfficientDet-Lite0 与 Mixkit 素材不随公开包分发。** 请勿将它们加入公开仓库；见 [资产排除记录](docs/release-gate/ASSET_EXCLUSION_RECORD.md)。
- **npm 依赖：** 160 个包均由完整传递依赖声明覆盖（[THIRD_PARTY_NOTICES_FULL.md](docs/release-gate/licenses/THIRD_PARTY_NOTICES_FULL.md)），机器可读 [LICENSE_MANIFEST.json](docs/release-gate/LICENSE_MANIFEST.json) 与 CycloneDX 1.5 [SBOM](docs/release-gate/sbom/asb-release-sbom.cdx.json)。摘要：[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。6 个包因 npm tarball 未含 LICENSE 文件而使用规范文本，归属逐包记录。
- **商标：** “AI Super Butler”为项目名，未主张注册商标。第三方名称仅作事实性指称；不暗示合作、背书或商标授权。MIT 不授予商标权。
- 这是工程审计，**不是法律意见**；商业分发前请咨询律师。完整说明见 [许可证审计](docs/release-gate/LICENSE_AUDIT_REPORT.md) 与 [开源就绪报告](docs/release-gate/OPEN_SOURCE_READINESS_REPORT.md)。

---

## 文档导航

| 文档 | 内容 |
| --- | --- |
| [安装与快速开始](docs/INSTALL_AND_QUICKSTART.md) | 环境要求、安装、演示、命令与故障排查 |
| [产品架构](docs/PRODUCT_ARCHITECTURE.md) | 当前架构、感知管线、G1 规则、隐私与故障域 |
| [事件接口](docs/EVENT_INTERFACE.md) | G1 事件契约与状态语义 |
| [发布门槛最终报告](docs/release-gate/FINAL_RELEASE_GATE_REPORT.md) | 完整 R1–R5 验证、注意事项与最终判定（CONDITIONAL GO） |
| [已知问题](docs/release-gate/KNOWN_ISSUES.md) | 当前限制、许可条件与后续事项 |
| [许可证审计](docs/release-gate/LICENSE_AUDIT_REPORT.md) · [资产排除记录](docs/release-gate/ASSET_EXCLUSION_RECORD.md) | 每个模型、依赖与被排除资产的证据 |
| [长跑报告](docs/release-gate/LONG_DURATION_TEST_REPORT.md) · [资源生命周期](docs/release-gate/RESOURCE_LIFECYCLE_REPORT.md) · [性能](docs/release-gate/PERFORMANCE_MEASUREMENTS.json) | 真实模型长跑、位图/Worker 生命周期与性能测量 |
| [安全审计](docs/release-gate/SECURITY_AUDIT_REPORT.md) · [无障碍审计](docs/release-gate/ACCESSIBILITY_AUDIT_REPORT.md) · [依赖风险](docs/release-gate/DEPENDENCY_RISK_REPORT.md) | 本地处理、诊断隐私、键盘/ARIA/对比度与依赖审查 |
| [开源就绪](docs/release-gate/OPEN_SOURCE_READINESS_REPORT.md) · [干净安装](docs/release-gate/CLEAN_INSTALL_REPORT.md) | 公开包内容、SBOM、CI 与干净安装复现 |
| [发布文件清单](docs/release-gate/RELEASE_FILE_MANIFEST.json) · [SBOM](docs/release-gate/sbom/asb-release-sbom.cdx.json) | 机器可读的公开包清单与软件物料清单 |
| [参与贡献](CONTRIBUTING.md) · [安全策略](SECURITY.md) · [变更记录](CHANGELOG.md) | 贡献方式、漏洞报告与变更历史 |
| [README 媒体来源](docs/media/readme/README.md) | README 截图与徽章的来源、哈希与许可 |

历史的产品化与 P1 阶段证据保留在本地审计包中，有意不进入公开发布包。

---

## 参与贡献与安全

欢迎在仓库正式公开并由维护者确认贡献流程后参与贡献。请先阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。核心规则：保持本地优先；不要加入许可不明的权重或素材；不要伪造证据；维护 G1 领域权威；行为变更需补测试。

安全问题请遵循 [SECURITY.md](SECURITY.md)：这是无后端的本地原型；请勿将 preview 暴露到不可信网络，也不要在维护者完成初步处理前公开漏洞细节。目前尚未建立公开 issue 跟踪器或安全邮箱；可通过下方维护者邮箱联系。

---

## 作者与联系

**Created by Lei Meng** · 由 Lei Meng 创建  
**Author & Project Creator** · 作者与项目创建者  
Email / 邮箱：[evangel2022@163.com](mailto:evangel2022@163.com)

项目仓库：[github.com/evangel2022/AI-Super-Butler](https://github.com/evangel2022/AI-Super-Butler)（项目地址；本文件里程碑不执行远程发布）。

如有问题、反馈或合作意向，请发送邮件给作者。未发布其他联系方式或社交账号。

[English](README.md) | **简体中文**
