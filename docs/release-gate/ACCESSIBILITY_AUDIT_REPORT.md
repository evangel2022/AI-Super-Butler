# R3 · 无障碍审计报告（ASB-RELEASE-GATE-001）

日期：2026-12-18 · 范围：桌面 Chrome/Edge 1920×1080 单页应用（G1 3D 客厅 + 本地视频/帮助诊断面板）。**自动 DOM/键盘检查 + 本地实测；不是独立第三方 WCAG 2.2 审计，未做屏幕阅读器人工会话。**

## 0. 结论

**PASS_WITH_RESERVATIONS（桌面本地演示范围）。** 核心键盘操作、焦点可见性、模态焦点陷阱/恢复、ARIA 状态、诊断/错误语义与关键文字对比度通过自动检查（`raw/a11y-audit.json`，exit 0；`tests/e2e/release-gate.spec.ts` RG-03/RG-04 通过）；发现并修复：帮助对话框无焦点陷阱/关闭后焦点丢失、faint 文字对比度不足、焦点环对比度不足。保留：部分 7–9px 小号标签（可读性限制，非 WCAG 字号硬性失败）、无 `<main>` 地标、未做完整 WCAG/屏幕阅读器/axe-core 扫描、桌面专用/无移动端。

## 1. 修复记录（本轮）

| 发现 | 修复 | 验证 |
| --- | --- | --- |
| **F-A11Y-01** Help 模态 Tab 可逃逸到背景；关闭后焦点落到 body | `HelpPanel` 增加焦点陷阱（Tab/Shift+Tab 在 dialog 内循环）、记录打开前焦点并在关闭/Esc/backdrop 后恢复；焦点初始到关闭按钮 | RG-03；a11y audit `helpDialog.tabEscapes=0`、`afterEscape.active=help-open`、`role=dialog`、`aria-modal=true`、`aria-labelledby=help-title` |
| **F-A11Y-02** `--ink-faint #888375` 在浅色玻璃上约 3.3:1，低于 4.5:1；`--ink-soft` 偏低 | 浅色：`--ink-soft #4f4c41`、`--ink-faint #6a6659`；深色：`--ink-soft #d2cdbf`、`--ink-faint #b0ab9d` | 对比计算（对浅色玻璃基准 #f9f6ef）：ink **14.63:1**、soft **7.97:1**、faint **5.32:1**（均 ≥4.5） |
| **F-A11Y-03** 焦点环 `rgba(...)` 对比度可能不足 | 浅色 `--focus-ring #7d521d`；深色 `#f0c986`；`:focus-visible` 2px outline + 2px offset 保留 | RG-03 实测键盘焦点 outlineStyle 非 none / width≥2px、`:focus-visible`；audit 21/21 Tab 焦点可见 |
| 旧帮助/诊断文案含 EfficientDet/真实检测框 | 更新为仅姿态/无第二检测框/本地夹具 local-only；诊断说明脱敏 | PRD-05/06、RG-02；帮助面板截图 |

## 2. 自动检查结果（`raw/a11y-audit.json` + RG-03/04）

### 2.1 结构与名称

- `html lang="zh-CN"`；`title` 存在；`h1` 数量 **1**；banner=1；nav=2；**`<main>` 地标缺失（mainCount=0，minor，见 §4）**。
- 16 个 button：**0 个无 accessible name**；0 个无名称链接；0 个无 label/aria-label 的 input/select/textarea；0 个无 alt/无 aria-hidden 的 img；0 个外链 script/link；无 `<video>` 在首屏（进入视频模式后 `<video aria-label="本地视频预览">`）。
- `aria-pressed` 8 个（输入源/场景/AUTO 等）；`aria-live` 初始 1 个（sr-only 公告），视频模式含 `video-phase`/感知状态/live；`role=alert` 在模拟态 0（仅错误时出现）；`role=status` 初始 0（视频状态在视频模式出现）。
- Toolbar `role="toolbar" aria-label`；ModeDock `nav aria-label="场景模式"`；InputSource `role="group" aria-label="输入源"`；Help dialog ARIA 完整。

### 2.2 键盘与焦点

- Tab 顺序：**15 个不同停靠点**；22 次 Tab 中 **21 次**带可见焦点（1 次可能落在非按钮/分隔或重复项，需人工确认；所有交互按钮均可达）；无不可见陷阱。
- 核心操作键盘可达：`mode-relax` 聚焦 + Enter → 场景变更且 `aria-pressed=true`（RG-04）；输入源按钮 Enter 切换；`help-open` Enter 打开对话框；帮助 Tab 可用键盘激活并更新 `aria-selected`。
- Help 对话框：从 `help-open` 键盘 Enter 打开，焦点到 `help-close`；20 次 Tab **0 次逃逸**；Shift+Tab 从 close 回绕到末控件；Esc 关闭后焦点恢复 `help-open`（RG-03 硬断言；audit 同结果）。
- 焦点可见：RG-03 验证 `:focus-visible`、outline 非 none、宽度 ≥2px；audit 21 个可见焦点样本。
- 未实现背景 `inert`/`aria-hidden`：Tab 已陷阱，但辅助技术仍可能浏览背景（见 §4）。

### 2.3 对比度与文字

- 关键 token 对比（浅色玻璃基准）：ink 14.63、soft 7.97、faint 5.32（全部 ≥4.5:1；WCAG AA 正文）。
- 实测颜色为主题变量；玻璃叠加在动态 3D 画面上，实际对比会随画面明暗变化（audit 仅对浅色基准；深色主题 token 已调亮但未逐场景测量）。
- 小字号：面板内可见文本元素中 **12 个 <10px**（7px×2、8.5px×6、8.8px×1、9px×2、9.5px×1）；多为装饰性/次级指标标签（如英文 kicker、图表刻度）；**可读性限制，非 WCAG 失败**（WCAG 无最小字号要求，但小字在低视力用户上不佳）。保留并披露；建议后续将 7–8.5px 标签提升到 10–11px 并复测布局。
- 文档 `lang=zh-CN`；中英混排；错误/帮助文案可读、含原因/恢复路径（错误态实测：`role=alert`，文案 “本地 AI 感知不可用 … 视频采样与 G1 仍可用；可重试模型、更换视频，或切回模拟。”，重试按钮文本“重试模型”）。

### 2.4 错误状态与反馈

- 注入 init 失败：`perception-error` role=alert；`perception-retry` 为 BUTTON；`video-error` 未出现（错误被正确隔离）；live regions=3；截图 `screenshots/a11y-error-state.png`。
- RG-04：alert + 重试 → `perception.status=ready`、错误消失；`mode-relax` `aria-pressed=true`、`mode-auto` `false`；输入源 `aria-pressed` 正确切换；`video-phase` `aria-live=polite`。
- 视频/Worker/模型错误均带文案 + 重试；加载/运行状态用 `aria-live`（`video-phase`、`vision-ai-status`、sr-only 公告）；状态颜色不作为唯一信号（含文字标签）。
- 焦点顺序/错误提示未用 `aria-describedby` 关联到错误 banner（错误出现通过 live region/role alert 播报）；可改进。

## 3. 运行证据

- `scripts/release-gate-a11y-audit.mjs`（exit 0）→ `raw/a11y-audit.json`、`logs/a11y-audit.log`、`screenshots/a11y-help-focus.png`、`screenshots/a11y-error-state.png`。
- `tests/e2e/release-gate.spec.ts`：RG-03（帮助键盘/焦点陷阱/焦点恢复/可见焦点/诊断 Tab）、RG-04（ARIA/对比 token/键盘核心操作/错误 alert+重试）；最终回归结果见 `FINAL_RELEASE_GATE_REPORT.md`。
- 帮助/诊断截图：`docs/product-readiness/screenshots/help-*.png`（本地证据）。

## 4. 未解决 / 限制（如实披露）

1. **`<main>` 地标缺失**（minor）：页面以 `.app` + `header/aside/section/nav` 组织；建议将主 3D/内容区包成 `<main>`。本轮未在长跑期间改 DOM 结构以避免改变已测构建；记录为后续改进。
2. **背景未 inert**：Tab 已陷阱在 dialog 内，但未设 `inert`/`aria-hidden`；屏幕阅读器可能仍能浏览背景。
3. **无屏幕阅读器人工会话**（NVDA/JAWS/VoiceOver）；未做 axe-core 全页自动 WCAG 扫描；未做完整 WCAG 2.2 AA 逐条审计。
4. **小字 7–9px**（12 个面板文本元素）仍存在；对比已提升但视觉密度高；未重排大字模式/缩放 200% 测试。
5. **对比测量近似**：token 对浅色基准；3D 玻璃实际背景动态变化；深色主题未逐项测量；渐变/半透明边缘可能不同。
6. **无移动端/触控/小屏布局**；目标 1920×1080 桌面；未测 200% 浏览器缩放、Windows 高对比度模式、`prefers-reduced-motion` 全量覆盖。
7. **表单/视频 seek slider**：有 `aria-label="视频进度"`，但未测试键盘 Home/End/方向键细节与读屏值文本；`select`/range 的标签关联未逐项人工读屏验证。
8. **无自动 a11y CI 回归**（RG-03/04 已纳入 E2E；axe-core/审计脚本未加入 CI）；后续可加。
9. **错误态 `aria-describedby`/焦点管理**：错误出现不自动移动焦点（避免打断；role=alert 播报）；用户需导航到重试；可改进“错误与重试关联”。
10. **独立第三方无障碍审计未做**；本报告不构成 WCAG 合规认证。

**结论：** 对桌面本地演示，核心键盘/焦点/ARIA/可读性/错误反馈达到合理可用并有自动回归；上述限制（尤其 `<main>`、小字、无屏幕阅读器测试）披露为残余。范围外：移动端、托管多用户、正式 WCAG 认证。
