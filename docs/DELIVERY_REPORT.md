# G1 统一交付报告

**任务编号：** DSH-ASB-G1-001  
**项目：** AI Super Butler — 开源 AI 智能家居仿真与数字孪生系统  
**阶段：** G1 — 高品质 3D 智能客厅及主动管家模拟  
**报告日期：** 2026-12-18（Asia/Shanghai）  
**执行引擎：** DeepSeek Harness（DSH）· Agent Teams（lead + room-assets + person-assets）  
**最终状态：** **G1 核心目标全部完成，整体 PASS（待用户审核）**；1 项任务书“建议”未实现（静止按需渲染，标记 PARTIAL），不影响验收。

---

## 1. 项目实际状态

- 本地项目根目录已从**空目录**建成可运行的完整 G1 原型（真实浏览器、真实 WebGL、冻结 GLB 资产、完整文档与测试）。
- 初始审计：本地 0 文件、无 `.git`；远程私有仓库 `evangel2022/AI-Super-Butler` 为空（`gh` 确认 PRIVATE、size=0、无分支）；未覆盖任何既有工作，未使用 Codex。
- 应用现在可以直接启动：`pnpm install` → `pnpm dev` → `http://127.0.0.1:4173`。首屏直接进入高品质 3D 智能客厅；旋转/缩放/复位视角；3D 点击四类设备；三种场景 + AUTO；人物模拟与骨骼动画；管家决策/执行/保留设定/宽限倒计时；日/夜双环境；错误处理；完整实测与截图。
- 唯一未硬性实现的是“静止场景按需渲染”这一性能**建议**：当前 `frameloop="always"`，实测三场景约 60 FPS；未测空闲 GPU 占用。已在 `KNOWN_ISSUES` 与本报告如实标为 PARTIAL。
- Git 保持任务要求：**未 commit、未 push、未 tag**；交付为未提交工作树。

## 2. 完成的里程碑

| 里程碑 | 状态 | 交付与验证 |
|---|---|---|
| G1.1 工程审计 | ✅ 完成 | `docs/ENGINEERING_AUDIT.md`；确认空仓库/空目录、工具链、风险与复用策略 |
| G1.2 3D 美术与资产 | ✅ 完成 | Blender 4.5.12 程序化客厅（212,684 tris / 56 材质 / 47 内嵌贴图）；原创骨骼人物（53,956 tris / 22 joints / 5 clips）；CC0 PBR/HDRI；`ASSET_SPEC`、`ASSETS_ROOM`、`ASSETS_PERSON`、`CHARACTER_CONTRACT`、预览与校验 |
| G1.3 场景运行时 | ✅ 完成 | GLB 加载/进度/错误边界；HDRI + 多光源 + 阴影；OrbitControls + 复位；3D 拾取、高亮、浮层；`?view=clean` 审阅视图 |
| G1.4 四类设备 | ✅ 完成 | 主灯/落地灯（开关/亮度/真实光照与灯罩 emissive）；AC（开关/16–30°C/室温趋近/制冷/夜间）；左右帘独立连续+可反向；TV（开关/亮度/极光/日落/黑屏）；统一状态与时间线 |
| G1.5 场景与 AUTO | ✅ 完成 | 回家/休息/睡眠；AUTO 确定性规则；手动优先锁与“交还 AUTO”；事件 ID + 语义幂等；6 s 丢失宽限；快速切换一致性 |
| G1.6 人物与 AI 界面 | ✅ 完成 | Idle/Walk/Sit/SitIdle/StandUp；进入/行走/坐下/起身/离开；路径绕沙发；活动状态/区域同步；管家简报+决策原因+执行结果+事件流；全量模拟标注 |
| G1.7 UI 收尾 | ✅ 完成 | 双主题玻璃 UI、品牌、工具栏、管家简报、模拟面板、场景坞、设备浮层、加载/错误/提示层、响应式与键盘可操作控件 |
| G1.8 性能与稳定性 | ✅ 基本完成（1 项建议 PARTIAL） | 实测 60 FPS / p95 16.8 ms @1920×1080；DPR≤2；2048 单阴影；无后处理；错误/加载降级；按需渲染未实现 |
| G1.9 测试与验收 | ✅ 完成 | 36 单测 + 9 真实 Chrome E2E；8 个重点场景逐项通过；13 张真实截图；资产校验 29/29 + 侧校验；控制台 0 error |
| G1.10 统一交付 | ✅ 完成 | README、架构、事件接口、审计、资产三件套、测试报告、已知问题、交付报告、13 张截图、预览与 JSON 证据 |

## 3. 修改的文件清单

> 基线为空目录，**无既有文件被修改或覆盖**；以下均为新增交付文件（`node_modules/`、`dist/`、`.tools/`、`test-results/` 为本地生成、已忽略）。

**根目录**：`README.md`、`LICENSE`、`.gitignore`、`package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`、`index.html`、`tsconfig.json`、`vite.config.ts`、`vitest.config.ts`、`playwright.config.ts`。

**应用源码 `src/`（30 文件）**：
- `src/domain/`：`types.ts`、`scenes.ts`、`store.ts`
- `src/scene/`：`SceneCanvas.tsx`、`RoomModel.tsx`、`Lighting.tsx`、`CameraRig.tsx`、`DeviceInteractions.tsx`、`Person.tsx`、`anchors.ts`、`assetRefs.ts`、`sceneBridge.ts`、`personDebug.ts`、`visualDebug.ts`、`tvShader.ts`、`SceneErrorBoundary.tsx`
- `src/ui/`：`BrandHeader.tsx`、`TopToolbar.tsx`、`AssistantPanel.tsx`、`SimulationDock.tsx`、`ModeDock.tsx`、`DevicePopover.tsx`、`Overlays.tsx`、`icons.tsx`、`format.ts`
- `src/store/ui.ts`、`src/debug.ts`、`src/App.tsx`、`src/main.tsx`、`src/styles.css`

**测试**：`tests/unit/butler-store.test.ts`（36 tests）、`tests/e2e/butler.spec.ts`（9 tests）。

**脚本**：`scripts/validate-assets.mjs`、`scripts/capture-screenshots.mjs`、`scripts/measure-performance.mjs`。

**运行时资产 `public/`**：`favicon.svg`；`assets/room/living-room.glb`（+ `textures/` 中间成品贴图 48 张）；`assets/character/person.glb`；`assets/hdri/day.hdr`、`night.hdr`。

**资产制作 `tools/blender/`**：
- room：`fetch_assets.py`、`prepare_textures.py`、`build_living_room.py`、`arch.py`、`furniture.py`、`fixtures.py`、`decor.py`、`materials.py`、`roomlib.py`、`validate_room.py`、`render_previews.py`、`living_room_source.blend`、`build_info.json`、`texture_manifest.json`、`validation_report.json`、`sources/`（CC0 下载缓存）
- person：`make_textures.py`、`pgeo.py`、`pparts.py`、`person_geo.py`、`person_anim.py`、`build_person.py`、`pscene.py`、`measure_poses.py`、`validate_person.py`、`check_three_mixer.mjs`、`render_previews.py`、`make_preview.py`、`person.blend`、`pose_metrics.json`、`person.validation.json`、`person.three-check.json`

**文档与证据 `docs/`**：`ENGINEERING_AUDIT.md`、`ARCHITECTURE.md`、`EVENT_INTERFACE.md`、`ASSET_SPEC.md`、`ASSETS_ROOM.md`、`ASSETS_PERSON.md`、`CHARACTER_CONTRACT.md`、`ASSET_SOURCES.md`、`TEST_REPORT.md`、`KNOWN_ISSUES.md`、`DELIVERY_REPORT.md`、`asset-validation.json`、`performance-results.json`；`screenshots/`（13 PNG + `capture-manifest.json`）；`previews/`（`room-day.png`、`room-night.png`、4 张细节、`room-tv-art.jpg`、`person-preview.png` + 7 张单图）。

**未纳入交付**：`.tools/`（Blender 便携版与安装包，~1.4GB）、`node_modules/`、`dist/`（可由构建重生成）、`test-results/`；`smoke-room.glb` 等临时调试文件已删除。

## 4. 新增依赖

**运行时 dependencies**：

| 包 | 版本（实测解析） | 用途 |
|---|---|---|
| `react` / `react-dom` | 19.3.1 | UI 与 R3F v9 |
| `three` | ^0.187.0（0.187.0） | 3D 渲染核心、材质、灯光、AnimationMixer、RectAreaLight、HDRLoader |
| `@react-three/fiber` | ^9.8.2（9.8.2） | React 19 兼容的 Three 渲染器 |
| `@react-three/drei` | ^10.7.9（10.7.9） | GLTF、OrbitControls、Environment、Html、Billboard、useAnimations、useProgress |
| `zustand` | ^5.1.0（5.1.0） | 单一业务状态源 + vanilla store 工厂 |
| `@fontsource-variable/manrope` | ^5.2.8（5.3.2） | 本地打包 UI 字体 |
| `@fontsource/instrument-serif` | ^5.2.8（5.3.1） | 本地打包品牌/数字衬线字体 |

**开发依赖**：`vite` ^7.3.8（7.3.8）、`@vitejs/plugin-react` ^5.2.0（5.2.0）、`typescript` ~5.9.3（5.9.3）、`vitest` ^4.1.12（4.1.12）、`@playwright/test` 1.65.2（固定版本，兼容供应链 release-age 策略）、`@types/node`、`@types/react`、`@types/react-dom`、`@types/three`。

**工具（非 npm，项目本地）**：Blender 4.5.12 LTS 便携版（`.tools/blender/`，仅制作资产；不入库、不改系统 PATH/注册表）。未使用 Codex 或任何其它执行引擎。

## 5. 3D 资产来源与许可证

- **索引**：[`ASSET_SOURCES.md`](ASSET_SOURCES.md)；**详细**：[`ASSETS_ROOM.md`](ASSETS_ROOM.md) §5、[`ASSETS_PERSON.md`](ASSETS_PERSON.md) §1、[`CHARACTER_CONTRACT.md`](CHARACTER_CONTRACT.md)。
- **客厅**：全部几何/UV/软装/原创纹理由 `tools/blender/room/**` 程序化制作，**项目 MIT**。8 个 Poly Haven **CC0 1.0** 源贴图（`herringbone_parquet`、`walnut_veneer`、`beige_wall_001`、`curly_teddy_natural`、`rough_linen`、`hessian_380`、`fabric_leather_01`、`waffle_pique_cotton`）经重着色/合成；HDRI：日 `garden_nook`（Dimitrios Savva / Jarod Guest）、夜 `rogland_clear_night`（Greg Zaal），均 Poly Haven **CC0**，2K HDR。无外部 3D 模型、无未授权图片、无 AI 生成图冒充。
- **人物**：**100% 原创程序化**建模/绑定/动画/贴图；无 Quaternius/Mixamo/版权素材；虚构数字人；**项目 MIT**。
- **字体**：Manrope、Instrument Serif，**SIL OFL 1.1**；本地打包。
- **预览 vs 截图**：`docs/previews/*` 为 Blender Cycles 资产预览（已明确标注，不是运行截图）；`docs/screenshots/*` 为真实浏览器运行截图。TV 预览画《Afterglow》为原创、不嵌入 GLB；GLB 中 TV 为关闭态，运行期由 `tvShader` 接管。
- **冻结指纹**：`living-room.glb` 34,567,188 B / SHA-256 `359274100b2cedf9022f62cb0e7c681dfb30eacf9d8e643d5bf8ca4137eedc7f`；`person.glb` 3,930,028 B / SHA-256 `9dd8ae136b0538cd70dd4f2468b4a2574546e46bfffc60a40215589590bb7c73`。

## 6. 构建测试结果

| 检查 | 结果 |
|---|---|
| `pnpm install` | PASS（esbuild 构建脚本经 `pnpm-workspace.yaml` 项目级批准；锁文件已生成） |
| `pnpm typecheck` | **PASS**（0 error） |
| `pnpm build` | **PASS**（Vite 7.3.8；2.73 s；JS 1,647,488 B / gzip 501.09 kB；CSS 47,554 B；字体本地打包） |
| `pnpm test`（Vitest） | **36 / 36 PASS** |
| `pnpm exec playwright test`（Chrome + RTX 5050） | **9 / 9 PASS**（1.3 min；真实 WebGL；生产 preview） |
| `node scripts/validate-assets.mjs` | **29 / 29 PASS**（`docs/asset-validation.json`） |
| `tools/blender/room/validate_room.py` | 43 / 43 PASS |
| `tools/blender/person/validate_person.py` / `check_three_mixer.mjs` | 33 / 33 + 33 / 33 PASS |
| 截图采集 | 13 / 13；`consoleErrors=[]` |
| 正常加载控制台检查 | 0 console.error / pageerror；仅 R3F/Drei 内部 `THREE.Clock` deprecation warning（非错误） |
| 异常加载 | 中止客厅 GLB → 明确错误卡、UI 不白屏；中止人物 GLB → 隔离提示、设备仍可操作；均通过 E2E 08/09 |

详细用例、重点场景与证据见 [`TEST_REPORT.md`](TEST_REPORT.md)。

## 7. 功能测试结果

| 验收/测试点 | 结果 | 证据摘要 |
|---|---|---|
| 首屏真实 3D 客厅 + 模拟标识 | PASS | E2E 01；截图 01/02；6 个交互节点/材质齐全；53 万+渲染三角含阴影 |
| 相机旋转/缩放/复位 | PASS | E2E 07；拖动/滚轮位移断言；复位误差 < 0.05 |
| 点击灯具 → 灯具与光照同步 | PASS | E2E 02 断言 `mainLight`、`mainGlow` 降至 <35% 再回升；截图 04 |
| 连续点击灯具 / 状态一致 | PASS | E2E 02 + 单测；无状态错乱 |
| 空调开关/调温/室温/模式 | PASS | E2E 02：关→设定 28→开，室温 2.2 s 内上升 >0.2°C；截图 06 |
| 窗帘左右独立/连续/中途反向 | PASS | E2E 02：mid open 0.3–0.96 → 反向回升；右帘独立；`curtainScale` 断言；截图 05；单测 tick 精确反向 |
| 电视开关/内容/亮度/黑屏 | PASS | E2E 02：极光/日落/亮度/TV 点光；截图 07；shader 关闭输出黑屏 |
| 回家/休息/睡眠全设备状态 | PASS | E2E 03；单元测试逐项；截图 08/09/10 |
| 快速切换场景一致性 | PASS | E2E 03 sleep→relax→home；最终全部一致 |
| AUTO Entered/Sitting/Walking/Left/StandUp | PASS | E2E 04：坐下→休息、行走→起身+恢复回家、离开→离家、进入→回家；截图 11 |
| 手动控制优先 | PASS | E2E 05：34% 主灯保留于 relax、50% 主灯保留于 away；未锁设备跟随；`preserved` 正确；交还后恢复 |
| 重复事件幂等 | PASS | E2E 04：语义重复 Entered ignored；同 ID `light.set` ignored 且亮度不变；单测全类型 |
| 短暂丢失宽限 | PASS | E2E 06 + 单测：1.1 s 仍不 away；返回取消；6 s 后 away；截图 12 |
| 人物进入/行走/坐下/起身/离开 | PASS | E2E 04/05/06：`getPersonRuntime` 断言 SIT/SitIdle/StandUp/Walk/Idle/隐藏/门洞；截图 11/13 |
| AI 状态浮层 & 决策/执行 | PASS | 截图 01/04–13；`decision-title/reason/applied/preserved`、宽限条、事件流、保留/交还操作 |
| GLB 加载失败不白屏 | PASS | E2E 08（房间失败错误卡）；E2E 09（人物失败隔离） |
| 控制台检查 | PASS | E2E 01 + 截图 manifest：0 error |
| 资产/许可/运行说明完整 | PASS | 本报告 §5、`ASSET_SOURCES`、`ASSETS_ROOM/PERSON`、`README` |

## 8. 性能实测数据

来源：`docs/performance-results.json`（Chrome 160 / RTX 5050 / ANGLE D3D11 / 1920×1080 / DPR 1；`requestAnimationFrame` 6 s 窗口，生产构建）。

| 场景 | FPS | p50 | p95 | max | Draw calls | 渲染三角（含阴影） | 纹理/程序 |
|---|---|---|---|---|---|---|---|
| 日间·回家·窗帘全开·TV 关 | **60.08** | 16.7 ms | 16.8 ms | 16.9 ms | 342 | 530,446 | 61 / 31 |
| 夜间·休息·窗帘 42%·TV 开 | **60.03** | 16.7 ms | 16.8 ms | 16.9 ms | 342 | 530,446 | 64 / 32 |
| 夜间·睡眠·窗帘闭合·灯/TV 关 | **60.07** | 16.7 ms | 16.8 ms | 16.9 ms | 342 | 530,446 | 64 / 32 |

- 首屏就绪（本地生产 preview，导航→场景+人物可交互）：**约 4.79 s**（前次 3.99 s；受缓存/环境波动）。
- 资源：客厅 GLB 32.97 MiB（212,684 tris）、人物 3.75 MiB（53,956 tris）、HDRI 7.28 MB + 6.84 MB、JS gzip 501 kB；无 Draco。
- **口径与限制**：rAF 受 60 Hz 刷新上限；60 FPS 说明帧节奏稳定，不代表 GPU 未饱和；未测 GPU 利用率/显存/功耗、其他硬件、DPR2/4K；`frameloop="always"`，未实现静止按需渲染。目标（1920×1080、动画目标 60 FPS）在目标环境实测达到。

## 9. 实际运行截图

13 张 1920×1080 PNG，全部在真实 Chrome + RTX 5050 中由 `scripts/capture-screenshots.mjs` 拍摄（`docs/screenshots/`；清单 `capture-manifest.json`；`consoleErrors=[]`）：

1. `01-first-screen-day.png` — 首屏/日间回家/完整 UI
2. `02-living-room-day.png` — 客厅白天（干净视图）
3. `03-living-room-night.png` — 客厅夜间（干净视图）
4. `04-light-interaction.png` — 主灯交互（38%，灯罩/场景光）
5. `05-curtain-interaction.png` — 左帘 0% / 右帘 68% 独立控制
6. `06-ac-control.png` — 空调 22°C 设定 / 23.2°C 室温 / 制冷
7. `07-tv-interaction.png` — 夜间休息 + 日落影院 80% + 浮层
8. `08-scene-home.png` — 回家模式
9. `09-scene-relax.png` — 休息模式
10. `10-scene-sleep.png` — 睡眠模式
11. `11-auto-mode.png` — AUTO 坐下→休息（决策与执行）
12. `12-auto-grace.png` — 6 秒丢失宽限
13. `13-manual-priority.png` — 手动优先保留（离家场景中主灯 40%）

报告内嵌与索引见 [`README.md`](../README.md) §4、[`TEST_REPORT.md`](TEST_REPORT.md) §5。资产制作预览见 `docs/previews/`（已标注非运行截图）。

## 10. 已知问题

完整版见 [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md)。要点：

- 未实现静止按需渲染（`frameloop="always"`）；未采 GPU 利用率/空闲功耗/显存。
- 人物为柔和风格化数字人，无表情/口型/手指骨/布料物理；路径为固定图，无动态避障；步态倍速 ≈2.05 以匹配 1.52 m/s；坐下时默认机位下半身被沙发背遮挡（自然）。
- 睡眠模式极暗（灯光/电视关+窗帘合拢+夜景）；夜间窗景星点不突出。
- AC 无 3D 动态温度 LED 与风效（温度在 UI 浮层显示）；电视为原创氛围 shader，无声音/视频/频道；无状态持久化。
- 3D 设备拾取为指针交互（不支持键盘在 3D 中逐设备导航）；含 8–9px 微标签；中文依赖系统字体；未做 WCAG 全量审计。
- 错误恢复“重新加载场景”刷新整页；人物失败无替身模型。
- 首载约 4–5 s（本地、33 MiB GLB、无 Draco/CDN）；未测慢网。
- `pnpm dev` 文件 watcher 在外部原子替换文件时曾出现一次 Windows EBUSY（生产 preview 不受影响，重启即可）。
- 未做 >30 分钟稳定性/泄漏测试、移动端/其他浏览器/GPU 测试。
- 正常加载仅 R3F/Drei 内部 `THREE.Clock` deprecation 警告；0 error。

## 11. 未完成事项

**G1 范围内仅 1 项非硬性建议 PARTIAL**：静止场景按需渲染（性能优化建议，见上）。

**明确不在 G1 范围（留待 P1/P2，未实现、不计入验收）**：真实摄像头/视频输入、YOLO/人体检测/跟踪/行为识别、真实传感器与家电、MQTT/IoT、多房间、健康/医疗、训练、多 Agent、后端/数据库/账号/权限、云端 TTS/语音对话、通知推送、移动端适配。G1 不将这些标为完成。

**未做但可增强**：AC 3D LED/风效、TV 音频、本地存储持久化、更丰富的材质/软装细节、按需渲染与性能自适应、更多浏览器/硬件兼容测试。

## 12. Git 状态

- 本地：**不是 Git 仓库**（无 `.git`；`git status` → `fatal: not a git repository`）；初始目录 0 文件；所有交付为新增工作树文件；`.gitignore` 已准备。
- 远程：`https://github.com/evangel2022/AI-Super-Butler.git`，经 `gh`（已登录 `evangel2022`）确认 **PRIVATE、空仓库（size=0、无分支/提交）**；匿名 404 属私有仓库行为。
- 操作：本任务**未执行 `git init`、`git commit`、`git push`、`git tag` 或任何远程发布/破坏性操作**；未修改系统配置、注册表、服务或全局环境。
- 审核后由用户决定是否初始化/提交/推送；当前工作树可直接运行与审阅。

## 13. 是否满足 G1 验收条件

| 验收条件（任务书 §18） | 结论 | 依据 |
|---|---|---|
| 客厅 3D 场景真实运行 | **PASS** | 真实 Chrome/WebGL + RTX 5050；E2E 01；截图 01–03 |
| 美术质量达到预定标准 | **PASS**（G1 自评） | 专业室内建筑可视化风格：真实木纹/布艺/洞石/皮革/玻璃、格栅墙、软装层次、日夜 HDRI 与实光；212k tris 精模；无廉价方盒/霓虹/静态图冒充。非照片级写实（程序化制作，人物柔和风格化），见 KNOWN_ISSUES |
| 四类设备均可交互 | **PASS** | 3D 点击 + 浮层；E2E 02；截图 04–07 |
| 三种场景模式正常 | **PASS** | E2E 03；截图 08–10 |
| AUTO 自动模式正常 | **PASS** | E2E 04/05/06；截图 11–13 |
| 人物模拟正常 | **PASS** | 骨骼/5 动画/路径/进出坐起离；E2E 04/05/06 |
| AI 状态浮层正常 | **PASS** | 场景/人物/决策/执行/保留/宽限/事件流；截图 01/11/12/13 |
| 设备状态一致性测试通过 | **PASS** | 单 store；UI/3D/状态/视觉值断言；E2E 02/03/04/05/06 |
| 项目能够本地启动 | **PASS** | `pnpm dev` / `pnpm build` + `pnpm preview` |
| TypeScript 检查通过 | **PASS** | `pnpm typecheck` 0 error |
| 构建通过 | **PASS** | Vite 生产构建成功 |
| 核心功能测试通过 | **PASS** | 36 单测 + 9 E2E + 8 重点场景 |
| 实际运行截图齐全 | **PASS** | 13 张真实运行截图 + manifest |
| 资产许可证记录齐全 | **PASS** | `ASSET_SOURCES` + `ASSETS_ROOM` + `ASSETS_PERSON`；全 CC0/OFL/原创 |
| 运行说明完整 | **PASS** | `README`、`ARCHITECTURE`、`EVENT_INTERFACE`、`TEST_REPORT`、`KNOWN_ISSUES` |
| 手动优先/幂等/短时丢失/加载失败 | **PASS** | E2E 04/05/06/08/09 + 单测 |
| 性能目标（1920×1080、60 FPS） | **PASS（目标环境实测）** | 三场景 60.0–60.1 FPS，p95 16.8 ms；限制见 §8 与 KNOWN_ISSUES |
| 静止按需渲染（建议） | **PARTIAL** | `frameloop="always"`；非硬性验收项 |

**最终结论：G1 核心交付 PASS，可提交用户审核；不存在未披露的阻塞项。** 未将未实现/未测试内容标为 PASS。用户审核通过后，再进入 P1：本地视频输入、人体检测、跟踪与行为识别。
