# R4 · 干净安装与启动复现报告（ASB-RELEASE-GATE-001）

日期：2026-12-18（Asia/Shanghai）· 目标：从**公开发布 staging**（不含 `node_modules`、`dist`、`.tools`、真实 Mixkit 素材、历史本地证据）重新安装、构建、运行公开测试。

## 0. 结论

**PASS_WITH_RESERVATIONS。** 在全新 staging 目录（`.tools/release-package`；无 `node_modules`/`dist`）执行 `pnpm install --frozen-lockfile`、typecheck、105 单测、模型校验、资产校验、构建全部 exit 0；公开 E2E 子集 **21 passed / 11 skipped / 0 failed**（真实素材用例按预期 skip，非失败；无伪造 pass）。**保留项：** pnpm 安装使用本机已有 store 缓存（`Done in 1s`），**未验证完全空缓存/离线网络的冷安装**；安装包来自本机 staging（567→570 文件；最终 docs 更新后的 staging 见 `RELEASE_FILE_MANIFEST.json`）；CI 未远程运行。

## 1. 干净环境与步骤

- staging：`scripts/build-release-package.mjs` 从 `RELEASE_FILE_MANIFEST.json` 复制；**570 个文件 / 约 125.4 MB**（不含 `node_modules`、`dist`、`.tools`、Mixkit mp4、EfficientDet、历史本地证据）；staging 断言 `forbiddenAbsent=true`、`realMp4Absent=true`。
- 独立目录：staging 自身作为干净工程目录（与主仓库隔离；不复用主仓库 `node_modules`/`dist`）；环境 Node **v26.13.0**、pnpm **12.9.1**、Windows 11、Chrome 160（Playwright channel chrome，headless）、RTX 5050。
- 步骤（真实执行，日志见 `logs/clean-*.log`）：

| 步骤 | 命令（在 staging 内） | 退出码 | 结果 |
| --- | --- | --- | --- |
| 安装 | `pnpm install --frozen-lockfile` | **0** | `Done in 1s using pnpm v12.9.1`（使用本机 pnpm store；未冷缓存） |
| 类型检查 | `pnpm typecheck` | **0** | PASS |
| 单元测试 | `pnpm test` | **0** | **105/105**（7 files） |
| 模型/WASM manifest | `pnpm validate:models` | **0** | checked 5、localOnlyFixturesPresent 0、publicModelCount 1、failures [] |
| G1 资产 | `pnpm validate:assets` | **0** | 29/29 PASS |
| 构建 | `pnpm build` | **0** | `index-DMQuHzEY.js` / `index-CiZXFKW_.css` / perception worker chunk（3.0s） |
| 公开 E2E 子集 | `pnpm exec playwright test butler p1.1 p1.2-1.4 product-readiness release-gate --reporter=list` | **0** | **21 passed / 11 skipped / 0 failed**（3.2m） |

## 2. 公开 E2E 结果（无本地 Mixkit 夹具）

`logs/clean-install-e2e.log`（exit 0）：

- **passed 21**：G1 9/9；P1.1 7/7；P1.2–1.4-05（合成夹具故障隔离）1；PRD-01（fallback，合成）1 + PRD-05（帮助/诊断）1；RG-01（本地网络）1 + RG-03（Help 键盘/焦点）1。
- **skipped 11**（显式 `LOCAL_ONLY_NOTE`；不伪造 pass）：P1.2–1.4-01/02/03/04（4，真实 720p/1080p）；PRD-02（仅姿态双人片段）、PRD-03（lost/reacquire）、PRD-04（grace→away）、PRD-06（真实模型文案）、PRD-07（重放，真实模型）(5)；RG-02（诊断脱敏，真实视频）(1)；RG-04（错误恢复段需要真实素材；前半 ARIA/对比/键盘已执行，后段 skip）(1)。
- **0 failed**。
- 随后卫生扫描：`release-hygiene-scan .tools/release-package` → **0 findings**（343 text files；`raw/hygiene-scan-staging.json`）。

### 2.1 首次 clean E2E 失败与修复（如实记录）
- 首跑：**20 passed / 11 skipped / 1 failed**，RG-01 在无真实夹具分支断言错误地期待合成视频产生 `/fixtures/p1/video-a.mp4` 网络请求；`setInputFiles` 使用本地 File，不会发请求。
- 修复（仅测试）：无真实夹具时改为信任已有的“全部请求本地 origin/无外链”断言 + 本地请求数 >5；不减少网络隔离要求。**未改应用代码**。
- 复跑：**21 passed / 11 skipped / 0 failed**（`logs/clean-install-e2e.log`，exit 0）。首跑失败日志已由复跑覆盖；此记录与 `logs/regression-notes.md` 保留说明。

## 3. 说明与限制

- **真实模型/真实视频（33-min 长跑、真实 E2E、perf、截图）** 在带 local-only Mixkit 夹具的主工作区完成（见 `LONG_DURATION_TEST_REPORT.md`、`PERFORMANCE_MEASUREMENTS.json`、`logs/e2e-*`）；公开 staging 无这些夹具，故相关测试 skip。公开包可运行 G1/P1.1/合成/帮助/本地网络/键盘等；不代表真实模型能力已公开验证（由本地报告覆盖）。
- **冷安装**：使用本机 pnpm store（已有包缓存），未清空 store/离线断网验证；`--frozen-lockfile` 确保 lockfile 一致。完全干净机器需网络访问 npm（或本地 store）——建议在 CI/新机器复核。
- **安装平台**：Windows 11 + Node 26.13；CI 计划 Ubuntu + Node 24，未远程运行；跨平台差异（Chrome GPU/字体/大小写）未验证。
- **staging 时点**：clean E2E 在最终报告写入前、由当时 staging 构建执行；之后新增的是 reports/docs（本报告、最终报告、证据索引等），app 源码/测试/构建产物未变；最终 staging 由 `RELEASE_FILE_MANIFEST.json` 重新生成（见最终指纹）。
- 无远程发布/Git 写；staging 仅在 `.tools/release-package`（被 `.tools` 忽略，不入指纹/公开包内容）。

## 4. 复现命令（本地）

```powershell
pnpm sbom:release                 # 重新生成许可/清单/SBOM/发布文件清单
pnpm release:staging              # .tools/release-package
cd .tools/release-package
pnpm install --frozen-lockfile
pnpm typecheck; pnpm test; pnpm validate:models; pnpm validate:assets; pnpm build
pnpm exec playwright test tests/e2e/butler.spec.ts tests/e2e/p1.1-video.spec.ts tests/e2e/p1.2-1.4-closed-loop.spec.ts tests/e2e/product-readiness.spec.ts tests/e2e/release-gate.spec.ts --reporter=list
```
（Playwright 在该目录内会按 `playwright.config.ts` 启动本地 preview；先停止主仓库 4173 的 preview，避免复用错误 dist。）

## 5. 证据文件

`logs/clean-install.log`、`logs/clean-typecheck.log`、`logs/clean-unit-tests.log`、`logs/clean-model-validation.log`、`logs/clean-asset-validation.log`、`logs/clean-build.log`、`logs/clean-install-e2e.log`、`logs/clean-install-e2e-exit.txt`、`logs/staging-build.log`、`raw/hygiene-scan-staging.json`、`clean-install-summary.json`。
