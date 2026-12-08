# Architect 回复通知

更新：2026-12-08。

真实 Architect 发布回复后，邮件与 App 推送独立尝试发送。推送成功、失败或不可用均不取消邮件；邮件不作为推送的备用渠道。普通评论与 Voyager Feed 回复采用同一规则，普通成员回复和主帖发布不触发这类邮件。

服务端在回复保存成功后用 Next.js `after` 执行通知，不阻塞发布响应。通知函数 `notifyArchitectReply` 只接受已持久化回复的类型和 UUID，重新查询实际发布人、显示身份、父级和收件人。真实发布人必须是 human Architect；受管理的 NPC 身份仍以真实发布人判断。不给自己或 NPC 账号发送邮件，不通知隐藏内容或已关闭讨论。

收件邮箱优先使用 Auth 中的当前邮箱，缺失时使用资料邮箱。邮件采用既有 `sendTrackedEmail`，稳定事件键为 `architect-reply/comment/<reply UUID>` 或 `architect-reply/feed/<reply UUID>`。发送结果记录在 `email_delivery_log`，已发送的同一事件不重复发送；失败有日志，不回滚已经成功的回复。邮件沿用团队的 `COLLECTIVE_REPLY_TO`（默认 `architect@multiverseco.org`）。

邮件标题、HTML / 纯文本正文中的回复提示及 App 推送标题，按公开作者的实际 `role` 显示称呼：Architect 使用 `Architect 姓名`（例如 `Architect Valentina Cruz replied to your post`、`Architect Arthur replied to your comment`）；其他角色只显示姓名。真实发布者的 Architect 身份不用于给 Voyager 作者添加头衔。此称呼只用于通知，不写入评论或 Feed 正文；已发送邮件不补发。

Feed 当前只有一级回复：通知父主帖作者，不把同一帖子里出现的其他名字当作收件人，也不推测被提及者的身份。

通过数据库进行已授权的编辑发布时，INSERT 本身不会调用应用通知。发布记录必须先保存稳定 UUID，独立回读确认正文、作者、发布人和父级，再对本轮新回复调用同一个 `notifyArchitectReply`。记录每条的通知结果；不因为结果不明而创建新的回复或新事件键。该函数是 server-only 模块，不是允许浏览器传入任意收件人或邮件正文的接口。

本次变更不自动补发历史回复邮件，也不建立新的计划任务。历史补发需要单独明确范围。
