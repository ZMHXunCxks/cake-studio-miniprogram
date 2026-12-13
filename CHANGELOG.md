# CHANGELOG

版本规则：`主版本.次版本.修订版本`。每条只记录**已执行并核对过**的改动，未验证的项目单独标注。
历史版本（0.1.0 ~ 0.3.x）在 `docs/版本与回退.md` 里，本文件从 0.4.0 起逐条记录。

---

## 2026-12-13 · v1.4.0 小程序工程

- 试摆页支持拖动挂画和换墙。
- 称料显示整数，倒入时字号不变；修复首次直接倒入时目标克数偶发缺失。
- 应用内版本为 1.4.0。离线专项检查已通过，整项目模拟器与真机待验。

[下载 v1.4.0 工程](https://github.com/ZMHXunCxks/cake-studio-miniprogram/releases/download/v1.4.0/cake-studio-v1.4.0.zip)

## 2026-12-13 · v1.3.1 仓库更新

[下载可导入的微信小程序工程](https://github.com/ZMHXunCxks/cake-studio-miniprogram/releases/download/v1.3.1/cake-studio-v1.3.1.zip) · [查看 v1.3.0 产品快照](https://github.com/ZMHXunCxks/cake-studio-miniprogram/tree/v1.3.0)

本次整理首页、功能预览和版本入口。产品目录与 R45（`248b065`）保持一致，应用内版本仍为 `0.4.8`。

### R41 至 R45 的玩法变化

- 评分卡集中显示分数、金币与扣分原因。厨房布置采用圆角卡片，墙签随视角高亮，挪画时可在边缘转镜。
- 称量精简为单读数，支持顶面水果点缀和三档花嘴。蛋糕中央可以摆放装饰，祝福文字和铭牌支持覆盖显示。
- 外层挤奶油的放行门槛为 80%，抹平完成仍需 85%。早期要求挤满 100% 的断言已过时。
- 水果可嵌入奶油花，撤销后花朵复原。[居中放置](docs/showcase/contact.png) · [偏移 12 mm](docs/showcase/offset.png)

### 版本索引

仓库标签统一采用 `v主版本.次版本.修订号`。R 编号保留为开发轮次。早期快照为 [v0.0.0](https://github.com/ZMHXunCxks/cake-studio-miniprogram/tree/v0.0.0)，两个 CakeMini 启动包为 [v1.0.0](https://github.com/ZMHXunCxks/cake-studio-miniprogram/releases/tag/v1.0.0) 和 [v1.1.0](https://github.com/ZMHXunCxks/cake-studio-miniprogram/releases/tag/v1.1.0)。

| 记录 | 主要内容 | 对应代码 |
| --- | --- | --- |
| R45 | 水果镶嵌、移除复原 | [v1.3.0](https://github.com/ZMHXunCxks/cake-studio-miniprogram/tree/v1.3.0) |
| R44 | 外层挤奶油 80% 放行 | 随 R45 保存 |
| R43 | 称料单读数、中央装饰、移动挂画、外层配色 | 随 R45 保存 |
| R42 | 部署和云存档方案 | 方案记录，未发布云存档 |
| R41 后续界面更新 | 评分卡、背景装饰、顶面水果与花嘴三档 | 随 R45 保存 |
| R41 | 实时称料、高清窗景和渲染优化 | [v1.2.0](https://github.com/ZMHXunCxks/cake-studio-miniprogram/tree/v1.2.0) |
| R40 | 面粉袋、奶油层切片、果酱与四墙选择 | 随 R41 保存 |
| R39 | 主题与陈设、窗景及装饰细节 | [补充完成态](https://github.com/ZMHXunCxks/cake-studio-miniprogram/tree/9956e817d1c3122eb47f6e444ce6ee58571587e6) |

更早的记录见[提交历史](https://github.com/ZMHXunCxks/cake-studio-miniprogram/commits/main/)、[标签](https://github.com/ZMHXunCxks/cake-studio-miniprogram/tags)和[早期版本说明](docs/版本与回退.md)。部分改动合并保存，没有单独发行包。

### 验证范围

本地完成称料、装饰与写字、画框移动、80% 放行及水果接触检查。R45 水果验证覆盖 144 个摆放组合和 48 项接触检查。尚未完成 R45 全流程真机验收或微信正式发布。

---

## 厨房累积改动提交　2026-12-09

**主题：第五轮备份之后的厨房工艺/视觉累积改动净结果，含回撤后的保留项。此条为工作区累积改动的如实提交记录，`app.js` 显示版本仍为 0.4.8（本次未改版本号）。**

### 改动文件

| 文件 | 改动 |
|---|---|
| `miniprogram/pages/kitchen/kitchen.js` | 第五轮备份之后累积的工艺与视觉逻辑：面糊入模高度控制、蛋白霜倒入动画、打蛋盆边沿测量与奶流跟随、烤箱跟随视角、转盘台面对齐等；累计约 471 行新增/调整。均为业务代码，无存档、私人信息或调试残留。 |
| `miniprogram/pages/kitchen/finishing.js` | 装饰压花修复：允许把星星等装饰压在奶油花上，按「花位占用」判定——不同花位可放、同一花位拒绝；写字区、购买、撤销、结算、存档格式未动。 |
| `miniprogram/pages/kitchen/assembly.js` | coatPipe 阶段裱花袋停靠/定位的 3 处改动（用户原有未提交改动，本次保留并提交）。 |
| `project.config.json` | 将 `pages/kitchen/models/kitchen-kit.glb.br` 加入 `packOptions.include`，修复 AGENTS.md 记载的 GLB 纳包问题。 |

### 回撤后的净结果（如实记录）

- 抹面接缝修复（第十六、十七轮）与装饰压花修复同批实施；**接缝改动已按用户要求回撤**，仅保留压花修复。
- 第二层夹心涂抹放宽命中（第十八轮 A+B+C+D）曾实施并通过模拟器验证，**随后按用户要求回撤到上一轮状态**；相关探针脚本与报告保留为历史证据，不代表现行代码。
- 现行代码 = 第五轮备份 + 上表四项 + 压花修复；接缝与第二层夹心改动均不在其中。

### 验证

| 项 | 结果 |
|---|---|
| `node --check`（assembly.js / finishing.js / kitchen.js） | 通过 |
| `git diff --check` | 通过 |
| 压花静态探针（`_r16-cake-ring-and-topping-probe.cjs`） | 不同花位可放、同一花位拦截 |
| 存档 | 历轮验证均 `RESTORE-OK 逐键一致 keys=2` |

### 未验证

实体手机、短屏、打包上传、真人完整从称料到出品流程；本条仅提交当前工作区状态，不代表上述项通过。

### 未纳入本次提交

`build/_r*.cjs` 探针脚本、R5–R18 技术说明 HTML/PDF、`generated-images/`（3.9M）、`output/`（26M）、`docs/ref/`（18M）、`docs/superpowers/`、`更换路径文档.txt` 等未跟踪文件均为排查过程产物与大体积素材，按项目惯例不入库。

---

## 交接文档 v3.2　2026-12-04

**主题：加入右墙面包柜 + 行业标准 + 先读后做的执行协议（仅文档，无代码改动）**

| 新增章节 | 内容 |
|---|---|
| §0 阅读与执行协议 | 6 条硬流程：先读完 §0–§11 → 只回复"范围复述/分步计划/待确认问题" → 等确认 → 一次一项 → 按格式给证据 → 缺信息要问 |
| §9 右墙面包柜专项 | 位置尺寸（x=+2.6、1.20×0.30×0.62、底 y=1.02、柜顶 1.64 ≤1.70 红线）、开放式造型取舍、3 类面包低模与数量、AI 贴图分工与 atlas 提示词、性能预算、单 Box 碰撞、自发光暖光做法、8 条验收 |
| §10 行业标准做法 | 6 步资产流水线、texel 512px/m 等数值规范、光照与烘焙原则、命名目录规范、6 条反模式、**AI 在游戏行业实际承担最多的 7 类任务 + 不承担的 6 项** |
| §11 执行协议 | 10 道工序门、可直接粘贴给 AI 的首条指令、每步回报格式、6 条跑偏拦截 |

同时更新：范围表加"右墙面包柜=是"（共 9 项）、3.2 材质参数加面包/暖光片、3.3 证据表加房间尺寸与香草位置、7.1 白名单加 `core/prop-bread-cabinet.js`、7.3 禁止项加"不许画进贴图/加实时点光/多层透明玻璃"，验收清单加柜子与交付证据。

**验证**：PDF 22 页 1.61MB、3 张图内嵌；逐屏截图核对 §9 / §10.6 / §11 表格无溢出。**未验证**：面包柜尚未施工，文档里的 tri/draw call 预算是目标值不是实测值。

---

## 0.4.8　2026-12-04

**主题：机位再抬高 + 按证据核验修订交接文档**

### 改动

| 文件 | 改动 |
|---|---|
| `core/scene-kitchen.js` | 机位 y 1.28 → **1.50**、z 1.22 → **1.26**、FOV 56 → **55**、视线落点 y 1.13 → **1.30**；台面透视更明显，架子四件原料仍在画面内 |
| `core/bakery-room.js` | 清掉吊灯移除后残留的未使用变量（`shadeMat` / `brassMat` / `bulbMat` / `shadeProfile`），避免审计按字符串误判"还有灯" |
| `app.js` | 版本号 0.4.4 → **0.4.8**（补齐与 CHANGELOG 的落差） |
| `build/audit-final-look.cjs` | 机位上限 1.5 → 1.6，匹配新机位 |
| `docs/桌子架子四件原料重建-Codex执行说明.html/.pdf` | 见下 |

### 交接文档修订（证据核验）

| 问题 | 处理 |
|---|---|
| 7 色色板是目测填的，没有取样 | 删除。改成**实测对照表**：目标图 `#7A3D22`/`#592A14`（墙）、`#B15F30`（台面）vs 当前渲染 `#BF773F`、`#B97F5E`、`#D28B4F`，并写明测量方法与取样文件 |
| 墙面调色写法会失效 | **新增关键警告**：`wall-texture.js` 每次载入图集都执行 `material.color.setHex(0xffffff)`，颜色乘子必须写在这句里，否则被重置 |
| 横梁颜色写错 | 实测 `0x4A3020`（上版误写 `#4A2A18`），目标压深到约 `0x3B2416` |
| 台面尺寸没给 | 补 `2.4×1.2 m、上表面 y=0.900、前缘 z≈+0.52`，并标注**为推断值**，施工前用 `Box3` 复核 |
| 封面说"6 个对象"但列了 8 项 | 统一为"8 项（桌子只做桌角）" |
| 相机参数过期 | FOV 56/1.28/1.22 → **55 / 1.50 / 1.26 / target 1.30** |
| 缺"未验证"声明 | 新增 3.3 证据核验表，明确列出**未验证项**：真机观感、GPT 出图质量、GLB 网格名是否与文档推测一致 |
| 现状截图过期 | 换成新机位截图 |

### 验证

| 项 | 结果 |
|---|---|
| 审核 `audit-final-look.cjs` | **13 / 13 PASS**，P1 机位 FOV 55 / y 1.50 / z 1.26 |
| 回归 `verify-kitchen-regressions.cjs` | **40 / 40 PASS** |
| 包体 | 1762KB / 2048KB |
| 模拟器截图 | `build/look-camera-150.png`（420×970）：架子四件原料可见、台面与转盘完整、底部面板未压住转盘 |
| PDF | 13 页、1.26MB、3 张图内嵌（目标图 / 四联参照 / 现状截图） |

### 未完成

- 真机验收（模拟器 420px 宽，细节仍偏糊）
- 文档里的桌角圆角、纯木吊顶、墙面压暗、两层架**均未施工**，只是交接说明
- `git commit` 未执行

---

## 0.4.7　2026-12-04

**主题：移除天花板吊灯 + 顶面调深**

| 文件 | 改动 |
|---|---|
| `core/bakery-room.js` | 删掉 3 盏吊灯（灯罩/吊线/灯泡/黄铜件），只保留 3 根横梁 |
| `core/bakery-room.js` | 顶面颜色 `#EFE4D0` → **`#D8C3A4`**，抬头不再是一片发白 |
| `build/audit-final-look.cjs` | 吊灯检查改为"已按需求移除"通过，避免误报 |

验证：抬头视角无吊灯、横梁完整、顶面呈暖米色；审核 13/13、回归 40/40、包体 1762KB。截图 `build/look-ceiling-nolamp.png`。

---

## 0.4.6　2026-12-04

**主题：GLB 材质统一（路线 C）**

### 背景

`kitchen-kit.glb` 的 89 个网格**没有任何 UV、没有任何贴图**，18 个材质全是平涂色。所以画面"平、假、没质感"的根因在这里，不在灯光。

### 改动

| 文件 | 改动 |
|---|---|
| `core/material-kit.js` | 新增 `unifyMaterials`：给 `kraft_paper` / `warm_oak` / `oak_edge` 三类材质按**世界尺寸盒式投影**补 UV（0.34m 一格），挂 GPT 木纹/牛皮纸 + bump；`ivory_glaze` 粗糙度统一 0.28、`bottle_glass` 0.18 并提高反射 |
| `core/material-kit.js` | 新增 `attachShelfLabels`：按每个物体的**包围盒**算正面位置与大小再贴标签，不再写死坐标 |
| `kitchen.js` | 初始化时调用上述两个函数 |

### 验证

- 台面、后墙长架、抽屉出现连续木纹，四件原料挂上牛皮纸/木纹贴图
- 标签按包围盒贴合（面粉/牛奶/玉米油/鸡蛋），字号仍偏小
- 截图 `build/look-materials-unified.png`
- 审核 13/13、包体约 1760KB

### 已知问题

- 标签偏小（受包围盒宽度 45%、上限 11cm 限制），需要下一轮调到 15cm 左右并换更粗的字重
- 墙面贴图在当前视角下偏平，需要用同一套 grade 参数复核
- 首页背景仍是静态图 `images/home-bg.jpg`，与实时场景不一致

---

## 0.4.5　2026-12-04

**主题：货品改回 GLB 外壳（程序化低模效果更差）**

### 关键发现

- **首页背景是静态图片** `/images/home-bg.jpg`，不是实时 3D。之前一直对着首页截图判断模型，属于看错对象；厨房页才是实时场景。
- `kitchen-kit.glb` 里本来就有 `folded_paper` / `milk_body` / `oil_body` / `egg_tray` 等美术模型，比代码里程序化的纸袋/奶盒更完整。

### 改动

| 文件 | 改动 |
|---|---|
| `core/kitchen-assets.js` | 移除"用程序化低模替换四件原料"的逻辑，直接用 GLB 外壳 |
| `kitchen.js` | 暂时停用原料标签牌（贴片与 GLB 曲面错位，会压到边缘） |

### 验证

- 模拟器厨房页：货架四件为 GLB 外壳（纸袋/奶瓶/油瓶/蛋托），无标签牌
- 截图 `build/look-kitchen-now.png`

---

## 0.4.3　2026-12-04

**主题：纸袋 / 奶盒整体重新设计 + 陶器釉面**

### 改动

| 文件 | 改动 |
|---|---|
| `core/runtime-models.js` | **纸袋 v2**：圆角矩形截面挤出 + 侧面两条风琴折 + 顶部整片折口 + 白色封边 + 底部压痕；**奶盒 v2**：盒身收窄倒角、山墙顶改成独立三角棱柱、屋脊封条加长、侧盖改到斜面正面 |
| `core/runtime-models.js` | 奶盒程序化贴图去掉原来的蓝色横带（和独立标签重复，显得脏），改成奶油白 + 底部一道细印刷线 |
| `core/scene-kitchen.js` | 陶碗釉面：roughness 0.42→**0.30**、`envMapIntensity` 0.9，碗和转盘开始有环境反射 |
| `kitchen.js` | 面粉/牛奶/鸡蛋标签尺寸按新盒面重新对位（2:1 比例，贴在正面 z≈0.0266） |

### 验证

- `audit-final-look.cjs` 13/13、`verify-kitchen-regressions.cjs` 40/40、包体 **1756KB**
- 模拟器实测（450×980）：`build/look-home-v2.png`（首页货架近景，纸袋/奶盒造型与标签可见）、`build/look-shelf-v2.png`（厨房视角）
- 首页版本号已显示 **v0.4.3**

### 未完成

- 台面圆角：台面来自 `kitchen-kit.glb`，要改圆角得重新导出 GLB，不是在代码里能修的
- 烤箱面板细化、后墙挂画：未开始
- 真机验收、`git commit`：未做

---

## 0.4.2　2026-12-04

**主题：材质升级（GPT 贴图）+ 货品放大**

### 改动

| 文件 | 改动 |
|---|---|
| `images/mat-wood.webp` | 新增：GPT 生成的胡桃木纹，512²，24KB |
| `images/mat-kraft.webp` | 新增：GPT 生成的牛皮纸纹（带中缝压痕），512²，8.6KB |
| `core/material-kit.js` | 新增：`loadWoodMaterial` / `loadKraftMaterial`，用 `MirroredRepeatWrapping` 平铺；木纹挂架子 + 抽屉内芯，纸纹挂面粉袋 + 蛋托 |
| `kitchen.wxml` | 新增离屏 canvas `#tex-wood` / `#tex-kraft` |
| `core/ingredient-models.js`、`core/runtime-models.js` | 贴图 128²→256²、加 bumpMap；蛋球 24×18 段；纸袋偏转 6° |
| `core/environment-map.js` | 环境反射 64×32→**256×128**，左侧加亮窗 |
| `core/scene-kitchen.js` | 货品尺寸再放 25%（面粉 0.390 / 牛奶 0.355 / 油 0.428 / 蛋托 0.420） |
| `kitchen.js` | 标签画布 512×256、字号 112；四个标签平面按 2:1 重设，贴合包面 |

### 验证

| 项 | 结果 |
|---|---|
| `audit-final-look.cjs` | 13 / 13 PASS（包体 1755KB） |
| `verify-kitchen-regressions.cjs` | 40 / 40 PASS |
| 模拟器截图 | `build/look-shelf.png`：架子木纹可见、纸袋有折痕、四个标签可读 |

### 未完成

- 台面圆角重做、烤箱面板细化、挂画：见 `docs/建模与材质重建方案.md` P1–P3
- 真机验收、`git commit` 未做
- **热编译后厨房会卡在"正在打开厨房…"**，需要返回首页再点「继续做蛋糕」

---

## 0.4.1　2026-12-03

**主题：右墙/前墙贴图按参考图重做 + 架上货品放大**

### 改动

| 文件 | 改动 |
|---|---|
| `miniprogram/pages/kitchen/images/bakery-walls-v3.webp` | 重拼 2×2 墙图集（2048×1024，117KB）。右墙换成「纯灰泥墙 + 3 盆吊挂香草」，删掉重复的木门；前墙换成「玻璃门 + 黄铜挂钩麻布袋」，删掉平面画上去的面包篮和花瓶 |
| `miniprogram/pages/kitchen/core/scene-kitchen.js` | ① `SHELF_ITEM_LAYOUT` 尺寸整体放大约 14%（面粉 0.275→0.313、牛奶 0.25→0.285、油瓶 0.30→0.342、蛋托长 0.30→0.342）；② 机位抬高：`camera.position` y 1.08→**1.28**、z 1.02→**1.22**、FOV 52→**56**，`target` y 1.06→**1.13**（略俯中景，台面可见、架子仍完整）；③ 木材 `#8a5634`/0.78 → `#8f5c38`/0.62（加一点光泽） |
| `miniprogram/pages/kitchen/core/render-style.js` | 灯光改成三点：环境光 1.05→0.88、主光 2.05→2.15（左上方窗光）、新增右前补光 0.42（`#d9e6ff`，压墙面偏暖）、新增后上方轮廓光 0.32（`#ffd9a8`） |
| `build/audit-final-look.cjs` | 机位检查范围 y 上限 1.25→1.5，并把标签改成"略俯中景"（机位抬高是本轮的设计变更，不是越界） |
| `miniprogram/pages/kitchen/core/bakery-room.js` | ① 天花板不再复用地板木纹，改为浅奶油灰泥（`#EFE4D0`，roughness 0.96）；② 前墙门底加实体门槛 `door-sill`（`BoxGeometry(1.86, 0.035, 0.07)`，`#6b4523`），收住贴图门被切在墙脚的硬边 |
| `miniprogram/pages/kitchen/core/painted-walls.js` | 删掉 face 2（右墙）与 face 3（前墙）的 3D 浮雕。这些 plank/oval 是按**旧墙绘**描的坐标，贴图换新后门洞位置从 u 0.23–0.57 移到 0.53–0.90，旧浮雕会在地面交界处留下错位的凸棱 |
| `build/compose-walls-pil.py` | ① 每面墙底部压 14px 接触阴影（0.26），弱化"贴图直接切在地板"的硬边；② 新增 `grade()` 轻调色：对比度 ×1.04、饱和 ×0.96，墙面不再糊成一块橙 |
| `miniprogram/app.js` | `globalData.version` 0.4.0 → 0.4.1 |
| `build/compose-walls-pil.py` | 新增：用 Pillow + NumPy 重拼墙图集，替代依赖 OpenImageIO 的 `compose-walls.py`（原脚本的 `SOURCES` 仍指向旧图，重跑会把木门和面包篮画回去） |
| `build/gptctl.py` | 新增：ChatGPT 客户端自动化小工具（切前后台、贴图、贴文字、发送、截图） |
| `build/audit-final-look.cjs` | 改动范围白名单放行 `miniprogram/app.js`（版本号升级属于本轮收尾项，否则审核报"改动范围越界"） |
| `output/wall-refs/gen-right-v1.png`、`gen-front-v1.png` | 本轮生成的右墙/前墙原图（1536×1024） |

### 验证

| 项 | 结果 |
|---|---|
| `node build/audit-final-look.cjs` | **13 / 13 PASS**（包体 1716KB / 2048KB） |
| `node build/verify-kitchen-regressions.cjs` | **40 / 40 PASS** |
| 默认视角截图 | 后墙、架子、货品正常，货品放大后不穿墙、不顶到天花板 |
| 右转视角截图 | 右墙只有 3 盆香草，无木门 |
| 前墙视角截图 | 只有一扇玻璃门 + 麻布袋，无面包篮/花瓶 |
| 抬头视角截图 | 顶面为灰泥（无木纹），横梁可见 |

### 本轮设计决定

| 事项 | 决定 | 理由 |
|---|---|---|
| 天花板默认视角看不到（P1-1） | **接受现状**，抬头可见 | 顶面 2.85m、相机 1.08m、水平距离 3.3m，梁底 2.775m 已在垂直视野上沿外；降到 2.55m 也只露出条边，还会压低空间感 |
| 左墙 3D 窗框（P2-1） | **不做** | 贴图窗口已有窗台和投影，在游戏距离下读得出体积；加 3D 框要与贴图弧线严丝合缝，对不齐反而更假 |
| 前墙面包篮/花瓶 3D 化（P1-5b） | **不做** | 参考图前墙本来就没有这两样，贴图删掉后已无"平面伪装 3D"问题 |

### 未验证 / 待确认

- 机位/调色/布光已在模拟器里逐版肉眼核对（截图 `build/look-default.png`，485×995），**未上真机**。
- **热重载会把厨房卡在"正在打开厨房…"**：改完代码等自动编译后，需要先返回首页再点「继续做蛋糕」，3D 场景才会重新初始化。
- 墙面是 `MeshBasicMaterial`（预烘焙光照），所以新增的补光/轮廓光只影响 3D 物件与地板，墙面明暗仍来自贴图本身。
- 其余截图来自微信开发者工具模拟器（390×844，`mp.screenshot` 输出 197×423，细节偏糊），**未在真机上确认**。
- 新图集在引擎暖光下偏橙红（目标图 `final-look.png` 也是同一色系），是否接受需真机目测。
- `P1-1` 天花板可见性、`P2-1` 左墙 3D 窗框、`P1-5b` 前墙 3D 摆件：已按上表决定搁置。
- 未执行 `git commit`。
