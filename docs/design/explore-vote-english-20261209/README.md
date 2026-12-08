# Explore vote: English labels and post-vote counts

2026-12-09。按用户更正统一英文：`Vote received`、`1 vote` / `2 votes` / `0 votes`。同时翻译加载、不可用和重试提示；可访问名称与title使用相同单复数，完整票数保留在可访问名称中。

本轮尚未投票的用户不显示票数，即使服务端返回了历史/Architect统计也隐藏。只有`task.mySelection`存在时显示服务端统计；刚确认但新统计未返回时仍等待，不提前显示旧数字。后端读取与写入、权限、数据库和视频处理均未更改。

英文单位采用两行圆内标签：上行数字和本人投票勾选，下行vote/votes。保持最小12px，不让窄屏的votes挤出圆。截图来自真实组件的本地模拟成功态，不是真实投票数据。

验证：`?counts=preloaded`向未投票fixture预置统计，确认页面仍无票数；提交后显示9 votes / 3 votes / 0 votes / 1 vote；加载/读取失败重试、仅一次提交、切换轮次、关闭再打开、320/390/768/1440尺寸检查通过。类型检查、lint零错误、设计检查及1213个测试通过；发布前另检查生产构建。无真实投票写入，无迁移。

运行：启动既有本地Storage fixture和开发服务器后，执行`node scripts/verification/explore-vote-receipt.mjs`。
