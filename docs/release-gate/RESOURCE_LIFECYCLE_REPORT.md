# R2 · Worker / 队列 / ImageBitmap 生命周期报告（ASB-RELEASE-GATE-001）

日期：2026-12-18 · 关联：`LONG_DURATION_TEST_REPORT.md`、`LONG_DURATION_TEST.json`（33.31 分钟，125 cycles）、`logs/long-duration.log`、`RELIABILITY_REPORT.md`、`ENGINEERING_QUALITY_REPORT.md`（历史阶段）。

## 0. 结论

**核心生命周期验收通过：** 33.31 分钟真实模型长跑（含连续播放、pause/resume 47/47、seek 31、replay 32、clip 结束、多 epoch、file switch）中：

- **ImageBitmap in-doubt = 0**（上一阶段 2/123 → 本轮 0/125；结束前排空在途帧的修复得到验证）；
- **125/125 cycles ended + pipelines disposed**；周期末 **workerState=disposed、perceptionStatus=stopped**，无未关闭 Worker；
- **无界队列：无**（最大 transport queue 1 / in-flight 1；perception queue 2 / in-flight 1；0 violations）；
- **无未处理错误**（console 0、page 0、perception 0、video 0；dropped 0）；
- **账目一致**：transport 8,718 sampled = 8,718 acked，8,718 bitmaps = 8,718 worker-closed；perception 8,718 sampled = 8,714 acked + **4 stale-epoch acks**（seek 引起；位图仍由 worker 关闭），8,718 bitmaps = 8,718 worker-closed，in-doubt 0，accounting violations 0；
- final state：`ended / stopped / disposed / away`；Auto on；无错误字段。

**保留项：** 唯一 FPS 异常窗 3.98（不是生命周期失败，见长跑报告 §4；`fpsAtLeast30=false`）；`droppedStale` 未汇总进 JSON（4 次由逐周期账目+代码推定）；强制/异常卸载仍可能产生 in-doubt；无 per-process VRAM/原生 RSS；JS heap 仅观察。

## 1. 生命周期设计（当前实现）

```
选择本地 MP4 → 校验(类型/时长/大小) → ObjectURL → <video> → 采样器(rVFC; 可选受控 rAF fallback)
   ├─ P1.1 transport FramePipeline → module/classic transport worker (ack-only)
   └─ 可选 perception FramePipeline → classic MediaPipe worker (PoseLandmarker only)
         init → ready {poseModel, delegate, detectorEnabled=false, ...}
         frame → ack {pose landmarks, inference, bitmapClosed:true, ...}
   main thread: FramePipeline 统计/背压/epoch/超时；PerceptionEngine；G1
```

- **每个 clip / 重播 / 切换**：新建 session + pipeline；模型 worker 在需要感知时创建（replay 会等 `endingPromise` 与模型 ready）；结束/停止/切换/卸载时释放。
- **dispose 路径**：
  1. `handleEnded()`：等待 transport `waitForIdle(700)`；token 校验；dispose transport → 记录 stats；
  2. 等待 perception `waitForIdle(700)`（**本轮新增修复**；上一阶段直接 dispose 导致在途帧 in-doubt）；token 校验；dispose perception → 记录 stats；
  3. `releaseMediaSource()`（暂停/清 src/revoke ObjectURL）；`workerState='disposed'`；perceptionStatus=`stopped`（或 error/disabled）；`endingPromise` 清空。
- **运行中清理**：`disposeRuntime()`（切换文件/停止/卸载）取消采样、丢弃 pending、关闭/终止 worker、释放 ObjectURL；`dispose()` 强制终止时若仍有在途帧，按语义计入 in-doubt（强制卸载的预期边界，不是正常 end/replay 路径）。
- **背压**：transport/perception 各保持 1 in-flight + 1 latest pending；新帧替换 pending 时关闭旧 bitmap（`bitmapsClosedMain`）；队列上限固定；ack 超时/Worker 崩溃走错误/重建；
- **epoch**：seek/重播/新 session 变更 epoch；旧 epoch 的 in-flight/pending/ack 被丢弃或计 stale；不进入事件/G1；
- **重播**：`replay()` 等待上一次 ending 完成，必要时等新模型 ready 后再自动播放（防止漏开头动作）；
- **媒体**：`video` 结束由 `ended` 事件进入 cleanup；`stop`/切换/卸载清理 `<video>`、ObjectURL、事件监听；G1 时间线是内存数据（不随视频卸载清空），事件列表/推理序列有上限。

## 2. 33.31 分钟长跑实测（125 cycles）

### 2.1 账目

| 计数器 | Transport | Perception |
| --- | --- | --- |
| sampled | 8,718 | 8,718 |
| acked | 8,718 | 8,714 |
| stale acks（seek） | 0 | **4** |
| dropped（busy/stale/error） | 0 | 0（`framesDropped`=0；`droppedStale` 4 见下） |
| bitmaps created | 8,718 | 8,718 |
| closed by worker | 8,718 | 8,718 |
| closed by main (pending replace) | 0 | 0 |
| **in-doubt** | **0** | **0** |
| accounting violations | 0 | 0 |
| queue max / in-flight max | 1 / 1 | 2 / 1 |
| queue-bound violations | 0 | 0 |

- **4 个 perception 未 ack 帧**：cycle 88/96/112/120（均为 `walk1080 [pause+resume+seek]`），每周期 sampled−acked=1、bitmapsClosedWorker=created、inDoubt=0。`FramePipeline.handleAck`：`ack.epoch !== currentEpoch` → `stats.droppedStale += 1`，不 `acked`；`if (ack.bitmapClosed) stats.bitmapsClosedWorker += 1`。seek 使 epoch+1，前一帧的 ack 晚到；位图已在 worker 关闭，没有泄漏；账目 `created = closedWorker + inDoubt` 成立。**不是未解释 in-doubt**；是 seek 的预期 stale ack；仅缺 summary 的 `droppedStale` 字段（可观测性小缺口）。
- **in-doubt 修复验证**：上一阶段 32-min 运行 2/123 cycles 各有 1 in-doubt；修复 `handleEnded` perception `waitForIdle(700)` 后，本轮 125 cycles、47 pause/resume、31 seek、32 replay **全部 0**。post-fix 7-min 验证亦为 0（`docs/product-readiness/LONG_DURATION_POSTFIX.json`）。
- 所有周期 ended/disposed：`cycles.every(transport.state==='disposed' && perception.pipeline.state==='disposed')` = true；`workersDisposedAtCycleEnd` = true（125/125）。

### 2.2 操作覆盖与 epoch

- 连续播放：每个 cycle；**pause/resume**：47/47（sit fresh、enter replay、1080p）；**seek**：31（enter fresh、1080p）；**replay**：32（sit、enter）；**clip 结束**：125；**多 epoch**：观测到 epoch 0/1/2；**tracker resets** 63。
- seek 后 stale ack 4 次（占 perception sampled 0.046%）；无错误、无重复事件；事件唯一 ID 374、引擎计数一致。
- 事件类型：sitting 63、stand_up 32、walking 110、entered 92、left 31、lost 46；G1 最终 away（最后为 27591 left→away）。
- 队列背压：transport/in-flight 最大 1/1；perception 最大 2/1；无界增长未出现；`queueBoundViolations=0`。
- 错误：console 0、page 0、perceptionErrorSeen 0、videoErrorSeen 0；`perceptionError/videoError/workerError` 最终均 null。

### 2.3 资源与内存趋势（观察，不作泄漏结论）

- **JS heap**（CDP page heap）：initial 18.35 MB → final 43.41 MB；峰值 50.19 MB（47.87 MiB）；delta +23.90 MB；周期内波动 17–50 MB。包含 G1 时间线（内存、不持久化）、3D/缓存、事件、MediaPipe/WASM 对象；**无强制 GC/堆快照/多小时间趋势** → 不能宣称存在或不存在泄漏。
- **GPU**：整卡 nvidia-smi 峰值 100% / 5,748 MiB；**共享 GPU 被外部 Python 任务持续占用**（~99–100% / 5.6 GiB）；本应用 Chrome 专有 GPU 内存在前序样本约 1.0–1.5 GB；本轮无 per-process 时间序列 → **5,748 MiB 不是本应用 VRAM**。见长跑报告 §5。
- **CPU**：系统级 avg 16.3% / peak 26.7%（含外部/其他进程）；非本进程独占。
- **FPS**：25 个 3s windows：24 个 ≈60（57.2–60.33；中位 60.16），1 个 3.98（cycle 16；p95 16.8ms；与共享 GPU/并行审计活动相符）；`fpsAtLeast30=false`，原始值保留。不是生命周期/队列/内存崩溃；见长跑报告 §4。
- **截图证据**：`screenshots/long-run-10min.png`、`long-run-final.png`（20/30-min 截图脚本条件 bug 已修但本轮未重跑）；a11y 截图单独。

## 3. 错误与恢复（R2/R3 交叉）

- P1.2–1.4-05（注入 init/frame/crash 故障）：仅 perception 错误/重试，transport 继续；合成夹具可公开运行（最终回归记录）。
- P1.1-07（transport worker 崩溃/init 失败）：错误隔离/资源释放；最终回归通过。
- PRD-01（fallback 受控采样：rewind-while-unconsented、pause/seek/epoch、stop）：通过；合成夹具。
- RG-04 错误 alert + 重试恢复：通过（错误态 `role=alert`、`perception-retry` → ready）；见 `ACCESSIBILITY_AUDIT_REPORT.md`。
- **未做**：ErrorBoundary/诊断失败路径故障注入；强制 kill worker/浏览器崩溃注入（仅应用注入 `p1ModelFail`/worker init/fail/crash QA）。强制卸载/不可控终止下的 in-doubt 边界未在长跑覆盖（正常 end/replay/switch 已覆盖）。

## 4. 残余与建议

1. `droppedStale` 加入 summary/cycle 记录（当前 4 次 stale ack 通过逐周期差异 + 代码确认；建议显式计数）。
2. FPS 门建议区分单窗调度停顿 vs 持续低帧：报告 median/p95/outlier 列表；不要仅凭 min 或仅凭中位下结论。当前保留原 min 门并披露失败。
3. 长跑期间避免并行审计/安装/其他 GPU 任务；外部 GPU 干扰下 GPU/CPU 不可归因；要做干净基准需独占环境 & per-PID GPU/VRAM 采样。
4. 增加强制卸载/异常终止用例与 in-doubt 边界断言；当前 0 in-doubt 仅覆盖正常生命周期操作。
5. 长时间（多小时间）与堆快照/GC 分析、RSS/原生内存/VRAM 时间序列待后续。
6. 截图条件 bug 已修；后续运行将生成 10/20/30-min 截图；本轮仅 10-min + final（披露）。
7. 4 个 stale ack 无错误、无泄漏；若未来要求 sampled==acked 严格相等，可在 seek 时显式取消 in-flight 或单列 stale 指标（当前语义已正确计入 droppedStale/bitmapsClosedWorker）。
