# 待接续：外层抹面、可移动试摆、新烘焙挂画

## 接续结果（2026-11-22 已完成实现与自测）

三项已完成实现，主UI76项+补测10项通过，金币/库存/购买/布置/原断点均恢复并比对。用户逐项确认仍待完成。详细记录见项目根 PROJECT_STATE.md 和 Codex 工作区 evidence-coating-preview-art-20261122/验收说明.md、verification-final.json。原图/提示词已保存于 assets/bakery-wall-art-v1.png、.prompt.txt。源聊天额度中断后，本聊天已完成接续，不需再次生图或重复实现。

后续只需收集三项用户反馈；320×568 模拟机型和实体 iOS/Android 尚未测。本轮没有上传发布。以下内容为当时的原始交接，不代表仍未实现。

用户原话（2026-11-22，Asia/Shanghai）：现在五小时额度只剩5%，没做完则下次刷新五小时定时继续；快没额度时做好交接，在本项目开新话题，用 GPT-6.1 Sol 高思考继续。最后一片盖上后，外层挤奶油和抹面实际落在第二层夹心，要求先测试复现、修复、再次测试。试摆应有多视角、可移动。烘焙小画要求写提示词用 image 重新生成并替换。

## 当前事实和复现

- 实际源码 D:/软件/workb缓存/微信小程序；C:/Users/ZMH/Documents/ChatGPT/优化蛋糕项目/cake-studio 是目录联接；cake-studio-review 旧快照不要改。
- 先读 PROJECT_STATE.md。当前0.2.9，保留先前1.8秒过渡、冰箱、字体滚动和另一轮库存/价格/挂画改动。其他聊天可能同时改源码，不要整目录覆盖备份。
- 外层错误已通过 Node + 真实 buildKitchen 模型确定性复现：data.phase='fill2Fruit' 时调用 beginPipeStage('coatPipe')，结果第二层 ridge.visible=true，而 outer.top.ridge.visible=false、outer.side.ridge.visible=false。
- 根因：assembly.js/onNextLayer 调用 advancePhase({phase:next}) 后立即 beginPipeStage(next)。fill2Fruit→coatPipe 跨大阶段，advancePhase 先保留旧phase300ms，beginPipeStage 虽接收phase参数却忽略，currentTargets() 只读取 data.phase。结果第二层固化蒙版被重新绑定，外层模型未启用。普通单“自动跳过水果盖片”也经过相同路径。
- 优先修复：让 currentTargets 支持显式phase（默认当前phase），beginPipeStage(phase) 使用传入目标phase；审计全部初始化调用和恢复路径，确保已固化夹心不重新挂共享蒙版。不能只改提示、评分或镜头。
- 修复前保存可重跑失败断言；修复后检验第二层smooth保持固化、第二层ridge保持隐藏、外层top/side可见；用真实射线分别命中顶层和侧面，挤出/抹面蒙版对应正确；完成后镜头各角度检查整体包覆。至少走一次第二层完成→盖顶片→挤外层→抹整体；普通无配料订单同测。不要仅沿用自动脚本填蒙版100%作为视觉通过。
- 现有验收工具：实际项目 build/verify-v0.2.9-layout.cjs（普通单全流程）、build/verify-kitchen-regressions.cjs、build/verify-v0.2.8-interactions.cjs。工作区 tools/verify-experience-v029.cjs、tools/verify-experience-ui-v029.cjs。微信自动化此前用 ws://127.0.0.1:9420，最近库存轮报告端点未就绪，需要先探测，不能将旧截图当新通过。
- UI验收先备份用户金币、inventory、购买布置和原订单断点，结束原样恢复并比对。0.2.9旧 tools/save-before-v0.2.9.json 不能覆盖本轮用户新进度，必须重新备份。

## 试摆

- pages/kitchen/preview.js 的 onTouchStart 在 data.environment 为true时直接return，环境商品（冰箱、挂画等）完全不能拖动。onResetView 为环境用 decorView 固定取景，蛋糕才支持 yaw/elevation。
- 增加环境商品可拖动旋转/环绕，并提供常用视角按钮（例如正面、左侧、右侧、全景；蛋糕可提供顶面/侧面）。支持缩放或平移/移动取景，限制相机穿墙、穿桌和看丢商品；复位回当前商品默认视角。屏幕一屏布局、换商品、窗口尺寸变化、撤下对比、免费且不改存档都要保留。
- 不能只新增一组静态截图冒充用户可操作；需要实际手势验证和多角度证据。

## 烘焙小画

- 原实现是 core/scene-decor.js/artFrame 中 wallArt 没有纹理时拼出的圆柱小蛋糕和樱桃，loadDecorTextures 未加载 wallArt。
- 本聊天将使用内置 image_gen 生成新的暖色手绘烘焙插画，并在生成后通知新聊天资产路径。新聊天先不要重复生图；先做代码和试摆。若未收到路径，检查原聊天后续消息或工作区 assets 下本轮文件。
- 图像用途为墙内画芯：4:3横幅、奶油纸/水彩/细腻水粉质感，草莓奶油蛋糕与少量烘焙元素，精致温馨、缩小仍清楚；无文字、无水印、无外画框、无房间透视。不改用户猫照片。
- 生成原图和提示词留在工作区assets，压缩游戏副本放厨房分包images；通过loadDecorTextures用专用离屏2D canvas加载到wallArt。厨房与preview的WXML补canvas；挂画和商城wallArt缩略图同步，保留商品键/价格和已有购买状态。
- 父聊天只负责生图和交接，不与新聊天并行修改实现文件。

## 交付

更新PROJECT_STATE和本轮报告。逐项列出复现证据、修复与复测结果，用户确认待完成。未测真实手机/短屏必须写清楚。最后给用户1外层抹面、2多视角试摆、3新挂画三项确认方式。

用户是软件/Codex小白，过程中用简短中文解释为什么要给具体步骤、预期效果和验收动作，不能只做事不教。只本地，不上传、不购买服务。
