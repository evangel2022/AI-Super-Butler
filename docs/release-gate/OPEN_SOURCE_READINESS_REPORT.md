# R4 · 开源工程质量与公开发布就绪报告（ASB-RELEASE-GATE-001）

日期：2026-12-18 · 范围：公开源码包（不是远程已发布仓库；**未执行任何 Git 写/推送/发布**）。配套：`RELEASE_FILE_MANIFEST.json`、`CLEAN_INSTALL_REPORT.md`、`LICENSE_MANIFEST.json`、`sbom/asb-release-sbom.cdx.json`、`.github/workflows/ci.yml`、`KNOWN_ISSUES.md`。

## 0. 结论

**公开源码包就绪：READY（CONDITIONAL GO，整体判定见最终报告）。** 公开包只包含许可清晰、可再分发的源码/资产/文档/测试/许可包/SBOM/CI；EfficientDet-Lite0 已移除、Mixkit 真实/派生视频与含其画面的截图排除；完整 160 包 NOTICE、CycloneDX SBOM、发布文件清单、CI、干净安装复现与 hygiene 扫描已就绪。**未推送远程、未执行 Git 写、未发布**；实际 GitHub Actions 未远程运行（仅本地等效验证）。条件/残余：商标与法律意见、6 个 npm 包规范许可模板回退、真实模型测试/long-run 需 local-only 夹具（公开 CI 跳过）、无独立安全/无障碍审计、托管前需补 CSP/运行时完整性/禁用 debug 面。

## 1. 公开包内容与排除（`RELEASE_FILE_MANIFEST.json`）

- 公开包 = **570 个文件 / 约 125.4 MB**（clean E2E 时 staging `.tools/release-package`；文档定稿后最终 staging 由 manifest 重新生成，见 `RELEASE_FILE_MANIFEST.json`；本地生成，未发布）；本地完整审计 bundle 更大（含原始日志/截图/证据，**不公开**）。
- **包含**：`src/**`、`public/**`（仅 pose 权重 + 4 WASM + 原创/CC0 3D 资产 + favicon）、`tests/**`（合成夹具 + 测试；**无** Mixkit mp4）、公开脚本（`scripts/**`）、`tools/**`（Blender 生成脚本/清单；原始下载缓存排除）、`docs/` 顶层公开文档 + `docs/release-gate/` 报告/许可文本/SBOM/校验清单、根文档（README/INSTALL/ARCHITECTURE/THIRD_PARTY_NOTICES/CONTRIBUTING/SECURITY/CHANGELOG/LICENSE）、配置（package/pnpm-lock/tsconfig/vite/vitest/playwright）、`.github/workflows/ci.yml`、`.gitignore`。
- **排除**：`tests/fixtures/p1/real/*.mp4`（Mixkit，6 段；local-only）、`public/models/p1/efficientdet_lite0.tflite`（已移至 `.tools/release-excluded`）、`docs/p1/**`、`docs/p1-audit/**`、`docs/product-readiness/**`（历史阶段证据/stock 截图/本地日志）、`docs/previews/**`、`docs/screenshots/**`、`docs/release-gate/{logs,raw,screenshots}/**`、`FINAL_FINGERPRINT/CHANGED_FILES/EVIDENCE* /LONG_DURATION_TEST.json` 等本地证据、`node_modules`、`dist`、`.tools`、`test-results`、`playwright-report`、`.playwright`、`tools/blender/room/sources/` 原始下载缓存（保留 manifest）。
- 排除原因/分类/数量：`RELEASE_FILE_MANIFEST.json.publicRelease.exclusionsByCategory`；生成脚本 `scripts/build-release-package.mjs` 拒绝 staging 出现 detector、Mixkit mp4、`docs/p1`、`docs/product-readiness`；`validate-license-bundle.mjs` 断言公开包无 detector/mp4、无本地证据。
- 公开包 `PUBLIC_RELEASE_SCOPE.md` 说明范围与测试 skip；README/INSTALL 已更新为 pose-only、Mixkit local-only，并说明公开包范围。
- 历史 `docs/p1/**` 与 `docs/product-readiness/**` 保留本地供审计；其链接在公开包中可能失效（属 local-only 证据），公开权威文档为 `docs/release-gate/` 与 README。

## 2. README / 安装 / 文档复核

- **README**：新增 ASB-RELEASE-GATE-001 状态与公开包范围；验证计数更新（105 单测 / 32 E2E / 5 公开模型项 / 33 分钟长跑）；模型许可改为仅 PoseLandmarker Lite + 官方模型卡；EfficientDet 移除/双人限制/仅姿态说明；Mixkit local-only 说明；新增 release-gate 命令；路径改为仓库根通用写法。
- **INSTALL_AND_QUICKSTART**：复核安装、启动、测试、离线/故障、公开包与本地夹具差异；更新路径、命令；见 `docs/INSTALL_AND_QUICKSTART.md`（release-gate 命令/限制追加）。
- **PRODUCT_ARCHITECTURE**：发布门槛后仅姿态模型、无 detector、资源/隐私/边界更新；见 `docs/PRODUCT_ARCHITECTURE.md`。
- **CONTRIBUTING / SECURITY / CHANGELOG**：复核并更新（安全报告、贡献流程、变更记录、发布门槛段落）；`SECURITY.md` 指向 `SECURITY_AUDIT_REPORT.md` 与漏洞报告流程；`CONTRIBUTING.md` 说明 local-only 夹具不得提交、许可证/CI 要求。
- **THIRD_PARTY_NOTICES/许可证**：根 `THIRD_PARTY_NOTICES.md` 重写为当前公开包摘要；完整 160 包 bundle + 逐包文本；`LICENSE_MANIFEST.json`；`LICENSE_AUDIT_REPORT.md`；`ASSET_EXCLUSION_RECORD.md`。
- 历史 `docs/p1/**` 不进入公开包；`docs/product-readiness/**` 历史报告中的 EfficientDet/Mixkit 结论被本阶段报告明确 supersede；`KNOWN_ISSUES.md` 记录。

## 3. 依赖锁定 / 构建 / CI

- **锁定**：`pnpm-lock.yaml` + `packageManager pnpm@12.9.1`；CI `pnpm install --frozen-lockfile`。Node 本地 v26.13；CI 采用 Node 24 LTS（兼容 Vite 7/TS 5.9）；Playwright 1.65.2 + Chrome（CI 使用 `playwright install --with-deps chrome`；本地以已装 Chrome channel 运行）。
- **构建**：`pnpm typecheck`、`pnpm build`（tsc + Vite）通过；`dist` 不进入公开包（由使用者在干净环境构建）；`public/models/p1/**` 仅 pose+wasm 被复制进 dist；`manifest.json` 为 5 项公开资产。
- **CI 配置**：`.github/workflows/ci.yml`（on push main/PR/workflow_dispatch；permissions contents: read；Node 24 + pnpm 12.9.1；install frozen；typecheck；unit；validate:models；validate:assets；build；Playwright install chrome；E2E 公共子集；license bundle 校验；hygiene scan；SBOM summary）。**没有推送/触发远程 Actions**；本地按相同命令执行并记录（见最终回归 & `CLEAN_INSTALL_REPORT.md`）；YAML 为静态配置文件，未在 GitHub 上实际运行（残余）。
- **CI 的已知边界**：实际 GitHub Actions 未远程运行；本地等效命令与干净安装验证见 `CLEAN_INSTALL_REPORT.md`。公开 CI 无 Mixkit 真实/派生素材 → 真实视频/真实模型用例 skip（P1.2 01–04、PRD-02/03/04/06/07、RG-02、RG-04 错误恢复段；实际 skip 数以运行日志为准）；P1.2-05 仅用合成夹具，PRD-01/05、RG-01/03/04 核心、G1 9、P1.1 7 可公开运行。真实模型/33 分钟长跑/性能/截图仅在本地带夹具环境执行，报告明确区分。如要公开 CI 覆盖真实模型，需在 CI 秘密/受控 artifact 提供合法素材（不得把 Mixkit 放进公开仓库）。
- 无 ESLint/Prettier/coverage 工具链（既有缺口；未新增）；typecheck + 105 单测 + 32 E2E + 校验脚本为当前质量门。

## 4. SBOM

- 文件：`sbom/asb-release-sbom.cdx.json`（CycloneDX **1.5**，约 142 KB，**219 components** = 160 npm + 52 public assets + public manifest；1 application root）。
- 生成器：`scripts/generate-release-gate-manifests.mjs`（离线、可重现；时间戳/序列号每次变化）；内容：npm 包 name/version/purl/许可证表达式/scope（production=required；dev/transitive-non-prod=optional + `asb:dependencyScope`）；公开资产 SHA-256（pose 权重、WASM、3D、HDRI、贴图、favicon）；许可证与来源属性；根 `dependsOn` 为 65 个 production 包。
- 边界：这是**组件清单型 SBOM**，依赖边仅根→生产直接/全部生产组件（未逐条展开 npm 传递依赖图；`pnpm-lock.yaml` 与完整包清单提供锁定关系）；未做签名/attestation；不包含被排除的 EfficientDet/Mixkit；不含 dev 依赖安装产物哈希；生成器每次时间戳/序列号变化，未做 CI diff 校验。
- 校验：`validate-license-bundle.mjs` 断言 CycloneDX 1.5、≥200 组件、160 npm 包、无排除资产；通过。

## 5. 干净安装 / 启动复现

见 `CLEAN_INSTALL_REPORT.md`：从无 `node_modules`/`dist` 的 staging 执行 `pnpm install --frozen-lockfile`（exit 0，1s，使用本机 pnpm store，非冷缓存）、typecheck 0、unit 105/105、模型 5 项、资产 29 项、build 0、公开 E2E **21 passed / 11 skipped / 0 failed**、hygiene 0 findings。真实素材用例无夹具时显式 skip；首跑 RG-01 断言错误仅修测试后整套复跑通过。

## 6. 秘密 / 私人数据 / 本地诊断数据

- 仓库文本扫描（排除 local evidence、node_modules 等）：**0 findings**（`raw/hygiene-scan-repo.json`，333 files）。
- 公开包 staging 扫描：见 `raw/hygiene-scan-staging.json`（须 0；首轮发现 `SECURITY_AUDIT_REPORT` 中示例路径字面量，已中性化后复扫）。
- 6 处公开文档私人/绝对路径已修复；真实用户路径/用户名不再出现在公开包；真实视频与含人物画面截图全部排除；无 `.env`/token/私钥；`.gitignore` 防误提交（real mp4、detector 权重、`.env*`、`*.pem`、`*.key`、`.tools` 等）。
- 无本地诊断数据进入公开包：`ENVIRONMENT_CHECK.json`、`raw/**`、日志、`EVIDENCE*`、指纹均在 local evidence，不入公开包；诊断样本/报告仅聚合数值与中性标签。扫描局限：模式扫描不能证明二进制/历史记录中绝无敏感数据（无 Git 历史）；未上传/未发布。

## 7. 公开前 / 发布 runbook（未执行）

1. 用户/维护者审阅本阶段全部报告，确认 `CONDITIONAL GO` 条件（商标/法律意见、6 个 npm 包上游许可文件可选补齐）。
2. 在干净环境复核：`pnpm install --frozen-lockfile && pnpm typecheck && pnpm test && pnpm validate:models && pnpm validate:assets && pnpm build`；按 `.github/workflows/ci.yml` 运行 E2E 公共子集；确认 skip 列表符合预期（真实素材不在公开仓库）。
3. 检查 `RELEASE_FILE_MANIFEST.json` 与 staging `hygiene-scan` 0 findings；确认 `LICENSE_MANIFEST`/`THIRD_PARTY_NOTICES_FULL`/SBOM 最新；不要把 `docs/p1/**`、`docs/product-readiness/**`、`docs/release-gate/{raw,logs,screenshots}/**`、Mixkit mp4、detector 权重加入公开仓库/发布物。
4. 用户明确授权后再做 Git init/commit/tag/push/远程发布（**本轮未做，不擅自执行**）；建议先 Private→Public，启用分支保护、Actions、Dependabot、secret scanning、CODEOWNERS/issue templates、LICENSE 检查；正式商业发布前取得商标/法律意见并考虑逐包上游 LICENSE。
5. 托管演示（若有）前：禁用/隔离 debug bridge 与 QA 参数、加 CSP/安全响应头、运行时/部署层完整性校验、[可选] 速率/访问控制、独立安全与无障碍评审；不要把 `vite preview` 直接暴露公网。

## 8. 检查清单

| 项 | 状态 | 证据 |
| --- | --- | --- |
| README/安装指南复核 | ✅ | README、INSTALL、本报告 |
| 全新环境安装/启动 | 见 CLEAN_INSTALL_REPORT | `CLEAN_INSTALL_REPORT.md`、logs |
| 依赖锁定/构建 | ✅ frozen lockfile + build | pnpm-lock、CI、build log |
| CI 配置 + 本地运行证据 | ✅ 配置 + 本地等效（未远程运行） | `.github/workflows/ci.yml`、最终回归日志 |
| SBOM | ✅ CycloneDX 1.5，219 组件 | `sbom/asb-release-sbom.cdx.json`、校验器 |
| 完整第三方 NOTICE/许可 | ✅ 160 包 bundle；6 模板回退披露 | `THIRD_PARTY_NOTICES_FULL.md`、`LICENSE_MANIFEST.json` |
| CONTRIBUTING/SECURITY/CHANGELOG | ✅ 复核更新 | 根文档 |
| 发布文件清单 | ✅ 最终含约 574 文件 / 51k+ 排除（多数 node_modules；最终数以 `RELEASE_FILE_MANIFEST.json` 为准） | `RELEASE_FILE_MANIFEST.json` |
| 排除非法/不明素材 | ✅ detector 移除；Mixkit 排除 | `ASSET_EXCLUSION_RECORD.md`、staging 断言 |
| 密钥/私人路径/诊断数据 | ✅ 0 findings（repo & staging） | hygiene JSON |
| 公开包 staging 构建 | ✅ 断言通过 | `build-release-package.mjs` 输出 |
| 未推送/未发布 | ✅ | 无 Git 写；staging 仅本地 `.tools/` |
