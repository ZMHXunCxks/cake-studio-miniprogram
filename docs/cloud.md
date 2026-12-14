# 可选的微信云存档试验

公开版默认在本机运行。没有附带个人 AppID、云环境、数据库、密钥或玩家记录。以下步骤限独立测试环境，启用前请核对微信云开发权限和费用。

1. 使用自己的微信小游戏 AppID，在微信开发者工具中配置单独的测试云环境。生产数据和玩家旧档不要导入。
2. 在项目根执行 `node tests/wx-backend.cjs`。输出目录为 `build/cloud-check/cloudfunctions/cakeSaveTest/`。这一步仅构建，脚本不会部署、安装或上传。
3. 先审阅 `cloud/wx-server.js`、`cloud/service.js` 和 `cloud/rules.js`。创建 `cake_save_test` 集合，禁止客户端直接读写，只允许受控云函数操作。为函数设置环境变量 `CAKE_APP_ID`，值为自己的小游戏 AppID。缺少或不匹配时服务拒绝请求。
4. 确认使用测试环境后，再自行通过云开发工具部署上述函数并在云端安装依赖。使用 `game/runtime/cloud-config.js` 中的 `env` 指向自己的环境，`name` 与函数名一致，最后才将 `enabled` 设为 `true`。请勿把带环境信息的配置提交到公开仓库。
5. 核对管理后台的隐私指引、服务内容声明和联系方式。首次同意后，服务端用 `getWXContext()` 读取微信提供的身份信息。昵称、头像和手机号不用于识别玩家。游戏说明不替代微信系统确认。测试库在 release（发布版）关闭。
6. 用两个独立测试账号和两台设备核对进度隔离、断网重连、重复提交、冲突备份与取消。新菜单需要服务端返回 `menuVersion: 1`。旧服务保留随机派单，装饰细节只做本机补充恢复。

## 仍需注意

- 服务器按操作重新计算余额和库存，部分制作过程来自客户端。未实现生产级防作弊、内容审核、数据删除服务和平台发布审核。
- 本地试玩记录只按设备进度分区、日期和动作去重，没有通讯录、昵称、手机号或题字。作品缩略图、故事和草稿保留在当前设备。
- 切换应用身份、测试环境或清除本机数据可能改变可见的存档。不要用真实玩家数据做测试。

微信官方参考包括 [隐私指引](https://developers.weixin.qq.com/minigame/dev/api/open-api/privacy/wx.openPrivacyContract.html)、[隐私授权](https://developers.weixin.qq.com/minigame/dev/api/open-api/privacy/wx.requirePrivacyAuthorize.html) 和 [云函数上下文](https://developers.weixin.qq.com/miniprogram/dev/wxcloud/reference-sdk-api/utils/Cloud.getWXContext.html)。