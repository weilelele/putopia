# Feed 发布入口与 Initiation 付款显示规则 · 2026-12-08

**2026-12-10 最新规则：当前身份控制入口，取代下文最初的历史付款判断。Guest／Applicant 显示，Voyager／Architect 隐藏；历史付款或退款不参与判断。**

本次从已合并的 main e15c58c4 建立 `codex/feed-compose-header`，提交前同步 main f7f19f76。实现与验收通过本分支的 PR 提交；合并前生产保持原版本。

## 行为

- Share an update 只在 Feed 列表顶部右侧，位于 FEED / MEMBERS / LOGS 下方，随正文滚动。详情页仅保留回复；发帖权限和编辑器保持原逻辑。
- Dashboard 原入口可见时不显示浮动入口；未付费用户直接进入、刷新其他浏览路由即可显示，不再依赖先访问 Dashboard；浮动入口跨浏览路由保留。左侧 20° 斜边、右侧贴边、下侧贴实际 Tab 栏上沿。
- 真实 Initiation 订单或历史 Voyager Pack 的 `paid_at` 非空即视为曾付款，整个浮动入口隐藏；后续退款、包裹或内容更新不重新出现。不以角色、待付订单或当前权益推断付款。
- Dashboard 原入口只保留 VOYAGER INITIATION，不重复身份行、不显示 NEW 或额外摘要；未读时箭头以 1.6 秒周期持续往返 10px，并略加粗。保持原 88px 最小高度，摘要保留在可访问名称，链接定位到对应真实版本。前台实际查看对应内容持续 1.5 秒后清除，其他未查看更新保留。
- 未付费时原入口与浮动入口箭头以 2.8 秒周期轻移 4px、回位、停顿并持续重复；付款后且无未读时停止；有未读时使用更明显的更新动效。未知付款状态且无未读时保持静止，不显示浮动入口。减少动态设置取消全部循环。
- 付款确认与通知读取结果独立；即使通知服务暂不可用，确认付款后也关闭入口。会话中已经确认曾付款，不会被更旧的未付费读取恢复。

## 验证

`/dev/feed-compose-layout` 使用真实组件、真实 provider 和完全内存化的 Feed／付款／包裹服务，只在 development 可用。效果图为 390×844 的浏览器实际渲染，显示的是示例数据；未写入生产账户、帖子、订单或物流记录。无需数据库迁移。

- `node scripts/verification/feed-compose-layout.mjs`：列表发布与详情回复、原入口可见性、跨页面保留、持续箭头、付款后整块隐藏、Dashboard 包裹状态、付款保持、通知故障、减少动态、320/390/1440px、200% 文字，浏览器无异常。
- `node scripts/verification/initiation-updates.mjs --output /private/tmp/putopia-feed-notification-qa`：对应内容曝光、弹窗遮挡、前后台、账号隔离、接口失败、更新版本与已读清除通过。
- 2026-12-10 最新验证：Vitest 139 个文件、1262 项测试全部通过。
- TypeScript、lint、design:check 和生产 build 均通过；lint 仅保留既有警告。

## 效果图

[真实按钮的未读更新动效](dashboard-update-arrow.gif)：1.6 秒持续往返，位移 10px；不显示角色重复行或 NEW，正常状态与未读状态高度均为 88px。

- [未付费 Feed 列表](feed-unpaid-mobile.png)
- [未付费详情，仅回复](detail-unpaid-mobile.png)
- [已付费 Feed，无浮动入口](feed-paid-mobile.png)
- [已付费 Dashboard，无更新](dashboard-paid-mobile.png)
- [已付费 Dashboard，包裹提醒在原入口](dashboard-package-mobile.png)
- [未付费 Dashboard 原入口](dashboard-unpaid-mobile.png)

## 2026-12-10 直接进入修正

移除 `encountered` 浏览历史条件。是否展示只取决于真实付款结果、当前浏览路由和 Dashboard 原入口是否可见；从外部链接直接进入、刷新其他 Tab 或详情页，不需要先回 Dashboard。已付款、付款状态未知、独立任务页和 Initiation 目的页继续隐藏。

新增 `scripts/verification/initiation-direct-entry.mjs`：在全新浏览器上下文直接进入 Feed、Intel、Devices、Worlds、帖子详情及 Profile，验证刷新和跨页保留、Dashboard 原入口进入／离开视野、付款后隐藏与目的页／任务页排除。服务完全在内存中，无生产写入。

已同步 main `25992aa9` 并保留其 Feed 分层回复；直接进入回归、原 Feed／付款动效回归及通知阅读回归均通过。设计检查、TypeScript、lint（0 errors，26 个既有 warnings）、全部测试和生产构建通过。
