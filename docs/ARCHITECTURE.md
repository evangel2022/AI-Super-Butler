# 技术架构简述（G1）

## 1. 架构定位

G1 是一个**单进程、纯本地、单页 Web 应用**：React 19 + TypeScript + Vite 构建；Three.js 通过 React Three Fiber v9 驱动；Zustand 作为唯一业务状态源；Blender 4.5 制作 GLB 资产；无后端、无数据库、无消息队列、无微服务、无多 Agent 编排。

```
用户交互 / 模拟按钮 / 场景按钮
              │  ControlEvent
              ▼
   ┌──────────────────────┐
   │  Zustand ButlerStore │  ← 设备状态 / 人物状态 / AUTO / 手动锁 / 决策时间线
   │  dispatch() · tick() │
   └──────────┬───────────┘
              │ 只读状态（selector / getState）
     ┌────────┴─────────┬───────────────────┐
     ▼                  ▼                   ▼
  R3F 场景           UI 玻璃面板         调试/E2E 桥
  (Three.js)         (React DOM)         window.__ASB__
  GLB + shader       Brandon/管家/设备    （测试与性能）
```

- 业务逻辑（`src/domain/`）不导入 React、Three.js 或 DOM，可用 Vitest 纯 Node 测试。
- 场景层（`src/scene/`）不直接修改设备状态，只读取状态并驱动材质、灯光、人物动画与相机；人物到达后通过 `settlePerson` 写回“站立”状态。
- UI 层（`src/ui/`）所有设备/场景/模拟操作都调用 `dispatch`，不绕过状态机。
- 渲染出现模型错误或人物错误时由错误边界隔离，UI 壳仍可用，不白屏。

## 2. 技术栈与依赖

| 层 | 选择 | 说明 |
|---|---|---|
| UI | React 19.3.1、React DOM 19.3.1 | 任务书首选；R3F v9 peer 支持 `>=19 <19.4` |
| 3D | three 0.187.0、@react-three/fiber 9.8.2、@react-three/drei 10.7.9 | GLTF、OrbitControls、Environment、Html、useAnimations |
| 状态 | zustand 5.1.0 | 单一 store + vanilla store 工厂（便于单测） |
| 构建 | Vite 7.3.8、@vitejs/plugin-react 5.2.0、TypeScript 5.9.3 | 生产构建单页 |
| 测试 | Vitest 4.1.12、@playwright/test 1.65.2 | 状态机单测 + 真实 Chrome E2E |
| 字体 | @fontsource-variable/manrope、@fontsource/instrument-serif | 本地打包，无运行时外链 |
| 资产 | Blender 4.5.12 LTS（项目内便携版，`.tools/`，不入库） | 程序化建模 + CC0 PBR 贴图/HDRI |

未引入：React Three Postprocessing、Drei 以外的 3D 封装、状态管理框架、UI 组件库、图表库、CSS 框架。界面样式为手写 CSS。

## 3. 目录结构

```
AI-Super-Butler/
├─ src/
│  ├─ domain/
│  │  ├─ types.ts          # 设备/人物/事件/决策类型与常量
│  │  ├─ scenes.ts         # 场景预设、纯函数 applyScenePreset、标签
│  │  └─ store.ts          # Zustand store：dispatch / tick / settlePerson、AUTO 规则
│  ├─ scene/
│  │  ├─ SceneCanvas.tsx   # Canvas、Suspense/ErrorBoundary、错误降级
│  │  ├─ RoomModel.tsx     # GLB 加载、节点/材质识别、阴影与 PBR 设置
│  │  ├─ Lighting.tsx      # HDRI 日夜、方向光/面光/点光、灯罩与 TV 材质驱动
│  │  ├─ CameraRig.tsx     # OrbitControls 约束、视角复位、渲染统计
│  │  ├─ DeviceInteractions.tsx # 不可见拾取代理、选中环、设备浮层锚点
│  │  ├─ Person.tsx        # 骨骼动画、路径规划、坐/起身/离开、状态写回
│  │  ├─ anchors.ts        # 设备屏幕/世界锚点
│  │  ├─ tvShader.ts       # 电视极光/日落动态 shader
│  │  ├─ sceneBridge.ts    # 相机、投影、渲染器统计
│  │  ├─ assetRefs.ts / personDebug.ts # 运行时引用与调试
│  │  └─ SceneErrorBoundary.tsx
│  ├─ ui/                  # BrandHeader / TopToolbar / AssistantPanel / SimulationDock /
│  │                       # ModeDock / DevicePopover / Overlays / icons / format
│  ├─ store/ui.ts          # 选中设备、视角复位、场景/人物加载状态
│  ├─ debug.ts             # window.__ASB__ 调试与性能桥
│  ├─ App.tsx / main.tsx / styles.css
├─ public/assets/          # 房间 GLB、人物 GLB、HDRI、源贴图（最终嵌入 GLB）
├─ tools/blender/          # 可重现 Blender 生成脚本、校验脚本
├─ scripts/                # 资源校验、性能测量、真实截图
├─ tests/unit, tests/e2e   # Vitest / Playwright
└─ docs/                   # 审计、契约、事件接口、测试报告、截图、许可
```

## 4. 3D 场景与光照

### 4.1 资产管线

1. `tools/blender/room/prepare_textures.py`：Poly Haven CC0 2K PBR 贴图下载/整理，原创地毯、挂画、书封等程序化贴图。
2. `tools/blender/room/build_living_room.py`：Blender 4.5 程序化建模、材质、UV、灯光预览、导出 `public/assets/room/living-room.glb`。
3. `tools/blender/person/build_person.py`：原创人物几何、骨骼、权重、四段+坐姿循环动画烘焙，导出 `public/assets/character/person.glb`。
4. 导出 GLB 保留交互节点（`Device_CeilingLight`、`Device_FloorLamp`、`Device_AC`、`Device_TV_Screen`、`Curtain_Left`、`Curtain_Right`）与材质名（`M_MainLightGlow`、`M_FloorLampGlow`、`M_TV_Screen`）；结构校验由 `scripts/validate-assets.mjs` 执行，结果见 `docs/asset-validation.json`。

### 4.2 运行时加载与材质

- `RoomModel` 用 `useGLTF` 加载并克隆场景（不克隆 GPU 资源）；遍历网格设置 `castShadow` / `receiveShadow`，透明玻璃/纱帘/电视不投影；提高贴图各向异性；将电视屏幕替换为动态 `ShaderMaterial`；收集灯罩材质引用。
- `SceneAtmosphere` 用 `HDRLoader` 加载日/夜 2K HDRI（日：Poly Haven CC0 `garden_nook`；夜：`rogland_clear_night`），通过 Drei `Environment` 同时作为环境光与窗外背景；窗边方向光投射柔和阴影，室内用面光、吊灯/落地灯点光、电视辉光与玄关暖光补光。
- `DynamicLighting` 每帧从 store 读取状态，对灯光强度、灯罩 emissive、电视画面与 shader 亮度做阻尼平滑：
  - 窗帘平均开度 → 决定窗外面光/方向光透射与环境光；
  - 主灯/落地灯 → 灯罩自发光 + 实际场景点光；
  - 空调 → 状态与温度读数组件（不伪造环境制冷）；
  - 电视 → 动态极光/日落 shader、屏幕辉光点光，关闭时黑屏。
- 日/夜切换通过 `ambient` 状态即时切换 HDRI 与灯光基线；不改变设备状态。
- 色调映射：ACES Filmic；阴影：PCFSoft；DPR 上限 2；基准 1920×1080。

### 4.3 设备交互

- GLB 设备本体可被射线命中；同时提供不可见但可拾取的代理体（覆盖灯罩、灯具、空调、电视、窗帘区域），保证灯光球体/窗帘等薄/小组件点击面积合理。
- 点击设备 → `useUiStore.selectedDevice` → 对应锚点渲染圆环 + Drei `Html` 玻璃浮层；点击空白处或 Esc 关闭。
- 浮层控件（开关、亮度、温度、窗帘左右滑杆/开合、电视内容/亮度）全部通过统一事件更新 store。
- 选中设备用 `Billboard` 圆环提示；悬停有 cursor 与圆环；浮层内操作不会穿透到 3D 画布。
- 相机：`OrbitControls` 约束在室内可用范围（旋转、缩放、禁用平移避免穿帮）；顶部“复位视角”回到默认机位。

## 5. 人物与模拟

- 人物 GLB 根节点 `Person_Main` 在组 `Person_RuntimeRoot` 内；默认由根节点位置/朝向驱动位移；`AnimationMixer` 播放 `Idle` / `Walk` / `Sit` / `SitIdle` / `StandUp`。
- 导航采用固定路径图（门洞外 → 门洞内 → 玄关 → 沙发后左 → 沙发后右 → 沙发右前 → 座前/坐姿；沙发右前 ↔ 阅读角 `WINDOW (1.55,-0.55)`、↔ 客厅右侧 `LIVING (1.28,-2.02)`），绕开沙发、茶几与落地灯；`Person` 在 `useFrame` 中按 1.52 m/s 沿图行走，并把 `Walk` 的 1.0 s 步态周期按 1.52/0.74≈2.05 倍速匹配到步幅（资产单周期 0.74 m），减少滑步；转向做角度阻尼。
- 坐下契约与动画资产一致：`S = (-0.65, 0, 0.88)`，`P_front = (-0.65, 0, 0.30)`；Idle/Walk 到 P_front 后根切至 S 并播放 `Sit`；`StandUp` 结束后切回 P_front 并调用 `settlePerson('sofa')`。起身、行走、离开、从离家返回均可衔接。
- 人物状态完全来自 domain store（`presence/activity/zone`）；3D 仅表现。`lost` 宽限由 store 计时，超时后人物状态转 away 并触发退出动画；返回时从当前位置/门洞重新规划。
- 所有模拟人物信息在品牌栏、管家卡片、模拟面板三处标注 `SIMULATION / 模拟`；无真实摄像头接入。

## 6. UI 信息架构

- **左上**：品牌、系统在线状态、`SIMULATION` 标记、AUTO 运行提示。
- **顶部中**：日间/夜间切换、视角复位、操作提示。
- **右上**：管家简报——当前场景、Person 01 模拟状态（活动/区域/在场/丢失倒计时）、最新决策原因、设备执行结果、保留的手动设定、手动优先条、最近事件流。
- **底部中**：回家 / 休息 / 睡眠 / AUTO 场景坞。
- **左下**：模拟人物事件面板（进入、坐下、起身、行走、离开、短暂丢失），含 AUTO 监听状态与丢失倒计时。
- **设备浮层**：按设备类型定制的小型控制卡（非后台管理页）。
- **右下**：住宅序号与 `REAL-TIME 3D · LOCAL SIMULATION` 编辑式标识。
- `?view=clean`：仅用于视觉审阅/截图的干净视图（隐藏 UI 层），不改变业务状态。
- 视觉：暖白/炭黑双主题玻璃面板、Manrope + Instrument Serif 本地字体、细线/圆角/内阴影；日/夜主题随 `ambient` 切换 CSS 变量。

## 7. 稳定性、错误处理与性能

- **模型错误隔离**：房间（含 HDRI）加载包在 `SceneErrorBoundary` + Suspense；失败→背景降级 + 居中错误卡（错误详情、重试、文件路径）；顶部 UI 仍可操作。人物加载有独立 boundary；失败→提示条，不阻塞设备控制。
- **加载反馈**：全屏品牌加载层显示进度与当前阶段；就绪后移除。
- **稳定性**：所有事件走纯 reducer 式逻辑；无变化的 `tick` 不触发 store 更新；场景切换只朝最终目标收敛；相机/灯光使用 damping，不累积状态。
- **性能措施（G1 已做）**：DPR 上限 2；2048 阴影贴图 ×1（仅太阳方向光）；点光不投影；GLB 内嵌压缩 JPEG 贴图；不做后处理链；不重复创建几何/材质；`roomRefs` 复用材质；TV 用轻量 shader；人物为单个 skinned mesh。
- **未做/已知限制**：`frameloop="always"`，未实现“静止场景按需渲染”；没有 LOD、无 Draco、无 GPU 显存/温度采集；实测 FPS/帧时间见 `docs/performance-results.json` 和 `docs/TEST_REPORT.md`。60 FPS 是实测结果与目标，不是仅凭设计宣称。

## 8. 边界与演进

- G1 范围：单个客厅、四类设备、三种可点场景 + AUTO、模拟人物、本地规则。**不包含**真实摄像头/视频感知、YOLO、真实家电、多房间、健康监测、多 Agent。
- P1 接入点：新感知模块把结果映射为 `person.*` 事件并附带稳定 ID；现有场景、设备、人物动画与 UI 直接复用；`docs/EVENT_INTERFACE.md` §8 列出接入注意事项（真实/模拟标注切换、短时丢失与确认离开、隐私评审）。
- 不引入消息队列/后端/数据库；若未来需要多房间/真实设备，再独立评估。
