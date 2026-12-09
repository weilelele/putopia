# Feed 具体评论回复

状态：2026-12-09 已实现并完成隔离与真实预览验证。**v147 已应用生产**（迁移记录 `20261208221901`）；应用发布与上线验收由 [PR #378](https://github.com/weilelele/putopia/pull/378) 跟踪。

## 使用与兼容

在帖子详情中选择评论的 Reply，输入区显示被回复者及完整原文；Cancel reply 取消目标并保留已输入文字。提交后显示 `Replying to 姓名` 与原文，回复仍属于当前主帖。目标与文字一起保存在按账户、主帖隔离的草稿中；结果未确认时不能更换目标，检查结果同时核对正文、主帖和目标 ID。

原有无目标回复不推测其意图，仍表示对主帖的回复。主帖、权限、分页、计数、图片与投票行为延续现有实现。普通本人回复仍使用已验证登录者作为公开作者与发布者；浏览器不增加 NPC 回复或其他真人代发权限。已有管理连接的授权编辑发布可带 `reply_to_id`，公开作者 `author_id` 与真实人类发布者 `creator_id` 分开，账号性质不变。

## 数据与通知

`parent_id` 始终指向主帖，新增可空 `reply_to_id` 指向同帖评论。服务端与数据库 invoker trigger 双重验证同帖、非自身、目标存在；目标字段不可修改。迁移仅增加该列的 INSERT 权限，不改任何 RLS 策略或既有身份、正文、附件保护。

`reply_to_id` 故意使用软引用，不使用级联删除或 `SET NULL`：删除自己的评论不能连带删除其他人的回答，也不能把历史回答改成回复主帖。目标删除后保留目标 ID，界面显示原评论不可用；若目标在提交期间被删除，同样保留回答及不可用状态。数据库校验不对他人的行使用 `FOR SHARE`，以免让现有所有权 UPDATE RLS 错误阻止读取回复目标。

安全调用者视图追加目标公开作者、名称与正文，引用不依赖目标是否在当前分页中。仅返回公开 DTO，不暴露 `creator_id` 或私密资料。编辑或删除目标也更新已加载缓存里的引用。

沿用 [Architect 回复通知](architect-reply-notifications.zh.md)：资格按最终公开作者的 Architect 角色判断，不区分 human / NPC，也不按实际代发人判断。指定评论时只通知该评论作者，所属主帖仍用于生成链接；缺失或跨帖目标跳过通知，不回退到主帖作者。稳定事件键不变，不补发旧邮件，不新增自动任务。

## 验证与发布顺序

先应用新文件 `supabase/schema_v147.sql`，再部署对应应用。该迁移已于 2026-12-09 应用生产；回读确认 RLS 策略逐字段不变、invoker 视图和保护触发器保持启用，历史帖子与评论仅新增可空字段。真实预览已验证读取、三条真人评论、回复入口及游客引导。旧应用仍兼容可空新字段，新应用需要该列和扩展后的视图。

- `npm run design:check`、`npx tsc --noEmit`、`npm run lint`、`npm test`、`npm run build`。
- `node scripts/test-voyager-feed-sql.mjs /absolute/path/to/pglite/dist/index.js`：隔离内存 PostgreSQL。71 项断言涵盖迁移前评论、RLS 策略逐字段保持不变、跨帖/自引用/主帖目标拒绝、本人作者/发布人、编辑发布署名、管理连接触发器保护、计数、删除保留与投票。不会读应用环境或连接生产。
- `node scripts/verification/feed-comment-replies-browser.mjs http://localhost:3109`：真实组件 + 本地内存服务，先 390×844 竖屏，再 1440×1000 桌面。仅允许回环主机；可用 `FEED_QA_BROWSER` 指定 Chrome 可执行文件。验证选择、取消、发布、草稿恢复、超时检查去重、删除目标保留回答、游客交互引导、分页旧目标在刷新首屏的引文、加载更多去重及投票互斥。
- 浏览器截图与结果：[验收目录](../design/feed-comment-replies-20261209/README.md)。本地使用虚拟 Supabase 回环地址，没有真实账号登录、生产测试发帖或邮件发送。接口行为、SQL/RLS 和 UI 分层验证；发布前后的线上检查使用真实页面和只读数据库回读；未发布测试评论或触发测试邮件，实际提交及通知收件人由隔离测试覆盖。

## 本次独立生产清理

用户另行明确授权精确删除 Ryo 的两条历史回复；此清理已执行，不依赖本功能上线。

主帖保留：`e17787f8-de4e-5a39-b1b5-4543cd7c717e`。

删除：`a566eabc-dfe4-443c-904f-1c6a2a90c9c6`、`79bcbd2f-2730-5b30-904b-e99d94a6866d`。执行前回读两条作者、实际发布者、正文、父级、所有讨论与外键；两条均无子回复、投票或关联邮件。事务逐字段校验源讨论后仅按两 ID 删除，独立回读目标数为 0。主帖与 Nobahde、mousez144!!、Seraphina 三条真人评论逐字段保持不变。

独立完整审计保存在主工作目录的 `output/npc-intel-daily/runs/20261209-manual-delete-ryo-replies/`：`context-manifest.json`、`production-before.json`、`delete.sql`、`production-after.json`、`state-before.json`、`state-after.json`、`result.json`。`state.json` 的两项保留原正文、发布时间与历史发布状态，另标删除并加墓碑，禁止恢复或重发。没有推进扫描游标、修改频率、发布新回复或重发邮件；锁已按拥有者检查后释放。运行资料不纳入功能 PR。
