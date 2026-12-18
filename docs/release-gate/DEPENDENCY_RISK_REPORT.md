# R3 · 依赖与供应链风险报告（ASB-RELEASE-GATE-001）

日期：2026-12-18 · 范围：`pnpm-lock.yaml` 锁定的全部 npm 依赖、公开模型/WASM 资产、构建链。**这是本地自动化检查 + 证据审计，不是独立第三方安全审计。**

## 1. 结论

**未发现已知高/中/低风险漏洞（截至本次查询）**；依赖锁定、SBOM、许可清单齐备。残余风险：npm audit 只覆盖已发布 advisory；模型/WASM 不在其范围；无持续扫描/CI 远程运行；6 个包上游缺 LICENSE 文件（许可问题，非漏洞）；无独立渗透测试。**PASS_WITH_RESERVATIONS**。

## 2. 实际执行的扫描

### 2.1 漏洞查询

- 初次：`pnpm audit --json` → **exit 1，`ERR_PNPM_AUDIT_ENDPOINT_NOT_EXISTS`**：本机配置的镜像 `https://registry.npmmirror.com/-/npm/v1/security/advisories/bulk` 不提供 audit 端点（原始输出 `raw/pnpm-audit.err` 已被后续官方端点运行覆盖；结果记录于本节与 `logs/dependency-audit.log`）。这不是“无漏洞”，而是端点不可用。
- 改用官方端点：`pnpm audit --registry=https://registry.npmjs.org --json` → **exit 0**；结果 `raw/pnpm-audit.json`：
  - `metadata.vulnerabilities`: `{info:0, low:0, moderate:0, high:0, critical:0}`
  - `metadata.dependencies`: 68（prod）、`devDependencies`: 145、`optionalDependencies`: 67、`totalDependencies`: 227
  - `vulnerabilities`: `{}`（空）
- 解释：上述为 npm 官方 advisory 快照（2026-12-18 查询）；不保证未来无新 advisory，也不覆盖模型权重/二进制自身漏洞、恶意包供应链、0-day。CI 未推送运行；建议公开仓库启用 Dependabot/npm audit 定时任务与人工复核。

### 2.2 依赖锁定与构建链

- `pnpm-lock.yaml` 锁定；`packageManager: pnpm@12.9.1`；Node 实测 v26.13.0；CI 使用 Node 24 + pnpm 12.9.1 + `pnpm install --frozen-lockfile`（本地验证，未推送）。
- 直接运行依赖：@mediapipe/tasks-vision 0.10.17（精确固定）、React 19.3.1、react-dom 19.3.1、three ^0.187.0、@react-three/fiber ^9.8.2、@react-three/drei ^10.7.9、zustand ^5.1.0、@fontsource-variable/manrope ^5.2.8、@fontsource/instrument-serif ^5.2.8。
- 完整 160 个安装包版本/许可/来源：`LICENSE_MANIFEST.json.npm`、`licenses/npm/**`、`sbom/asb-release-sbom.cdx.json`。
- 构建/测试 devDependencies（Vite、TypeScript、Vitest、Playwright 等）不随 `dist` 分发；完整 NOTICE 仍覆盖。

### 2.3 模型/WASM 供应链

| 资产 | 来源 | 完整性校验 | 风险说明 |
| --- | --- | --- | --- |
| `pose_landmarker_lite.task` | 官方 Google GCS `mediapipe-models` | 本地 MD5 与官方 GCS `md5Hash` 相同；SHA-256 记录在 manifest/LICENSE_MANIFEST | 官方对象逐字节一致；如上游重发新 generation，需更新校验 |
| `efficientdet_lite0.tflite` | 官方 GCS | 已移除（归档 MD5 匹配 GCS）；不在公开包/SBOM | 许可证据不足 → 移除；非漏洞问题 |
| WASM ×4 | npm `@mediapipe/tasks-vision@0.10.17` | 与 npm 包内文件逐字节一致（SHA-256） | 与锁定的 npm 包绑定；如升级包需重生成清单 |
| 3D 资产 | 项目原创 / Poly Haven CC0 | 哈希见 LICENSE_MANIFEST；`validate-assets` 29 项 | 无外部运行时下载；无供应链下载风险 |
| npm 包 | npm registry，lockfile integrity | `pnpm install --frozen-lockfile` | 标准 npm 供应链风险；无 vendored 可执行文件（除 WASM/模型）；建议启用 advisory 监控 |

### 2.4 许可与供应链交叉项

- 6 个包缺上游 LICENSE 文件（`@mediapipe/tasks-vision`、`draco3d`、`@react-three/fiber`、`maath`、`stackback`、`stats-gl`）：已在 `SOURCE.json` 和完整 NOTICE 标记，使用规范文本 + 元数据归属；正式发行建议索取上游逐字文件。另 `@esbuild/win32-x64` 由官方 npm tarball 补齐。
- Mixkit/可移除模型不属于依赖；已按 R1 排除/移除。

## 3. 残余风险与建议

1. **持续扫描缺失**：当前仅本次人工/本地 audit；公开仓库应启用 Dependabot 或调度 `pnpm audit --registry=https://registry.npmjs.org` + SBOM diff。
2. **镜像 audit 不可用**：本地默认 npmmirror 无 audit 端点；CI/文档使用官方 registry 或独立 SCA（如 OSV/Grype/Snyk），并核实代理/镜像安全。
3. **无独立渗透测试/供应链签名**：无 Sigstore/provenance attestation/npm provenance 验证；建议发布时启用 npm provenance/构建签名、锁文件审查。
4. **上游 LICENSE 文件缺失 6 项**：不构成漏洞，但正式发行前建议补齐。
5. **模型/权重非漏洞扫描范围**：pytorch/tflite 解析器风险由 MediaPipe 上游负责；保持版本更新并关注 advisory。
6. **漏洞库时效**：数据为 2026-12-18 快照；无在线 CI 自动刷新。

原始输出：`raw/pnpm-audit.json`、`raw/pnpm-licenses-all.json`、`raw/pnpm-licenses-prod.json`、`raw/license-bundle-validation.json`、`docs/release-gate/logs/dependency-audit.log`。
