# R2 · 长时运行报告 — 33.31 分钟真实模型（仅姿态）连续运行（含 pause/resume、seek、replay、多 epoch）

日期：2026-12-18（Asia/Shanghai）· 任务：ASB-RELEASE-GATE-001 · 目标：**≥32 分钟**（实际 33.31 分钟）· 模型：**PoseLandmarker Lite only**（EfficientDet-Lite0 已移除）· 原始数据：`LONG_DURATION_TEST.json`（`raw` 无覆盖）、`logs/long-duration.log`、`logs/long-duration-exit.txt`、`logs/long-duration-dry-run.log`、`screenshots/long-run-10min.png`、`screenshots/long-run-final.png` · 生命周期专题：`RESOURCE_LIFECYCLE_REPORT.md`。

## 0. 结论

**R2 核心验收：通过（核心可靠性项全绿）。脚本 `allChecksPassed=false`，仅因 `fpsAtLeast30` 在 25 个 3 秒窗口中有一个异常窗（3.98 FPS；p95 帧间隔仍 16.8 ms，其余 24 个窗口中位 60.16）。**

- **33.31 分钟**单页面连续运行；**125 cycles / 16 loops**；**8,714 真实处理帧**；**374 真实视觉事件**；**pause 47 / resume 47 / seek 31 / replay 32**；多 epoch（观测到 epoch 0/1/2）。
- **ImageBitmap in-doubt = 0**；**账目一致**：transport 8,718/8,718 sampled/acked，8,718 created = 8,718 worker-closed；perception 8,718 sampled = 8,714 acked + **4 stale-epoch acks**（seek 导致，位图已由 worker 关闭，账目含于 8,718 worker-closed）；0 accounting violation；0 queue violation；queues max transport 1/1、perception 2/1。
- **所有 125 cycles ended + pipelines disposed；所有周期末 workerState=disposed、perceptionStatus=stopped**；无未关闭 Worker；无未处理 console/page/perception/video error（全 0）；dropped=0。
- **JS heap** 18.35 MB → 43.41 MB（+23.90 MB；峰值 50.19 MB / 47.87 MiB）；仅观察，**不宣称泄漏/不泄漏**。
- **FPS**：中位 **60.16**，最大 60.33；24/25 窗口 ≈60；唯一异常窗 **3.98**（cycle 16, walk1080, p95 16.8 ms，frames +21 vs 正常 60–65）——见 §4 归因与处置；脚本 `fpsAtLeast30=false`、`allChecksPassed=false`，原始数据未改动。R2 判定 **PASS_WITH_RESERVATIONS**（核心验收通过；性能单点异常披露）。
- **外部 GPU 干扰**：整轮共享 RTX 5050 持续被外部 Python 任务占用（约 99–100% / 5.6 GiB），**GPU/系统 CPU 数字不可归因于本应用**；本应用 24 个窗口仍达 ~60 FPS。详见 §5。

## 1. 测试设计（`scripts/measure-product-long-run.mjs`）

- **一个 Chromium 页面/上下文，不刷新、不重载**；1920×1080、DPR1、headless Chrome（系统 Chrome，`--enable-gpu --ignore-angle=d3d11`）、AUTO on、5 FPS 采样。
- 真实本地 **PoseLandmarker Lite**（WASM/GPU，classic Worker），真实/派生素材（local-only；Mixkit 6 段），真实 G1 + 3D。
- **循环计划**（每 loop 8 步）：`12866` file+play **[pause 700ms→400ms→resume]** → `12866` replay → `27591` file+play **[seek→300ms→epoch+1]** → `27591` replay **[pause+resume]** → `5559` 双人片段 → `lost-reacquire` → `lost-away` → `1080p` **[pause+resume+seek]**；随后下一 loop。
- 每个 cycle 等待自然 `ended` + 两个 pipeline `disposed` + 模型 ready/playing；显式操作均在 clip 早期完成，仍到达自然结束。
- 采样指标：CDP JS heap/节点/文档；系统 CPU（`os.cpus` 差分）；`nvidia-smi` 整卡 GPU；每 ~300ms 队列/in-flight/位图/错误；FPS 用 `__ASB__.measureFps(3000)`（每 5 个 cycle 一次 3s rAF 窗口）；事件按唯一 ID 统计；每周期记录 epoch/worker/perception 状态/ops。
- 截图：脚本原设计在 10/20/30 分钟与结束截图；**实际本轮只生成 `long-run-10min.png` 与 `long-run-final.png`**——20/30 分钟条件存在 `lastScreenshotAt` 用绝对 epoch 与阈值比较的 bug；已修复脚本（改用 elapsed），但**本轮未重跑**；如实披露。
- 运行环境：Windows 11、RTX 5050（nvidia-smi 8151 MiB）、20 逻辑 CPU、31.79 GB RAM、Node 26.13、Chrome 160 headless、预览服务 4173。
- 夹具全程 local-only；公开包不含；真实模型测试需本机夹具。
- 命令：`$env:P1_LONG_RUN_MINUTES='33'; node scripts/measure-product-long-run.mjs *> docs/release-gate/logs/long-duration.log`（pnpm `longrun:release`）；exit 2（仅 `fpsAtLeast30=false`）。

## 2. 实测结果

| 指标 | 33.31 分钟运行 | 上一阶段 32.25 分钟（对照） |
| --- | --- | --- |
| 目标/实际 | 33 / **33.31 min** | 32 / 32.25 min |
| loops / cycles | 16 / **125** | 16 / 123 |
| 处理帧 / 事件 | **8,714** / **374** | 8,473 / 355 |
| 事件分解 | sitting 63, stand_up 32, walking 110, entered 92, left 31, lost 46 | 64/32/107/76/34/42 |
| 操作 | **pause 47, resume 47, seek 31, replay 32** | 无显式 pause/seek（仅 replay） |
| epochs observed / tracker resets | 3 / 63 | 3? / 31 |
| transport | sampled 8,718 / acked 8,718 / dropped 0 / created 8,718 / worker-closed 8,718 / main-closed 0 / in-doubt 0 | 8,480/8,480/0；8,480；in-doubt 0 |
| perception | sampled 8,718 / **acked 8,714** / dropped 0 / created 8,718 / worker-closed 8,718 / main-closed 0 / **in-doubt 0** | 8,480 sampled / 8,473 acked / 5 main-closed / 2 in-doubt (pre-fix) |
| 账目违规 / 队列违规 | **0 / 0** | 0 / 0 |
| 队列峰值 | transport q1/inFlight1；perception q2/inFlight1 | 同 |
| FPS（25 windows） | **min 3.98 / median 60.16 / max 60.33**；24/25 ≈60 | 32.42 / 60.16 / 60.34；123 windows（旧脚本每 cycle 测） |
| JS heap | 18.35 → 43.41 MB；peak **50.19 MB**；**+23.90 MB** | 14.72 → 32.50 MB；peak 45.93 MB；+16.96 MB |
| CPU 系统级（avg/peak） | 16.3% / 26.7% | 16.0% / 22.6% |
| GPU 整卡（peak） | 100% / 5,748 MiB（外部负载污染） | 100% / 7,735 MiB（污染） |
| 错误 | console 0 / page 0 / perception 0 / video 0 | 0 |
| 生命周期 | 125/125 ended+disposed；周期末 worker disposed / perception stopped；final ended/stopped/disposed/away | 123/123；pre-fix 2 in-doubt |

- 事件计数与周期计划一致；`eventsFromEngineCounterDelta` = unique IDs = 374。
- **in-doubt 由 2 → 0**（上一阶段修复：结束前先等待感知在途帧 drain；本轮 125 cycles 无 in-doubt，含 seek/replay/pause 的 47/31/32 次操作）。
- **4 个未 ack 帧解释**：仅出现在 `walk1080 [pause+resume+seek]` 的 4 个 cycle（88/96/112/120）：sampled 65/61/65/65，acked 64/60/64/64；每个 cycle 恰有 1 个 **stale epoch ack**：seek 使 epoch+1，前一个 in-flight 帧返回时 `ack.epoch !== currentEpoch` → `FramePipeline.handleAck` 计入 `droppedStale`、**不**计入 acked，但 `ack.bitmapClosed` 已计入 `bitmapsClosedWorker`。故 `sampled 8,718 = acked 8,714 + 4 stale`；`created 8,718 = worker-closed 8,718 + in-doubt 0`，账目一致；不是泄漏/未解释 in-doubt。`framesDropped`（引擎）为 0；`droppedStale` 未单独进入 JSON summary（属可观测性缺口，已记录）。
- `bitmapsClosedMain=0`：全部由 Worker 正常关闭；没有 main 侧清理计数（正常路径）。

## 3. 自动检查（19 项）

| 检查 | 结果 |
| --- | --- |
| durationAtLeast30Min / durationReachedTarget | ✅ / ✅（33.31 ≥ 33） |
| cyclesAtLeast50 / framesAtLeast3000 | ✅ 125 / ✅ 8,714 |
| pauseResumeExercised / seekExercised / replayExercised / multiEpochObserved | ✅ 47/47 / ✅ 31 / ✅ 32 / ✅ 3 epochs |
| everyCycleEndedDisposed | ✅ 125/125 |
| workersDisposedAtCycleEnd | ✅ 125/125 worker=disposed, perception=stopped |
| bitmapAccountingOk | ✅ 0 violations |
| bitmapInDoubtZero | ✅ max 0 |
| queuesBounded | ✅ 0 violations; maxima 1/1 and 2/1 |
| noConsoleErrors / noPageErrors / noPerceptionError / noVideoError | ✅ 0 / 0 / 0 / 0 |
| **fpsAtLeast30** | ❌ 单窗 3.98；其余 24 窗 ≈60（中位 60.16）；见 §4 |
| singlePageNoReload | ✅ |
| **allChecksPassed** | **false**（仅 FPS 单窗；原始 JSON 未修改） |

## 4. FPS 单点异常（cycle 16）— 记录、归因、未削弱断言

- 数据：cycle 16 `walk1080 [pause+resume+seek]`，3s 窗口 mean **3.98 FPS**，**p95 frame interval 16.8 ms**、p50 正常；该 cycle `frames+21`（同操作其他周期通常 60–65），events+3，wall 15s；前后 cycle 均正常。其他 24 个窗口 57.2–60.33（中位 60.16）。
- 性质：单次窗口被一个多秒级停顿拉低平均值；**p95 帧间隔 16.8 ms 表示 95% 帧仍按 60 Hz 节奏**，不是持续低帧率/渲染退化。可能原因：**外部 GPU 任务持续占满（100% / 5.6 GiB）** + 操作者在 soak 期间并行运行审计/许可/暂存脚本（host CPU/磁盘；`logs/*` 时间戳显示同时间段有 license/manifest/staging 生成）；本机为共享桌面环境。
- 不是应用功能/生命周期错误：同周期无 error、无 dropped、无 in-doubt、队列有界；同操作在其余周期（88/96/112/120 等）帧 61–65、FPS 60.1–60.3。
- **处置**：保留原始 JSON（`allChecksPassed=false`）与日志；**未修改/删除该样本，未降低阈值或跳过**；脚本 FPS 门仍为 min≥30（未来如要区分“单窗调度停顿”与“持续低 FPS”，建议增补中位/p95 门并明确报告，而不是放宽）。R2 核心验收按题目列出的 5 项（in-doubt/Worker/队列/错误/账目）全部通过；性能指标按实记录并披露。**R2 判定 PASS_WITH_RESERVATIONS**；不将本次运行称为“全部检查通过”。
- 备注：本轮期间还运行了最终回归/性能之外的审计脚本（无第二个 Chrome 并发，但 CPU/IO 有竞争）；前述 post-fix 7 分钟运行也出现过单窗 mean 30.02/5.52（p95 16.8/16.9ms），支持“调度/共享 GPU 停顿”解释，而非应用持续掉帧。未来如需纯净 FPS 基准，应在独占 GPU、无并行主机任务时单独运行长跑。

## 5. 环境与外部 GPU 干扰（必须与数字一起阅读）

- 外部 Python 任务（`p3\experiments\run_p3.py --out-root p3\outputs\native-10runs --runs 10 --steps 50 ...`，PID 12436，20:45 启动）在整个 soak 期间持续占用 GPU（nvidia-smi 约 99–100% / 5.6–5.7 GiB）；另有用户 Chrome/其他进程。**未杀外部进程**；非本应用可控。
- 本应用 Playwright Chrome 的 dedicated GPU 内存在前序观测约 1.0–1.5 GB；本轮未采集 per-PID 时间序列 → `gpuPeakMemoryUsedMiB=5,748`、`gpuPeakUtilPct=100` 是整卡值，**不能当作应用 VRAM 峰值**；CPU 亦为系统级。
- 外部负载并未造成全局低 FPS：24/25 窗口 ~60；但 cycle 16 的停顿与共享 GPU/主机活动一致。无外部负载的干净基准待后续验证。
- 与上一阶段 32-min 运行对比：同样外部 GPU 干扰（当时约 6.5 GB/44% SM + 后续峰值）；本次新增长时运行仍完成 33.31min，核心生命周期更干净（in-doubt 0）。
- 原始环境记录：`raw/long-run-environment-notes.md`（上一阶段）及本报告 §4–5；本轮未另写 per-process 采样文件（缺口）。

## 6. 局限

1. 单页面连续 session 通过 **replay/file-switch + pause/resume/seek** 覆盖多种操作，**不是单段未剪辑 30 分钟视频**；夹具为 local-only（含派生片段）。
2. 仅 PoseLandmarker（无 detector）；真实双人片段只产生单主人物。
3. 33.31 分钟只证明该时长；未做多小时、长时间热稳定、强制 GC/堆快照、RSS/原生内存、per-process VRAM 分析；**JS heap 增长（+23.9 MB）不构成泄漏结论**。
4. FPS 为 3s rAF 窗口（每 5 cycle 一次），非连续帧计时；headless Chrome；外部 GPU/并行审计活动导致单窗 3.98；`fpsAtLeast30` 不过。
5. 20/30-min 截图未生成（脚本 bug 已修，未重跑）；已有 10-min 与 final 截图 + a11y 截图。
6. 缺 `droppedStale` summary 字段（4 次 stale ack 由账目/代码推定）；`framesDropped` 0 不代表无 stale ack。
7. 外部 GPU 负载严重时 FPS 可能下降；正式演示/基准需关闭其他 GPU 任务并独占运行。

## 7. 复现

```powershell
# 本地需存在 tests/fixtures/p1/real/*.mp4（local-only，不随公开包）
pnpm build
pnpm preview                       # 4173；或由 Playwright/脚本复用
$env:P1_LONG_RUN_MINUTES='33'
node scripts/measure-product-long-run.mjs *> docs/release-gate/logs/long-duration.log
```
输出 `docs/release-gate/LONG_DURATION_TEST.json`；exit 2 表示有检查失败（本次仅 FPS 单窗）。运行前关闭外部 GPU 任务、避免并行审计/安装/测试以取得干净 FPS；在无干扰环境重跑后可获得更干净的性能结论（不影响本次核心生命周期验收）。
