# R3 · 安全审计报告（ASB-RELEASE-GATE-001）

日期：2026-12-18 · 范围：本地单页应用（React/Vite + MediaPipe Tasks Vision 本地模型）、诊断导出、资产加载、依赖与错误处理。**自动检查 + 本地测试 + 代码审计；不是独立第三方安全审计或渗透测试。**

## 0. 结论

**PASS_WITH_RESERVATIONS（本地/公开源码演示场景）。** 本机 32+ 分钟真实模型长跑与网络测试中**无外部网络请求、无上传、无遥测**；诊断 JSON 已脱敏（不包含本地视频文件名/会话 ID/完整关键点/原始事件/视频帧/用户路径）；仓库公开文档与暂存公开包经模式扫描未发现密钥/私人路径；npm advisory 查询无已知漏洞；生命周期与错误隔离通过。**不适用于把 preview 暴露到不可信网络或作为多用户托管服务运营**；仍存在：本地调试桥/QA 参数、无运行时加密哈希/SRI、无 CSP/安全响应头、无独立安全/渗透评审、未做模型/供应链签名与持续扫描。

## 1. 威胁模型与范围

- 目标运行方式：**单用户本机桌面 Chrome/Edge**，`127.0.0.1:4173` 本地预览；无后端/账号/数据库/多租户/支付；无真实摄像头/设备/云端；无上传。视频通过本地 File 选择，浏览器内解码与推理，不持久化。
- 信任边界：本地仓库与本地静态资源可信；用户提供的 MP4 视为不可信输入（解码由浏览器负责；不执行视频内容）；npm 依赖/模型/WASM 视为供应链输入。远程攻击面对“本机 localhost 页面”很低；若部署为网站需另行加固。
- 任务约束：未执行 Git 写/远程发布、未上传真实视频/人物数据、未接真实摄像头/IoT、未改 Windows 系统配置。

## 2. 检查结果与证据

### 2.1 本地处理 / 无外部请求（PASS）

- 代码审计：`src/**` 中唯一 `fetch` 在 `src/product/diagnostics.ts`（本地 `/models`、`/wasm` 可达性探测）；全仓无 `XMLHttpRequest`、`WebSocket`、`EventSource`（业务类型 `EventSource` 是字符串联合类型，非浏览器 API）、`sendBeacon`、`localStorage/sessionStorage/indexedDB/document.cookie`、`eval/new Function/dangerouslySetInnerHTML`。运行时源码/index.html 中无 `http(s)://` 外链。
- 浏览器实测（`tests/e2e/release-gate.spec.ts` RG-01，已通过）：加载页面、G1 操作、合成视频播放、真实姿态模型加载 + 真实视频播放全过程，所有 `request` 均为 `http://127.0.0.1:4173` 或 `blob:`；无外部请求、无 WebSocket；`performance.getEntriesByType('resource')` 全部本地；请求方法仅 GET/HEAD/OPTIONS；真实模型/WASM 请求命中本地 `/models/p1/pose_landmarker_lite.task`、`/wasm/p1/**`。
- 视频帧生命周期：`ImageBitmap` 经 Worker 传输/确认后关闭；未上传、未写入存储；长跑见 `RESOURCE_LIFECYCLE_REPORT.md`。
- 公开包 staging 扫描（`raw/hygiene-scan-staging.json`）：见 §2.5。

### 2.2 诊断 JSON 隐私（发现并修复）

- **发现（F-SEC-01）**：产品化阶段诊断报告包含 `vision.fileName`（本地视频文件名）与 `vision.sessionId`；虽仅 basename、无完整路径，但可能暴露用户私人视频名称，且非排障必需。
- **修复**：`src/product/diagnostics.ts` 的 `summarizeVision` 现在输出 `fileName: '[local-video]'`、`sessionId: '[session]'`（仅有无文件/会话时保留 null）；其他字段仍为聚合状态（phase、计数、推理 p50/p95、G1 决策标题、资产可达性、环境 UA/GPU）。`getDiagnostics()`/UI 下载/剪贴板均使用同一报告。
- **验证（RG-02 通过）**：真实视频 + 真实模型下，`window.__ASB__.getDiagnostics()` 与 UI 下载 JSON 均满足：`fileName='[local-video]'`、`sessionId='[session]'`；不包含 `person-sit-stand`、`tests/fixtures`、`C:\Users`、`E:\AI-Apps`、`evangel`、`file://`、`rawPoseLandmarks`、`rawDetections`、`landmarks`、`events`、`base64`、`data:image`、`blob:`；报告仍通过 rollup PASS，14→13 项真实检查、5 项公开资产（pose+4 wasm）。
- **残余**：诊断仍包含浏览器 UA、origin、GPU/CPU/内存/视口、聚合计数、G1 场景/人物存在/决策标题、错误消息摘要；不包含视频帧、完整/部分关键点坐标、原始检测框、事件列表或原始文件名。若将诊断公开张贴，仍建议人工浏览（UA/硬件信息可识别环境）。错误文本若来自模型加载失败可能包含本地 `http://127.0.0.1:4173/...` URL（无远程主机/用户路径）；未发现密钥/Token/个人数据。

### 2.3 模型/WASM 资产校验（合理，但运行时为可达性检查）

- **构建/发布时完整性**：`scripts/validate-p1-models.mjs`（`pnpm validate:models`）校验公开 manifest 5 项（pose 权重 + 4 WASM）的存在、字节数、SHA-256，并强制 license guard（detector 必须在 excludedAssets、公开模型仅 pose、Mixkit 不得进公开 manifest）。`validate:models` 输出 `logs/model-validation.log`、`raw/manifest-validation*.json`。
- **来源核验**：pose 本地 MD5 == 官方 GCS `md5Hash`；WASM 与 `@mediapipe/tasks-vision@0.10.17` 包内文件逐字节一致（`raw/asset-provenance-verification.json`）。模型/WASM 由本地预览从同源 `/models`、`/wasm` 提供，无 CDN/远程拉取。
- **运行时**：诊断 `probeLocalAssets` 仅做本地 `HEAD`（失败时 `GET`）可达性探测，等价于 manifest 期望资产存在；**没有在浏览器内重新计算 SHA-256 或使用 SRI**。威胁模型下资源由本地静态目录/构建产物提供；若部署为远程网站，建议在构建/部署/反代层做完整性校验（hash manifest + SRI/CSP + 只读发布物）。**残余（非阻塞本地演示，公开托管前建议补强）**。
- 依赖漏洞见 `DEPENDENCY_RISK_REPORT.md`（官方 npm registry audit：0 漏洞；镜像 audit 端点不可用已记录）。完整 SBOM：`sbom/asb-release-sbom.cdx.json`。

### 2.4 错误处理与敏感信息泄漏

- 错误分类：模型 init/frame/crash、Worker init/crash、视频解码/格式、降级采样未同意；UI 以中文状态/`role="alert"`/重试按钮呈现；已由 P1.1-07、P1.2–1.4-05、PRD-01/05、RG-04 覆盖。错误不会吞掉 G1/视频/3D；仅对应子域失败。
- 错误文案映射为通用中文；`mapMediaError` 不返回文件名/完整路径；模型失败显示 `本地 AI 感知不可用` + 摘要/重试；不向 DOM 输出堆栈/令牌。诊断错误字段同样无文件名（RG-02 验证）。
- 残余：诊断/错误摘要可能包含原生错误消息（如本地 URL、库版本/能力缺失）；无生产级日志脱敏/告警；不适用于多用户环境。未将错误消息发送到任何远程端点。

### 2.5 密钥、私人路径、本地数据（发现并修复）

- `scripts/release-hygiene-scan.mjs` 扫描文本文件（≤3MB）模式：Windows/Unix 用户路径、项目绝对路径、私钥、GitHub/AWS/OpenAI/Slack token、Bearer、硬编码 secret、`file:///` 本地 URL。
- **发现（F-SEC-02）**：仓库公开文档曾有 6 处私人/绝对路径（`README.md`、`docs/INSTALL_AND_QUICKSTART.md`、`docs/ASSETS_ROOM.md`、`docs/DELIVERY_REPORT.md`、`docs/ENGINEERING_AUDIT.md` 中的 Windows 项目绝对路径与用户目录路径）→ 已改为通用仓库根/中性表述。
- 复扫（repo，排除本地证据目录）：**0 findings**（`raw/hygiene-scan-repo.json`，333 files）。
- 公开包 staging 扫描：`raw/hygiene-scan-staging.json`（结果见最终报告；必须 0 findings）。公开包不包含 `docs/p1/**`、`docs/product-readiness/**`、`docs/release-gate/{logs,raw,screenshots}/**`、`test-results`、`.tools`、`node_modules`、`dist`、Mixkit 视频、detector 权重。
- 仓库无 `.env*` 实际文件；`.gitignore` 忽略 `.env*`、`*.pem`、`*.key`、real mp4、detector 文件、本地缓存；无 API Key/Token/私钥/账号。npm 包作者邮箱仅出现在许可证文本中（第三方归属，公开信息）。
- 无法证明二进制/历史记录中绝无敏感信息（无 Git 历史；`.tools`/文档未发布）；扫描为模式匹配，不是独立审计。

### 2.6 资源清理与异常恢复

- Worker/位图/队列/定时器/媒体资源：P1.1-04、P1.1-07、P1.2–1.4-05、PRD-01、R2 长跑 + `RESOURCE_LIFECYCLE_REPORT.md` 验证。公开运行时移除 detector 后仅一个姿态 Worker；每 clip 结束/重播/切换释放并重建；`ended` 状态等待感知在途帧 drain 后 dispose；in-doubt 已验证为 0（见长跑报告）。Video ObjectURL 释放；`useEffect` 清理/中止；无泄漏证据。JS heap 仅观察，不作泄漏结论。
- 异常恢复：模型 init/frame/crash 后 transport/G1 继续，retry 可恢复；Worker 崩溃隔离；ErrorBoundary 包裹 VisionDock；`video-fallback-required` 流程；RG-04 验证错误 alert/重试恢复。ErrorBoundary 与诊断失败路径未故障注入（残留）。

### 2.7 调试面 / 生产暴露（已披露）

- 生产构建仍暴露 `window.__ASB__`（snapshot/getVisionState/getPersonRuntime/getDiagnostics/measureFps）与 QA URL 参数（`p1ModelFail`、`p1ModelRecover`、`p1DisableRvfc`、`p1Perception=0`、`p1LongRun` 等）；这是本地测试/诊断能力的一部分，测试依赖。**本地演示可接受；若公开托管，建议用构建开关在生产禁用 debug bridge/QA flags，或放在仅本地启用的诊断模式。** 不构成远程代码执行；但会增加信息暴露/测试旁路面。已记录于 `KNOWN_ISSUES.md`。
- 无 CSP/安全响应头配置（Vite preview 默认）；本地单页无第三方脚本，风险有限；托管部署建议添加 CSP、`X-Content-Type-Options`、`Referrer-Policy`、`Permissions-Policy`（禁用摄像头/麦克风/地理位置）等。

### 2.8 数据处理与合规

- 无真实摄像头、无麦克风、无 IoT、无上传、无后端、无用户账号、无持久化/PII 收集；视频文件仅本地内存/对象 URL；页面关闭即消失。
- Mixkit 片段 local-only、不随公开包；真实人物出现在测试素材中，仅本地 QA，不对外发布/不再分发。
- 诊断导出不含视频帧/关键点/文件名；可用于支持而无需上传。

## 3. 发现与处置汇总

| ID | 发现 | 严重性 | 处置 | 验证 |
| --- | --- | --- | --- | --- |
| F-SEC-01 | 诊断 JSON 含本地视频文件名/会话 ID | 中（隐私） | 已脱敏为 `[local-video]` / `[session]` | RG-02；PRD-05 |
| F-SEC-02 | 公开文档 6 处私人/绝对路径 | 低-中（隐私） | 已替换中性路径 | repo hygiene 0 findings |
| F-SEC-03 | 模型/WASM 运行时无哈希校验/SRI | 低（本地同源） | 保留为残余；构建时 SHA+manifest+CI+来源 MD5 校验；托管前建议补强 | validate:models / provenance JSON |
| F-SEC-04 | 生产构建含 debug bridge/QA URL 参数 | 低（本地演示） | 披露；建议托管/正式发布时按环境禁用 | 代码审查 |
| F-SEC-05 | 无 CSP/安全响应头 | 低（本地单页） | 披露；托管前反代配置 | 代码/配置审查 |
| F-SEC-06 | 无独立安全/渗透评审、无持续 SCA/签名 | 流程 | 披露；建议公开仓库后补充 | — |
| — | 依赖已知漏洞 | — | 官方 registry audit 0 漏洞 | pnpm-audit.json |
| — | 外部请求/上传/遥测 | — | 无；RG-01 验证本地定向请求 | RG-01 |

## 4. 未解决 / 不声称事项

- 不是独立第三方安全审计、渗透测试或认证；未进行恶意 MP4 模糊测试、浏览器/MediaPipe/WASM 0-day 研究、供应链签名验证、多用户/网络攻击测试。
- 未验证远程托管/反代/TLS/鉴权/配额/速率限制/多租户隔离（当前架构无后端）。
- 未对 npm 包源代码逐行审计；依赖风险基于 advisory、版本锁定、许可清单与 SBOM。
- 诊断脱敏是字段白名单 + 测试验证，不构成对任意未来新增字段的自动防泄漏保证；新增字段必须更新 RG-02。
- 公开包 staging 扫描结果为发布前必须项（见最终报告）；本地 repo 的 `docs/release-gate/raw` 等证据不进入公开包。

**安全结论：** 在“单用户本地演示/公开源码包”范围内无未解决高危发现；本地处理、诊断脱敏、密钥/路径卫生、租户隔离（无后端）与依赖风险均满足发布门槛要求。残余项均为托管/正式运营前建议补强，不阻塞本次以源代码 + 本地演示为范围的 `CONDITIONAL GO`（见最终判定）。
