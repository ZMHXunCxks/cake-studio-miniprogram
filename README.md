<p align="center">
  <img src="miniprogram/images/小程序头像.png" width="96" alt="草莓奶油蛋糕">
</p>

<h1 align="center">蛋糕体验坊</h1>

<p align="center">在 3D 厨房接一张订单，从称第一克面粉到写下最后一句祝福。</p>

<p align="center">
  <a href="https://github.com/ZMHXunCxks/cake-studio-miniprogram/releases/download/v1.3.1/cake-studio-v1.3.1.zip"><strong>下载 v1.3.1 工程</strong></a> ·
  <a href="#运行项目">运行项目</a> ·
  <a href="PROJECT_STATE.md">开发状态</a>
</p>

**v1.3.1 · 原生微信小程序**　Three.js 3D 厨房 · 本地存档 · 无需自建服务器

| 厨房布置 | 花嘴大小 | 水果点缀 |
| :---: | :---: | :---: |
| ![转向拱窗，左墙标签高亮](docs/showcase/window.png) | ![小、中、大三档花嘴](docs/showcase/piping.png) | ![草莓、芒果和蓝莓放在蛋糕顶面](docs/showcase/fruit.png) |

*微信开发者工具画面。顶面支持摆放水果、挤花和覆盖写字。*

## 水果与奶油花

把水果放在奶油花上，花尖会随接触位置轻轻下陷。撤销水果，奶油恢复原状。

三种大小的奶油花可以混搭。蛋糕中央也能自由装饰，最后再覆上祝福文字或巧克力铭牌。

## 做一单蛋糕

1. **接单和备料**　看清夹心、奶油颜色、装饰数量和祝福语。按住倒入，观察实时重量，再分蛋、搅拌、打发和翻拌。
2. **烘烤和组装**　入模烘烤、倒扣冷却、切成三片，依次完成两层夹心。外层奶油挤到 80% 可进入抹面，抹平达到 85% 可继续。
3. **裱花和装饰**　小、中、大三档只影响新挤出的奶油花。草莓、芒果和蓝莓可作免费点缀。可以在中央摆放装饰，并用两种方式写祝福。
4. **出品和布置**　在评分卡查看扣分与金币，用游戏金币购买材料和装饰。厨房支持转向四面墙、预览和移动挂画。

<p align="center"><img src="docs/showcase/receipt.png" width="390" alt="评分卡样式示例，列出分数、金币与扣分原因"></p>

## 运行项目

1. 登录有此私有仓库访问权限的 GitHub 账号，下载 [v1.3.1 小程序工程 ZIP](https://github.com/ZMHXunCxks/cake-studio-miniprogram/releases/download/v1.3.1/cake-studio-v1.3.1.zip)，解压后找到 `project.config.json`。
2. 打开[微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download/)，选择**小程序**，导入包含该文件的目录。源码目录为 `miniprogram/`。
3. 使用可用的普通小程序测试号，点「编译」。看到「蛋糕体验坊」后点「开始接单」或「继续制作」，检查厨房是否完整显示。

如果出现找不到 `miniprogram/game.json` 的提示，检查是否误选了小游戏模式或小游戏 AppID。小游戏迁移另行开展。此工程入口是 `app.js` 和 `app.json`。

## 运行环境与存档

- 使用原生 WXML、WXSS、JavaScript 和 Three.js r160。厨房及试摆共用分包，模型和贴图随工程提供。
- 游戏使用本地存档，不含账号登录、真实支付或云端同步。换微信、AppID 或设备时原进度可能不可见。断点按工序恢复，部分细节需要重做。
- 主要目录为 [业务规则](miniprogram/core/)、[厨房和试摆](miniprogram/pages/kitchen/)、[本地资源](miniprogram/images/)。已知限制见[项目状态](PROJECT_STATE.md)。

## 使用说明

个人自用项目，未授予开源许可。复用代码或素材请先联系作者并核实授权。保留 [Three.js 许可](miniprogram/pages/kitchen/libs/THREE-LICENSE.txt) 和 [OrderHand 字体许可](miniprogram/pages/kitchen/OrderHand-LICENSE.txt)。
