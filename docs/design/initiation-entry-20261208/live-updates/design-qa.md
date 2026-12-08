# 真实更新接入验收 · 2026-12-08

来源：用户接受 NEW + 简短更新摘要方案，要求接入真实 Initiation 与包裹更新，查看对应内容后清除。

外观沿用已确认的 20° 左斜边、右侧贴边、底侧贴 Tab 栏。浮动入口单条显示简短摘要，多条显示实际未读数量；Dashboard 原入口在身份旁增加紧凑 NEW，保留角色、标题与原卡尺寸。通知正文放在对应概览／包裹状态位置；Package 3 橙色表面使用深蓝正文与深蓝底灰白字标记，保证可读性。

浏览器主目标 390×844。`/dev/initiation-updates` 使用真实 Provider、DashboardVoyagerHeader、FloatingInitiationEntry、InitiationView、InitiationUpdateNotice 和发布编辑器；所有 load/read/publish 操作都注入内存服务，不接触生产账户或已读记录。

通过项见 [browser-results.json](browser-results.json)：提醒与精确锚点、Dashboard 不确认已读、屏幕外与短暂经过不确认、弹窗暂停、可见停留后确认具体事件、只清除成功响应的 ID、新到事件保留、账户切换隔离、写入失败保留、公布正文需实际查看、全部查看后恢复普通态。

后台文档状态检查使用显式 `visibilityState=hidden` 信号模拟：当前无头 Chrome 会把多个标签均报告为 visible / focused，因此没有把该环境中的 Tab 切换当成真实后台证据。应用读取浏览器真实 visibilityState 与 hasFocus；纯逻辑计时测试也验证中断后重置。

发布编辑器另外通过：必填校验、目标区块选择、成功结果展示与重复点击防护。只用了本地发布函数，没有向真实用户发布测试内容。

| 截图 | 说明 |
| --- | --- |
| [Dashboard 未读](dashboard-unread.png) | 原入口保留身份并加 NEW；右下摘要按实际数量显示 |
| [包裹已查看](package-viewed.png) | 具体包裹通知确认后从 NEW 变 UPDATE，正文保留至离开本次页面 |
| [新更新保留](newer-update-retained.png) | 已读旧版本后，新包裹事件仍提醒 |
| [发布表单](publisher-mobile.png) | 真实编辑器以本地服务验证，顶部 LOCAL QA 控件不进入产品 |

生产数据库 v141 已应用、真实私有 Data API 读取成功；不存在此次接入造成的历史事件回灌。详见[运行与迁移记录](../../../operations/initiation-update-notifications.zh.md)。原始实现后已在最新 main 的独立发布分支复验；完整类型、lint、1196 项测试和生产构建通过，见运行记录的“干净发布分支复验”。最终上线以本 PR 的合并和部署结果为准。
