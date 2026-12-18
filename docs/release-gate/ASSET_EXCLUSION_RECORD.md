# 资产排除与替换记录（ASB-RELEASE-GATE-001）

日期：2026-12-18 · 任务：R1 许可证闭环 · 机器可读记录：`LICENSE_MANIFEST.json`（`excludedAssets`、`localOnlyExcluded`）、`RELEASE_FILE_MANIFEST.json`、`raw/asset-provenance-verification.json`。

## 1. EfficientDet-Lite0 权重 — 移除（不发布）

| 项 | 移除前 | 移除后 |
| --- | --- | --- |
| 文件 | `public/models/p1/efficientdet_lite0.tflite`（7,254,339 B；SHA-256 `4b59100025bea1235a84c1038879a6cccc9f6c49f5e41144e91e74d99e780993`；MD5 `jfiUtzK7laWOAnG5PcZYlg==`，与官方 GCS 对象一致） | 移出 `public/models/p1/`；归档到 `.tools/release-excluded/efficientdet_lite0.tflite`（被 `.tools` 忽略，不入指纹/公开包/staging/SBOM） |
| 公开 manifest | `models.detector` 条目 + `fixtures` | `models` 仅 `pose`；`excludedAssets` 记录 detector 及原因/证据；`fixtures` 改为 local-only 说明 |
| 运行时 | PoseLandmarker Lite + EfficientDet-Lite0 ObjectDetector（GPU） | **仅 PoseLandmarker Lite**；`ObjectDetector` 导入/创建/推理/关闭代码移除；`detectorEnabled=false`、`detectorModel=null`、`detectorMs.count=0`；`p1Detector`/detection threshold/debug 开关移除 |
| 人物检测来源 | 检测器 bbox + 姿态融合；rawDetections 可能 ≥1（双人 2） | 主人物候选由真实 33 点姿态推导（tracker 现有 pose candidate 路径）；`rawDetections=[]`；主人物框来自 `track.bbox`；**无第二人检测框/多人检测** |
| UI/诊断 | “PoseLandmarker Lite + EfficientDet-Lite0”；检测推理耗时；`model:detector` 检查；资产 6 项（2 模型+4 WASM） | “PoseLandmarker Lite · GPU · 本地姿态推理（仅姿态，人物框由关键点推导）”；仅姿态推理耗时；检查 14→13 项；资产 5 项（1 模型+4 WASM） |
| 公开 manifest 校验 | 2 模型 + 4 WASM + 6 夹具 = 12 项 | **5 项**（pose + 4 WASM）；`validate:p1-models` 增加 license guard：detector 出现在公开 models 或 Mixkit 进公开 fixtures 即失败；本机存在夹具时仅做哈希复核（6/6） |
| 性能 | 报告含 detectorMs | 新 `PERFORMANCE_MEASUREMENTS.json` 仅姿态；旧 P1.2–1.4 性能 JSON 保留为历史 |
| 许可证据 | 无独立官方模型卡；二手 Apache 声明；GCS 无 license 字段 | 仍无充分逐权重证据 → **排除**；归档对象 MD5 与官方 GCS 一致，证明移除的是原对象 |

**理由：** 官方 `mediapipe-assets` bucket 的 9 个 model card 中没有 EfficientDet；官方 Google 文档未声明权重许可；GCS 元数据无 license；npm 包许可不推导权重。`LICENSE_AUDIT_REPORT.md` §2.2 列出完整证据链。若未来取得 Google 书面许可或换用逐权重许可明确且功能适配的检测器，可重新引入并重走 R1 + 全量回归（含多人/1080p 检测断言）。

**影响披露（不是隐藏）：**
- 失去：第二人检测框、多人检测、依赖检测器的 raw detection 统计；PRD-02 从“检测到 2 人框”改为“仅姿态双人片段只产生单一主人物/1 条 track，无第二 G1 人物”；1080p E2E 改为 `rawDetections=0`、33 点姿态/主 track 断言。
- 保留：单主人物跟踪、33 点姿态、坐下/起身/行走/站立/未知、区域/退出/丢失-重获/6s 宽限、视觉事件→G1→设备/3D 闭环、重播等待模型、故障隔离/重试、AUTO 手动优先；P1.2–1.4 真实 720p/1080p/lost 重获 E2E 在仅姿态下通过（见 `RELIABILITY_REPORT.md` / 最终回归）。
- 文档/帮助/README 已更新为 pose-only 并明确多人限制；历史 P1.2–1.4 文档保留并标注 superseded（见 `KNOWN_ISSUES.md`）。

## 2. Mixkit 真实/派生视频 — 排除出公开包（local-only QA）

| 项 | 处理 |
| --- | --- |
| 六段 MP4（3 原始 + 双人 5559 + 2 派生 lost 片段） | **保留在本机** `tests/fixtures/p1/real/` 供真实模型回归/性能/长跑；`.gitignore` 忽略 `tests/fixtures/p1/real/*.mp4`；`RELEASE_FILE_MANIFEST.json` 列为 excluded（local-only-fixture）；不进入 staging；不上传/Git/公开包 |
| 公开 manifest | 不再包含 `fixtures.files`；`fixtures.publicRelease='excluded'`；`localOnlyExcludedFixtures` 保留 6 项元数据（哈希/来源/许可）供审计与本地校验；`validate:models` 不要求夹具存在，存在时校验哈希 |
| 公开 SBOM/许可证清单 | SBOM 不含 Mixkit；`LICENSE_MANIFEST.localOnlyExcluded` 记录 6 文件 + 原因 + 许可快照；不属于公开包资产 |
| 含 Mixkit 画面的截图 | `docs/p1/screenshots/p1.2-1.4/**`、`docs/product-readiness/screenshots/**`、`docs/release-gate/screenshots/**` 排除出公开包（本地审计证据）；公开包只含原创 G1 截图与无 Mixkit 画面文档 |
| 测试 | 真实视频/真实素材用例在文件缺失时 `test.skip` 并给出 `LOCAL_ONLY_NOTE`；公开 CI 中这些用例显示 skip，不伪造 pass；本地完整回归使用本地夹具运行 |
| 许可快照 | `licenses/Mixkit-Stock-Video-Free-License.html`、`licenses/Mixkit-User-Terms.txt`；来源/派生/哈希见 `tests/fixtures/p1/real/SOURCES.md`（含 LOCAL-ONLY 声明） |
| 重新纳入条件 | 仅当用户/法务确认 Mixkit 条款适用于公开仓库分发，或替换为原创/CC0/书面许可素材；需更新 SOURCES/manifest/截图并重走 R1/R4 |

**说明：** Mixkit 免费许可允许在项目中使用/分发 Items，但限制将其作为独立/库存素材再分发/转售；公开测试仓库中放 6 段 clips 是否属于允许的“项目内分发”存在解释空间。按 R1 “无法确认允许再分发则排除”的保守要求，本轮选择排除；不宣称 Mixkit 侵权或不合规，仅消除法律不确定性。派生片段为真实 27591 帧剪辑拼接（非连续镜头），仅本地 QA。

## 3. 未排除但已核验的资产

- **PoseLandmarker Lite** 保留（Apache-2.0 官方 model card；MD5 与 GCS 一致）。
- **WASM ×4** 保留（与 npm 包逐字节一致；Apache-2.0）。
- **npm 依赖 160** 保留（完整 NOTICE 包；6 个规范模板回退已披露）。
- **G1 3D/HDRI/贴图/字体** 保留（MIT / CC0 / OFL；来源与哈希记录）。
- 其他原 P1.2 截图/文档中提及旧 detector 的文本属于历史证据，不进入公开包；README/release-gate 文档为当前权威。

## 4. 校验/复核命令与证据

```text
node scripts/validate-p1-models.mjs            # 公开 5 项 + license guards + 本机夹具 6/6 哈希
node scripts/generate-license-bundle.mjs       # 160 包完整 NOTICE + 每包文本
node scripts/generate-release-gate-manifests.mjs  # LICENSE_MANIFEST + SBOM + RELEASE_FILE_MANIFEST
node scripts/validate-license-bundle.mjs       # 160 包覆盖/SBOM/排除项断言
node scripts/build-release-package.mjs         # staging 断言无 detector/Mixkit/docs legacy
node scripts/release-hygiene-scan.mjs .tools/release-package --out docs/release-gate/raw/hygiene-scan-staging.json
```

结果：manifest 校验 PASS（5 public checked / 6 local fixtures present / 0 failures）；license bundle validation PASS；staging 断言通过；hygiene 0 findings；无夹具公开测试按预期 skip；本机真实模型 E2E 与 33 分钟长跑**核心生命周期验收通过**（唯一 FPS 单窗异常与外部 GPU 说明见 `LONG_DURATION_TEST_REPORT.md` 与最终报告）。
