# 第三方资产来源与许可汇总（G1）

> 详细清单（逐贴图作者、URL、MD5、修改说明）见 [`docs/ASSETS_ROOM.md`](ASSETS_ROOM.md) §5 与 [`docs/ASSETS_PERSON.md`](ASSETS_PERSON.md)；原始下载记录见 `tools/blender/room/sources/polyhaven_manifest.json`、`tools/blender/room/texture_manifest.json`。  
> 本文件为交付审核用的快速索引。所有外部资产均为 **CC0 1.0 Universal** 或 **SIL OFL 1.1**；没有使用 Mixamo、版权模型、未授权图片或未确认商业使用条件的素材。

## 1. 许可总览

| 资产/组件 | 来源 | 作者 | 许可 | 分发位置 |
|---|---|---|---|---|
| 客厅场景模型、材质、UV、灯光布置、软装、原创贴图 | 项目原创（Blender 4.5.12 程序化制作） | AI Super Butler G1 团队 | 项目 MIT | `public/assets/room/living-room.glb`（内嵌贴图）、`public/assets/room/textures/` |
| 人物模型、骨骼、蒙皮、5 段动画、贴图 | 项目原创（Blender 4.5.12 程序化制作；未使用任何外部人物/动作资产） | AI Super Butler G1 团队 | 项目 MIT | `public/assets/character/person.glb` |
| 木地板/胡桃木/墙面/布艺/皮革等 PBR 源贴图 | Poly Haven（8 个 CC0 素材，经 `prepare_textures.py` 重着色/重映射/合成） | 见 `ASSETS_ROOM.md` §5.1 | **CC0 1.0** | 源图在 `tools/blender/room/sources/`（缓存），成品嵌入 GLB；`public/assets/room/textures/` 保留 |
| 日间 HDRI `garden_nook` | Poly Haven | Dimitrios Savva (Photography); Jarod Guest (Processing) | **CC0 1.0** | `public/assets/hdri/day.hdr` |
| 夜间 HDRI `rogland_clear_night` | Poly Haven | Greg Zaal (All) | **CC0 1.0** | `public/assets/hdri/night.hdr` |
| 地毯、挂画、书封、洞石/装饰细节等 | 项目原创程序化纹理 | AI Super Butler G1 团队 | 项目 MIT | 嵌入 GLB / `public/assets/room/textures/` |
| UI 字体 Manrope | Fontsource / Google Fonts | Manrope 项目作者 | **SIL OFL 1.1** | `node_modules/@fontsource-variable/manrope`，打包进 `dist` |
| UI 字体 Instrument Serif | Fontsource / Google Fonts | Instrument 项目作者 | **SIL OFL 1.1** | `node_modules/@fontsource/instrument-serif`，打包进 `dist` |
| 运行时开源依赖（React、Three.js、R3F、Drei、Zustand、Vite 等） | npm registry | 各项目作者 | MIT / ISC / BSD 等（见各包 LICENSE） | `node_modules/`（不入库） |

- 项目代码与原创资产许可：根目录 [`LICENSE`](../LICENSE)（MIT）。
- Poly Haven 许可说明：<https://polyhaven.com/license>（CC0：可复制、修改、商用，无需署名；本项目仍完整记录作者与来源）。
- 字体 SIL OFL 1.1：<https://openfontlicense.org/>（可随软件嵌入/再分发，不得单独出售字体）。

## 2. Poly Haven 素材索引

| 类型 | 素材 ID | 项目用途 | 来源 URL |
|---|---|---|---|
| HDRI | `garden_nook` | 日间环境光与窗外庭院树景 | https://polyhaven.com/a/garden_nook |
| HDRI | `rogland_clear_night` | 夜间环境光与窗外星空/山脊 | https://polyhaven.com/a/rogland_clear_night |
| PBR 贴图 | `herringbone_parquet` | 人字拼橡木地板（重着色为中深橡木） | https://polyhaven.com/a/herringbone_parquet |
| PBR 贴图 | `walnut_veneer` | 电视墙格栅 / 电视柜 / 家具木饰面 | https://polyhaven.com/a/walnut_veneer |
| PBR 贴图 | `beige_wall_001` | 暖白/米灰灰泥墙面 | https://polyhaven.com/a/beige_wall_001 |
| PBR 贴图 | `curly_teddy_natural` | 沙发 bouclé 布艺 | https://polyhaven.com/a/curly_teddy_natural |
| PBR 贴图 | `rough_linen` | 亚麻窗帘 / 灯罩 / 抱枕 | https://polyhaven.com/a/rough_linen |
| PBR 贴图 | `hessian_380` | 地毯/编织细节 | https://polyhaven.com/a/hessian_380 |
| PBR 贴图 | `fabric_leather_01` | 干邑色休闲椅 / 皮革抱枕 | https://polyhaven.com/a/fabric_leather_01 |
| PBR 贴图 | `waffle_pique_cotton` | 搭毯华夫格织物 | https://polyhaven.com/a/waffle_pique_cotton |

> 所有贴图经 `tools/blender/room/prepare_textures.py` 做色调/粗糙度调整或合成（原始素材仍为 CC0）；成品贴图在 GLB 内嵌（47 张图像），无运行时外部贴图 URI。`night.hdr` 原候选 `qwantani_moonrise_puresky` 已弃用并替换为 `rogland_clear_night`，下载脚本/清单/文档已同步。

## 3. 原创资产声明

- **客厅**：全部几何（建筑、家具、灯具、植物、窗帘、空调、装饰）由 `tools/blender/room/build_living_room.py` 在 Blender 4.5.12 中程序化建模；`living-room.glb` 为最终导出。未使用外部 3D 模型、扫描资产、付费素材或 AI 生成图片冒充实景/截图。未确认商业使用条件的资产为零。
- **人物**：`tools/blender/person/**` 程序化生成，100% 原创；未下载/使用任何外部角色或动作捕捉数据；角色为虚构数字人，不关联真实人物/IP。详见 `docs/ASSETS_PERSON.md`。
- **图片与截图**：`docs/previews/` 下的 `room-*.png/jpg` 与 `person-*.png` 为 Blender Cycles 制作预览（非软件运行截图）；`docs/screenshots/` 下的 13 张 PNG 为真实 Chrome（RTX 5050 / WebGL）运行截图，由 `scripts/capture-screenshots.mjs` 采集，清单见 `docs/screenshots/capture-manifest.json`。TV 预览图《Afterglow》为项目原创，仅用于 Blender 预览，不嵌入 GLB。

## 4. 资产指纹与校验

| 文件 | 大小 | SHA-256 | 校验 |
|---|---|---|---|
| `public/assets/room/living-room.glb` | 34,567,188 B（32.97 MiB） | `359274100b2cedf9022f62cb0e7c681dfb30eacf9d8e643d5bf8ca4137eedc7f` | `scripts/validate-assets.mjs` 29/29 通过；Blender 侧 `validate_room.py` 43/43 通过（`tools/blender/room/validation_report.json`） |
| `public/assets/character/person.glb` | 3,930,028 B（3.75 MiB） | `9dd8ae136b0538cd70dd4f2468b4a2574546e46bfffc60a40215589590bb7c73` | `scripts/validate-assets.mjs` 通过；人物侧 `validate_person.py` 33/33、Three Mixer 校验 33/33（见 `ASSETS_PERSON.md`） |
| `public/assets/hdri/day.hdr` | 7,279,910 B | MD5 `99142053fd20c3fdba96cbde5cdafe11` | Poly Haven 2K 原文件 |
| `public/assets/hdri/night.hdr` | 6,838,156 B | MD5 `bd652268098521c5fd23e9fd1a4368b0` | Poly Haven 2K 原文件（rogland_clear_night） |

> 资产哈希以 2026-12-18 最终冻结文件为准；最终校验结果保存在 `docs/asset-validation.json`。
