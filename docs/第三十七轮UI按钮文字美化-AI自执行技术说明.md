# 第三十七轮 UI 按钮与文字美化 · AI 自执行技术说明

2026-12-12　　执行方：Codex　　监督方：WorkBuddy　　状态：**待用户确认后放行**

> **10:09 升级为「加大力度版」+「备份先行」**：用户追加两项要求——① UI 改造四项手段全选（视觉质感升级、布局层级重排、加图标/图形点缀、建统一设计规范）；② **R37 动手前先备份到 Git 与 GitHub，确保可回退**。以下第零、一、三、四节已按新要求重写。暖色调、3D 画面、js 逻辑、文案语义、双槽存档五条红线不变。

## 执行铁律（不可违反）

1. 只改本文件第五节白名单内的文件；先取证再改，改前必须保存所有白名单 WXSS 与相关 WXML 的字节哈希。
2. **功能零变化**：不改任何 `.js`，不动 3D 画面／模型／贴图／canvas 尺寸逻辑，不改商品、订单、价格、存档。本轮只改控件外观。
3. **存档双槽红线**：真实槽 `1487820085`（4900 金币／6 级／20 单／22 件，SHA `3207ebfd…`）绝对不动；只用测试槽 `2024742840`（4387 金币／5 级／15 单／21 件，含 weigh 断点），每组测完逐键还原至 `RESTORE-OK keys=2 globalSave=一致`。
4. **Git 例外**：仅第零节授权的"R37 前备份 commit + push"允许；R37 本身的代码改动**不 commit、不 push、不打包、不发布**。截图一律存 `build/r37-20261212/codex/`，不放桌面。
5. 性能红线不变：像素比上限 2、不开实时阴影、setData ≤ 2 次/秒、onHide 停帧与 onUnload 释放 renderer 均不动。
6. 每处改动要能用一句话说清"为什么更好看且不影响操作"，说不清就不改。加大力度不等于乱改，每层改动都要有统一规则。

## 零、备份先行（R37 动手前必须完成，已完成才准改 UI）

用户明确要求："先备份 git 和备份到 GitHub，免得回退不了"。当前工作区状态（WorkBuddy 10:09 实测）：

- 当前分支 `visual-reproduction-v21`，HEAD `22ae126`，与 `origin/visual-reproduction-v21` 同步；远端 `origin` = `https://github.com/ZMHXunCxks/cake-studio-miniprogram.git`
- **14 个已修改文件**（R25～R36 的产品改动尚未提交），这是真正的回退点——只按 HEAD 打 tag 会丢掉这些成果
- **347 个未跟踪文件**：其中 `build/` 242 个（多为 `_r*.cjs` 探针，`.gitignore` 对 `!/build/*.cjs` 放行会被收进去）、`docs/` 96 个（含 PDF、报告、截图）、`output/`、`generated-images/`、中文文件名文档等

### 备份步骤（严格按此执行，禁止 `git add -A`／`git commit -a`）

1. 确认当前分支：`git status --short --branch`、`git log --oneline -1`，记录 HEAD 与分支名。
2. **精确 add 产品代码**——把这 14 个已改文件逐个 `git add`，不要用批量通配符：
   - `AGENTS.md`
   - `miniprogram/core/catalog.js`、`miniprogram/core/orders.js`
   - `miniprogram/images/shop/nailong.jpg`
   - `miniprogram/pages/kitchen/kitchen.js`、`assembly.js`、`finishing.js`、`preview.js`、`preview.wxml`
   - `miniprogram/pages/kitchen/core/bowl-fill.js`、`cake-decor.js`、`fruit-models.js`、`kitchen-assets.js`、`scene-kitchen.js`
3. 同时 `git add` 本轮任务书三件：`docs/第三十七轮UI按钮文字美化-AI自执行技术说明.{md,html,pdf}`。
4. **绝不 add**：`build/` 下任何探针与截图、`docs/` 下的报告/截图/PDF 历史件、`output/`、`generated-images/`、任何存档 JSON、`project.private.config.json`、桌面文件。提交前用 `git diff --cached --stat` 逐项核对暂存清单，确认只有上述 17 个文件。
5. 提交：`git commit -m "backup: R36 完成态，R37 前可回退点"`。
6. 推送：`git push origin visual-reproduction-v21`。若远端拒绝或网络失败，如实报告，不反复重试、不换远端、不强推。
7. 验证：`git ls-remote origin visual-reproduction-v21` 得到的 commit 与本地 `git log --oneline -1` 一致；把结果写入 `build/r37-20261212/codex/backup-audit.json`。
8. **备份完成后才开始 R37 改动**。若备份失败，停下报告用户，不改 UI。

> 回退方式（写进交付说明）：`git reset --hard <备份commit>` 可回到 R37 前状态；该 commit 已在 GitHub，换设备也能取回。main 分支 `ahead 4` 是历史状态，本轮不碰。

## 一、本轮目标与已拍板决策

用户 08:56 提出，经「方案拷问官」5 分支确认，10:09 追加力度选择，全部有明确答案：

| 分支 | 已定结论 |
|---|---|
| 范围 | 美化界面上的**按钮和文字控件**，不动 3D 画面。全局（厨房／首页／商城／试摆）统一，不只是一屏 |
| 风格 | **保留暖色**（米白 + 绿 + 金），不推翻配色 |
| 与结构优化关系 | 代码结构已在 R36 单独做完；本轮只做 UI |
| 目标 | 更好看、更好点；按钮更大、更有质感、层级更清楚 |
| 边界 | 只改样式（WXSS）+ 必要 WXML 的 class／结构；不动 `bindtap`／`data-*`／canvas／文案语义 |
| **加大力度（10:09 新增，四项全选）** | ① 视觉质感升级：柔和阴影、细微渐变、描边、按压反馈、字重字距分级 ② 布局层级重排：按钮重新分组，主/次/危险操作分级，欣赏态三按钮卡片式或大小分级 ③ 加图标/图形点缀：用字符或 CSS 画，不引入新图片素材 ④ 建统一设计规范：定义字号/圆角/间距/色阶标准，全局一次性对齐 |

不承诺性能提升。R35 已证明卡顿是测试探针假象，本轮严禁以"优化"为名改逻辑。

## 二、现状证据

### 2.1 用户截图（原图 `clipboard-2026-12-12T00-47-46-525Z-3774432b.jpg`）

厨房页"欣赏态"：顶部一排 3 个大按钮（再看结果／继续下一单／回到主界面），下面 HUD 一排小按钮（回到操作位／视角／背景装饰／重做本单），再下一行视角小标签（全景／全景／正面／左侧／右侧／已存／顶视／局部动作／视角／写字）与步骤条。视觉问题：**字号偏小、间距拥挤、圆角不统一、深色/米色/金色混杂**。

### 2.2 样式加载链（关键，改错文件会无效）

`@import` 关系：

- `pages/kitchen/kitchen.wxss:1` → `styles/bakery-theme.wxss`
- `pages/kitchen/preview.wxss:1` → `styles/bakery-theme.wxss`
- `pages/shop/shop.wxss:1` → `styles/bakery-theme.wxss`

`bakery-theme.wxss` 用的是**双 class 选择器**（`.stage .hud-item`、`.shop .buy-btn`、`.preview-page .choice` 等），优先级高于页面自己的单 class 规则；且 import 在前、页面规则在后。**结论：只改 `kitchen.wxss` 的 `.hud-item` 不会生效**，真正生效的颜色／边框规则在 `bakery-theme.wxss` 第 2–70 行，字号／间距／尺寸规则分散在两个文件。必须改在真正生效的选择器上，并以模拟器截图验证。

### 2.3 改前基线数字（代码锚点）

厨房 `kitchen.wxss`：

- `.hud-item` 字号 21rpx、内边距 13rpx 11rpx、圆角 12rpx
- `.step` 字号 19rpx（步骤条，偏小）
- `.op-btn,.mini-btn` 最小高 56rpx、字号 24rpx、圆角 12rpx、内边距 9rpx 8rpx
- `.op-main` 最小高 64rpx、字号 26rpx
- `.hud-tip` 字号 21rpx
- `.admire-reopen/.admire-next/.admire-home` 高 88rpx、字号 26rpx、圆角 999rpx
- `.result-next` 高 88rpx、字号 30rpx、圆角 20rpx

共享 `bakery-theme.wxss`：`.stage .hud-item` 等为深色底（#382b22 / #f3e6d2），`.stage .op-btn,.mini-btn` 为 #342b23，主按钮 `.stage .op-main` 为金 #edc47c；商城 `.shop .tab`、`.shop .buy-btn` 同主题。

首页 `home.wxss`：`.enter,.shop-enter` 最小高 110rpx、字号 29rpx、圆角 18rpx；`.level-badge` 22rpx。商城 `shop.wxss`：`.tab` 字号 25rpx、圆角 14rpx；`.buy-btn` 字号 23rpx、圆角 12rpx。

## 三、改法（四项手段，按统一规范执行）

**统一原则**：先定规范再改文件；色相保持暖色，只调整明度/透明度层次；canvas 与 viewport 尺寸计算、绑定、文案语义一律不动。

### 手段 4（先做）：建立统一设计规范

在 `bakery-theme.wxss` 顶部以注释形式写明一套 token，并让所有页面对齐：

- 字号阶梯：辅助 22rpx / 正文 26rpx / 主按钮 28rpx / 标题 32rpx
- 圆角阶梯：小控件 16rpx / 卡片 20rpx / 胶囊 999rpx
- 间距阶梯：控件内 8/12rpx、控件间 12/16rpx、区块间 20/24rpx
- 色阶：保留现有米白 `#fffdf8`、绿 `#425d4b`、金 `#edc47c`；只允许用 `rgba()` 做透明度层次与 `linear-gradient()` 做同色系渐变，不引入新色相
- 把这套规则写成文件内注释，交付时贴出，作为监督核对依据

### 手段 1：视觉质感升级

- 主按钮：同色系细微渐变 + 柔和投影（`box-shadow: 0 4rpx 12rpx rgba(...)`）+ 1rpx 同色描边
- 按压反馈：给 `:active` 加 `transform: scale(.97)` 与亮度变化（参考现有 `.result-next:active`、`.admire-next:active` 写法）
- 字重字距：主按钮 `font-weight:600`、辅助文字降低对比度；标题保留现有 Georgia 字族
- 阴影不得遮挡 3D 画面、不得造成按钮文字模糊

### 手段 2：布局层级重排

- HUD 与操作区按钮重新分组：主操作（确认/继续/出品）用实心主按钮，次操作（视角/改位置/返回）用描边或浅底，危险操作（重做本单/刮净/撤销）用低饱和暖色区分——**只靠现有色阶的明度/描边区分，不引入红绿等新色相**
- 欣赏态三按钮（再看结果／继续下一单／回到主界面）改成主次分级："继续下一单"实心金色增大，"再看结果""回到主界面"描边次级；保证 390rpx 宽屏不换行、不截断
- 步骤条从纯文字下划线改成小圆点/短横 + 文字，当前步骤加重（只改 class 样式，不改步骤名）
- 层级重排若需调整 WXML，只动 class 与 view 嵌套，不动 `bindtap`／`data-*`

### 手段 3：加图标/图形点缀

- 用**字符或 CSS 画**的小图标（如 `›`、`＋`、`✓`）点缀在按钮文字旁，提升识别度
- **不引入任何新图片素材**；若确需图片，列为待拍板项停下
- 图标用 `<text>` 或伪元素 `::before` 实现，不改按钮文字语义、不改 `bindtap`

### 手段 5（穿插全程）：不动清单

canvas 与 viewport 的高度计算、`bindtap`／`data-*`、任何 `.js`、任何文案内容、`@media` 里的高度断点数值（如必须调整，单列说明理由）。

## 四、验收标准（全部要贴数字／证据）

1. **备份先行证据**：按第零节完成 commit + push，贴出 `backup-audit.json`、暂存清单（17 个文件）、`git ls-remote` 与本地 HEAD 一致的输出。备份没完成就改 UI，视为违规。
2. **功能不退化**：R25～R36 适用回归脚本全部实跑，贴出每项输出与通过数，逐项与 R36 一致。至少含 R25 抹面 7/7、挤花装饰 9/9；R26 9/9；R28 袋缘 10/10；R30 试摆 6/6、奶龙 5/5；R31 评分 10/10；R32 袋子 4/4、金黄 3/3、朝向 5/5；R33 4/4；R34 8/8；R35 三阶段 0→100 各 8/8；R36 15/15。任何一项退化即不算完成。
3. **视觉对照**：改前改后同状态、同视角截图（首页／厨房操作台／厨房欣赏态／商城／试摆），用 `build/_r37-pixels.cjs` 给出量化差异：按钮包围盒宽高、字号、间距、圆角、阴影有无；逐页贴出改前改后数字对照表，不只凭肉眼。
4. **设计规范落地**：贴出统一 token 注释段，逐页列出"哪些控件对齐了哪条规范"，监督按此逐项核对。
5. **不挤画面**：厨房 canvas 可见区域改前改后对比，按钮加大与阴影不得遮挡 3D 画面、不得让 iPhone 12/13 Pro 390×844 与 390×753 出现换行、溢出或按钮被截断。
6. **存档双槽**：按铁律 3，贴出两槽起止 SHA、金币／等级／单数／件数、mtime，测试槽 `RESTORE-OK` 逐键一致。
7. **起止哈希**：除第零节备份 commit 外，R37 改动只动白名单文件；其余所有跟踪文件起止 SHA 逐字节一致。WXML 若改，逐行说明"只动 class／结构与图标元素，未动绑定与文案语义"。
8. **编译与可点**：微信开发者工具重新编译无 WXSS 报错，首页／厨房／试摆／商城均可进入且所有按钮可点（模拟器实测贴截图）。
9. **真机未测如实标**。R37 改动本身不 commit／push／打包。看板第三节追加 R37 行，追加而不覆盖历史。

## 五、白名单 / 禁改清单

**允许改**（样式与必要结构）：

- `miniprogram/styles/bakery-theme.wxss`（共享调色板 + 统一规范注释，主战场）
- `miniprogram/pages/kitchen/kitchen.wxss`
- `miniprogram/pages/kitchen/preview.wxss`
- `miniprogram/pages/home/home.wxss`
- `miniprogram/pages/shop/shop.wxss`
- `miniprogram/app.wxss`
- 上述页面对应 `.wxml`：可调 class／view 嵌套／加图标元素，不动绑定、canvas、文案语义

**禁改**：所有 `.js`（含 `kitchen.js`／`assembly.js`／`finishing.js`／`preview.js`／`core/`）、`cake-geometry.js`／`storage.js`／`orders.js`、3D／模型／贴图／几何、商品／订单／价格／存档逻辑、方法签名、`app.json`／`project.config.json`、任何文案内容与新图片素材。

## 六、需要用户拍板的决策点

无新增——拷问 5 项 + 力度 4 项均已拍板。**例外**：① 实测发现"加大按钮/阴影会挤压 3D 画面，无法兼顾"；② 图标确需新图片素材。两种都把冲突与备选写进看板"待确认"栏并停下，不自行取舍。

## 七、附录

- 用户截图：`C:/Users/ZMH/.workbuddy/clipboard-images/clipboard-2026-12-12T00-47-46-525Z-3774432b.jpg`（厨房欣赏态 UI 参考；08:56 另一张是 Codex 收尾截图，非 UI）
- 样式文件规模：kitchen.wxss 241 行、bakery-theme.wxss 81 行、home.wxss 28 行、shop.wxss 24 行、app.wxss 29 行
- 证据目录：`build/r37-20261212/codex/`；探针脚本：`build/_r37-*.cjs`
- Git 现状（10:09 实测）：分支 `visual-reproduction-v21`、HEAD `22ae126`、origin `https://github.com/ZMHXunCxks/cake-studio-miniprogram.git`、14 个已改文件、347 个未跟踪文件、main 分支 `ahead 4`
- R36 基线：15/15 通过、四文件白名单、345 文件哈希一致、真实槽 4900 金币未动、测试槽 RESTORE-OK
- 项目协作铁律见 `AGENTS.md`；进度看板 `docs/进度看板.md` 第三节追加 R37 行
