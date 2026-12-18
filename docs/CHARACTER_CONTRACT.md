# 人物资产运行时契约 — `Person_Main`（G1）

> 适用资产：`public/assets/character/person.glb`（3,930,028 bytes / 3.75 MiB，SHA-256 `9DD8AE136B0538CD70DD4F2468B4A2574546E46BFFFC60A40215589590BB7C73`）。
> 本文所有数值来自实际导出的 GLB：`tools/blender/person/validate_person.py`（结构）、`check_three_mixer.mjs`（真实 Three.js `GLTFLoader` + `AnimationMixer`）与 `measure_poses.py`（Blender 蒙皮后网格逐帧测量）。原始数据见 `tools/blender/person/person.validation.json`、`person.three-check.json`、`pose_metrics.json`。
> 资产为 **100% 原创程序化制作**，无第三方模型/贴图；来源与许可见 `docs/ASSETS_PERSON.md`。

---

## 1. 坐标、朝向、尺寸

| 项 | 值 |
|---|---|
| 单位 | 米（1 unit = 1 m），`scene.scale = 1` |
| 上方向 | **+Y**（glTF / Three.js） |
| 默认朝向 | **面向 +Z**（鼻尖、鞋尖朝 +Z） |
| 原点 | 根节点 `Person_Main` 位于世界原点 `(0, 0, 0)`，无旋转、无缩放 |
| 脚底 | **y = 0**；全部 5 段动画逐帧蒙皮后最低点 `min_y = 0.0000`（无陷地、无悬空；Sit / SitIdle / StandUp 脚底恒为 0） |
| 身高 | **1.751 m**（绑定姿态包围盒 y ∈ [0, 1.7511]）；Idle 动态范围 y ∈ [0, 1.7455]；Sit 坐姿头顶 y ≈ 1.439 |
| 绑定姿态包围盒（Three.js） | x ∈ [-0.2759, +0.2759]，y ∈ [0, 1.7511]，z ∈ [-0.1273, +0.1840] |
| 绑定姿态深度 | 鞋尖 z = +0.184，后脑/发髻 z = -0.127 |
| 体重/比例 | 约 7.2 头身；肩宽（含针织）≈ 0.48 m；坐姿髋宽 ≈ 0.35 m |
| Blender 制作坐标 | `Three(x, y, z) = Blender(x, z, -y)`；脚本内人物面向 Blender −Y；导出 `export_yup=True` 自动转换 |

**场景图（glTF 节点）**

```
Person_Main                 （根节点，唯一 scene root；armature 对象，无动画通道）
├─ Person_Body              （蒙皮网格容器；glTF 1 个 mesh / 19 个 primitives，每个 material 一个 primitive）
└─ Root                     （骨，位于原点，恒静止；子骨骼层级见 §2）
```

真实 Three.js `GLTFLoader` 加载后：
- `gltf.scene` 是 Group，唯一子节点为 `Person_Main`（`Object3D`）。请用
  `const root = gltf.scene.getObjectByName('Person_Main')` 或 `gltf.scene.children[0]` 移动/旋转人物。
- `Person_Body` 在运行时是 **Group**，其下是 **19 个 `SkinnedMesh`**（每个材质一个 primitive，共享同一套 22 关节 `Skeleton`）；`root.traverse(o => o.isSkinnedMesh)` 即可拿到全部。
- `AnimationMixer` 直接 `new THREE.AnimationMixer(gltf.scene)` 即可，clip 轨道路径匹配 `Person_Main` 下的骨骼。
- ⚠️ **骨骼名在运行时会被 Three.js 清洗**：glTF 节点名带点（`Thigh.L`、`UpperArm.R`…），`GLTFLoader` 会去掉点 → `ThighL`、`UpperArmR`。`Root / Hips / Spine / Chest / Neck / Head` 不变。若运行时按名取骨，请用去掉点的名字（`name.replace('.', '')`）。
- ⚠️ **动画会离开根节点原点达 0.58 m（Sit / StandUp 期间）**，超出绑定姿态包围球。请对所有 SkinnedMesh 设 **`frustumCulled = false`**（或按 §4 手动扩大 boundingSphere），否则在 `root = S` 播放 Sit 时可能被视锥剔除。

---

## 2. 骨架与蒙皮

- **1 skin / 22 joints**；每顶点最多 4 影响，权重归一化（所有 primitive 逐顶点校验 Σw = 1 ± 0.02）。
- `Root` 与 `Clavicle.L/R` 为结构骨（不直接承载权重）；其余 19 根为形变骨，对应 19 个 vertex group。
- **绑定姿态 = 自然站姿（手臂垂放、肘微屈）**，不是 A/T pose。脚本内全部以解析权重（按部位/关节轴平滑混合）绑定，无自动权重。

| 骨（glTF 名 / Three 运行时名） | 父骨 | 说明 |
|---|---|---|
| `Root` / `Root` | — | 恒静止，**无根运动** |
| `Hips` / `Hips` | Root | 唯一带位移动画的骨（Sit / StandUp 的前后+升降） |
| `Spine`、`Chest`、`Neck`、`Head` | Hips→…→Neck | 呼吸、前倾、转头 |
| `Clavicle.L/R`、`UpperArm.L/R`、`Forearm.L/R`、`Hand.L/R` | Chest→Clavicle→… | 行走摆臂 / 起坐时手撑大腿；手指无独立骨（手为整体） |
| `Thigh.L/R`、`Shin.L/R`、`Foot.L/R`、`Toe.L/R` | Hips→Thigh→… | 双腿全程 2-bone IK 解算；脚掌着地由脚踝目标与脚倾角保证 |

关节链（膝/踝）实际为：髋关节 `(±0.090, 0.920)`、膝 `(±0.090, 0.490)`、踝 `(±0.095, 0.090)`（Blender 坐标，米）。

---

## 3. 动画片段（Clip）契约

导出为 5 个独立 glTF animations，名称大小写精确如下（Three r187 实测 `gltf.animations.map(c => c.name)` 一致）：

| Clip | 时长 | 帧数 @30fps | 循环 / clamp | 起止姿态 | 根运动 |
|---|---|---|---|---|---|
| **Idle** | **3.0 s** | 91（0–90） | `LoopRepeat`，首尾完全一致 | 根节点原点站立 → 同一姿态；呼吸 + 轻微重心转移 + 头/手微动 | 无 |
| **Walk** | **1.0 s** | 31（0–30） | `LoopRepeat`，首尾完全一致 | 原地行走；t=0 左脚触地（左脚在前），t=0.5 右脚触地 | 无（原地） |
| **Sit** | **1.2 s** | 37（0–36） | **`LoopOnce`, `clampWhenFinished = true`**；末帧停在坐姿 | t=0：站在根节点前方 **+0.58 m** 的站姿（= Idle 首帧前移 0.58 m）；t=1.2：坐于坐垫、双手放大腿、双脚落地 | 无（根不动；位移全部在 Hips：向前 0.58→0.07 m，下降 0.33 m） |
| **StandUp** | **0.9 s** | 28（0–27） | **`LoopOnce`, `clampWhenFinished = true`**；末帧停在站姿 | t=0：= Sit 末帧（坐姿）；t=0.9：站在根节点前方 **+0.58 m** 的站姿（= Idle 首帧前移 0.58 m） | 无（根不动） |
| **SitIdle**（可选，已提供） | **3.2 s** | 97（0–96） | `LoopRepeat`，首尾完全一致；**首帧 = Sit 末帧** | 坐姿呼吸 / 头部微动 / 手指轻靠；双脚、臀部位置不动 | 无 |

补充：
- 每段动画 66 条通道（22 骨 × T/R/S），由 Blender 30 fps 逐帧烘焙后导出（`export_frame_step=1`）。`Root` 的通道为常量（逐 clip 实测最大偏移 **0**）；`Person_Main` 节点本身无动画通道。**三段循环动画接地/循环误差：网格顶点最大差 0.000000 m；骨骼 0 m。**
- **Walk 原地速度**：单步踝前后幅 0.185 m（步幅 0.37 m）；每 0.5 s 一步 → 建议运行时根节点移动速度 **0.74 m/s**（1.0 s 周期前进 0.74 m），可避免脚底打滑。步态：支撑相 60% / 摆动相 40%，摆动脚抬升 0.078 m，脚跟随重心左右转移 ±0.016 m。
- **Sit / StandUp 脚底固定**：两踝在整个过渡中固定于根节点局部 `x = ±0.095, z = +0.58, y = 0.090`（世界坐标见 §4），无滑步；脚掌外八 7°，脚掌贴地。
- **无缝衔接实测**（真实 Three.js Mixer 下骨骼世界坐标最大差，单位 m）：
  - `Sit` 首帧 vs `Idle` 首帧前移 +0.58 m：**0.00027**（亚毫米，来自 IK/FK 手臂闭合差）
  - `Sit` 末帧 vs `SitIdle` 首帧：**0.00000**
  - `Sit` 末帧 vs `StandUp` 首帧：**0.00000**
  - `StandUp` 末帧 vs `Idle` 首帧前移 +0.58 m：**0.00027**
- 建议 crossfade：`Idle↔Walk` 0.18–0.25 s；`Walk→Sit` 0.12–0.18 s；`Sit→SitIdle` 可 0 s 直接切（接缝严格一致）或 0.15 s；`SitIdle→StandUp` 0.12–0.18 s；`StandUp→Idle/Walk` 0.15–0.2 s。注意 `Sit`/`StandUp` 使用 `LoopOnce` + `clampWhenFinished`，并用 `mixer.addEventListener('finished', ...)` 或按 `clip.duration` 定时推进状态机。

### Three.js 接线参考

```ts
const gltf = await new GLTFLoader().loadAsync('/assets/character/person.glb');
const root = gltf.scene.getObjectByName('Person_Main')!;      // 唯一根节点
const mixer = new THREE.AnimationMixer(gltf.scene);
const clips = Object.fromEntries(gltf.animations.map((c) => [c.name, c]));
const act: Record<string, THREE.AnimationAction> = {};
for (const [name, clip] of Object.entries(clips)) {
  const a = mixer.clipAction(clip);
  if (name === 'Sit' || name === 'StandUp') {
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
  }
  act[name] = a;
}
root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).frustumCulled = false; });
root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
```

站立/行走时：`root.position.copy(P_FRONT); root.rotation.set(0, Math.PI, 0);`

---

## 4. 坐姿锚点契约（S / P_front，与运行时已对齐）

| 常量 | 值（Three.js 世界坐标） | 含义 |
|---|---|---|
| **S** | `(-0.65, 0, 0.88)`，`rotation.y = π`（面向 −Z） | 坐姿根节点锚点（Sit / SitIdle / StandUp 全程根节点保持在此） |
| **P_front** | `(-0.65, 0, 0.30)`，`rotation.y = π` | 座前站立点 = S 沿面朝方向前移 **0.58 m**（Idle / Walk 的根节点位置） |
| 前移量 | **0.58 m** | = `FRONT_OFFSET`；Sit 首帧 / StandUp 末帧的人体中心相对根节点 local +Z 0.58 m |

### 4.1 推荐状态机流程（已与 lead 对齐）

1. **Idle / Walk 结束于 `P_front`**（`root = P_front`, yaw π）。
2. **开始坐下**：把 `root` 设为 **S**（yaw π）并立即播放 `Sit`（`LoopOnce`+clamp）。因为 `Sit` 的 t=0 姿态正好是 `Idle` t=0 姿态前移 **+0.58 m（local +Z）**，root 的 −0.58 m 世界位移与骨骼的 +0.58 m 局部前移相互抵消 → **画面无跳变**。人物从沙发前缘外约 0.3 m 处站立，屈膝、后移骨盆落到坐垫，双脚全程固定在座前。
3. **坐下完成**：保持 `Sit` 末帧；或切 `SitIdle` 循环（首尾与 `Sit` 末帧完全一致）。
4. **起身**：`root` 继续保持在 **S**，播放 `StandUp`（`LoopOnce`+clamp）。t=0 与 `Sit` 末帧完全一致。
5. **起身完成瞬间**：将 `root` 从 S 切回 **P_front**（仍是 yaw π），再切 `Idle` / `Walk`。此时人体视觉位置不变（`StandUp` 末帧人体已在 local +Z 0.58 = 世界 `P_front`），只有 root 原点归位到脚底。

> 如运行时忘记在 StandUp 结束时把 root 切回 P_front，人物视觉上仍站在世界 `P_front`，但 root 会留在 S；之后一旦播放 Idle/Walk 或再次放置 root 就会跳回。**必须成对切换**。
> 若运行时想在 `StandUp` 播放期间平滑移动 root：不可行（会把局部 +0.58 m 再叠加到世界上，导致滑出 1.16 m）；请按上面「clip 结束瞬间切换」执行，或在 `StandUp` 结束前 1 帧预切 root（视觉差 1 帧 ≈ 2 cm，可接受）。

### 4.2 坐姿实测锚点（`root = S`, yaw π，真实 Three.js Mixer + SkinnedMesh 输出）

| 部位 | 世界坐标（Three.js） |
|---|---|
| 坐姿整体包围盒 | x ∈ **[-0.913, -0.388]**，y ∈ **[0, 1.439]**，z ∈ **[0.116, 0.947]** |
| `Hips` 骨 | `(-0.650, 0.630, 0.813)` |
| 左髋关节 `Thigh.L` | `(-0.740, 0.610, 0.810)` |
| 左膝 `Shin.L`（骨首） | `(-0.757, 0.477, 0.401)` |
| 左踝 `Foot.L` | `(-0.745, 0.090, 0.300)` |
| 左脚尖 `Toe.L` | `(-0.759, 0.028, 0.186)` |
| 头部 `Head` 骨 | `(-0.650, 1.218, 0.821)` |
| 臀/骨盆承重区（Hips 权重 > 0.35 的顶点） | x ∈ [-0.823, -0.477]；**y ∈ [0.506, 0.703]**（最低承重点 **0.506**，臀心约 0.55–0.58）；z ∈ [0.702, 0.924] |
| 左鞋包围盒（root 局部） | x ∈ [0.033, 0.161]，y ∈ [0, 0.209]，z ∈ [0.467, 0.764] → 世界 z ∈ **[0.116, 0.413]** |
| 右鞋 | 镜像：x ∈ [-0.617, -0.489]，世界 z 同为 [0.116, 0.413] |

**与沙发/茶几的关系**
- 沙发前缘约 z = 0.41（底座可能到 0.46）：鞋跟最靠后世界 z = **0.413**，鞋尖 0.186，**整只鞋在 z < 0.41–0.413**，不穿进沙发体；两脚中心 x = -0.745 / -0.555，分居坐姿中心两侧 9.5 cm。
- 双膝世界 z ≈ 0.40，正好在沙发前缘上方；大腿从髋（世界 z ≈ 0.81）向前伸出。大腿下缘在前缘附近约 y = 0.41–0.43，因此**大腿前段会自然压入软坐垫约 2–4 cm**（坐垫顶面若 0.45–0.48），这是软垫承托的预期表现；臀底 y ≈ 0.51 落在坐垫顶面约 0.45–0.48 之上（3–5 cm 软垫压陷感）。若客厅沙发的坐垫是硬质或顶面 > 0.46，请见 §6 微调。
- 茶几在 z ≈ -0.85，远离脚部（脚最靠前 z ≈ 0.116），无碰撞。
- 坐姿总高 1.439 m；臀部/骨盆区域世界 z ∈ [0.70, 0.92]，约在沙发坐垫（前缘 0.41、按座深 0.6 推算后缘 ≈ 1.01）中部，不顶靠背。
- 髋关节高度 **0.610 m**、Hips 骨 **0.630 m**、臀底最低 **0.506 m** → 与「臀部约 y≈0.50–0.56」要求一致。

### 4.3 坐姿动画中的身体位移（根节点局部坐标，便于调试）

| 时刻 | Hips 位移（Three local Δx, Δy, Δz） | 朝向 | 说明 |
|---|---|---|---|
| Sit t=0 | (+0.006, −0.007, **+0.580**) | 直立（≈Idle 首帧） | 站在 P_front（脚踝 local z=0.58） |
| Sit 中段 t≈0.5–0.6 s | 前移减小、下降加速，躯干前倾约 20–25° | 前倾 | 屈髋屈膝，手从身侧移向大腿 |
| Sit t=1.0–1.2 s | (0, −0.310, **+0.0665**) | 骨盆后倾 10°，脊柱+胸代偿 | 落座；t≈1.13 有 6 mm 软垫下沉回弹 |
| SitIdle | Hips 在末帧附近 ±1.5 mm 呼吸浮动 | 同上 | 首尾 = Sit 末帧 |
| StandUp | 反向：0 → 前倾撑腿 → 前移站起 → 末帧 = 站姿 local +0.58 | 直立 | 脚踝全程 local z=0.58 |

---

## 5. 材质 / 网格 / 文件规格

| 项 | 值 |
|---|---|
| 文件 | `public/assets/character/person.glb`，**3,930,028 bytes（3.75 MiB）** ≤ 12 MB |
| 三角面 | **53,956**（2–6 万区间）；顶点 27,112（导出后） |
| 材质 / primitives | **19** 个（`M_Person_*`），19 个 SkinnedMesh primitive → 19 draw calls；无透明材质 |
| 贴图 | 5 张 512×512/256×256 PNG 嵌入（6 个 texture 引用）：`knit_albedo`, `knit_normal`（512²）、`pants_albedo`, `pants_normal`（512²）、`suede_normal`（256²，鞋面/麂皮共用） |
| 扩展 | `extensionsUsed: KHR_materials_sheen, KHR_materials_specular`（**均为可选**，Three r187 原生支持；`extensionsRequired: []`）；**无 Draco / 无 KTX2 / 无 morph target** |
| 材质名 | `M_Person_Skin`, `M_Person_SkinShade`, `M_Person_Lips`, `M_Person_MouthLine`, `M_Person_Hair`, `M_Person_HairTie`, `M_Person_Brow`, `M_Person_Lash`, `M_Person_EyeWhite`, `M_Person_Iris`, `M_Person_Pupil`, `M_Person_Sweater`, `M_Person_Pants`, `M_Person_ShoeUpper`, `M_Person_ShoeSuede`, `M_Person_ShoeSole`, `M_Person_ShoeGum`, `M_Person_Laces`, `M_Person_Gold` |
| 动画 | 5 段（见 §3）；`export_animations=True`、`export_animation_mode='NLA_TRACKS'`、逐帧 30 fps 烘焙、`export_anim_slide_to_zero=True` |

外观：燕麦色 V 针针织圆领毛衣（罗纹领口/袖口/下摆）、深橄榄炭色斜纹直筒长裤、奶油色复古跑鞋（浅色鞋面 + 燕麦麂皮头/跟 + 生胶大底 + 白鞋带）、自然暖肤色、深棕侧分低发髻 + 侧扫刘海、细金耳环；无道具。

---

## 6. 运行时微调建议

| 现象 / 需求 | 建议 |
|---|---|
| 坐垫偏硬 / 臀底悬空 1–2 cm | 将 S 的 y 下调 `0.01–0.02`（如 `S=(-0.65,-0.015,0.88)`），P_front 同步 y 不变；脚仍落地（脚踝 IK 固定，腿会自动多屈一点） |
| 坐垫偏高/偏硬，大腿穿入 2–4 cm | 将 S 的 y 上调 `0.02`，或把 S 整体沿世界 +Z 后移 `0.03–0.05`（P_front 同步同量），臀部更靠后；脚随之后移，仍不会碰沙发前缘（脚在 z<0.413 时安全余量约 3 cm） |
| 想整体前后移动坐姿 | S 与 P_front 必须**同步平移相同 Δz**，保持 0.58 m 间距；脚、臀、膝会整体随 root 平移 |
| 想左右移动 | S 与 P_front 同步平移 Δx 即可；沙发座位中心 x=-0.65 为当前值 |
| 沙发前缘比 0.41 更靠前（如 0.46） | 脚跟在 z=0.413，仍安全；若前缘 < 0.39，建议把 S 与 P_front 整体沿 +Z 后移 `0.05`（即 S.z=0.93）或减小前移量（需改脚本 `FRONT_OFFSET` 并重导，保持契约更新） |
| 步行移动速度 | 0.74 m/s 匹配当前步频；想快走请用 `action.timeScale` 或只做轻微 scaling（>1.15 会明显滑步） |
| 坐→起身节奏 | `StandUp` 0.9 s 偏利落；可 `timeScale=0.9` 放慢至 1.0 s |
| 角色整体大小 | 根节点 scale 保持 1；若要缩放场景，请整组缩放而非单改 root.scale（否则脚底 y=0 与锚点需重算） |
| 阴影/性能 | 19 个 SkinnedMesh 全部 `castShadow=true`；如性能紧张可只保留皮肤/毛衣/裤子/鞋 4–8 个材质（同 mesh 已按材质拆分） |
| 视锥剔除 | 必须 `frustumCulled=false`（见 §1）或按最大范围 sphere 扩大 |

---

## 7. 已知限制（诚实声明）

- **造型风格**：柔和风格化写实（soft-stylised digital-twin avatar），非照片级；头部/面部为解析建模 + 体素融合 + 程序化五官，细节级别约等于「高端数字人插画」，在 1 m 内近看可见风格化痕迹（鼻/唇为圆润体块、发丝为雕刻发片而非发卡）。
- **无面部绑定**：无 blendShape / 表情、无眼球注视骨、无下颌开合；表情固定为平静微暖。
- **手指无独立骨骼**：手为整体蒙皮（Hand 骨），手指微屈静止；没有抓取/手势。
- **无布料/头发物理**：针织褶皱、裤褶、发片均为几何+法线贴图烘焙，不参与物理模拟；大幅快速运动或自定义姿势可能出现轻微穿插（当前 5 段动画已逐帧检查无穿模/翻折）。
- **无 LOD / 无 morph**；19 材质 = 19 draw calls（含眼睛/眉毛/耳环等小件）。如需极致性能可合并小件材质。
- **根运动**：无 root motion；Walk 为原地循环，需运行时按 0.74 m/s 平移根节点。
- **Sit 的人体前移**：如 §4，Sit/StandUp 包含根节点局部 +0.58 m 的站立起点；不按契约移动 root 会看到「人从沙发里起步」。运行时请严格按 §4.1。
- **鞋底/座垫贴合**：鞋底精确贴地；大腿前段与软垫的压陷量取决于客厅沙发坐垫实际高度/软硬，按 §6 微调。
- **Blender 预览 vs 运行时**：预览图为 Cycles CPU 渲染（含次表面散射）；GLB 中皮肤为标准 PBR（次表面不导出），Three.js 实机观感会略偏干/偏亮，建议运行时用 ACES/AgX 色调映射与暖主光、弱补光；材质粗糙度/法线已按 PBR 校准。

---

## 8. 校验与复现

| 命令 | 结果 |
|---|---|
| `python tools/blender/person/validate_person.py` | **33/33 通过**（根/节点/骨架/权重归一化/动画名/时长/根运动/三角面/体积/无 Draco）→ `person.validation.json` |
| `node tools/blender/person/check_three_mixer.mjs` | **33/33 通过**（真实 `GLTFLoader` 解析、`AnimationMixer` 播放全部 5 段、循环接缝、跨 clip 连续性、坐姿锚点世界坐标）→ `person.three-check.json` |
| `.tools/blender/blender.exe -b -P tools/blender/person/measure_poses.py` | 逐帧蒙皮网格：`min_y = 0`（全部 clip）、循环顶点误差 0、衔接误差 ≤ 0.27 mm → `pose_metrics.json` |
| `.tools/blender/blender.exe -b -P tools/blender/person/render_previews.py -- final` + `python tools/blender/person/make_preview.py` | 预览图：`docs/previews/person-preview.png` 及 `person-idle/walk/sit/sit-side/sitidle/walk-side/detail.png`（均已实际查看） |

构建命令与可复现性见 `docs/ASSETS_PERSON.md` §6（同一环境下重建得到相同 SHA-256）。

预览：![Person_Main preview](previews/person-preview.png)
