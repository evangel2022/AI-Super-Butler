# G1 客厅 3D 资产说明（Living Room Asset Dossier）

**资产：** `public/assets/room/living-room.glb` · **版本：** G1 final（2026-12-18 冻结）
**制作：** AI Super Butler · room-assets（Blender 4.5.12 LTS 程序化建模 + Poly Haven CC0 + 原创程序化贴图）
**契约：** [docs/ASSET_SPEC.md](ASSET_SPEC.md)。除经 lead 确认的 **AC 最终布局调整**（见 §2.4）外，节点、材质、锚点均与契约一致。

> **最终版已冻结。** 自 2026-12-18 12:45 (Asia/Shanghai) 起不再改动 `living-room.glb` 的节点/锚点/几何；后续如调整仅限文档或运行时参数。

---

## 1. 交付物与统计

| 交付物 | 说明 |
|---|---|
| `public/assets/room/living-room.glb` | 主场景，贴图全部嵌入，无外链、无 Draco、无相机/灯/动画 |
| `public/assets/room/textures/` | 最终纹理源文件 48 张（含未嵌入的 `fringe_diffuse.jpg` 备用），约 18.7 MB |
| `public/assets/hdri/day.hdr` | Poly Haven `garden_nook`，2K HDR，7.28 MB（7,279,910 bytes） |
| `public/assets/hdri/night.hdr` | Poly Haven **`rogland_clear_night`**，2K HDR，6.84 MB（6,838,156 bytes；lead 运行期最终替换，已同步本文件、`fetch_assets.py` 与 manifest） |
| `docs/previews/room-*.png` | Cycles 预览（从重新导入的 GLB 渲染，非运行时截图） |
| `tools/blender/room/` | 可重现脚本、构建统计、校验脚本与报告、源 `.blend` |
| `docs/ASSETS_ROOM.md` | 本文档 |

### 1.1 GLB 实测统计（`validate_room.py`，43/43 检查通过）

| 项目 | 数值 |
|---|---|
| 文件大小 | **34,567,188 bytes = 34.57 MB**（32.97 MiB），建议 15–60 MB ✅ |
| 三角面 | **212,684**，建议 15–60 万 ✅ |
| 顶点 | 162,093（glTF 各 POSITION accessor 计数，含 UV/法线接缝拆分；Blender 评估网格顶点为 116,651） |
| 节点 / 网格 | **126 nodes = 123 mesh nodes + 3 Empty 根**（`Device_CeilingLight` / `Device_FloorLamp` / `Device_AC`；`Device_TV_Screen` 为独立 mesh） |
| Mesh / Primitive | 123 meshes / 153 primitives |
| 材质 / 贴图 | **56 materials / 57 textures / 47 embedded images** |
| 嵌入图像 | 全部在 BIN 块内（`images[].uri` 为空），JPEG 漫反射/法线 + glTF 自动打包 PNG ORM（roughness 在 G 通道） |
| glTF 扩展 | `KHR_materials_clearcoat`（仅 `M_DiffuserGlass`，copper 灯罩 `coat=0.6`）；`KHR_materials_emissive_strength`（`M_CoveGlow_Warm`, `M_EntryGlow_Warm`, `M_AC_LED`） |
| 动画 / 相机 / 灯 / 蒙皮 / 骨骼 | **0 / 0 / 0 / 0 / 0**（`export_animations=False`, `export_cameras=False`, `export_lights=False`） |
| Draco | 关闭（无解码依赖） |
| SHA-256 | `359274100b2cedf9022f62cb0e7c681dfb30eacf9d8e643d5bf8ca4137eedc7f` |
| 全场景包围盒（Three） | min `(-4.99, -0.06, -3.58)` / max `(4.06, 3.34, 4.00)`；含墙厚、地面板厚、玄关；**室内净空**仍为契约 X∈[-3.90,3.90], Y∈[0,3.20], Z∈[-3.40,4.00] |
| 校验报告 | `tools/blender/room/validation_report.json`（43 checks, all pass） |
| 构建统计 | `tools/blender/room/build_info.json` |
| 可编辑源文件 | `tools/blender/room/living_room_source.blend`（不含 HDRI/相机，贴图按相对/绝对路径引用） |

> 说明：`build_info.json` 复核为 `triangles=212684`、`glb_bytes=34567188`，与 GLB 实测一致；其 `vertices=116651` 为 Blender 评估网格顶点数，glTF accessor 因接缝拆分后为 162,093（均正常）。以 `validation_report.json` 的 GLB 实测为准。MS Windows 资源管理器显示的 32.97 MB 为 MiB。

### 1.2 色彩与构图

- 色板：暖白/燕麦/亚麻（墙、沙发、地毯、窗帘）· 中深橡木人字拼 · 深胡桃木格栅与电视柜 · 洞石米灰 · 古铜/拉丝黄铜 · 橄榄绿/焦糖/陶土/赭石点缀 · 黑色细金属。
- 视线轴：TV 墙（−Z）为背景焦点，大窗（−X）提供日景自然光与 HDRI 树影，入口（−X 前段）用胡桃木门套 + 暖色玄关挂画/壁灯营造纵深。
- 家具布局遵循契约：三人沙发中心 `(-0.65,0,1.00)`、朝 −Z；电视墙木饰面、TV、电视柜、吊灯、落地灯、绿植、窗帘、休闲椅、边几、右墙挂画均按建议锚点。**未加入脚凳**；沙发前缘至茶几之间留空，供人物坐姿与 `P_front=(-0.65,0,0.30)`。

---

## 2. 交互契约与锚点（Three.js 坐标实测）

### 2.1 节点 / 材质契约

| 契约项 | 实测结果 |
|---|---|
| `Device_CeilingLight` | Empty 根；T=`(-0.65, 2.42, -0.85)`；子网格 33 个（`Fixture_Chandelier_*`）；3 个灯罩 `Fixture_Chandelier_GlobeA/B/C` 共享 `M_MainLightGlow` |
| `Device_FloorLamp` | Empty 根；T=`(-2.78, 1.58, 0.42)`；子网格 13 个；灯罩 `Fixture_FloorLamp_Shade` 使用 `M_FloorLampGlow` |
| `Device_AC` | Empty 根；T=`(0.95, 2.64, -3.34)`；子网格 15 个（`Fixture_AC_*`）；面朝 **+Z**；LED 显示 `Fixture_AC_LED` 使用 `M_AC_LED` |
| `Device_TV_Screen` | 独立 mesh 节点（origin 在 0,0,0，网格顶点为世界坐标）；仅含 `M_TV_Screen`；1.72×0.97；UV 严格 0..1；法线 +Z（平均 nz=1.0） |
| `Curtain_Left` | mesh 根；T=`(-3.60, 3.06, -3.16)`；无旋转、无缩放；本地 Z∈[-0.015, 2.044]（沿 +Z 约 2.04 m）、本地 Y∈[-3.02, 0]；下端世界 Y=0.04 |
| `Curtain_Right` | mesh 根；T=`(-3.60, 3.06, 0.88)`；无旋转、无缩放；本地 Z∈[-2.043, 0.014]（沿 −Z 约 2.04 m）、本地 Y∈[-3.02, 0]；下端世界 Y=0.04 |
| `Sheer_Curtain` | 独立 mesh（origin 原点）；x≈−3.70..−3.77，Z∈[-3.18, 0.88]，Y∈[0.035, 3.07]；`M_Sheer_Linen`，`alphaMode=BLEND`，alpha≈0.27，双面 |
| `Window_Glass` | 6 块独立玻璃面合并为 1 mesh，x=−3.975；`M_WindowGlass`，`BLEND`，alpha≈0.07，双面 |
| 灯罩发光 | `M_MainLightGlow` emissiveFactor=`[1.0, 0.6939, 0.3813]`；`M_FloorLampGlow` emissiveFactor=`[0.80, 0.5493, 0.3133]`；均非零（运行时覆盖强度） |
| 电视关闭 | `M_TV_Screen` 无 emission（emissiveFactor 缺省/0），基色近黑 `rgb(0.022,0.024,0.028)`；运行时 `RoomModel` 以 `M_TV_Screen` 或 `mesh.name === 'Device_TV_Screen'` 替换均可命中 |

### 2.2 设备锚点（运行时预期 ↔ 实际）

| 设备 | 运行时推荐锚点 / focus | 资产实际锚点（Three） | 备注 |
|---|---|---|---|
| 主灯 | `(-0.65, 2.42, -0.85)` | 根 `(-0.65, 2.42, -0.85)` | 3 个球罩：A(≈−0.97,2.31,−0.82,r0.16)、B(≈−0.60,2.19,−1.07,r0.15)、C(≈−0.30,2.43,−0.68,r0.145)；最低点≈2.035，最高挂点 3.20 |
| 落地灯 | focus `(-2.78, 1.52, 0.42)` | 根 `(-2.78, 1.58, 0.42)` | 灯罩中心=1.58，顶≈1.78；底座在 y=0，r≈0.17；焦点 1.52 仍落在灯罩内 |
| 空调 | lead 最新 focus `(0.95, 2.64, -3.24)` | 根 `(0.95, 2.64, -3.34)`；包围盒 X[0.425,1.475], Y[2.49,2.79], Z[-3.45,-3.204] | **最终版**：电视墙右侧，面 +Z；正面/出风口约 z=−3.20；机身背面埋入格栅/墙至 −3.45（安装嵌入） |
| 电视 | focus `(-0.55, 1.66, -3.19)` | 屏幕中心 `(-0.55, 1.66, -3.225)`，平面 z=−3.225 | 与推荐锚点偏差 3.5 cm；边框前面 z≈−3.228；屏幕网格比边框前凸约 3 mm |
| 左窗帘 | focus `(-3.52, 1.55, -2.20)` | 枢轴 `(-3.60, 3.06, -3.16)`；闭合覆盖 Z[-3.175,-1.116] | 闭合 2.06 m（含褶皱起伏），X 起伏约 0.20 m |
| 右窗帘 | focus `(-3.52, 1.55, -0.14)` | 枢轴 `(-3.60, 3.06, 0.88)`；闭合覆盖 Z[-1.163, 0.894] | 同上 |

**窗帘动画：** 直接对 `Curtain_Left` / `Curtain_Right` 的本地 `scale.z` 做 `0.18 + 0.82*(1-open)` 即可（两节点根变换均为 T-only；本地 Z 即 Three 世界 Z 方向）。`Curtain_Left` 沿 +Z、`Curtain_Right` 沿 −Z 收拢。`Sheer_Curtain` 为独立静态半透明层，不随厚帘缩放。

### 2.3 空间与路径相关的实际尺寸

- 沙发：中心 `(-0.65, 0, 1.00)`；X∈[-2.25, 0.95]，Z∈[0.46, 1.54]（深 1.08）；坐垫边缘顶≈0.45、中央微拱≈0.47；靠包顶≈0.89（含拱起），符合坐姿臀部 y≈0.51–0.56；木质脚 6 只，落地。
- 茶几：中心 `(-0.65, 0, -0.85)`，1.50×0.85，顶面 y=0.35；前沿 Z≈−0.425；桌面上摆件最高≈0.69（托盘花瓶+尤加利）。
- 通道：`z≈1.95` 走廊（沙发背 z=1.54 至相机之间）无任何家具/植物；P_front `(-0.65,0,0.30)` 与沙发前缘之间净空；入口门洞 Z∈[1.85,2.82] 完全开放。
- 地毯：中心 `(-0.65,0,-0.15)`，3.90×3.20，表面 y≈0.022；流苏位于 X=−2.60 与 X=+1.30 两个短边，长≈5–7 cm。
- 绿植：花盆中心 `(-3.05,0,-2.55)`，陶盆 r≈0.24、高 0.49；植株顶约 y=2.38；叶片 X≥−3.47、Z≥−3.32（不穿窗/墙/电视）。
- 休闲椅：中心 `(2.35,0,-1.25)`，面向茶几/沙发（朝向约 `(-0.99,0,-0.13)`）；四腿落地（胡桃木+黄铜脚套）；无脚轮。
- 边几：`(3.18,0,-0.86)`，台面 r=0.25、顶 y≈0.56；不在行走路径上。
- 玄关：X∈[-4.95,-3.90]，Z∈[1.85,2.82]，净高 2.40；胡桃木门套+内衬、胡桃木踢脚、`Decor_Art_Entry` 挂画、`Fixture_EntrySconce` 暖光壁灯；地面与人行面 y=0（门槛铜条仅 4 mm）。

### 2.4 与初始 SPEC 的差异（已由 lead 确认）

1. **AC 最终布局**：由原 SPEC 的右墙 `(3.76,2.62,-1.55)` 改为电视墙右侧 `(0.95,2.64,-3.34)`，面朝 +Z，宽 1.05×高 0.30×深 0.22（含格栅前的出风口/LED 凸出后包围盒 Z 到 −3.204）；右墙只保留抽象画与边几/休闲椅。运行时 `anchors.ts` 的 `ac_main` 已由 lead 对齐（focus `(0.95,2.64,-3.24)`）。
2. **门套材质**：SPEC 建议橡木；实际使用与全屋统一的深胡桃木（`M_Wood_Walnut`），更贴合格栅/柜体色板。
3. **地毯实际尺寸**：3.90×3.20（SPEC 同值）；非圆形/异形。沙发脚/茶几脚落在地毯表面（y≈0.02），无悬浮。
4. 无前墙（按契约开放切面）；玄关外无窗，由 HDRI 只供客厅窗景。

---

## 3. 对象清单（126 nodes，按前缀分组）

> 节点全名见 `tools/blender/room/validation_report.json` 的 `node_names`。命名全部符合 `Architecture_* / Furniture_* / Decor_* / Plant_* / Fixture_* / Device_* / Curtain_* / Sheer_* / Window_*`，无临时名/默认名（已校验）。

| 组 | 数量 | 主要节点 |
|---|---:|---|
| Architecture | 20 | Floor、EntryFloor、Ceiling、Ceiling_CoveSlot/Glow、Wall_TV/Right/Window、Skirting、Window_Frame/Sill、Door_Casing/Threshold、Entry_Walls/Ceiling/Skirting、TV_SlatBacking/SlatWall/BrassTrim/PanelReturn |
| Window / Curtain / Sheer | 4 | `Window_Glass`、`Sheer_Curtain`、`Curtain_Left`、`Curtain_Right` |
| Device | 4 | `Device_AC`(E)、`Device_CeilingLight`(E)、`Device_FloorLamp`(E)、`Device_TV_Screen`(M) |
| Fixture | 48 | 窗帘轨道；TV 边框/机身/待机灯；AC 机身/前面板/LED/导风条(4)/标记/出风口；吊灯（罩×3、臂×3、吊杆、Hub、Collar×3、Finial×3、Drop×3、Canopy、Stem、Knuckle）；落地灯（底座、底座环、灯罩、灯泡、Rim×2、Stem、TopStem、Collar×2、Dimmer、Finial）；玄关壁灯；电视柜底部 LED |
| Furniture | 13 | 沙发（bouclé 主体）、沙发腿（胡桃/黄铜）、茶几台面/底座、休闲椅皮面/椅腿、悬浮电视柜主体/台面/格栅门/拉手、边几台面/底座 |
| Decor | 33 | 挂画（主画框/铜内条/画布、玄关画框/画布）、地毯+流苏、抱枕×5、搭毯、书×5、托盘、蜡烛、碗×2+球饰、花器×3、雕塑、扩香器、音箱、杯碟、干枝（尤加利×2、橄榄×1） |
| Plant | 4 | 琴叶榕：`Pot`、`Soil`（含卵石）、`Trunk`（树干+枝+叶柄）、`Leaves`（约 46 片叶，9.7k tris） |

**软装亮点：** 沙发为 3 独立坐垫 + 3 靠包 + 云朵状圆润扶手；5 个抱枕（Kilim 几何、橄榄亚麻、陶土亚麻、干邑皮革、赤陶华夫格）；赤陶华夫格搭毯自然搭在靠背；洞石茶几为双凹槽柱 + 圆角台面；电视柜为胡桃木 4 扇竖条凹槽门 + 洞石台面 + 底部暖光；右墙 `Decor_Art_Main`《Solstice》为 1.20×1.50 m 原创抽象画；绿植为 2.3 m 琴叶榕；茶几/电视柜/边几上均有书、花器、香薰、器皿等生活化陈设。

---

## 4. 材质清单与贴图策略

**共 56 个 glTF 材质。** 主要 PBR 材质均连接 BaseColor + Normal + Roughness（glTF 打包为 metallicRoughness，R=255/G=roughness/B=255，metallicFactor 按材质）；没有大面积纯色平涂。列出关键材质：

| 材质名 | 用于 | 贴图（diffuse / normal / rough） | 备注 |
|---|---|---|---|
| `M_WoodFloor_OakHerringbone` | 地板/玄关地面 | `wood_floor_*` | 2K diffuse/normal；Rough 平均≈0.38–0.44；中深橡木 |
| `M_Wood_Walnut` | 格栅、电视柜、门套、画框、书桌腿、茶几托盘 | `walnut_*` | 深胡桃；格栅每根独立 UV 偏移；v 向木纹 |
| `M_Wall_Plaster_Ivory` | 墙、顶、玄关 | `wall_plaster_*` | 原创暖象牙灰泥；1K normal/rough；2048 diffuse；UV 约 3.6 m 平铺 |
| `M_Stone_Travertine` | 茶几、电视柜台面、窗台、边几、雕塑 | `travertine_*` | 原创 1536 diffuse / 1K normal+rough；带孔洞与层理 |
| `M_Fabric_BoucleCream` | 沙发主体、搭毯下抱枕?（实际为皮革/华夫格）、琴叶榕无 | `boucle_*` | 2K diffuse；1K normal/rough；卷曲 bouclé 毛圈 |
| `M_Fabric_LinenOatmeal` | 厚帘、落地灯罩 | `linen_*` | 2K diffuse；1K normal/rough；双面；窗帘 UV 3.2×4.5 重复 |
| `M_Fabric_LinenOlive` / `M_Fabric_LinenRust` | 橄榄/陶土抱枕 | `linen_olive_*` / `linen_rust_*` + linen normal/rough | 由 rough_linen 重新着色 |
| `M_Fabric_Kilim` | Kilim 抱枕 | `kilim_diffuse` + woven normal/rough | 原创阶梯菱形织纹 + hessian 织底 |
| `M_Fabric_WaffleTerracotta` | 搭毯、小抱枕 | `waffle_*` | 由 waffle_pique_cotton 重着色为赤陶 |
| `M_Leather_Cognac` | 休闲椅、第 4 个抱枕 | `leather_*` | 由 fabric_leather_01 提亮至干邑焦糖 |
| `M_Rug_WoolOatmeal` | 地毯 | `rug_*` + `woven_normal/rough` | 原创「Dune」针织地毯；hessian 织底；2K diffuse |
| `M_Art_Solstice` / `M_Art_QuietArch` | 右墙主画 / 玄关画 | 原创画作 diffuse + 细节法线 | 1200×1488 / 800×1000 |
| `M_Leaf_FiddleFig`、`M_Bark_FiddleFig` | 琴叶榕叶 / 树干枝 | 原创叶纹理；胡桃木纹改作树皮 | 双面叶材质 |
| `M_Ceramic_Cream/Rust/Olive` | 花器、碗、花盆、杯 | 原创釉面/炻器 speckle 纹理 | 粗糙度 0.48/0.36/0.38 |
| `M_Book_Materia/QuietForm/Terra` | 书封 | 原创 720×960 封面 | 字体仅栅格化进封面，不随包分发 |
| `M_WindowGlass` / `M_Sheer_Linen` | 窗玻璃 / 白纱 | — / linen 贴图 | 均 BLEND；玻璃 alpha 0.07；纱 alpha 0.27 |
| `M_MainLightGlow` / `M_FloorLampGlow` | 吊灯球罩 / 落地灯罩 | 常量 / linen 贴图 | 发光暖白；运行时接管 emissive |
| `M_TV_Screen` | 仅 `Device_TV_Screen` | 无 | 近黑、rough 0.16、metallic 0.25；无 emission；关闭态 |
| `M_AC_Body` / `M_AC_Vent` / `M_AC_LED` | 空调 / 出风口 / LED 屏 | 常量 / 常量 / 原创 `ac_display.jpg` | 白色缎面机壳；`24°C AUTO` 冷白显示 |
| 其余 | 黄铜/古铜/黑金属/踢脚/毛毡/书页/布面/蜡/扩香瓶/橄榄等 | 常量 Principled | 金属 metallic=0.75–1.0，rough 0.26–0.40 |

完整材质名（56）：
`M_WoodFloor_OakHerringbone, M_Wall_Plaster_Ivory, M_Metal_Black, M_CoveGlow_Warm, M_Skirting_WarmWhite, M_WindowGlass, M_Stone_Travertine, M_Metal_DarkBronze, M_Wood_Walnut, M_SlatBacking_Felt, M_Metal_Brass, M_Fabric_LinenOatmeal, M_Sheer_Linen, M_TV_Screen, M_TV_Frame_Graphite, M_TV_Body, M_AC_LED, M_AC_Body, M_AC_Vent, M_Metal_BrassBrushed, M_MainLightGlow, M_FloorLampGlow, M_EntryGlow_Warm, M_Art_QuietArch, M_Fabric_BoucleCream, M_Leather_Cognac, M_Art_Solstice, M_Rug_WoolOatmeal, M_Rug_FringeYarn, M_Fabric_Kilim, M_Fabric_LinenOlive, M_Fabric_LinenRust, M_Fabric_WaffleTerracotta, M_BookPages, M_BookCloth_Charcoal, M_Book_QuietForm, M_BookCloth_Rust, M_Book_Terra, M_BookCloth_Olive, M_Book_Materia, M_Ceramic_Cream, M_CandleWax, M_CandleWick, M_Ceramic_Rust, M_Ceramic_Olive, M_DiffuserGlass, M_ReedStick, M_SpeakerFabric, M_DriedStem, M_EucalyptusLeaf, M_OliveLeaf, M_OliveFruit, M_Soil, M_Pebble, M_Leaf_FiddleFig, M_Bark_FiddleFig`

**UV 与法线：** 地板/墙面/木饰面/布艺使用米制三平面/平面投影；窗帘为参数化褶皱 UV；地毯与挂画为 0..1；TV 屏幕严格 0..1；叶片 0..1；车削器物使用环形 UV 或盒式投影。所有法线/UV 均已校验存在；带法线贴图的对象随 GLB 导出切线（`export_tangents=True`）。车削封盖的 n-gon 网格在导出时出现 "Could not calculate tangents" 警告（这些对象无 normal map，不影响渲染）；带法线贴图的主体网格切线正常。

---

## 5. 贴图、HDRI 与许可（CC0 + 原创）

**许可：所有 Poly Haven 素材均为 CC0 1.0 Universal**（无需署名；此处仍完整记录作者/来源）。许可说明：<https://polyhaven.com/license>。原始下载缓存与 URL/MD5 记录：`tools/blender/room/sources/polyhaven_manifest.json`；最终贴图与修改说明：`tools/blender/room/texture_manifest.json`。全部由 `fetch_assets.py` 从 Poly Haven 官方 API / CDN 下载（`api.polyhaven.com`、`dl.polyhaven.org`），无未授权图片。

### 5.1 Poly Haven 源资产（CC0 1.0）

| 资产 ID | 名称 | 作者（原文） | URL | 实拍尺寸 | 在本项目中的用途 / 修改 |
|---|---|---|---|---|---|
| `herringbone_parquet` | Herringbone Parquet | Jenelle van Heerden (Processing); Sergej Majboroda (Photography) | https://polyhaven.com/a/herringbone_parquet | 3.4×3.4 m | 地板 diffuse/normal/rough；重着色为油饰中深橡木，roughness 重映射 0.36–0.56，叠加油润大尺度变化 |
| `walnut_veneer` | Walnut Veneer | Jenelle van Heerden (All) | https://polyhaven.com/a/walnut_veneer | 1.8×1.8 m | 胡桃木饰面/格栅/柜体/门套；压暗再着色为深胡桃；树皮贴图由同源木纹加深强化 |
| `beige_wall_001` | Beige Wall 001 | Dimitrios Savva (Photography); Rico Cilliers (Processing) | https://polyhaven.com/a/beige_wall_001 | 3.0×3.0 m | 墙面法线/粗糙度/微肌理来源；漫反射重做为暖象牙灰泥（加入程序化石灰水洗+抹刀纹） |
| `curly_teddy_natural` | Curly Teddy Natural | colormass (Photography); Rico Cilliers (Processing) | https://polyhaven.com/a/curly_teddy_natural | ~0.336×0.331 m | 沙发 bouclé；重着色暖象牙；1K normal；roughness 重映射至哑光毛圈 |
| `rough_linen` | Rough Linen | colormass (Photography); Rico Cilliers (Processing) | https://polyhaven.com/a/rough_linen | ~0.271 m | 窗帘/灯罩/亚麻抱枕；重着色燕麦、橄榄、陶土；1K normal/rough |
| `hessian_380` | Hessian 380 | colormass (Photography); Rico Cilliers (Processing) | https://polyhaven.com/a/hessian_380 | ~0.274 m | 地毯与 Kilim 的织底/法线/粗糙度；经原创图案叠加与重着色 |
| `fabric_leather_01` | Fabric Leather 01 | Rob Tuytel (All) | https://polyhaven.com/a/fabric_leather_01 | 0.40×0.40 m | 休闲椅/皮革抱枕；提亮为干邑焦糖；roughness 重映射至缎面皮革 |
| `waffle_pique_cotton` | Waffle Pique Cotton | colormass (Photography); Rico Cilliers (Processing) | https://polyhaven.com/a/waffle_pique_cotton | ~0.28 m | 搭毯/小抱枕；由黄重着色为赤陶；1K 三图 |

### 5.2 HDRI（CC0 1.0，2K HDR，Equirectangular）

| 槽位 | 文件 | 资产 ID | 作者 | 来源 | 大小 / MD5 | 说明 |
|---|---|---|---|---|---|---|
| day | `public/assets/hdri/day.hdr` | `garden_nook` | Dimitrios Savva (Photography); Jarod Guest (Processing) | https://polyhaven.com/a/garden_nook | 7,279,910 B；`99142053fd20c3fdba96cbde5cdafe11` | 有院树/草坪/蓝天；运行时 `backgroundRotation.y≈0.72` 时窗景见树与草坪；预览用 Blender 映射 rot=45° 近似同景 |
| night | `public/assets/hdri/night.hdr` | **`rogland_clear_night`** | Greg Zaal (All) | https://polyhaven.com/a/rogland_clear_night | 6,838,156 B；`bd652268098521c5fd23e9fd1a4368b0` | **lead 最终替换**：星空银河+山脊剪影，较 `qwantani_moonrise_puresky` 更暗、夜氛围更足；运行时 rotation≈0.3 与预览 rot=18° 对齐；已同步 `fetch_assets.py` 与本表 |

> 原始选择的 `qwantani_moonrise_puresky` 因运行时窗景偏亮已由 lead 换为 `rogland_clear_night`；`night.hdr` 现文件哈希与 Poly Haven API 2K 版本一致（`bd65…`）。请勿在重新运行 `fetch_assets.py` 时下载旧夜景：脚本已改为 `rogland_clear_night`。

### 5.3 原创程序化贴图 / 图案（项目自有，无第三方版权）

| 文件（`public/assets/room/textures/`） | 内容 | 生成方式 |
|---|---|---|
| `wall_plaster_diffuse.jpg` | 暖象牙石灰水洗墙面（可平铺） | `prepare_textures.py`：周期噪声抹刀纹 + 暖色渐变 + `beige_wall_001` 高频灰泥微肌理 |
| `travertine_diffuse/normal/rough.jpg` | 洞石：奶油底、横向层理、矿物细脉、孔洞 | 周期/各向异性噪声 + 孔洞 mask + 高度→法线 原创 |
| `rug_diffuse.jpg`；`rug_normal/rough.jpg` | 「Dune」燕麦手工羊毛地毯：淡陶土/橄榄/奶油色域、流线型凹凸纹、圆角双线边框、selvedge；hessian 织底 | 原创设计 + hessian 织纹；normal/rough 由 hessian 派生的打结绒面 |
| `kilim_diffuse.jpg` | Kilim 抱枕：同心阶梯菱形、角花、锯齿线、跑针点；赤陶/橄榄/奶油/驼/炭 | 原创几何图案 + hessian 织底 |
| `art_main_diffuse/normal.jpg` | 主挂画《Solstice》：赤陶/橄榄/赭石/炭黑抽象构图，厚涂笔触、刮痕、帆布纹、impasto 法线 | 原创程序化绘画（确定性种子 601–699） |
| `art_entry_diffuse/normal.jpg` | 玄关画《Quiet Arch》：橄榄拱、赤陶日轮、墨线地平线 | 原创程序化绘画 |
| `room-tv-art.jpg`（`docs/previews/`，**仅预览**） | TV 预览画面《Afterglow》：暮色山湖、暖光日落 | 原创；**不嵌入 GLB**；GLB 中 TV 为关闭黑屏，运行时由 `tvShader` 接管 |
| `book_materia.jpg` / `book_quietform.jpg` / `book_terra.jpg` | 3 本原创画册/艺术书封面（MATERIA / QUIET FORM / TERRA） | PIL 版式 + 纸纹；书名/出版社均为虚构原创 |
| `leaf_diffuse.jpg` | 琴叶榕叶片：深绿渐变、浅色主脉、9 对侧脉、斑驳、叶缘黄化 | 原创程序化 |
| `ceramic_cream/rust/olive_diffuse.jpg` | 炻器/釉面：奶油哑光、锈红釉、橄榄釉；铁斑、釉流、细颗粒 | 原创程序化 |
| `bark_diffuse/normal/rough.jpg` | 琴叶榕树皮：由 CC0 胡桃木纹压暗、强化纵向裂纹 | 修改自 `walnut_veneer`（CC0） |
| `ac_display.jpg` | 空调 LED 显示：`24°C AUTO` 冷白 + 风扇弧线 | 原创（`build_ac_display`，`prepare_textures.py`） |
| `fringe_diffuse.jpg` | 流苏纱线备用贴图 | 原创；GLB 中流苏改用常量纱线材质（未嵌入此图） |
| `linen_olive_diffuse.jpg` / `linen_rust_diffuse.jpg` | 亚麻抱枕重着色 | 修改自 `rough_linen`（CC0） |
| `book_*` 等 | 见上 | 原创 |

字体说明：书封仅使用本机 Windows 字体（Georgia / Bahnschrift / Segoe UI Light）进行栅格化，生成后的位图为原创版式的一部分；未打包/分发字体文件。所有原创贴图由脚本确定性生成，可重现。

---

## 6. 预览图（Cycles，从 GLB 重新导入渲染）

> 预览不是软件运行截图；与运行时 WebGL 的灯光、色调映射、HDRI `backgroundIntensity`、TV shader 不同。运行时以 lead 的浏览器实机验收为准。预览脚本：`tools/blender/room/render_previews.py`。渲染器：Blender 4.5.12 LTS Cycles，OptiX GPU，AgX（Medium High Contrast），OIDN 降噪，Fog Glow 轻微辉光。

| 文件 | 分辨率 | 内容 / 机位 |
|---|---|---|
| `docs/previews/room-day.png` | 1600×1000 | 日景主视角；复刻运行时 `ROOM_CAMERA`：pos `[3.1,2.0,3.35]`、target `[-0.4,1.05,-0.9]`、垂直 FOV 45°。可见人字拼地板、bouclé 沙发背/搭毯/抱枕、窗景、窗帘、吊灯、格栅电视墙+TV+AC、悬浮柜、绿植、皮椅、边几、地毯、茶几与桌面陈设 |
| `docs/previews/room-night.png` | 1600×1000 | 夜景同机位；`rogland_clear_night` 山脊夜窗；吊灯/落地灯/柜底灯/天花槽灯/玄关暖光；TV 预览画面；整体暖光低照度氛围 |
| `docs/previews/room-detail-sofa-day.png` | 1400×900 | 从电视侧回看沙发正面：5 个抱枕、坐垫/靠包、搭毯、布艺微肌理、窗景、入口门套与壁灯、落地灯、茶几陈设、地毯 |
| `docs/previews/room-detail-art-day.png` | 1280×820 | 右墙：原创画《Solstice》、胡桃木画框+黄铜内条、焦糖皮椅（4 条胡桃木外撇腿+黄铜脚套）、洞石边几与书/杯 |
| `docs/previews/room-detail-tv-day.png` | 1280×820 | 电视墙细部：格栅/黄铜收边、TV 屏幕与边框、移动后的壁挂 AC（24°C AUTO LED、出风口）、悬浮柜与桌面摆件（书、陶瓶、橄榄枝、碗、扩香器、音箱、高陶瓶） |
| `docs/previews/room-detail-window-day.png` | 1280×820 | 窗墙：3 分格黑框窗、石材窗台、厚帘/白纱、窗景 HDRI、落地灯、琴叶榕、玄关挂画/壁灯、吊灯球罩 |
| `docs/previews/room-tv-art.jpg` | 1600×900 | 预览专用 TV 画面《Afterglow》（不嵌入 GLB） |

**预览状态说明（重要）：**
1. **窗帘**：GLB 交付为闭合基准（`scale=1`）。预览中通过 `Curtain_Left/Right.scale.y = 0.18+0.82*(1-0.65) = 0.467`（Blender 本地 Y = Three 本地 Z）模拟 **open=0.65**，以展示窗景；运行时按实际 open 状态缩放即可。白纱为静态完整宽度，预览中 alpha 调至 0.19（日）/隐藏（夜）。
2. **夜景白纱**：Cycles 中大面积薄纱受室内光散射后会把深蓝 HDRI 洗成浅蓝灰，因此 **仅夜景预览隐藏 `Sheer_Curtain`**；GLB 仍完整包含它。运行时若也出现泛白，可降低纱 alpha/不透明度或按 lead 方案降低 HDRI backgroundIntensity。
3. **TV 画面**：预览中给 `M_TV_Screen` 临时接入《Afterglow》发光贴图（并降低镜面反射）；GLB 本体保持关闭态、无 emission，运行时由 `tvShader` 替换材质。
4. **灯罩/灯带**：预览提高 `M_MainLightGlow`（日 11 / 夜 30）、`M_FloorLampGlow`（日 6 / 夜 18）等发光强度并加入点光/面光/环境补光；运行时由 `Lighting.tsx` 驱动，强度不同属正常。
5. **夜景世界强度**：预览 `cam_strength=0.82 / env=0.028`（rogland 本身较暗）；运行时由 lead 设 `backgroundIntensity`。
6. 细节图使用额外暖白补光/洗墙光以展示材质与陈设，非运行时灯光数量。

---

## 7. 校验记录

校验脚本：`tools/blender/room/validate_room.py`（不依赖 Blender/Three，纯 Python 解析 GLB；Pillow 用于嵌入图像尺寸与 ORM 通道检查）。
结果 JSON：`tools/blender/room/validation_report.json`。**43/43 项通过。**

关键断言（详见 JSON）：

- 容器：`glTF` v2；长度一致；无外部 buffer/image URI；**无 animation / camera / light / skin / Draco**。
- 节点：8 个必选交互节点齐全；全 126 个节点命名符合分类；无 `tmp_*`/默认名。
- 材质：`M_MainLightGlow`、`M_FloorLampGlow`、`M_TV_Screen`、`M_WindowGlass`、`M_Sheer_Linen` 齐全；灯罩 emissive 非零；TV 关闭；玻璃/纱 alphaMode=BLEND 且双面。
- 锚点：`Device_CeilingLight`、`Device_FloorLamp`、`Device_AC`、`Curtain_Left/Right` 节点平移与预期一致（≤2 mm）；窗帘 rotation/scale 为恒等。
- 窗帘：本地 Z 跨度 2.044 / 2.043 m，本地 Y 下落 3.02 m；闭合世界 Z 范围 `[-3.175,-1.116]` / `[-1.163,0.894]`，底 Y=0.04。
- TV 屏幕：尺寸 1.72×0.97、中心 `(-0.55,1.66,-3.225)`、z 平面恒定；UV min/max 严格 (0..1)；法线平均 nz=1.0；仅用 `M_TV_Screen`。
- AC：子树包围盒 `X[0.425,1.475], Y[2.49,2.79], Z[-3.45,-3.204]`，中心 `(0.95,2.64,-3.327)`，正面朝 +Z；右墙旧位置无 AC 网格。
- 关键家具/软装/植物/画作节点 35 项全部存在；三角面 212,684；GLB 34.57 MB；全场景包围盒覆盖 X[-4.99,4.06], Y[-0.06,3.34], Z[-3.58,4.00]。
- 图像：47 张全部嵌入（含 MIME），抽查 ORM：R=255 / G=roughness（如地板 96.8、bouclé 231.1、墙 226.7；0–255）/ B=255，metallicFactor=0 → 金属度正确为 0；主要贴图 diff/normal/rough 均被引用。
- 嵌入图像尺寸抽查：木地板 2048²；bouclé 2048²/1K normal+rough；地毯 2048²；挂画 1200×1488；THDRI 未嵌入 GLB（由运行时加载）。
- 重导入：预览脚本每次从导出的 GLB 重新导入后渲染（Blender glTF importer 成功），验证可加载、贴图齐全、材质/节点可用。

`validate_room.py` 输出摘要：
```
TOTAL: 43/43 checks passed; 212,684 tris, 34.57 MB, 56 materials, 47 embedded images
```

---

## 8. 复现步骤

环境：Windows；Blender 4.5.12 LTS 位于 `.tools/blender/blender.exe`；Node/Python 可用；Pillow/numpy 使用 bundled Python：
你本机的 Python 解释器（下称 `<py>`；本项目使用 Python 3.12 及 Pillow/numpy 等，见 `tools/blender/room/requirements.txt` 或对应说明）。所有命令在仓库根目录运行。

```powershell
# 1) CC0 素材（缓存于 tools/blender/room/sources/；HDRI 写入 public/assets/hdri/）
python tools/blender/room/fetch_assets.py

# 2) 处理/生成最终贴图（确定性随机种子）
& "<py>" tools/blender/room/prepare_textures.py

# 3) 程序化建模 → 导出 GLB（约 5 s）
& ".tools\blender\blender.exe" -b -P tools/blender/room/build_living_room.py

# 4) 校验（43 项断言 → validation_report.json）
& "<py>" tools/blender/room/validate_room.py

# 5) 预览（可选；需要 GPU/OptiX；无 GPU 可改 render_previews.py 的 cycles.device）
& ".tools\blender\blender.exe" -b -P tools/blender/room/render_previews.py -- --mode day --preset hero --res 1600x1000 --samples 128
& ".tools\blender\blender.exe" -b -P tools/blender/room/render_previews.py -- --mode night --preset hero --res 1600x1000 --samples 128
& ".tools\blender\blender.exe" -b -P tools/blender/room/render_previews.py -- --mode day --preset detail_sofa --res 1400x900 --samples 96
& ".tools\blender\blender.exe" -b -P tools/blender/room/render_previews.py -- --mode day --preset detail_art --res 1280x820 --samples 96
& ".tools\blender\blender.exe" -b -P tools/blender/room/render_previews.py -- --mode day --preset detail_tv --res 1280x820 --samples 96
& ".tools\blender\blender.exe" -b -P tools/blender/room/render_previews.py -- --mode day --preset detail_window --res 1280x820 --samples 96
```

脚本清单：

| 文件 | 作用 |
|---|---|
| `tools/blender/room/fetch_assets.py` | 下载 8 个 CC0 贴图资产（2K diffuse/normal/rough + AO）与 2 个 2K HDRI；写 `sources/polyhaven_manifest.json` |
| `tools/blender/room/prepare_textures.py` | 重着色/重映射 CC0 贴图；原创生成灰泥、洞石、地毯、Kilim、挂画、书封、叶片、釉面、树皮、TV 预览画、LED 屏；写 `texture_manifest.json` |
| `tools/blender/room/roomlib.py` | 通用 Blender 工具：材质节点、倒角盒、车削、曲线管、UV、合并、几何/变换辅助 |
| `tools/blender/room/materials.py` | 56 材质构建与锚点定义 |
| `tools/blender/room/arch.py` | 地板/墙/顶/窗/门洞玄关/踢脚/TV 格栅墙/顶槽灯 |
| `tools/blender/room/fixtures.py` | 窗帘、电视、AC、吊灯、落地灯、玄关壁灯与挂画 |
| `tools/blender/room/furniture.py` | 沙发、茶几、休闲椅、悬浮电视柜、边几、主挂画 |
| `tools/blender/room/decor.py` | 地毯/流苏、抱枕、搭毯、书、花器/器皿、干枝、琴叶榕 |
| `tools/blender/room/build_living_room.py` | 组装场景，导出 GLB + `living_room_source.blend` + `build_info.json` |
| `tools/blender/room/render_previews.py` | 重新导入 GLB，配置 HDRI/相机/灯光/材质并输出预览 |
| `tools/blender/room/validate_room.py` | 纯 Python GLB 校验 → `validation_report.json` |
| `tools/blender/room/build_info.json` | 构建对象/材质/评估面数/锚点/耗时 |
| `tools/blender/room/texture_manifest.json`、`sources/polyhaven_manifest.json` | 贴图与来源审计 |

导出参数（`build_living_room.py`）：`export_format='GLB'`, `use_selection=True`, `export_yup=True`, `export_apply=True`, `export_tangents=True`, `export_animations=False`, `export_cameras=False`, `export_lights=False`, `export_materials='EXPORT'`, `export_extras=True`, `export_image_format='AUTO'`, `export_draco_mesh_compression_enable=False`, 无外部贴图/无动画。设备根节点带 `extras.anchor_three`、`device` 等元数据；窗帘带 `pivot_three` / `extends_three`。

---

## 9. 已知限制与运行期注意事项

1. **AC 位置**：最终在电视墙右侧（非 SPEC 原右墙位置）；请以 `anchors.ts` 更新后的 `ac_main` 与本文档 §2 为准。旧右墙位置无 AC 网格。AC 后部嵌入格栅/墙至 z=−3.45 以模拟贴墙安装，正面出风口/LED 位于 z≈−3.20 之前；因此包围盒深度约 0.245 m（机身本体 0.22 m + 出风口/饰件凸出）。
2. **窗帘闭合基准**：GLB 中厚帘 `scale=1` 为闭合；需要 `open` 状态时按契约缩放 `scale.z`。窗帘在 `x≈−3.70..−3.52`，左/右在 z≈−1.16 附近轻微交叠（闭合覆盖完整窗宽，属预期）。预览中 65% 开启仅为展示窗景。
3. **`Sheer_Curtain` / `Window_Glass` 透明排序**：均为 `BLEND`。运行时 `RoomModel` 已设 `depthWrite=false`；如出现透明排序/泛白，可降低纱 alpha 或隐藏玻璃（契约允许省略玻璃）。预览夜景隐藏白纱以保留深蓝 HDRI（见 §6）。
4. **TV 屏幕**：GLB 内仅屏面节点 + `M_TV_Screen`，关闭黑屏；`Device_TV_Screen` 位于世界原点节点（mesh 顶点世界坐标），不是 Empty 根；运行时按名称替换材质即可。屏幕平面 z=−3.225，锚点 focus 预期 z≈−3.19（偏差 3.5 cm，在允许范围内）。
5. **材质扩展**：仅使用 `KHR_materials_clearcoat`（`M_DiffuserGlass` 上 coat=0.6）与 `KHR_materials_emissive_strength`（3 个自发光辅材）。Three.js GLTFLoader 原生支持；不需要 Draco/KTX2/transmission。灯罩 `M_MainLightGlow`/`M_FloorLampGlow` 的 emissive 已烘焙基准；运行时按名称覆盖颜色/强度。
6. **切线**：车削 n-gon 封盖对象（花瓶、黄铜件、灯罩等）未导出 tangent（导出警告）；这些对象没有 normal map，Three 会按默认几何法线渲染；带法线贴图的墙/地/木/布/皮/石/画均有切线。若未来给这些对象加法线贴图，需先三角化封盖。
7. **无碰撞/骨架**：未声明碰撞体、LOD、门扇开合或人物座位代理；人物与家具的避让由运行时路径/位置处理。沙发中央留空、无脚凳；`z≈1.95` 通道、入口与 `P_front` 区域净空（见 §2.3）。
8. **贴图打包**：ORM 由 Blender glTF 导出器转为 PNG（体积略大于 JPEG 源），使 GLB 约 34.6 MB；仍在 15–60 MB 预算内。若需更小体积，可将 roughness 贴图改用 1K 或减少次要 diffuse 分辨率；当前保留画质优先。
9. **贴图平铺**：墙面/木纹/地板为真实尺度平铺；大面墙可观察细微重复，灰泥变化已压低对比。书封字体为 Windows 系统字体栅格化（不随包分发）。
10. **预览差异**：预览使用 Cycles + AgX + 多点暖光 + 提高灯罩发光 + TV 预览画面 + 65% 开帘 + 夜景隐藏白纱；不等同于 WebGL 实机画面。实机亮暗/夜间窗景由 lead 的 `Lighting.tsx` 参数（`backgroundIntensity` 等）控制。
11. **性能**：212,684 tris / 56 materials / 47 textures 对 RTX 5050 级别桌面 GPU 属中度；实测浏览器 FPS 由 lead E2E 负责，本报告不虚报。材质数量偏多（每个软装/器皿独立材质），若移动端需优化可合并纯色材质或烘焙。 
12. **HDRI 来源**：`night.hdr` 由 lead 最终替换为 `rogland_clear_night`；本文档、`fetch_assets.py`、`polyhaven_manifest.json` 已同步。若有人重新运行旧版 fetch 脚本，请使用当前版本（`HDRIS['night']='rogland_clear_night'`）。
13. **未改动范围**：未修改 `src/**`、`package.json`、`docs/ASSET_SPEC.md`、`docs/ENGINEERING_AUDIT.md`；未执行 git commit/push/tag；不安装系统级软件/不改 PATH/注册表。`public/assets/room/smoke-room.glb` 为他人运行时测试产物，不属本交付。

---

## 10. 变更与冻结记录

| 时间（Asia/Shanghai） | 版本 / 变更 |
|---|---|
| 2026-12-18 ~12:28 | v1 可用 GLB 导出并交付联调（34.8 MB；126 nodes；AC 在电视墙；214k+ tris） |
| 2026-12-18 ~12:33 | v2 美术迭代：AC 最终布局核验、休闲椅改为 4 条胡桃木外撇腿+黄铜脚套（移除星形底座+多余脚垫）、靠包高度降至约 0.86–0.89 露出抱枕、第 4 抱枕换干邑皮革、地板/搭毯降饱和、窗帘默认预览开至 65%、夜景重调光、TV 屏幕反射调整 |
| 2026-12-18 ~12:40 | 修复 AC 导风条临时命名（`Fixture_AC_Louver_*`）；重新导出 GLB（34.57 MB，212,684 tris）；`validate_room.py` 43/43 通过 |
| 2026-12-18 ~12:44 | lead 将 `night.hdr` 替换为 `rogland_clear_night`；同步 `fetch_assets.py`、来源 manifest、夜景预览与文档 |
| 2026-12-18 ~12:45 | **最终版已冻结**：GLB SHA-256 `359274100b2cedf9022f62cb0e7c681dfb30eacf9d8e643d5bf8ca4137eedc7f`；节点/锚点/几何不再改动 |

**交付签署：** room-assets · AI Super Butler G1 · 2026-12-18
