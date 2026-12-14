# 猫语蛋糕 DIY 店

**微信小游戏 · 2.4.0-rc.4 · 柠檬的第一张邀请**

柠檬想给新邻居送一份甜点。点两下挤出奶油花，挑一颗草莓，写上「天天开心」。也可以从一碗面粉开始，亲手称料、分蛋、烤胚、切层，再决定每一层藏什么。

[下载完整小游戏工程 ZIP](https://github.com/ZMHXunCxks/cake-studio-miniprogram/archive/refs/heads/wechat-minigame.zip) · [快速开始](#快速开始) · [版本记录](CHANGELOG.md) · [云存档配置](docs/cloud.md) · [素材与许可](NOTICE.md)

| 第一次进店 | 柠檬的邀请 | 亲手称料 | 作品与回信 |
|:---:|:---:|:---:|:---:|
| ![封面](docs/screens/cover.jpg) | ![店铺](docs/screens/shop.jpg) | ![称量](docs/screens/pour.jpg) | ![真实出品](docs/screens/delivered.jpg) |

这些画面来自微信开发者工具，订单和进度均为测试数据。下载内容是可导入的候选版源码，尚未在微信正式发布。

## 快速开始

1. 下载并解压 ZIP。打开微信开发者工具，选 **小游戏** → **导入**。
2. 选择含 `project.config.json` 的顶层目录。代码目录已配置为 `game/`。选择可用的测试模式或填入自己的小游戏 AppID（应用标识），不要使用普通小程序的标识。
3. 点击 **编译**。首次可展开协议，确认后点 **开始做蛋糕**。公开版默认本机保存，无需部署云函数。若当前工具不接受游客配置，请使用自己的小游戏 AppID 重新导入。
4. 在店里选 **先装饰一块小蛋糕**。在蛋糕边缘挤两朵花，点水果后再点蛋糕摆放。题字后点 **写上祝福** 和 **出品评分**。练习只保存作品，完整订单才发金币。

## 玩法

- **自由制作**　按住倒料，观察合格区。转动蛋糕挤奶油，覆盖达到 80% 后抹面，抹平达到 85% 后进入下一步。
- **柠檬来信**　从见面礼到回礼，再到两人的下午茶，连续完成三封邀请。四组主题按本机周一轮换，使用独立练习进度，随时回店。
- **按单经营**　逐层核对夹心，缺项会影响报价。顶饰买一次即可重复用，商城为在做的订单预留材料预算。
- **记录作品**　回信会提到实际摆料。作品册在当前设备保留最近 6 张卡片，切面按实际夹心绘制示意图。
- **再来一单**　可在两种付得起材料费的口味之间选择。未完成的订单优先恢复。
- **可选互动**　设置里可关闭音效和振动。主动分享发送预设的猜夹心主题，不附带昵称、自由题字或作品原图。

<details>
<summary>查看故事委托、分层、隐私选择与作品册</summary>

| 首次选择 | 夹心清单 | 奶油花 |
|:---:|:---:|:---:|
| ![隐私说明](docs/screens/policy.jpg) | ![夹心](docs/screens/fill1Fruit.jpg) | ![挤花](docs/screens/flowers.jpg) |
| ![作品册](docs/screens/album.jpg) | ![切面](docs/screens/cut.jpg) | ![下一单](docs/screens/menu.jpg) |
| ![来信](docs/screens/letter1.jpg) | ![抹茶回礼](docs/screens/story1.jpg) | ![回礼分层](docs/screens/slice1.jpg) |

</details>

## 版本与目录

| 分支 | 用途 |
|---|---|
| [wechat-minigame](https://github.com/ZMHXunCxks/cake-studio-miniprogram/tree/wechat-minigame) | 当前小游戏独立快照。使用 Canvas（画布）和 WebGL（三维图形接口） |
| [main](https://github.com/ZMHXunCxks/cake-studio-miniprogram/tree/main) | 原微信小程序，工程和进度独立 |
| [CakeMini](https://github.com/ZMHXunCxks/cake-studio-miniprogram/tree/CakeMini) | 保留的历史分支 |

- `game/runtime/` 管理画面、触摸、首次说明和同步。入口文件为 `game/game.js`。
- `game/core/` 管理订单、物价、评分和断点。厨房在 `game/pages/kitchen/`。
- `game/store-images/` 为商城大图分包。`cloud/` 和 `tests/` 在游戏包之外。

## 验证与边界

在项目根目录用 Node.js（脚本运行环境，已用 v26.15.0 验证）执行以下命令。无需安装游戏运行依赖，测试产物写入 `build/`。

```sh
node tests/run.cjs
```

通过时最后一行显示 `PASS · 15 checks and build steps`。检查覆盖资源、布局、称料、滚动、摆料、断点、订单预算及模拟云同步。测试使用合成数据，不访问真实玩家进度。

- 本机与云端数据分区保存。清缓存会丢失本机作品和未同步进度，请先保留备份。
- 厨房按工序恢复，部分奶油笔迹、果酱路径和动画不会逐帧重现。突然强退可能丢失最后一步。
- 真机帧率、触感、微信平台隐私弹窗与双机分享需要在自己的账号和设备复验。开发环境的云规则仍需独立安全评估。
- 项目和设计由 **ZMHXunCxks** 维护，开发和插画使用 AI 辅助。第三方许可与原创素材范围见 [NOTICE.md](NOTICE.md)。

![店猫柠檬的正面、侧面、背面设定](docs/lemon.jpg)
