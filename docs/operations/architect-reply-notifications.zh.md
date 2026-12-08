# Architect 回复通知

更新：2026-12-09。

回复的最终公开署名账号 `author_id` 当前角色为 Architect 时，邮件与 App 推送独立尝试发送；该账号是 human 还是 NPC 均不影响通知资格。推送成功、失败或不可用均不取消邮件；邮件不作为推送的备用渠道。普通评论与 Voyager Feed 回复采用同一规则，普通成员回复和主帖发布不触发这类邮件。

服务端在回复保存成功后用 Next.js `after` 执行通知，不阻塞发布响应。通知函数 `notifyArchitectReply` 只接受已持久化回复的类型和 UUID，重新查询最终公开作者的角色、显示身份、父级和收件人。通知资格只按最终公开账号的 `role=architect` 判断，不依赖 `posted_by_id` / `creator_id` 的角色或账号性质；实际发布人继续由原写入路径校验并保留审计，通知逻辑不扩大代发权限。自回复也按公开 `author_id` 判断：Ryo 回复代发人 Weile 的评论可以通知 Weile，Ryo 回复自己则不通知。收件人仍限真人账号，不通知隐藏内容或已关闭讨论。

收件邮箱优先使用 Auth 中的当前邮箱，缺失时使用资料邮箱。邮件采用既有 `sendTrackedEmail`，稳定事件键为 `architect-reply/comment/<reply UUID>` 或 `architect-reply/feed/<reply UUID>`。发送结果记录在 `email_delivery_log`，已发送的同一事件不重复发送；失败有日志，不回滚已经成功的回复。邮件沿用团队的 `COLLECTIVE_REPLY_TO`（默认 `architect@multiverseco.org`）。

邮件标题、HTML / 纯文本正文中的回复提示及 App 推送标题，按公开作者的实际 `role` 显示称呼：Architect 使用 `Architect 姓名`（例如 `Architect Valentina Cruz replied to your post`、`Architect Arthur replied to your comment`）；最终署名是 Voyager / Applicant 等非 Architect 时不发送这类通知，即使是由真人 Architect 代发。此称呼只用于通知，不写入评论或 Feed 正文；已发送邮件不补发。

Feed 评论回复实现见 [Feed 评论目标与验收](feed-comment-replies.zh.md)（需先应用 v147，再部署应用；v147 已于 2026-12-09 应用生产，迁移记录 `20261208221901`）。`parent_id` 仍指向主帖；`reply_to_id` 指向该帖下具体评论。旧回复通知父主帖作者；指定评论的回复只通知该评论的公开作者，不同时通知主帖作者。通知函数重新核验两级关系；目标已删除、跨帖或无效时跳过，绝不回退到主帖作者。邮件/推送继续链接到所属主帖，稳定事件键不变，不根据正文中的名字推测收件人。

通过数据库进行已授权的编辑发布时，INSERT 本身不会调用应用通知。发布记录必须先保存稳定 UUID，独立回读确认正文、作者、发布人和父级，再对本轮新回复调用同一个 `notifyArchitectReply`。记录每条的通知结果；不因为结果不明而创建新的回复或新事件键。该函数是 server-only 模块，不是允许浏览器传入任意收件人或邮件正文的接口。

本次变更不自动补发历史回复邮件，也不建立新的计划任务。历史补发需要单独明确范围。
