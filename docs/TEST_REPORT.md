# G1 测试与验收报告

**任务：** DSH-ASB-G1-001 · AI Super Butler  
**测试日期：** 2026-12-18（Asia/Shanghai）  
**被测版本：** 本地最终构建（资产已冻结；`living-room.glb` SHA-256 `3592741…eedc7f`，`person.glb` SHA-256 `9dd8ae1…bb7c73`）  
**结论：** **PASS（待用户审核）** — 核心功能、构建、类型检查、真实浏览器 E2E、资产校验与性能实测全部通过；非阻塞的已知限制见 `docs/KNOWN_ISSUES.md`。

---

## 1. 测试环境

| 项 | 实测值 |
|---|---|
| 操作系统 | Windows x64 |
| CPU / RAM | Intel Core i5-14600KF / 31.8 GB |
| GPU | NVIDIA GeForce RTX 5050（4 GB） |
| 浏览器 | Google Chrome 160.0.8195.19（headless，`channel: chrome`，ANGLE / D3D11 硬件 WebGL） |
| WebGL 渲染器 | `ANGLE (NVIDIA, NVIDIA GeForce RTX 5050 (0x00002D83) Direct3D11 vs_5_0 ps_5_0, D3D11)` |
| 分辨率 / DPR | 1920 × 1080 / DPR 1（截图与性能测量） |
| Node / pnpm | v26.13.0 / 12.9.1 |
| 运行时 | React 19.3.1、Three.js 0.187.0、@react-three/fiber 9.8.2、@react-three/drei 10.7.9、Zustand 5.1.0 |
| 构建/测试 | Vite 7.3.8、TypeScript 5.9.3、Vitest 4.1.12、Playwright 1.65.2 |
| 资产制作 | Blender 4.5.12 LTS（便携版 `.tools/`，不入库） |
| 运行方式 | `pnpm build` 后 `pnpm preview`（`http://127.0.0.1:4173`），生产构建、真实浏览器 |

---

## 2. 自动化测试结果

### 2.1 汇总

| 检查 | 命令 | 结果 | 证据 |
|---|---|---|---|
| 依赖安装 | `pnpm install` | PASS（锁文件生成；esbuild 构建脚本经项目级 `pnpm-workspace.yaml` 批准） | `pnpm-lock.yaml` |
| TypeScript 严格检查 | `pnpm typecheck` / `pnpm build` 内 `tsc --noEmit` | **PASS**（0 error） | 终端输出 |
| 生产构建 | `pnpm build` | **PASS**（2.73 s；JS 1,647,488 B / gzip 501.09 kB；CSS 47,554 B） | `dist/` |
| 状态机单元测试 | `pnpm test` | **36 / 36 PASS**（Vitest 4.1.12，约 0.17 s） | `tests/unit/butler-store.test.ts` |
| 真实浏览器 E2E | `pnpm exec playwright test` | **9 / 9 PASS**（1.3 min，1 worker，Chrome + RTX 5050） | `tests/e2e/butler.spec.ts`、Playwright 输出 |
| GLB 结构校验（交付脚本） | `node scripts/validate-assets.mjs` | **29 / 29 PASS** | `docs/asset-validation.json` |
| 客厅 Blender 侧校验 | `tools/blender/room/validate_room.py` | **43 / 43 PASS** | `tools/blender/room/validation_report.json` |
| 人物 Blender / Three Mixer 校验 | `tools/blender/person/validate_person.py`、`check_three_mixer.mjs` | **33 / 33 + 33 / 33 PASS** | `docs/ASSETS_PERSON.md`、`tools/blender/person/*.json` |
| 真实运行截图 | `node scripts/capture-screenshots.mjs` | **13 / 13 拍摄成功，console errors = 0** | `docs/screenshots/`、`capture-manifest.json` |
| 性能实测 | `node scripts/measure-performance.mjs` | 完成，3 个场景均约 60 FPS / p95 16.8 ms | `docs/performance-results.json` |

> 说明：`pnpm build` 脚本本身包含 `tsc --noEmit`；另单独执行 `pnpm typecheck` 复核通过。`tests/` 与脚本均纳入 TypeScript 检查（`tsconfig.json` include）。

### 2.2 E2E 用例明细（最终一次运行：9 passed，1.3 min）

| # | 用例 | 关键断言 | 结果 |
|---|---|---|---|
| 01 | 首屏真实 3D 客厅加载 | GLB 节点/材质全在；Canvas 存在；`SIMULATION` 标识；6 类设备状态；渲染统计；**无 console.error / pageerror** | PASS |
| 02 | 3D 点击设备与四类控制 | 实际鼠标命中投影点打开浮层；主灯开关/亮度；**点光强度与灯罩 emissive 下降**；落地灯；空调开关/调温/室温趋近；窗帘左帘中途反向、右帘独立、3D 缩放与自然光变化；电视开关/内容/亮度、TV 点光 | PASS |
| 03 | 三种场景模式与快速切换 | 回家/休息/睡眠设备状态逐项一致；窗帘实际开度收敛到 0.42/0；快速 sleep→relax→home 后最终状态一致 | PASS |
| 04 | AUTO 规则、人物动画与幂等 | 坐下→休息（动画到 SIT 且 Sit/SitIdle）；行走→起身+行走+恢复回家（Idle/LIVING）；离开→离家并走出隐藏；进入→从门洞走到玄关；语义重复 Entered 被忽略；同事件 ID 第二次 `light.set` 被忽略且亮度不变 | PASS |
| 05 | 手动优先 | 手动 34% 主灯在 AUTO 坐下时保留；`preserved` 含主灯；未锁定设备跟随；交还 AUTO 后恢复 26%；手动 50% 主灯在 AUTO 离家时保留（即使离家要关灯）；交还后关闭；再次进入恢复回家 88% | PASS |
| 06 | 信号短暂丢失宽限 | 丢失立即不切场景、不改设备；1.1 s 后仍为 lost/relax；返回取消宽限；再次丢失后宽限结束 → away/关灯/关空调/合窗帘/人物走出隐藏 | PASS |
| 07 | 相机旋转、缩放、复位 | 拖动后相机位移 > 0.15 m；滚轮后变化 > 0.05 m；点击复位回到默认机位（误差 < 0.05） | PASS |
| 08 | 房间 GLB 加载失败 | 网络中止 `living-room.glb` → 显示“无法加载 3D 客厅”错误卡与重试/路径；品牌仍可见；加载层消失；非白屏 | PASS |
| 09 | 人物 GLB 加载失败隔离 | 中止 `person.glb` → 客厅正常、人物失败提示可见、加载层消失、3D 点击主灯并关闭仍生效 | PASS |

### 2.3 单元测试覆盖（36 项）

- 初始状态、场景预设、`applyScenePreset` 纯函数与手动覆盖跳过；
- 主灯开关/亮度/0 亮度联动、空调上下限与温度收敛、窗帘连续动画/中途反向/左右独立、电视开关/内容/亮度、无变化请求不新增锁；
- 回家/休息/睡眠、快速切换、相同场景幂等、场景按钮清除手动锁；
- AUTO 启用不改设备、Entered→home / Sitting→relax / Walking→home（或保持）/ Left→away、起身保持、AUTO 关时不执行；
- 手动优先保留（灯、电视、窗帘）、交还 AUTO、无锁可交还；
- 事件 ID 幂等、语义重复（Entered/Sit/Walk/Left/Lost/StandUp）、无变化 AUTO 开关；
- 6 秒宽限：不立即离家、返回取消、宽限后 away、AUTO 关时不改设备、已离家不启动宽限、重复丢失不重置倒计时；
- 日/夜环境切换不改设备/时间线；`isSettled` 在窗帘/空调/宽限全部稳定时才为 true。

### 2.4 关键验收场景对照

| 测试场景（任务书） | 预期 | 实际结果与证据 | 结论 |
|---|---|---|---|
| 点击灯具 | 灯具与场景光照同步变化 | E2E 02：主灯关闭后 `mainLight` 与 `mainGlow` 降至初始 <35%；43% 时回升至中间值；3D 灯罩与场景光同步；截图 04 | PASS |
| 连续点击灯具 | 状态不混乱 | E2E 02 关→开→调亮；单元测试多次切换；状态唯一 | PASS |
| 窗帘开合中反向操作 | 动画正常反向 | E2E 02：关闭至中途（0.3<open<0.96）→ 目标改为开→ 实际开度回升；单元测试精确 tick 反向；截图 05 | PASS |
| 切换场景模式 | 所有设备状态正确 | E2E 03 + 单元：三种模式 6 项设备 + 窗帘目标 + 快速切换后收敛；截图 08/09/10 | PASS |
| 手动操作设备 | 不被 AUTO 立即覆盖 | E2E 05：主灯 34% 在 relax/50% 在 away 均保留；`preserved` 与 UI 提示正确；交还后恢复 | PASS |
| 人物短暂丢失 | 不立即触发离家 | E2E 06 + 单元：丢失 1.1 s 仍为 relax/home；6 s 宽限结束后才 away；截图 12 | PASS |
| 重复事件到达 | 不产生重复副作用 | E2E 04：语义重复 Entered 被 ignored、设备不变；同 ID 事件被 ignored；单元覆盖全部人物类型 | PASS |
| GLB 加载失败 | 显示明确错误信息 | E2E 08：明确错误卡 + 重试 + 路径；E2E 09：人物失败隔离，不白屏 | PASS |

---

## 3. 性能实测

数据来源：`docs/performance-results.json`，`measureFps(6000)` 通过 `requestAnimationFrame` 在真实 Chrome（RTX 5050 / ANGLE D3D11）中测量；最终一次运行 2026-12-18 12:46 左右，1920×1080、DPR=1、生产构建。完整 JSON 含渲染器、资源大小与说明。

| 场景 | FPS（rAF 平均） | p50 帧时间 | p95 帧时间 | 最大帧时间 | 渲染调用 | 渲染三角面（含阴影 pass） | 纹理 | 程序 |
|---|---|---|---|---|---|---|---|---|
| 日间 · 回家 · 窗帘全开 · TV 关 | **60.08** | 16.7 ms | 16.8 ms | 16.9 ms | 342 | 530,446 | 61 | 31 |
| 夜间 · 休息 · 窗帘 42% · TV 开（动态 shader + 灯具） | **60.03** | 16.7 ms | 16.8 ms | 16.9 ms | 342 | 530,446 | 64 | 32 |
| 夜间 · 睡眠 · 窗帘关闭 · 灯/TV 关 · 空调夜间 | **60.07** | 16.7 ms | 16.8 ms | 16.9 ms | 342 | 530,446 | 64 | 32 |

- 3 个场景在 6 秒测量窗口内各约 360 帧，帧时间稳定在 16.7–16.9 ms；E2E 中的人物行走/坐下/窗帘/浮层操作无超时或卡顿失败。
- 浏览器 `requestAnimationFrame` 受显示刷新（约 60 Hz）限制；**60 FPS 表示帧节奏稳定，不代表 GPU 已满载或存在大量性能余量**。
- 首屏就绪时间（导航到场景+人物可交互，生产 preview 本地）：最终一次约 **4.79 s**（前一次 3.99 s；含 32.97 MiB 房间 GLB、3.75 MiB 人物、7.28 MB + 6.84 MB HDRI 加载/解码与首帧编译；本地缓存与环境会影响结果）。
- 渲染统计来自 `gl.info.render`：342 draw calls、530,446 triangles（包含方向光 2048 阴影 pass；GLB 本体为 212,684 tris）。
- 未直接采集 GPU 利用率/显存/温度；未测试其他 GPU、手机或 4K/DPR2。`frameloop="always"`，未实现静止按需渲染。
- 资源体积：`living-room.glb` 34,567,188 B（32.97 MiB，47 张内嵌图像）、`person.glb` 3,930,028 B（3.75 MiB）、JS 1,647,488 B（gzip 501.09 kB）、CSS 47,554 B；无 Draco，字体本地打包。

---

## 4. 资产校验

`node scripts/validate-assets.mjs` → **29 / 29 PASS**（`docs/asset-validation.json`）：

- 客厅：GLB 合法、无外链图像（47 张内嵌）、无 Draco、无相机/灯/动画；`Device_CeilingLight`、`Device_FloorLamp`、`Device_AC`、`Device_TV_Screen`、`Curtain_Left`、`Curtain_Right` 节点齐全；`M_MainLightGlow`、`M_FloorLampGlow`、`M_TV_Screen` 材质齐全；212,684 tris / 162,093 verts；56 材质；32.97 MiB。
- 人物：root `Person_Main`；1 skin / 22 joints；`Idle` 3.0 s、`Walk` 1.0 s、`Sit` 1.2 s、`StandUp` 0.9 s、`SitIdle` 3.2 s；53,956 tris；19 材质；5 张内嵌图像；3.75 MiB。
- 客厅 Blender 侧 43/43 校验（节点命名、UV、法线、方向、包围盒、窗帘/AC/电视等）；人物侧 33/33 结构与真实 `GLTFLoader + AnimationMixer` 33/33 校验。
- 冻结哈希：`living-room.glb` `359274100b2cedf9022f62cb0e7c681dfb30eacf9d8e643d5bf8ca4137eedc7f`；`person.glb` `9dd8ae136b0538cd70dd4f2468b4a2574546e46bfffc60a40215589590bb7c73`。

---

## 5. 真实运行截图（13 张，1920×1080）

采集环境：Chrome 160 / RTX 5050 / ANGLE D3D11；`scripts/capture-screenshots.mjs`；`consoleErrors = []`；清单 `docs/screenshots/capture-manifest.json`（含时间、场景、ambient、人物状态、GPU、浏览器版本）。**全部为真实 WebGL 运行截图，不是设计稿或 Blender 预览。**

| 文件 | 内容 |
|---|---|
| `01-first-screen-day.png` | 应用首屏：日间回家模式、完整 UI、Person 01 在阅读角 |
| `02-living-room-day.png` | 客厅白天干净视图（`?view=clean`，隐藏 UI） |
| `03-living-room-night.png` | 客厅夜间：暖光主灯/落地灯 + 星空夜景 HDRI（干净视图） |
| `04-light-interaction.png` | 灯光交互：3D 点击主灯浮层、亮度 38%、灯罩/场景光联动 |
| `05-curtain-interaction.png` | 窗帘交互：左帘合拢 0%、右帘 68%，浮层与自然光变化 |
| `06-ac-control.png` | 空调控制：目标 22°C、室温 23.2°C、制冷状态、3D 高亮 |
| `07-tv-interaction.png` | 电视交互：夜间休息模式、日落影院 80%、浮层与 TV shader |
| `08-scene-home.png` | 场景模式 · 回家（UI） |
| `09-scene-relax.png` | 场景模式 · 休息（夜间、TV、暖光、窗帘 42%） |
| `10-scene-sleep.png` | 场景模式 · 睡眠（灯光/TV 关、窗帘合拢、空调 26°C 夜间） |
| `11-auto-mode.png` | AUTO：Person 01 坐下 → 自动休息模式、决策原因与 6 项执行结果 |
| `12-auto-grace.png` | AUTO：短暂丢失宽限倒计时，不立即离家 |
| `13-manual-priority.png` | AUTO 手动优先：离家场景中主灯手动 40% 保留，保留设定/交还 AUTO 可见 |

Blender 资产预览（非软件截图，仅用于资产审阅）：`docs/previews/room-day.png`、`room-night.png`、`room-detail-*.png`、`person-preview.png` 及单图。

---

## 6. 人工验收与迭代记录

通过逐张查看真实浏览器截图 + 实际交互自动化，发现并修复了以下问题（均已复测）：

1. **人物动画被旧 Sit 完成事件打断**：快速起身时旧 `Sit` 的 `finished` 事件把 `StandUp/Walk` 覆盖为 `SitIdle`；已按 activeClip/phase 过滤过期事件；E2E 04 复测通过。
2. **模拟时钟未接入渲染循环 / 空调 0.1°C 取整丢步**：窗帘与空调在实时运行时不推进；增加 `SimulationClock` 并保留全精度、仅显示取整；E2E 02/03/06 通过。
3. **人物比例与站位**：初始人物原在近景窗边，占画面过大；改为阅读角 `(1.55,-0.55)` 并重排路径图（LIVING 1.28,-2.02、沙发后右为过路节点），缩小前景占比并避开相机近景；坐下/起身/行走/离开/进入 E2E 验证。
4. **右帘被落地灯拾取代理遮挡**：收窄落地灯代理为灯罩球体，并将右帘锚点移至可见段 z=0.65；E2E 02 点击右帘成功。
5. **AC 被右上 UI 面板遮挡**：将 AC 移到电视墙右上（0.95, 2.64, -3.34），并微调默认机位目标到 `(0.05,1.05,-0.9)`；浮层与 AC 本体均完整可见、可点；E2E 02/06 截图确认。
6. **夜景窗景过亮**：原 `qwantani_moonrise_puresky` 在窗中呈浅蓝白；替换为 Poly Haven CC0 `rogland_clear_night`，降低夜间 background/environment 并提高暖光基线；夜景氛围明显，睡眠模式保持低照度。
7. **人物步态与位移速度不匹配**：按资产 0.74 m/s 步幅将 Walk 时间倍率设为 1.52/0.74≈2.05；减少滑步。
8. **告警**：移除已废弃的 `RGBELoader`（改用 `HDRLoader`）与 Three r187 已移除的 `PCFSoftShadowMap` 设置（改用 `PCFShadowMap`）；正常加载仅剩 R3F/Drei 内部的 `THREE.Clock` deprecation 警告（非错误，见 KNOWN_ISSUES）。
9. **补充实机路径 sanity（临时脚本，已清理）**：AUTO 下 `WINDOW→LIVING→WINDOW` 连续两次行走、`坐下→起身→行走（P_FRONT→LIVING）→离开（DOOR_OUT 隐藏）` 全链路 runtime 断言通过，UI 活动/区域与 3D clip/节点一致。

---

## 7. 未覆盖 / 限制

- 性能仅在目标 RTX 5050 + Chrome + 1920×1080 DPR1 测量；未测其他 GPU、移动端、DPR2/4K。
- 未采集 GPU 利用率、显存与功耗；未实现静止按需渲染；未做自动化内存泄漏/长时稳定性（>30 分钟）测试。
- 未在真实摄像头/真实家电上测试（G1 明确不包含；属 P1/P2）。
- 未做屏幕阅读器全量审计；3D 设备拾取为鼠标/触控，不支持键盘在 3D 中逐设备导航（浮层与按钮均可键盘操作）。
- `?view=clean` 仅用于审阅/截图；不改变业务状态。
- 手工验收由真实浏览器自动化 + 逐张实际截图审阅完成；最终产品体验仍建议用户在本机 `pnpm dev` 打开完整交互复核（尤其是人物步态与夜景观感的主观品质）。
