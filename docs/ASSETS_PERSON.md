# 人物资产说明 — `Person_Main`（原创程序化骨骼人物）

**资产路径：** `public/assets/character/person.glb`（3,930,028 bytes / 3.75 MiB，SHA-256 `9DD8AE136B0538CD70DD4F2468B4A2574546E46BFFFC60A40215589590BB7C73`）
**版本：** G1 v1.0（2026-12-18）· 渲染/动画：Blender 4.5.12 LTS
**运行契约：** 见 `docs/CHARACTER_CONTRACT.md`（朝向、动画时长、坐姿锚点 S / P_front、微调建议）
**预览：** `docs/previews/person-preview.png`（2×2 总览）+ 单图 `person-idle / walk / walk-side / sit / sit-side / sitidle / detail.png`

---

## 1. 来源、作者、许可

| 项 | 内容 |
|---|---|
| 来源类型 | **100% 原创程序化制作**（无任何外部人物模型、扫描、动作捕捉或第三方贴图） |
| 作者 | AI Super Butler G1 团队 · 人物资产/角色技术美术（`person-assets`，DeepSeek Harness 代理）为 `evangel2022/AI-Super-Butler` 项目专门制作 |
| 角色设定 | 原创虚构的当代都市居家女性数字人（约 20 代后半，174 cm 级比例），**非任何真实人物肖像**，无 IP 关联 |
| 许可 | 作为项目原创作品，由项目 **MIT License** 覆盖（与仓库许可一致）；不引入、不再分发任何第三方模型/贴图/动作数据 |
| 是否使用 CC0 / Quaternius / Mixamo 等 | **否**。未下载或使用任何外部骨骼角色资产；未使用 Mixamo、未使用版权素材 |
| 程序/工具（非嵌入资产） | Blender 4.5.12 LTS 便携版（GPL，仅作制作工具，位于 `.tools/`，不入库）；系统 Python 3.14 + Pillow + numpy 生成原创贴图；Three.js r187（仅用于运行时校验）；预览图排版使用 Windows 自带 Segoe UI 字体（仅存在于预览 PNG，不随 GLB 分发） |
| 修改记录 | v1.0 为首次交付；制作中经 5 轮渲染–查看–迭代（见 §5），最终版结构/动画名/根节点契约自首版起保持不变 |

---

## 2. 资产角色概述

- **风格**：柔和风格化的当代居家数字人（soft-stylised premium digital-twin avatar）；比例约 7.2 头身，避免低模方块与夸张卡通；五官与材质控制在不致恐怖谷的插画感写实区间。
- **造型**：燕麦色（#BEAD97 底 + 混色杂点）V 针/元宝针感针织圆领毛衣，罗纹领口/袖口/下摆；深橄榄炭色（#31342A）斜纹直筒长裤；奶油色复古跑鞋（浅色鞋面 + 燕麦麂皮头/跟/鞋眼片 + 生胶大底 + 白色鞋带 + 后跟拉环）；自然暖肤色、深棕侧分低发髻 + 侧扫刘海 + 细碎鬓发；细金耳环。**无道具、无品牌 Logo、无文字。**
- **绑定**：22 关节（Root / Hips / Spine / Chest / Neck / Head / 4×2 手臂链 / 4×2 腿脚链）；单 skin、≤4 影响/顶点、解析平滑权重、100% 权重归一化。
- **动画**：`Idle` 3.0 s loop、`Walk` 1.0 s loop（原地，0.74 m/s）、`Sit` 1.2 s once→clamp、`StandUp` 0.9 s once→clamp、`SitIdle` 3.2 s loop（可选，已提供）。

---

## 3. 交付清单

### 3.1 运行时资产
| 文件 | 说明 |
|---|---|
| `public/assets/character/person.glb` | 唯一运行时人物资产：1 根节点 `Person_Main`、1 蒙皮 mesh（19 primitives / 19 材质）、22 关节、5 段动画、5 张内嵌 PNG 贴图 |

### 3.2 可复现制作管线（全部在 `tools/blender/person/`）
| 文件 | 作用 |
|---|---|
| `make_textures.py` | 系统 Python 生成 5 张原创程序化贴图 → `textures/`（针织 V 针底色/法线、斜纹裤底色/法线、麂皮法线） |
| `pgeo.py` | 底层建模/网格辅助（loft、扫掠管、椭球、体素融合→平滑→减面、解析权重、PBR 材质库；无外部模型） |
| `pparts.py` | 程序化部件：头部/五官/发片（体素融合头模、眼球+虹膜+瞳孔+高光、眼睑/睫毛/眉/唇、侧分头发与低发髻、耳环）、颈、躯干毛衣、袖子/罗纹袖口/领口、长裤、跑鞋（大底/中底/鞋面/鞋舌/鞋带/鞋眼片/麂皮头跟/后跟拉环）、双手（体素融合掌+五指+拇指）；并给出按部位/关节轴的解析权重函数 |
| `person_geo.py` | 部件合体、骨架创建（22 骨）、父级与 Armature 修改器、尺寸/三角面统计、贴地校正 |
| `person_anim.py` | 解析姿态求解器（FK 脊柱/手臂 + 2-bone IK 腿/手）、5 段 clip 参数曲线、30 fps 逐帧烘焙为 Action → 5 条 NLA track 导出；含 `SIT_*` / `FRONT_OFFSET` 座姿常量 |
| `build_person.py` | 一键构建 → 烘焙 → 导出 `person.glb` → 存 `person.blend`（+ 内嵌构建元数据） |
| `measure_poses.py` | 打开 `person.blend`，逐帧蒙皮求值：包围盒、脚底接触、循环接缝、跨 clip 衔接、坐姿锚点 → `pose_metrics.json` |
| `validate_person.py` | 纯 Python 解析 GLB（不依赖 Blender/Three）：节点/根/skin/joints/权重/动画名/时长/根运动/三角面/体积/扩展 → `person.validation.json` |
| `check_three_mixer.mjs` | 真实 Three.js r187 `GLTFLoader` + `AnimationMixer`：加载、播放 5 段、循环/衔接、根运动、坐姿锚点世界坐标 → `person.three-check.json` |
| `pscene.py`、`render_previews.py` | Cycles CPU 摄影棚（弧形暖米色无缝背景、主/辅/轮廓/顶光、AgX）+ 姿态与特写渲染 |
| `make_preview.py` | 排版 2×2 预览板 `docs/previews/person-preview.png` 并发布单图 |
| `textures/` | 生成物（可重建）：`knit_albedo.png`、`knit_normal.png`、`pants_albedo.png`、`pants_normal.png`、`suede_normal.png` |
| `person.validation.json`、`person.three-check.json`、`pose_metrics.json` | 校验/测量证据（随仓库保留） |
| `person.blend` | 构建中间文件（可由脚本重建；仅用于复渲染，不参与运行时） |

### 3.3 文档与预览
- `docs/CHARACTER_CONTRACT.md`：运行时契约
- `docs/ASSETS_PERSON.md`：本文件
- `docs/previews/person-preview.png`（1454×2182）：Idle / Walk / Sit / 头部特写 2×2 预览板
- `docs/previews/person-idle.png`、`person-walk.png`、`person-walk-side.png`、`person-sit.png`、`person-sit-side.png`、`person-sitidle.png`、`person-detail.png`：单幅 Cycles 渲染（660×880，96 spp）

---

## 4. 统计与校验结果

### 4.1 文件/网格统计（`person.validation.json`）
| 指标 | 值 | 要求 |
|---|---|---|
| 体积 | **3,930,028 bytes（3.75 MiB）** | ≤ 12 MB ✓ |
| 三角面 | **53,956** | 2–6 万 ✓ |
| 顶点（导出后） | 27,112（glTF 按 primitive 拆分后计数） | — |
| 材质 / primitives | 19 / 19（19 个 SkinnedMesh） | 皮肤/上衣/裤/鞋/发可区分 ✓ |
| 贴图 / 图像 | 6 texture / 5 image（全部内嵌 PNG；无外部 URI） | — |
| 节点数 | 24（`Person_Main` + `Person_Body` + 22 骨） | — |
| Scene roots | `["Person_Main"]`（唯一） | 根节点 Person_Main ✓ |
| 骨架 / 关节 | 1 skin / **22 joints**；19 个 vertex group（Root、Clavicle.L/R 不承载权重） | skins 非空 ✓ |
| 权重 | 所有 primitive 的 `JOINTS_0/WEIGHTS_0` 逐顶点归一化（Σw=1±0.02） | ✓ |
| 扩展 | 仅 `KHR_materials_sheen`、`KHR_materials_specular`（可选；Three r187 支持）；`extensionsRequired=[]`；**无 Draco / 无 morph** | ✓ |
| 绑定姿态包围盒（Three） | min `(-0.2759, 0, -0.1273)`，max `(0.2759, 1.7511, 0.1840)`；身高 **1.7511 m** | 1.70–1.76 ✓ |
| 脚底 | y = 0.0000 | ✓ |
| 朝向 | 鼻尖/鞋尖 +Z | ✓ |
| SHA-256 | `9DD8AE136B0538CD70DD4F2468B4A2574546E46BFFFC60A40215589590BB7C73` | 重建可复现（同环境两次构建哈希一致） |

### 4.2 动画统计（GLB animations，Three r187 实测一致）
| Clip | 时长 | 帧数@30 | Loop/Clamp | 通道 | Root 位移 | 备注 |
|---|---|---|---|---|---|---|
| `Idle` | 3.000 s | 91 | LoopRepeat | 66 | 0 | 呼吸+重心微动，首尾一致（顶点误差 0） |
| `Walk` | 1.000 s | 31 | LoopRepeat | 66 | 0 | 原地；步幅 0.37 m，0.74 m/s；抬脚 0.078 m；首尾一致（顶点误差 0） |
| `Sit` | 1.200 s | 37 | LoopOnce + clamp | 66 | 0 | 站（root 前 0.58 m）→坐；Hips 位移 0.58→0.0665 m、下降 0.33 m；脚固定 |
| `StandUp` | 0.900 s | 28 | LoopOnce + clamp | 66 | 0 | 坐→站（root 前 0.58 m）；脚固定 |
| `SitIdle` | 3.200 s | 97 | LoopRepeat | 66 | 0 | 坐姿呼吸；首尾 = Sit 末帧（骨骼误差 0；顶点误差 0） |

**逐帧蒙皮测量（`pose_metrics.json`）**
- 全 5 段 `min_y = 0.0000`，最大下陷 < 0.00005 m → **不陷地**；鞋底接触点恒为 0（Sit / SitIdle / StandUp 双脚全程贴地）；Walk 摆动脚 max 抬升 0.0781 m；Idle 双脚恒 0。
- 循环接缝：Idle / Walk / SitIdle 首末帧蒙皮顶点最大差 **0.000000 m**。
- 跨 clip 衔接（骨骼世界坐标最大差）：Sit 首帧 ↔ Idle 首帧前移 0.58 m = **0.27 mm**；Sit 末帧 ↔ SitIdle 首帧 = **0**；Sit 末帧 ↔ StandUp 首帧 = **0**；StandUp 末帧 ↔ Idle 首帧前移 0.58 m = **0.27 mm**。
- 坐姿（root = S=(-0.65,0,0.88), yaw π）：世界包围盒 x∈[-0.913,-0.388], y∈[0,1.439], z∈[0.116,0.947]；Hips 骨 `(-0.650,0.630,0.813)`；髋关节 y=0.610；臀/骨盆承重区 y∈[0.506,0.703]（最低接触 0.506，臀心≈0.55–0.58）；膝 z≈0.40；踝 z=0.30；鞋世界 z∈[0.116,0.413]；坐姿身高 1.439 m。详见 `docs/CHARACTER_CONTRACT.md` §4.2。
- 每段动画中 `Root` 通道常量偏移 = 0；`Person_Main` 无动画通道。

### 4.3 校验脚本通过情况（可复跑）
- `validate_person.py` → **33 / 33 pass，0 fail**（`allPassed: true`）
- `check_three_mixer.mjs` → **33 / 33 pass，0 fail**（`allPassed: true`，真实 `GLTFLoader` + `AnimationMixer`，含 LoopOnce/clamp 播放、循环接缝、跨 clip 连续、根运动、坐姿锚点世界坐标）
- 预览图已用 `read_image` 实际查看并迭代 5 轮；最终 `docs/previews/person-preview.png` 亦已实际查看确认。

> 说明：`check_three_mixer.mjs` 在 Node 中运行，为绕开无 DOM 的贴图加载，仅对纹理加载做了 stub（几何/材质参数/蒙皮/动画全部走真实 Three.js 代码路径）；真实浏览器中贴图会正常加载，lead 的客厅联调截图作为最终实机证据。

---

## 5. 制作与迭代摘要（诚实记录）

1. **v0 完整结构**：程序化头/发/五官、毛衣、裤、鞋、手、22 骨解析权重、5 段动画一次成型；首版 GLB 4.26 MB / 64.5k tris；交给 lead 先行集成（结构通过；动画名/根节点/时长契约此后再未更改）。
2. **v1 比例与轮廓**：修正首版「泡泡肩」（下移肩关节、重做躯干肩线/袖山/袖径、加长毛衣下摆）、收窄长裤与骨盆、重做跑鞋（鞋眼片、拱形鞋带、鞋舌、麂皮头/跟、生胶底）、重做头发为侧分低发髻+侧扫刘海、调整面部（更大眼裂/虹膜、降眉、收鼻、丰唇、收窄下颌、加深肤色与发色）、重做灯位与曝光（AgX、暖主光、深米色背景）。
3. **v2 绑定/动画修正**：修正裤装内缝/裤脚误受 Hips 权重导致的坐姿裤脚穿地（现 0）；修正 Walk 蹬地脚趾盒轻微入地（现 0）；修正 Sit 首帧手臂目标未随 +0.58 m 体位移、导致与 Idle 首帧 0.48 m 偏差（现 0.27 mm）；坐姿抬高使臀底 y 0.506、髋 0.610，手放大腿不穿模，脚踝固定 z=0.30（鞋跟 z≤0.413 不穿沙发）；收拢肘部（sit 时手臂更贴身自然）。
4. **v3 精简/打磨**：三角面 64.5k → **53.96k**；体积 4.26 → **3.75 MB**；针织/斜纹法线细化、裤纹降强；去掉多余装饰发束与鞋侧饰条；移除初版手部穿裤、鞋舌穿裤脚问题。
5. **v4 定稿**：重渲 96 spp 最终图、排版预览板、写契约与资产文档、结构 + Three.js + 逐帧蒙皮三重校验。

> 全程未使用外部人物/动作/贴图；未修改 `src/**`、`package.json`、`docs/ASSET_SPEC.md`；未执行 Git commit/push/tag。

---

## 6. 复现步骤

在项目根目录（Windows PowerShell；Blender 便携版位于 `.tools/blender/`，系统 Python 需 Pillow + numpy）：

```powershell
# 1) 生成原创贴图（确定性随机种子）
python tools/blender/person/make_textures.py

# 2) 程序化建模 + 绑定 + 动画烘焙 + 导出 GLB + 保存 person.blend
& '.tools\blender\blender.exe' -b -P tools/blender/person/build_person.py

# 3) 逐帧蒙皮测量（接触/循环/衔接/坐姿锚点）→ pose_metrics.json
& '.tools\blender\blender.exe' -b -P tools/blender/person/measure_poses.py

# 4) 结构校验（纯 Python）与 Three.js 运行时校验 → JSON 报告
python tools/blender/person/validate_person.py
node tools/blender/person/check_three_mixer.mjs

# 5) 最终预览图（Cycles CPU，96 spp，约 4–6 分钟）与 2×2 预览板
& '.tools\blender\blender.exe' -b -P tools/blender/person/render_previews.py -- final
python tools/blender/person/make_preview.py
```

- 构建是确定性的（贴图固定随机种子、网格解析生成、无随机采样）：同一 Blender 4.5.12 LTS 环境下重跑步骤 1–2 得到相同 SHA-256（已验证两次构建哈希一致）。
- 贴图/预览依赖系统字体与 Pillow；GLB 本身不依赖任何系统字体或外部文件。
- 修改人物比例/服装/姿态：几何在 `pparts.py`（`TORSO_PROFILE`、`SLEEVE_R`、`_UPPER_K`、`build_hair` 等），坐姿常量在 `person_anim.py` 顶部（`SIT_ANCHOR_THREE`、`FRONT_OFFSET`、`SIT_HIPS_T`、`SIT_HIP_HEIGHT`、`SIT_ANKLE_Y`），改后重跑步骤 2–5 即可。

---

## 7. 已知限制与注意

- **风格化而非照片级**：原创程序化头像，近景（<1 m）可见体块化鼻唇、发片与无毛孔皮肤；定位为高端数字人插画观感，不是扫描级写实。已通过多轮预览迭代避免低模方块感与夸张卡通。
- **无面部/手指绑定、无表情、无口型、无视线控制**；手为整体（Hand 骨），手指微屈固定；无抓取道具（按要求无道具）。
- **无布料/头发物理**；当前 5 段动画逐帧检查无穿模、无关节翻折；自定义极端姿势可能产生袖/裤穿插。
- **无 root motion**；Walk 原地，需运行时按 0.74 m/s 平移 root；Sit/StandUp 的 0.58 m 站立偏移依赖运行时按契约切换 S / P_front（详见 `CHARACTER_CONTRACT.md` §4）。
- **Three.js 运行时**：19 个 SkinnedMesh（按材质拆分）→ 19 draw calls；必须 `frustumCulled=false`（Sit 时人体超出绑定包围球）；骨骼名去点（`Thigh.L`→`ThighL`）；`KHR_materials_sheen/specular` 为可选扩展（Three r187 支持；其他引擎若不支持会自动忽略，材质仍有完整 PBR 基色/粗糙度/法线）。
- **贴图分辨率**：针织/斜纹 512²、麂皮 256²，近景织物细节适合 1–2 m 观看距离；未做 1K/2K 贴图以控制体积。
- **坐姿与沙发**：大腿前段会自然压入软坐垫约 2–4 cm、鞋跟 z≈0.413 紧邻沙发前缘 0.41；若实际客厅沙发坐垫偏硬/前缘位置不同，按 `CHARACTER_CONTRACT.md` §6 微调 root 的 y / z（无需改 GLB）。
- **预览渲染**：Cycles CPU（AgX 色调映射 + 暖色摄影棚），与 Three.js 实时光照存在色差；GLB 内皮肤为标准 PBR 无次表面散射。
- **未完成项**：无 LOD；无步态速度混合（walk/run）；无坐姿分腿/交叠腿变体；无表情/口型。以上不影响 G1 演示契约。
