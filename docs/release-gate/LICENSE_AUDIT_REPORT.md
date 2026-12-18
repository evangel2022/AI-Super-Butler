# R1 · 许可证闭环审计报告（ASB-RELEASE-GATE-001）

日期：2026-12-18（Asia/Shanghai） · 项目：AI Super Butler · 引擎：DeepSeek Harness · 相关：`LICENSE_MANIFEST.json`、`LICENSES/THIRD_PARTY_NOTICES_FULL.md`（实际目录 `licenses/`）、根 `THIRD_PARTY_NOTICES.md`、`LICENSE_MANIFEST.json`、`sbom/asb-release-sbom.cdx.json`、`RELEASE_FILE_MANIFEST.json`。

## 0. 结论

**许可证闭环：PASS（针对公开发布包）。** 公开包内**不存在许可不明或再分发权不明的资产**：

- **EfficientDet-Lite0 权重已移除**并隔离到 `.tools/release-excluded/`；公开模型清单、公开包、SBOM 均不含该权重；应用改为**仅 PoseLandmarker Lite**（Apache-2.0，有官方逐模型卡）。
- **Mixkit 六段真实/派生视频及含其画面的截图全部排除**出公开发布包与 Git；仅在本机 QA 目录保留，公开清单/公开 manifest/SBOM 不包含；无夹具时真实视频测试显式 skip。
- 全部 **160 个 npm 包**有许可证文本（完整传递依赖 NOTICE/文本包）；公开资产（pose 权重、WASM、字体、3D、HDRI、贴图）逐项有来源/许可/证据/SHA-256。
- **残余（非阻塞，已披露）**：6 个 npm 包的上游 tarball 未带 LICENSE 文件，使用**规范许可证文本 + 包元数据/README 归属**并在每个 `SOURCE.json` 标记；这是可验证的许可声明但非上游逐字文件；正式发行可向上游索取。品牌/商标仅做事实核验/风险记录，未做检索或注册，不构成商标授权。本审计为工程审计，不替代法律意见。

> 历史 `docs/product-readiness/LICENSE_AUDIT_REPORT.md`（产品化阶段）曾把 EfficientDet 与 Mixkit 留作 reservation；**本报告是本轮发布门槛的权威结论**，历史报告保留作证据。

## 1. 方法与证据清单

- 逐项来源/版本/许可证/证据 URL/证据文件/SHA-256/再分发条件：`LICENSE_MANIFEST.json`（`publicAssets`、`npm.packages`、`excludedAssets`、`localOnlyExcluded`、`fonts`、`trademarkAndBrand`）。
- 官方证据抓取（本地保存）：
  - GCS 官方模型卡桶清单：`raw/gcs-mediapipe-assets-models.json` — 9 个官方 model card，**无 EfficientDet 卡**；
  - GCS 对象元数据：`raw/gcs-pose-metadata.json`、`raw/gcs-efficientdet-metadata.json`（含 md5Hash/size/generation，**无 license 字段**）；
  - 官方 Google MediaPipe Object Detector 文档镜像：`raw/google-object-detector-doc.html` / `.txt` — 描述 EfficientDet-Lite0，但**未声明权重许可证**（页脚只声明页面内容 CC-BY-4.0、代码示例 Apache-2.0）；
  - BlazePose 官方模型卡 PDF：`licenses/Model-Card-BlazePose-GHUM-3D.pdf` + 文本提取 `licenses/BlazePose-model-card-extract.txt`；
  - npm 官方 registry 元数据/缺失许可 tarball：`raw/pnpm-licenses-all.json`、`raw/pnpm-licenses-prod.json`、`raw/npm-license-summary.json`；`licenses/npm/*/SOURCE.json`；
  - Mixkit 许可快照：`licenses/Mixkit-Stock-Video-Free-License.html`、`licenses/Mixkit-User-Terms.txt`；
  - 字体 OFL：`licenses/OFL-Manrope.txt`、`licenses/OFL-InstrumentSerif.txt`；Apache：`licenses/Apache-2.0.txt`；
  - 资产来源：`docs/ASSET_SOURCES.md`、`raw/ASSETS_ROOM.md`、`raw/ASSETS_PERSON.md`、`raw/polyhaven_manifest.json`、`tools/blender/**`。
- 哈希核验：`raw/asset-provenance-verification.json`、`raw/license-bundle-validation.json`、`docs/release-gate/logs/model-validation.log`。

## 2. 模型权重

### 2.1 PoseLandmarker Lite（保留，公开）

| 项 | 值 |
| --- | --- |
| 文件 | `public/models/p1/pose_landmarker_lite.task` |
| 大小 / SHA-256 | 5,777,746 B / `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a` |
| 版本/来源 | 官方 MediaPipe `pose_landmarker/pose_landmarker_lite/float16/latest`（GCS generation 1682624738331272；sourceUrl 见 manifest） |
| 许可 | **Apache-2.0** — 官方模型卡 `Model Card BlazePose GHUM 3D.pdf` 明确 “LICENSED UNDER Apache License, Version 2.0”；模型卡包含 intended use、single-person、not life-critical 等限制 |
| 证据 | 官方模型卡 PDF（`https://storage.googleapis.com/mediapipe-assets/Model%20Card%20BlazePose%20GHUM%203D.pdf`）、Apache-2.0 文本、GCS 元数据 |
| 完整性 | 本地 MD5 base64 `BKdd33yBGsehpFIyZt19iA==`；官方 GCS `md5Hash` 相同；大小 5,777,746 一致 → **byte-identical** |
| 再分发条件 | 保留 Apache-2.0 文本、版权/NOTICE、官方模型卡；注明未修改；不得作医疗/安全/生命关键用途或相关宣称；单人物 |

### 2.2 EfficientDet-Lite0（移除，不发布）

**结论：不能形成充分的逐权重官方许可证据 → 按 R1 要求移除，不纳入公开包。**

证据链：
1. 官方 `mediapipe-assets` GCS bucket 列出 9 个 model card（Hair Segmentation、BlazePose GHUM 3D、Blendshape V2、Hand Tracking、MagicTouch、Face Mesh V2、Face Stylizer、Selfie Segmentation、Multiclass Segmentation）；**没有 EfficientDet-Lite0 / Object Detector 的官方模型卡**（`raw/gcs-mediapipe-assets-models.json`）。
2. 官方 `mediapipe-models` GCS 对象元数据仅含 bucket/name/size/md5/crc/contentType/时间等，**没有 license 字段**（`raw/gcs-efficientdet-metadata.json`）。
3. 官方 Google MediaPipe Object Detector 文档（`developers.google.cn` 官方镜像，2026-12-14 更新）列出 EfficientDet-Lite0 int8/float16/float32 等模型，但正文只声明页面内容 CC-BY-4.0 / 代码示例 Apache-2.0，**没有声明模型权重许可**。
4. npm `@mediapipe/tasks-vision` 为 Apache-2.0 — **软件包许可不能推导权重许可**，未作为权重许可证据。
5. 二手来源（Hugging Face `litert-community/MediaPipe-ObjectDetector-EfficientDet-Lite0` 声称 byte-identical 且 Apache-2.0；Flutter object_detection 文档称 “Both are Apache 2.0”；NuGet 描述 “Model weights © Google LLC, Apache-2.0”）可作为旁证，但**不是 Google 的逐权重许可声明**，不足以满足本轮严格闭环。
6. 本地权重 MD5 `jfiUtzK7laWOAnG5PcZYlg==` 与官方 GCS `md5Hash` 一致（`efficientdet_lite0` 7,254,339 B；SHA-256 `4b59100025bea1235a84c1038879a6cccc9f6c49f5e41144e91e74d99e780993`）；确认移除的是官方对象本身。

处置：
- 从 `public/models/p1/` 移除；归档至 `.tools/release-excluded/efficientdet_lite0.tflite`（不在指纹/公开包/发布清单内）；
- `public/models/p1/manifest.json`：`models` 仅 `pose`；`excludedAssets` 记录 detector 原因/hash；`fixtures` 改为 local-only 说明；
- `PerceptionWorker` 删除 `ObjectDetector` 导入/初始化/推理；`PerceptionModelInfo.detectorEnabled=false, detectorModel=null`；`PerceptionDebugConfig.detector`/`p1Detector` 参数与阈值删除；UI 改为“仅姿态：PoseLandmarker Lite”；诊断移除 `model:detector` 检查（14→13 项）；
- 功能影响（已披露）：不再有第二人检测框/多人检测；主人物框由真实 33 点姿态推导；人物存在/活动/进入/离开/丢失重获等行为不依赖 detector，真实 720p/1080p 与丢失重获 E2E 在仅姿态下通过；
- 测试/回归更新见 §6；构建时 `validate:models` 带 license guard（detector 出现在公开 manifest 即失败）。
- 残余：二手 Apache 声明仍存在；若未来希望恢复 detector，需取得 Google 书面确认或改用逐权重许可清晰的替代模型，并重新走 R1 与完整回归。

## 3. 软件包与 WASM

- **@mediapipe/tasks-vision@0.10.17**：Apache-2.0（npm 元数据 `license: Apache-2.0`, author mediapipe@google.com）。上游 tarball/README 无 LICENSE 文件；使用 Apache-2.0 规范全文（`L-084`）并在 `licenses/npm/mediapipe__tasks-vision@0.10.17/SOURCE.json` 记录来源/归属/缺少上游文件的事实。**WASM 4 文件**（`vision_wasm_internal.*`、`vision_wasm_nosimd_internal.*`）与 npm 包内 `wasm/` 逐字节一致（SHA-256 见 `LICENSE_MANIFEST.json.publicAssets`），Apache-2.0，随附 Apache 文本与 NOTICE 保留。
- **全部 npm 依赖**：160 包（production 65 / dev 与传递非生产 95）；按许可证：MIT 135、Apache-2.0 11、OFL-1.1 2、CC-BY-4.0 1、ISC 9、BSD-3-Clause 2。
  - 完整 NOTICE：`licenses/THIRD_PARTY_NOTICES_FULL.md`（451,773 B；160 包逐项索引 + 100 个去重全文；每包 `licenses/npm/<pkg>@<version>/SOURCE.json` + 许可证文本）。
  - **6 个规范模板回退**：`@mediapipe/tasks-vision`、`draco3d`（Apache-2.0）；`@react-three/fiber`、`maath`、`stackback`、`stats-gl`（MIT）；每项在 `SOURCE.json`/完整 bundle 中明确标记 “canonical-template (upstream LICENSE absent)” 与归属依据。另有 `@esbuild/win32-x64` 从官方 npm tarball 补齐许可证文本（共 7 个缺失文件包：6 模板 + 1 tarball）。此为 disclosed residual；MIT/Apache 规范文本完整，不改变许可性质。
  - 全部 160 包均有 `licenseTextId` 且存在于完整 bundle（`validate-license-bundle.mjs` 强制校验）。
- **DevDependencies**：仅构建/测试用，不随 `dist` 分发；完整 NOTICE 包含以保证源码构建可复现。SBOM 以 `scope=optional` 标注非生产组件、`production` 属性区分。

## 4. Mixkit 真实/派生视频夹具（排除，公开包不分发）

- 文件：`tests/fixtures/p1/real/` 6 段 MP4（`person-sit-stand-720p`、`person-enter-leave-720p`、`person-walk-1080p`、`person-two-720p`、`person-lost-reacquire-720p`、`person-lost-away-720p`）；字节数/SHA-256/来源/派生方法见 `tests/fixtures/p1/real/SOURCES.md`、`LICENSE_MANIFEST.json.localOnlyExcluded`、`raw/asset-provenance-verification.json`。
- 许可证据：`licenses/Mixkit-Stock-Video-Free-License.html`、`licenses/Mixkit-User-Terms.txt`（抓取于 2026-12-18）；Mixkit Free License 允许项目内使用/分发，但禁止将 Items 作为独立/库存素材再分发或转售；公开仓库内放 6 段测试视频是否构成“项目内分发”存在法律解释空间，且旧快照条款/适用法域未取得律师意见。
- **保守决策：排除公开发布包与 Git**。`.gitignore` 忽略 `tests/fixtures/p1/real/*.mp4`；`RELEASE_FILE_MANIFEST.json` 将 6 个 mp4 列入 excluded（`local-only-fixture`）；公开 manifest 不再列 fixtures；SBOM 不含 Mixkit；含 Mixkit 画面的截图目录（`docs/p1/screenshots/p1.2-1.4/**`、`docs/product-readiness/screenshots/**`、`docs/release-gate/screenshots/**`）排除出公开包；本机 QA 仍保留以供真实模型回归/长跑。
- 测试处理：真实视频/真实素材 E2E 在每个用例内 `test.skip(!fs.existsSync(clip), LOCAL_ONLY_NOTE)`；无夹具的公开 checkout 中这些用例显示 skip 并说明原因（不是伪造 pass）。合成 P1.1 夹具（项目原创）仍在公开包，P1.1 与 G1 测试可公开运行。`validate-p1-models` 仍可选校验本机夹具哈希（存在时校验，缺失不失败）；`validate-license-bundle` 强制公开 manifest 不含 fixtures。
- 如未来希望公开演示素材：使用原创/CC0 或已获明确书面许可的素材替换，重新录制并更新 SOURCES/manifest；不要把 Mixkit 原始或派生片段推送到公开仓库。

## 5. G1 场景/模型/图片/字体/图标/其他资源

- **客厅 GLB、人物 GLB、原创贴图/图标**：项目原创（Blender 4.5 程序化生成；未使用外部 3D 模型/动作捕捉/付费素材）；MIT。证据：`docs/ASSET_SOURCES.md`、`docs/ASSETS_ROOM.md`、`docs/ASSETS_PERSON.md`、`tools/blender/**`；哈希由 `LICENSE_MANIFEST.json.publicAssets` 逐文件记录。
- **Poly Haven**：2 个 HDRI（`garden_nook`：Dimitrios Savva / Jarod Guest；`rogland_clear_night`：Greg Zaal）与 8 组源 PBR 贴图（`herringbone_parquet`、`walnut_veneer`、`beige_wall_001`、`curly_teddy_natural`、`rough_linen`、`hessian_380`、`fabric_leather_01`、`waffle_pique_cotton`）— **CC0 1.0**；可复制/修改/商用/无需署名；来源记录保留。`raw/polyhaven_manifest.json`、`raw/ASSETS_ROOM.md`。
- **字体**：Manrope（@fontsource-variable/manrope 5.3.2）、Instrument Serif（@fontsource/instrument-serif 5.3.1）— **SIL OFL 1.1**；`licenses/OFL-*.txt`；本地打包，无运行时外链；不得单独出售字体。
- **图标/favicon**：项目原创 SVG / 图标组件（MIT），无第三方图标库。
- **图片**：`docs/previews/**` 为 Blender 渲染预览；`docs/screenshots/**` 为真实运行截图（G1 原创内容）；`docs/p1/screenshots/**`、`docs/product-readiness/screenshots/**`、`docs/release-gate/screenshots/**` 含 Mixkit 画面 → 随 Mixkit 一并排除出公开包，仅本地证据。
- **无第三方 logo、无字体外链、无远程图片、无 CDN 运行时依赖、无分析/追踪脚本。**

## 6. 替换/排除实施记录与验证

| 变更 | 位置 | 验证 |
| --- | --- | --- |
| 移除 EfficientDet 权重（7,254,339 B）→ `.tools/release-excluded/` | `public/models/p1/`、`.gitignore`、`RELEASE_FILE_MANIFEST.json` | `validate:models` guard；`validate-license-bundle`；manifest 测试；无文件残留 |
| Worker 去 ObjectDetector（仅 PoseLandmarker） | `src/vision/worker/perception.worker.ts`、`config.ts`、`types.ts`、`sessionController.ts`、`VisionDock.tsx`、`diagnostics.ts` | `pnpm typecheck`、105 unit、P1.2 E2E 5/5、PRD E2E 7/7（pose-only 版）、发布门槛 4/4、完整回归 |
| 更新 manifest / 测试 / 文案 | `public/models/p1/manifest.json`、`tests/**`、README/help/diagnostics | manifest 5 public 项；PRD-02 改为“仅姿态双人片段只产生单一主人物”；1080p 断言 `rawDetections=0`；PRD-05 资产 5 项/检查 13；帮助文案更新 |
| 隔离 Mixkit 6 段 + 截图 | `.gitignore`、`RELEASE_FILE_MANIFEST.json`、`LICENSE_MANIFEST.json`、`SOURCES.md` | 公开包 staging 无 mp4/无 detector；无夹具时真实用例 skip；本机夹具哈希校验 6/6 |
| 完整 npm NOTICE/许可证包 | `scripts/generate-license-bundle.mjs` → `licenses/THIRD_PARTY_NOTICES_FULL.md`、`licenses/npm/**` | `validate-license-bundle.mjs`（160 包覆盖、全文存在、SBOM、排除项） |
| `LICENSE_MANIFEST.json` / SBOM / 发布清单 | `scripts/generate-release-gate-manifests.mjs` | 校验器；`RELEASE_FILE_MANIFEST.json` / staging 检查 |
| 资产/模型完整性 | `raw/asset-provenance-verification.json` | pose MD5 对 GCS 相同；4 WASM 对 npm 相同；detector 归档 MD5 对 GCS 相同 |

**公开包扫描：** `scripts/release-hygiene-scan.mjs` 对 `.tools/release-package` 扫描无私有路径/密钥（结果见 `raw/hygiene-scan-staging.json`）。`scripts/build-release-package.mjs` 强制拒绝 staging 中出现 `efficientdet_lite0.tflite`、Mixkit mp4、`docs/p1`、`docs/product-readiness`。

## 7. 品牌、商标与第三方标识（事实核验，非法律检索）

- “AI Super Butler”为项目名；未做 USPTO/CNIPA 等商标检索、未注册、未主张专用权；不声称已获任何商标授权。
- MediaPipe、Google、Chrome、Mixkit、Poly Haven、React、Three.js、npm 等名称仅作事实性指称；无第三方 logo、无合作/背书暗示；MIT 不授予商标权。
- 风险：公开发布/商业发布前建议做商标检索与律师意见；如遇异议可考虑更名（未执行）。
- 本报告不构成法律意见；许可结论基于所存证据与工程判断。

## 8. 残余事项与发布条件

| 项 | 状态 | 是否阻塞公开包 |
| --- | --- | --- |
| EfficientDet-Lite0 权重许可 | 已移除（不在公开包） | **否（已关闭）** |
| Mixkit 夹具/截图 | 已排除（本地 QA only） | **否（已关闭）** |
| 完整传递依赖 NOTICE | 已生成（160 包完整 bundle） | **否** |
| 6 个 npm 包规范模板回退 | 已标记/归属；上游文件缺失 | 否（建议正式发行向 upstream 索取逐字 LICENSE） |
| 品牌/商标检索 | 未做（记录风险） | 否（建议商业发布前处理） |
| 法律意见 | 未取得（非律师意见） | 否（商业发行建议取得） |
| 公开包内其他许可 | 全部 MIT/Apache-2.0/OFL/CC0，有证据 | **否** | 

**发布门槛结论：** 公开包内许可证问题已闭环；最终整体判定见 `FINAL_RELEASE_GATE_REPORT.md`（`GO` / `CONDITIONAL GO` / `NO-GO`）。本报告建议将“商标/法律意见 + 6 包上游文件”作为非阻塞条件披露；不因技术测试通过而豁免任何未确认许可资产——本轮已通过移除/排除消除所有未确认资产。
