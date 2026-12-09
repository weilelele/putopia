# Initiation 与包裹未读更新 · 2026-12-08

## 状态

用户已确认入口外观、更新状态，并授权接入真实更新和按内容清除提醒。`supabase/schema_v143.sql` 已应用到生产项目 MC Home（`oxwfnmcwovxnrvagxzdz`），迁移名 `initiation_update_notifications_v141`。原接入时生产已有 v119–v140 的迁移历史，通知 SQL 以 `initiation_update_notifications_v141` 应用。上传期间 PR #363 在 main 新增同名 v141 文件及 v142，因此本 PR 将通知文件重命名为 `schema_v143.sql`，原已应用 SQL 内容完全不变，不重复执行数据库变更。原 SQL 内版本注释保留为历史记录。

生产验证：两个表均开启 RLS；anon / authenticated 无表读取或 RPC 执行权限；五个函数均为 SECURITY INVOKER、固定 search_path；三个来源触发器存在；实际 Data API 私有读取 RPC 成功。Supabase 安全和性能检查均 complete，本次对象无相关 warning。应用后初次检查事件与已读均为 0，未回灌历史状态，未改动订单、付款、身份种类或物流状态。

**上传合并准备：** 数据库已开始为后续真实变化保存事件。发布分支 `codex/initiation-update-entry` 从最新 main `b9a257b6` 独立建立，只移植本次功能；保留 main 已有的会员结算、Shopify、Web Push 和包裹详情实现。当前原工作区中的其他任务及 outputs 未纳入。上线以本 PR 的合并和部署状态为准。

## 真实来源

| 来源 | 何时记录 | 页面对应位置 |
| --- | --- | --- |
| `initiation_members` | 新成员、active/source/order_id 实际变化 | Initiation 概览 |
| `initiation_entitlements` | 已有权限的 active 实际变化；新建权限不与成员确认重复 | Initiation 概览 |
| `initiation_shipments` | 新增非 planned 状态，或 status/tracking_url/tracking_number 实际变化 | 对应 Package 1–4 的状态附近 |
| 内容发布 | 已注册的人类 Architect 明确发布不可变的 Release ID、目标区块、摘要和正文 | 选定概览或 Package 区块，直接展示发布正文 |

重复写入相同状态不发新提醒；普通部署、席位数字变化、尚未发布的编辑、planned 空物流记录不发提醒。每个来源只显示最新有效版本，旧状态不会在读完最新版本后重新冒出。多个来源合并为真实未读数量。

数据库表：`initiation_updates` 保存不可变事件，`initiation_update_reads` 保存 `(user_id, update_id)` 的幂等已读记录。包裹／成员／权限记录上的 `notification_revision` 关联本次状态的准确事件 ID；服务端快照携带该 ID，页面不展示、也不确认与快照不一致的私人事件。

## 内容发布

后台导航新增 **INITIATION UPDATES** → `/admin/initiation-updates`：

1. 填写唯一 Release ID、用户应查看的区块、简短提醒标题和完整更新正文。
2. 核对表单正文后点击 Publish update。正文以纯文本显示，不解析 HTML。
3. 页面显示确认结果并列出最近 20 条已发布记录。相同 Release ID 与相同内容重试只返回原事件；相同 ID 不能改写正文或目标区块，修订内容必须使用新 ID。

发布 Server Action 验证当前会话，数据库再次要求已注册的人类 Architect，并记录真实发布者；NPC 与普通账户不能发布。历史加载失败时不显示发布表单。此次没有发布任何正式更新正文。

底层 RPC 是 `publish_initiation_update(p_actor, p_revision, p_section, p_summary, p_detail)`，仅 service_role 可调用；应用必须从已验证会话取得 actor，不接受客户端指定发布者。生产包裹维护、Shopify / Stripe 后台流程仍写原始包裹表，触发器自动衔接，无需额外“发送提醒”步骤。

## 查看与清除

- 更新仅在 Dashboard 原入口显示：不显示 NEW、重复身份行或额外摘要，通过持续往返的箭头提示未读，不增加按钮高度；摘要仅用于可访问名称，完整内容在目的页显示。右下角只用于未付费邀请，不承载包裹／内容提醒。服务端通过 Initiation 订单和历史 Voyager Pack 的 paid_at 确认曾付款，已付款后整个浮动入口隐藏；待付和角色不会当作付款。未知时不显示，已确认付款不会被后续旧读取恢复为未付款。不修改付款与权益。点击 Dashboard 更新定位 `/voyager-initiation#initiation-update-<具体 ID>`。
- 概览只确认概览中的更新；包裹只确认实际可见的对应通知。Granted 成员隐藏付费包裹卡时，已发布的相关内容正文单独展示，仍有可到达的锚点，不制造付款或包裹权限。
- 内容进入视野、文档前台且拥有焦点、没有阻挡弹窗，连续达到 1.5 秒，才发送该 ID 的确认。短暂经过、离开视野、后台、打开弹窗均重置计时。
- 服务端再次验证当前会话必须与原页面账户相同；仅允许确认自己的私人事件及对该账户可见的公开版本，不能确认其他人的物流。
- 仅收到服务端的具体 ID 成功确认后才停止未读箭头提示；失败保留并在重新阅读时重试。旧页面确认旧事件不影响后来到达的新事件。
- 同页通过事件立即更新入口；同浏览器其他标签通过 storage 信号重新读取服务端；其他设备在页面切换、返回前台或每分钟前台检查时同步。没有本地“全部已读时间戳”。
- 缓存的 Initiation 页面缺少新事件时，先做一次针对该事件集合的数据刷新。通知本身挂载后处理精确锚点，避免链接命中尚未加载的内容。弹窗／付款操作期间不主动刷新。

## 校验

- `node supabase/tests/initiation-updates-v143.mjs /private/tmp/putopia-initiation-update-sql/node_modules/@electric-sql/pglite/dist/index.js`：55 项内存 PostgreSQL 校验通过，覆盖真实触发器、幂等、旧读竞争、新事件保留、来源版本、事务回滚、不同账户、NPC / 未注册账户、发布者权限、公开版本去重及低权限拒绝。依赖固定为 `@electric-sql/pglite@0.5.8`，只安装在临时目录。
- Vitest 全部通过，另有纯逻辑测试覆盖校验、紧凑摘要、准确来源版本与连续阅读计时。
- 应用源码 TypeScript、相关 TSX/TS lint、设计检查（包括新增未跟踪文件）、`git diff --check` 通过。
- 生产 webpack 编译成功；后续全仓类型检查仍被原有 `outputs/analytics/shopify-checkout-20261125/capture-audit/production-src/` 缺失模块阻挡。全仓 lint 的原有 outputs 错误见首版验收记录；本次相关文件 lint 无错误。
- 浏览器使用真实 Provider、InitiationView、通知阅读组件、后台编辑器和仅内存服务，未创建真实账户、支付、物流或已读测试记录。[结果与截图](../design/initiation-entry-20261208/live-updates/design-qa.md)。

生产只执行了授权所需的新增迁移及只读验证；写入与竞态测试全部在内存数据库或本地样例中完成。后续修改已应用 schema 必须新增版本迁移，不编辑 v141。

## 干净发布分支复验

2026-12-08：基于 main `b9a257b6` 的独立工作区完成 `npm ci`、`npm run design:check`、完整 `npx tsc --noEmit`、`npm run lint`（0 error，26 条既有 warning）、`npm test`（133 个文件、1196 项测试）、55 项内存 PostgreSQL 校验和 `npm run build`，全部通过。生产构建生成 77 个静态页面；不再受原工作区 outputs 影响，未修改类型或 lint 配置来绕过检查。使用占位构建环境，不携带生产凭据。

真实 InitiationView 的 15 项移动端阅读流程已在该发布分支重新通过，无 pageerror。可复现：`npm run dev -- --port 3105` 后运行 `node scripts/verification/initiation-updates.mjs --base-url http://127.0.0.1:3105 --output docs/design/initiation-entry-20261208/release-verification`。结果位于对应目录。

迁移文件并发重名处理：`schema_v143.sql` 的 SHA-256 为 `2fd62f8ffa61c546f2ade893f107f46944f294d0f39e8111c0515be776ffd5bc`，与此前已应用的通知 SQL 一致。main 的 Explore v141/v142 保留；仅本 PR 的文件归档编号改变。
