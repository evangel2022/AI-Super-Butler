# G1.1 工程基线审计报告

**任务：** DSH-ASB-G1-001 · AI Super Butler  
**审计时间：** 2026-12-18（Asia/Shanghai）  
**审计范围：** 本地工作目录、GitHub 远程仓库、工具链与可用资产环境

## 1. 审计结论

本地工作目录（项目根）存在且可读，但目录内文件数为 **0**（含隐藏文件）。本地没有 `.git` 仓库、没有 `package.json`、README、源码、模型、贴图或任何既有工作。

远程仓库 `https://github.com/evangel2022/AI-Super-Butler.git` 由已登录的 GitHub CLI 账号 `evangel2022` 确认存在，可见性为 **PRIVATE**，默认分支 `main`，`size = 0`，没有任何分支、提交或文件。未认证的 GitHub API/网页访问返回 404，是因为仓库为私有；通过已授权的 `gh` 凭据读取后确认仓库为空，而非权限不明或地址错误。

因此本项目是 **已确认的空仓库绿地实施**，不是重建或覆盖已有工程。远程仓库仅用于只读核对；本任务未执行 `git commit`、`git push`、`git tag` 或任何发布操作。本地保持无提交状态，交付文件全部为新增文件。

## 2. 检查明细

| 检查项 | 发现 | 结论 |
|---|---|---|
| 本地目录 | 存在，0 个条目（含隐藏项） | 可写，无既有工作需保护 |
| 本地 Git | `fatal: not a git repository` | 无本地分支 / HEAD / 工作区 |
| 远程仓库 | `evangel2022/AI-Super-Butler`，PRIVATE，默认 `main`，size 0 | 无分支、无提交、无代码可拉取 |
| README / 说明 | 不存在 | 无既有产品定义可复用 |
| package.json | 不存在 | 无既有依赖或脚本 |
| React / Three.js / UI | 不存在 | 需从零建立 |
| 模型 / 贴图 / 静态资源 | 不存在 | 需制作与引入有明确许可的资产 |
| 启动 / 构建 / 测试命令 | 不存在 | 需新建并实测 |
| 未完成模块 / 技术债 | 不适用（空仓库） | 无遗留债务 |
| 执行引擎 | 仅使用 DeepSeek Harness | 未检测到 Codex 任务配置，未使用 Codex |

### 远程核对证据

- `gh auth status`：已登录 `evangel2022`，token 具备 `repo` 权限。
- `gh repo view evangel2022/AI-Super-Butler --json name,visibility,url,defaultBranchRef` → `visibility: PRIVATE`，`defaultBranchRef.name: ""`（空仓库）。
- `gh api repos/evangel2022/AI-Super-Butler` → `"size": 0`，`"private": true`，`"created_at": "2026-12-18T03:24:18Z"`。
- `gh api repos/evangel2022/AI-Super-Butler/branches` → 空数组。
- 未认证访问返回 404，符合 GitHub 对私有仓库的隐私行为。

## 3. 环境与工具链

| 项目 | 实测值 | 用途 |
|---|---|---|
| 操作系统 | Windows（PowerShell / `pwsh`） | 开发与验收平台 |
| Node.js | v26.13.0 | 前端构建与测试 |
| npm / pnpm | 11.20.0 / 12.9.1 | 依赖管理，选 pnpm |
| Git | 2.56.0.windows.3 | 只读状态核对 |
| GPU | NVIDIA GeForce RTX 5050（4 GB 显存） | 浏览器 WebGL 实机渲染 |
| CPU / RAM | Intel i5-14600KF / 31.8 GB | 本地构建、截图与性能测量 |
| 浏览器 | Chrome（系统安装，供 Playwright `channel: chrome` 使用） | 真实浏览器验收与截图 |
| Blender | 4.5.12 LTS 便携版，项目本地 `.tools/blender/` | 资产建模、灯光预览、GLB 导出 |
| 项目外系统改动 | 无 | Blender 与依赖均置于项目内 |

Blender 官方便携版下载自 `https://download.blender.org/release/Blender4.5/blender-4.5.12-windows-x64.zip`，解压在项目 `.tools/`（已加入 `.gitignore`，不进入交付仓库），未修改系统 PATH、注册表或系统服务。

## 4. 技术栈确认

| 层 | 选型 | 说明 |
|---|---|---|
| 构建 | Vite + TypeScript | 轻量、快速，适配 R3F |
| UI | React 19 + TypeScript | 任务书首选；与 R3F v9 兼容 |
| 3D | Three.js + `@react-three/fiber` v9 + `@react-three/drei` | 声明式场景、GLTF 加载、控制器与环境光 |
| 状态 | Zustand | 单一设备状态源、事件接口、确定性规则状态机 |
| 动画 | Three.js AnimationMixer + 状态机驱动的补间 | 人物骨骼动画；窗帘可中断连续动画由状态机 `tick` 驱动 |
| 测试 | Vitest（领域/状态机）+ Playwright（真实 Chrome E2E 与截图） | 单元与浏览器双层验证 |
| 资产 | Blender 4.5.12 → GLB/glTF；Poly Haven CC0 PBR 贴图与 HDRI | 独立设备节点、骨骼人物动画、许可留档 |
| 后端 | 无；全部本地运行 | 符合轻量化约束，不引入 MQTT/数据库/微服务 |

React 19 与 R3F v9 的兼容性将在安装后以实际构建、运行与测试结果确认，不预先宣称通过。

## 5. 当前工程问题清单（绿地风险）

| 风险 | 影响 | 应对 |
|---|---|---|
| 无既有美术资产 | 客厅品质是 G1 核心验收项 | 用 Blender 程序化精模 + CC0 PBR 贴图与 HDRI 制作；以真实浏览器截图迭代美术 |
| 无现成骨骼人物资产 | 人物动作与 AI 状态需匹配 | 制作原创骨骼人物 GLB，烘焙 Idle/Walk/Sit/StandUp 动画；运行时按状态机驱动 |
| 空仓库无 CI/测试基线 | 质量靠人工保证风险高 | 从开始即建立 Vitest 状态机测试与 Playwright 浏览器验收 |
| WebGL 实机性能未知 | 60 FPS 不能凭空宣称 | 以目标硬件 + 实际 Chrome 运行测量 FPS/帧时间/资源体积，诚实报告 |
| 设备状态、UI、3D 易不一致 | 验收重点 | 单一 Zustand store；3D 只读状态；窗帘实际开合进度写回 store；统一事件入口 |
| 手动控制与 AUTO 冲突 | 验收重点 | 按设备记录手动覆盖；AUTO 只更新未覆盖设备；提供“交还自动”；相同事件幂等 |
| 私有空仓库 | 不可 push、不可 commit | 仅本地文件交付，保持未提交状态并在报告说明 |

## 6. 复用建议

无既有代码可复用。复用以下外部成熟能力而非自研：

1. React Three Fiber / Drei 负责渲染器、GLTF、OrbitControls、环境贴图。
2. Zustand 负责状态与订阅，不引入额外状态框架。
3. Three.js 的 `AnimationMixer` 播放人物动画，不引入重型动画引擎。
4. Blender 负责 GLB 与 PBR 材质制作，不手写基础几何体拼客厅。
5. 测试使用 Vitest + Playwright，不引入额外 E2E 平台。

## 7. G1 实施基线

- **基线类型：** 绿地新建（greenfield）。
- **现有文件改动：** 无（目录初始为空）。
- **实施原则：** MVP 优先、视觉品质优先、可运行优先、真实测试优先、禁止过度设计。
- **资产坐标与命名契约：** 见 `docs/ASSET_SPEC.md`，房间、人物与运行时共用。
- **执行顺序：** 并行制作 3D 资产与搭建应用基座 → 集成调试 → 状态机与浏览器测试 → 实机截图 → 文档与最终验收。
- **范围边界：** 不接真实摄像头/家电，不做 YOLO、多房间、多 Agent；所有人物数据醒目标注 Simulation / 模拟。
- **Git 边界：** 不 commit、不 push、不 tag。
