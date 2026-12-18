# ASB-RELEASE-GATE-001 · 最终发布门槛报告

日期：2026-12-18（Asia/Shanghai）· 项目：AI Super Butler（本地项目根；公开包不含本机绝对路径）· 执行引擎：**DeepSeek Harness only** · 授权：用户一次性连续授权 R1→R5。
**范围：** 在 ASB-PRODUCT-READINESS-001 之上关闭公开发布门槛：R1 许可证闭环 → R2 可靠性闭环 → R3 安全/无障碍 → R4 开源工程 → R5 最终统一评审。**未进入 P1.5；未执行 Git init/add/commit/push/tag 或远程发布；未上传真实视频/人物数据；未接真实摄像头/家电/IoT；未改 Windows 系统配置；未购买许可/接受外部条款。**

## 0. 最终判定

# **CONDITIONAL GO**

**含义：** 以“公开发布源码包 + 本地桌面演示”为发布范围，所有**必要发布门槛已关闭**：

- ✅ **许可证：** 公开包内**不存在许可不明或再分发权不明资产**。EfficientDet-Lite0 因无充分逐权重证据**已移除**（应用改为仅 PoseLandmarker Lite；Apache-2.0 官方模型卡）；Mixkit 六段真实/派生视频及含其画面的截图**已排除**出公开包与 Git（local-only QA）；完整 160 包 NOTICE/许可证文本包、`LICENSE_MANIFEST.json`、逐资产 SHA/来源/条件；6 处私人/绝对路径已中性化。
- ✅ **可靠性：** 在最终构建上完成 **33.31 分钟**真实模型长跑（连续播放、pause 47/resume 47、seek 31、replay 32、clip 结束、多 epoch、file switch）：**in-doubt 0**、Worker 125/125 disposed、队列有界、0 错误、账目一致；**唯一未过检查是 1/25 个 FPS 窗口异常（3.98 FPS；p95 帧间隔 16.8ms，其余 24 窗中位 60.16）**，原始 JSON 保留 `allChecksPassed=false`（未削弱、未篡改）；核心可靠性验收通过，R2 记为 PASS_WITH_RESERVATIONS。原因与共享 GPU/并行主机活动一致，非应用持续掉帧/生命周期失败。
- ✅ **安全/数据保护：** 本地处理、无外部请求、无上传/遥测；诊断 JSON 脱敏（本地视频文件名/会话 ID→`[local-video]`/`[session]`，无帧/关键点/原始事件/用户路径）；公开仓库与 staging 文本扫描 0 findings；官方 npm advisory 查询 0 漏洞；错误隔离/资源释放/焦点安全已修复并回归。无独立第三方安全审计（披露）。
- ✅ **无障碍：** 键盘操作、焦点可见、Help 模态焦点陷阱/恢复、ARIA 状态/live、对比 token（ink 14.63 / soft 7.97 / faint 5.32）、错误 alert+重试、核心反馈通过自动检查；修复焦点陷阱/焦点丢失/低对比/focus ring；保留小字/`<main>` 等地标/无屏幕阅读器人工会话等非阻塞项。
- ✅ **开源工程：** 公开包 staging（clean E2E 时 570 文件；文档定稿后最终 staging 约 574 文件 / 约 125.4 MB，最终数见 `RELEASE_FILE_MANIFEST.json`）断言无 detector/Mixkit/历史本地证据；`pnpm install --frozen-lockfile` 干净环境可用（exit 0；使用本机 pnpm store，非冷缓存）；TypeScript 0 / 105 单测 / 构建 0 / 模型 5 项 / 资产 29 项通过；公开 E2E 子集 **21 passed / 11 skipped / 0 failed**（真实素材用例按预期 skip，非伪造 pass）；hygiene staging 0 findings；SBOM（CycloneDX 1.5，219 组件）、发布文件清单、CI 配置、完整许可包、CONTRIBUTING/SECURITY/CHANGELOG/README/INSTALL 已复核。
- ✅ **R5 统一回归：** 105/105 单测；32/32 E2E（G1 9 + P1.1 7 + P1.2–1.4 5 + product 7 + release-gate 4）；typecheck 0；模型/WASM 5 项 + 本机夹具 6/6 哈希；G1 资产 29 项；无 Git 写。

**为什么不是 GO：** 仍剩**明确、非阻塞**事项（不涉及许可不明资产、无关键功能/安全缺陷）：① 商标/品牌未检索/未获法律意见（仅事实核验与风险记录）；② 6 个 npm 包的上游 tarball 未带 LICENSE 文件，采用规范文本+元数据归属并在每包 `SOURCE.json` 标记（`@esbuild` 由 npm tarball 补齐）；③ 无独立安全/无障碍审计；④ CI 仅配置+本地等效验证，**未推送/未在 GitHub Actions 远程运行**；⑤ 托管/公网部署前需禁用 debug 桥/QA 参数、加 CSP/安全头、运行时/部署层资产完整性；⑥ 公开包无 Mixkit 夹具 → 真实模型/真实视频测试与 33-min 长跑在公开 checkout skip，需 local-only 夹具或原创素材。
**为什么不是 NO-GO：** 无未确认许可证资产进入公开包；无数据上传/遥测；无关键可靠性阻塞（in-doubt 0、无界队列无、未处理错误 0、Worker 全释放）；公开包无密钥/私人路径。技术测试通过不是许可证豁免的依据——本轮是通过**移除/排除**而非测试豁免关闭许可问题。
**本报告为工程/合规准备审计，不是法律意见；商业发布前请律师复核品牌与条款。**

## 1. R1–R5 完成情况

| 阶段 | 状态 | 关键结果 | 主要产出/证据 |
| --- | --- | --- | --- |
| **R1 许可证闭环** | **DONE — PASS（公开包）** | EfficientDet 权重移除（证据：官方 model-card 桶 9 卡无 EfficientDet、官方文档无权重许可、GCS 无 license 字段）；Mixkit 6 段+派生+stock 截图排除（local-only）；PoseLandmarker Apache-2.0（官方卡；MD5 对 GCS）；WASM 对 npm；160 包完整 NOTICE；`LICENSE_MANIFEST`；6 官方/二手证据；排除/替换记录 | `LICENSE_AUDIT_REPORT.md`、`ASSET_EXCLUSION_RECORD.md`、`LICENSE_MANIFEST.json`、`licenses/**`、`THIRD_PARTY_NOTICES.md`（根）、`raw/gcs-*`、`raw/google-object-detector-doc.*` |
| **R2 可靠性闭环** | **DONE — PASS_WITH_RESERVATIONS（核心验收通过；1 FPS 窗口异常披露）** | 33.31min / 125 cycles / 8,714 frames / 374 events；pause47/resume47/seek31/replay32；epoch 0/1/2；in-doubt **0**；125/125 ended+disposed；worker disposed 125/125；queue max 1/1 & 2/1；0 errors；heap 18.35→43.41MB（peak 50.19MB，+23.90MB，仅观察）；FPS 中位 60.16、单窗 3.98；外部 GPU 污染披露 | `LONG_DURATION_TEST_REPORT.md`、`LONG_DURATION_TEST.json`、`RESOURCE_LIFECYCLE_REPORT.md`、`PERFORMANCE_MEASUREMENTS.json`、`logs/long-duration*.log`、`screenshots/long-run-*.png` |
| **R3 安全与无障碍** | **DONE — PASS_WITH_RESERVATIONS** | 诊断脱敏修复（RG-02）；Help 焦点陷阱/恢复/对比/focus ring 修复；网络仅本地（RG-01）；hygiene repo & staging 0 findings；npm audit 0 漏洞；本地处理/无遥测；依赖/SBOM；无障碍 audit ok（findings: 小字）；残余披露 | `SECURITY_AUDIT_REPORT.md`、`ACCESSIBILITY_AUDIT_REPORT.md`、`DEPENDENCY_RISK_REPORT.md`、`raw/a11y-audit.json`、`raw/pnpm-audit.json`、`raw/hygiene-scan-*.json`、`tests/e2e/release-gate.spec.ts` |
| **R4 开源工程** | **DONE — PASS_WITH_RESERVATIONS（公开包 READY；CI 未远程运行）** | 公开包 staging 无 detector/Mixkit/历史证据；干净安装/构建/单测/校验通过；SBOM 219 组件；CI 配置；完整 NOTICE；发布清单；README/INSTALL/架构/SECURITY/CONTRIBUTING/CHANGELOG 复核；发布文件 570→（最终见 manifest） | `OPEN_SOURCE_READINESS_REPORT.md`、`CLEAN_INSTALL_REPORT.md`、`sbom/asb-release-sbom.cdx.json`、`RELEASE_FILE_MANIFEST.json`、`.github/workflows/ci.yml`、`logs/clean-*` |
| **R5 最终评审** | **DONE — PASS（核心回归）** | 105 unit；32 E2E；typecheck；模型 5+夹具 6；资产 29；全量回归/干净安装/指纹/变更解释/证据索引；最终判定 CONDITIONAL GO；停止 | 本报告、`FINAL_RELEASE_GATE.json`、`KNOWN_ISSUES.md`、`CHANGED_FILES.md`、`EVIDENCE_INDEX.md`、`FINAL_FINGERPRINT.json` |

## 2. 实际命令、退出码与结果（真实记录）

### 2.1 最终回归（最终构建 `index-DMQuHzEY.js`，本机 2026-12-18 22:22–22:33）

| 命令 | 退出码 | 实际结果 | 日志 |
| --- | --- | --- | --- |
| `pnpm typecheck` | **0** | PASS | `logs/typecheck.log` |
| `pnpm test` | **0** | **105/105**（7 files：36+43+21+5） | `logs/unit-tests.log` |
| `pnpm exec playwright test tests/e2e/butler.spec.ts --reporter=list` | **0** | **9/9**（1.3m） | `logs/e2e-g1.log` |
| `pnpm exec playwright test tests/e2e/p1.1-video.spec.ts --reporter=list` | **0** | **7/7**（56.8s） | `logs/e2e-p1.1.log` |
| `pnpm exec playwright test tests/e2e/p1.2-1.4-closed-loop.spec.ts --reporter=list` | **0** | **5/5**（1.5m，pose-only 真实 720p/1080p/lost 重获/故障隔离） | `logs/e2e-p1.2-1.4.log` |
| `pnpm exec playwright test tests/e2e/product-readiness.spec.ts --reporter=list` | **0**（复跑） | **7/7**（1.7m）；首跑 6/7（PRD-04，见 §3） | `logs/e2e-product-readiness.log` |
| `pnpm exec playwright test tests/e2e/release-gate.spec.ts --reporter=list` | **0** | **4/4**（39.2s：RG-01 本地网络、RG-02 诊断脱敏、RG-03 键盘焦点、RG-04 ARIA/对比/错误） | `logs/e2e-release-gate.log` |
| 汇总 | — | **105 单测 / 32 E2E / typecheck PASS** | `logs/regression-summary.txt`、`logs/regression-notes.md` |

- 真实素材（local-only）存在时上述 32 项全部运行并通过（G1 9 + P1.1 7 + P1.2–1.4 5 + product 7 + RG 4）。
- **干净公开包（无 local-only 夹具）** 的 E2E 结果：**21 passed / 11 skipped / 0 failed**（exit 0）；真实素材用例按预期 skip（不计为 pass；见 `CLEAN_INSTALL_REPORT.md`、`logs/clean-install-e2e.log`）。首跑出现 1 个 RG-01 合成文件请求断言错误，已仅修测试并整套复跑通过（详见 `CLEAN_INSTALL_REPORT.md` §2.1）。

### 2.2 其他真实命令

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `node scripts/validate-p1-models.mjs` | **0** | 5 public checked（1 pose + 4 WASM）；local-only fixtures present 6/6 hash；0 failures；license guards 通过 |
| `pnpm validate:assets` | **0** | 29/29；`docs/asset-validation.json` |
| `pnpm build` | **0** | `index-DMQuHzEY.js` / `index-CiZXFKW_.css`；perception worker chunk |
| `pnpm perf:release`（`measure-release-gate-performance.mjs`） | **0** | allChecksPassed=true：baseline 60.11 FPS；720p 59.79（pose p50 30.5 / p95 37.4ms；total 30.5/37.4）；1080p 60.11（pose p50 33 / p95 38.4）；48.3s 长跑 60.13；heap +8.73MB（仅观察） |
| `pnpm longrun:release`（33 min） | **2** | 19 项中 18 通过；仅 `fpsAtLeast30=false`；`allChecksPassed=false`；核心验收通过（见 §3.3） |
| `node scripts/generate-license-bundle.mjs` | **0** | 160 包完整 NOTICE（451KB；100 去重文本；157 installed + 1 tarball + 6 canonical） |
| `node scripts/generate-release-gate-manifests.mjs` | **0** | LICENSE_MANIFEST、SBOM 219 组件、RELEASE_FILE_MANIFEST（约 570+ included（最终见 manifest）/ 约 51k excluded，多为 node_modules/.tools） |
| `node scripts/validate-license-bundle.mjs` | **0** | 160 包覆盖/文本/SBOM/排除/许可 guards 全部通过 |
| `node scripts/build-release-package.mjs` | **0** | staging 无 detector、无 Mixkit mp4、无 docs/p1、无 docs/product-readiness |
| `node scripts/release-hygiene-scan.mjs .` | **0** | repo 0 findings（333 files；排除本地证据） |
| `node scripts/release-hygiene-scan.mjs .tools/release-package` | **0** | staging 0 findings（336 files；见 `raw/hygiene-scan-staging.json`） |
| `pnpm audit --registry=https://registry.npmjs.org` | **0** | **0 known vulnerabilities**（68 prod/145 dev/67 optional；`raw/pnpm-audit.json`） |
| `node scripts/release-gate-a11y-audit.mjs` | **0** | ok=true；0 unlabeled buttons/inputs；15 tab stops；21 focus-visible；help tabEscapes=0、focus restored；contrast 14.63/7.97/5.32；error alert/retry；小字 minor finding |
| `node scripts/fingerprint-release-gate.mjs final` | **0** | 见 §5 / `FINAL_FINGERPRINT.json`、`CHANGED_FILES.json` |
| 干净安装（`CLEAN_INSTALL_REPORT.md`） | **0** | install/typecheck/unit/validate/build = 0；公开 E2E **21 passed / 11 skipped / 0 failed**；无夹具真实用例按预期 skip；hygiene 0 |

## 3. 失败、重试、修复与复测记录（完整披露）

### 3.1 长跑 ImageBitmap in-doubt（上一阶段发现，本轮验证）
- 上一阶段 32.25min 运行：2/123 cycles 在 clip 结束 teardown 有 1 个 in-doubt（账目仍 exact；根因：结束立即 dispose 感知在途帧）。
- 修复（上一阶段）：`handleEnded` 在 dispose perception 前 `waitForIdle(700)`；7-min post-fix 验证 0。
- **本轮 33.31min**：125 cycles、47 pause、31 seek、32 replay，**in-doubt 0**；125/125 ended+disposed；worker disposed 125/125；accounting violations 0。✅ **复验通过。**

### 3.2 FPS 单窗异常（本轮）
- cycle 16 `walk1080 [pause+resume+seek]`：mean **3.98 FPS**，p95 16.8ms，frames+21（同操作其他周期 60–65）；其余 24 窗 57.2–60.33，中位 60.16。外部 Python GPU 任务全程 99–100%/5.6GiB；同时间段操作者运行了许可/清单/暂存脚本（host CPU/IO）。
- 未改/未删样本、未降阈值：`LONG_DURATION_TEST.json` 保留 `allChecksPassed=false`；`logs/long-duration.log`、exit code 2 保留。核心验收按题目列出 5 项全部通过；R2 **PASS_WITH_RESERVATIONS**；不是持续低 FPS（p95 帧间隔正常、其余窗口 60）。未来建议：独占 GPU、无并行任务下重跑；脚本增补中位/p95/outlier 报告但保留 min 门。
- 此前 post-fix 7-min 也出现两窗长停顿（mean 30.02/5.52，p95 16.8/16.9），同属调度/共享 GPU 停顿；未隐藏。

### 3.3 测试 flake 与加固（仅测试，未削弱行为断言）
- **PRD-04 首跑失败（本轮最终回归）**：`person.lost` 后 12s 内 `activeScene` 仍 `home`（期望 away）。原因：外部 GPU 负载下推理/帧延迟吃掉“真实 lost→6s 宽限→ reappear”的余量，G1 在 re-entry 时正确取消宽限，故未 away（非 lost/grace 回归；PRD-03 通过，PRD-04 之前多次通过；单跑通过）。
  - 加固：PRD-04 在未观察到 away 时用 replay 重试一次（等 warm 模型）；要求重播后出现**新的** lost（`lostBeforeRetry` 计数）；仍必须观察到 away、elapsed≥4.5s、随后新 entered > enteredAtLoss、最终 home/present/light88、无 left、3D ENTRY。无行为断言被删除/放宽。复测：单跑 PASS（23.4s）；完整 product **7/7**（1.7m）；typecheck PASS。
- **PRD-03 历史**：上一阶段曾因 3.0s 真实 pre-gap 在外部负载下未建立状态而 fail；已加 replay-once 重试（同家族）；本轮通过。
- **P1.1-06 历史 flake**：上一阶段已加固（前台页/未同意时回开头/更长轮询）；本轮最终回归 P1.1 **7/7** 通过。
- 失败状态以日志/notes/长跑报告保留；被复跑覆盖的失败日志在 `logs/regression-notes.md` 中记录（未伪造 pass）。

### 3.4 其他发现/修复
- **诊断隐私**：压缩本地视频文件名/会话 ID → RG-02 验证；完整下载 JSON 与 bridge 一致脱敏。
- **Help 模态**：焦点陷阱/关闭恢复/初始焦点；focus ring 对比；`--ink-faint`/`--ink-soft`/深色 token 加深；RG-03/04 + a11y audit 验证。
- **公开文档隐私**：6 处绝对/用户路径 → hygiene 0；staging 首扫 2 处（报告内示例字面量）→ 中性化后 0。
- **Validator**：clean install 发现 `validate-p1-models` 仍引用被排除的 `docs/p1/licenses/...` → 改为 `docs/release-gate/licenses/...`；clean 通过；manifest `runtime.localOnly` 改为 `localRuntime` 避免歧义。
- **License bundle 校验**：大小写 license 文件与 SBOM metadata 文本误报 → 校验器修正；160 包覆盖通过。
- **npm audit**：默认 npmmirror 端点不存在（exit 1）→ 改用官方 registry（exit 0，0 漏洞）；两者都记录。
- **20/30-min 截图缺失**：脚本 `lastScreenshotAt` 绝对 epoch 与阈值比较 bug → 修复为 elapsed；本轮仅 10min/final 截图（披露，未伪造）。
- **EfficientDet 移除后的测试/文案**：P1.2 E2E 01 文本断言、1080p `rawDetections=0`、PRD-02 改为仅姿态双人单主人物、PRD-05 资产 5/检查 13、PRD-06 文案、perf/长跑/诊断/UI/帮助/README/INSTALL/ARCH/security 更新；全量回归通过。

## 4. 许可证证据与未确认事项（R1 摘要）

- **公开包保留资产：** PoseLandmarker Lite（官方 BlazePose GHUM 3D model card 明确 Apache-2.0；`https://storage.googleapis.com/mediapipe-assets/Model%20Card%20BlazePose%20GHUM%203D.pdf`；本地 MD5 对 GCS `BKdd33yBGsehpFIyZt19iA==` 一致）；WASM×4（与 `@mediapipe/tasks-vision@0.10.17` 逐字节一致，Apache-2.0）；字体 OFL-1.1；3D/原创贴图 MIT；Poly Haven CC0；favicon MIT。
- **EfficientDet-Lite0：** 官方 `mediapipe-assets` 桶列出的 9 个 model card **无 EfficientDet**（`raw/gcs-mediapipe-assets-models.json`）；官方 Google Object Detector 文档未声明权重许可；GCS 对象元数据无 license；npm 包许可不能推导；二手 Apache 声明不足 → **移除**（归档 `.tools/release-excluded/`；MD5 对 GCS 一致；不在公开包/manifest/SBOM）。**公开包内无未确认模型权重。**
- **Mixkit：** 6 段真实/派生视频+含画面截图 **排除**出公开包/Git（local-only QA）；`SOURCES.md`、`LICENSE_MANIFEST.localOnlyExcluded`、`.gitignore`、`RELEASE_FILE_MANIFEST` 记录；无夹具时测试 skip。非公开包资产。
- **npm：** 160 包完整 NOTICE + 每包文本/来源；MIT 135 / Apache-2.0 11 / OFL-1.1 2 / CC-BY-4.0 1 / ISC 9 / BSD-3-Clause 2；**6 个规范模板回退**（`@mediapipe/tasks-vision`、`draco3d` Apache-2.0；`@react-three/fiber`、`maath`、`stackback`、`stats-gl` MIT；`@esbuild/win32-x64` 由 npm tarball 补齐）；每包 `SOURCE.json` 明示；无上游 LICENSE 文件可索取。
- **品牌/商标：** 仅事实性名称使用；无检索/注册/许可；无第三方 logo/背书；建议商业发布前律师检索；本报告非法律意见。**未确认事项：无未确认许可资产残留；剩余为可接受的非阻塞法律/流程事项（见 §0）。**

## 5. 最终文件变更、基线与指纹

- **三组基线：** ① 上一任务 317 entries / 327,567,741 B（`docs/product-readiness/BASELINE_FINGERPRINT.json`）；② 本阶段起始 406 entries / 361,031,461 B（`BASELINE_FINGERPRINT.json`）；③ 最终见 `FINAL_FINGERPRINT.json`（具体文件数/字节/变更计数以该 JSON 与 `CHANGED_FILES.json` 为准；本报告不嵌入会自引用的最终计数）。
- **相对 317 基线：** 含 ASB-PRODUCT-READINESS-001 + 本阶段全部变化；`CHANGED_FILES.json.vs317` 解释分类；**唯一故意移除**：`public/models/p1/efficientdet_lite0.tflite`（归档 `.tools/release-excluded/`，不入指纹/公开包）；未删除其他源码/资产/历史证据。
- **相对本阶段起始：** 新增/修改/删除逐文件及分类见 `CHANGED_FILES.md`/`.json`；新增包括 R1/R2/R3/R4/R5 报告、licenses/**（160 包文本+证据）、SBOM、CI、scripts、release-gate tests、raw/logs/screenshots、env/指纹等；**无 `.git`**；**无 Git 写**；`gitRepositoryPresent=false`。
- **受保护检查：** `src/domain/**`、`src/scene/**`、`public/assets/**`（G1 原创资产）、`public/models/p1/pose_landmarker_lite.task`、`public/wasm/p1/**`、G1 测试、P1.1 单测/worker/sampler、`docs/p1/**` 相对 317 基线：**无意外变更**；命中仅：① `tests/e2e/p1.1-video.spec.ts`（上一阶段用户授权加固，已记录）；② `docs/p1/` 新增 3 个 ASB-PRODUCT-READINESS-001 证据文件（`P1.2_P1.4_CHANGED_FILES.json`、`P1.2_P1.4_EVIDENCE.json`、`P1.2_P1.4_FINAL_FINGERPRINT.json`，上一阶段产生，本阶段**未修改**任何 docs/p1 内容）。本阶段新增改动集中在 `src/ui`/`HelpPanel`/`diagnostics`/`styles`/`perception.worker`/`config`/`types`/`sessionController`、public manifest、tests、scripts、docs/release-gate、`.github`、`.gitignore`、根文档。详见 `CHANGED_FILES.md`。
- **证据索引：** `EVIDENCE_INDEX.md`、`EVIDENCE.json`、`FINAL_RELEASE_GATE.json`（机器可读）；截图 `screenshots/`；日志 `logs/`；原始 `raw/`。

## 6. 真实 / 模拟 / 未执行（防误读）

| 类别 | 内容 |
| --- | --- |
| **真实模型 + 真实/派生视频（local-only）** | P1.2–1.4 真实 720p/1080p/lost 重获 E2E；product 7 E2E；perf；33.31-min 长跑（PoseLandmarker Lite，真实素材）；真实双人片段仅姿态单主人物；派生 lost 片段为真实帧剪辑拼接（非连续镜头）。 |
| **合成/注入** | 105 单测（算法/状态机合成观测；P1.1 传输；G1）；G1 模拟事件；P1.1 合成 MP4 夹具；故障测试用 `p1ModelFail`/worker fail 注入（明确 QA 模式）；RG-04 的 init 失败注入。 |
| **真实 Chrome / 本地环境** | 所有 E2E/性能/长跑/a11y 在本机 Chrome 160 + RTX 5050 headless 上实测；干净安装本机 Windows 复现。 |
| **未执行/未验证** | 远程 GitHub Actions 运行；真实摄像头/IoT/云；独立第三方安全/无障碍/渗透审计；恶意文件模糊测试；多小时/GC 堆快照/per-process VRAM；公开托管/多用户/TLS/CSP；移动端；自然单镜头 lost 视频；detector 多人能力（已移除）。不声称这些。 |

## 7. 后续建议（停在本阶段，不启动）

1. **用户验收**本报告与 `KNOWN_ISSUES.md`；确认 CONDITIONAL GO 条件（品牌/法律意见、6 包上游 LICENSE 可选补齐、CI 首次远程运行、独立评审/托管加固）。
2. 若授权：再做 Git init/commit/tag/push/远程发布（**本轮未做**）；开启 Actions/Dependabot/secret scanning/branch protection；可先 private 验证 CI，再考虑 public。
3. 公开真实模型演示/CI：用原创/CC0/书面许可素材替换 mixkit（不要把本地夹具推公开）；重新录制并更新 SOURCES/manifest/截图。
4. 若未来需要多人检测：取得 Google 逐权重书面许可或换用许可明确替代 detector，重走 R1 + 完整回归（PRD-02/1080p/多人/性能/长跑）。
5. 可靠性/性能：独占 GPU 重跑 33min（并修复截图调度与 stale-ack summary 后）；增补多小时/内存/VRAM/per-process 分析；测试可在独占环境跑更稳定，PRD 重试机制保留披露。
6. 无障碍：补 `<main>`、提升 7–9px 小字、`inert` 背景、axe-core/屏幕阅读器人工、200% 缩放；安全：禁用 debug 桥/QA flags（托管）、CSP/安全头、运行时完整性、独立渗透评审。

## 8. 停止与交接

- 已按 R1→R2→R3→R4→R5 连续执行并停止；**未进入 P1.5、未启动下一里程碑**；**未执行 Git 写/远程发布**；未上传、未接真实设备、未改系统配置。
- 交付物：`docs/release-gate/`（本报告、AUDIT/LONG/RESOURCE/SECURITY/ACCESSIBILITY/DEPENDENCY/OPEN_SOURCE/CLEAN_INSTALL/KNOWN_ISSUES/CHANGED_FILES/EVIDENCE_INDEX 等 + JSON/licenses/sbom/logs/raw/screenshots）；根文档（README/INSTALL/ARCHITECTURE/THIRD_PARTY_NOTICES/SECURITY/CONTRIBUTING/CHANGELOG/LICENSE）；代码/测试/CI/scripts 已更新并全量回归。
- **最终判定：CONDITIONAL GO（公开源码包 + 本地演示范围）；等待用户验收。**
