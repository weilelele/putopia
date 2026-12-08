# Voyager Initiation：seat → 价格 → 权益

2026-12-09。按用户确认的 [12 月 1 日完整效果图](approved-reference.png) 实现并获准上线。

## 本次变更

- 未付费页面依次显示介绍、两个 seat 数字、购买区、权益、FAQ。seat 保留批次和标签，去除头像队列与说明图标。
- 保留线上 $12 Voyager Membership / $38 Initial / $488 Complete 三档。已有 $12 Membership 的升级仍为 $26 / $476，Initial 到 Complete 仍为 $460；已付费用户继续查看自己的记录。
- 从权益章节和 $12 选中卡缩略图删除 Parallax Array；同步移除 FAQ、兼容结算摘要及 Delivery & aftercare 中的付费观测表述。
- 完成注册的用户参与观测已由主干的 `getRegisteredParallaxViewer` 与 `stage_registered_parallax_observation` 路径支持，本次不改权限、数据库、价格、支付处理或发货计划。没有数据库 migration。
- 桌面将购买区限制为现有 560px 表单宽度，seat 仅占数字所需高度；手机保持单列。

## 与确认稿逐项对照

| 项目 | 确认稿与实现 |
| --- | --- |
| 顺序 / 动作位置 | seat 位于购买区前，唯一购买按钮在三档选择之后，权益在下方 |
| 字体 / 字号 | 继续使用 Courier Prime、现有字号角色，下限 12px；没有缩放整页 |
| 颜色 / 几何 | 原有橙、深空蓝、灰白及共享 ArchiveButton，无新增视觉语言 |
| 间距 / 媒体 | 复用原 section / pack / purchase spacing 和原始图片，不生成替代硬件图 |
| 必要差异 | 参考稿是 12 月 1 日线上快照；实现保留主干已更新的发货时间、FAQ 精简与注册权限。模拟截图的 seat 为 100 / 26，生产继续使用实时数字 |
| $12 选中状态 | 三个仍有效的权益缩略图同排展示，取消 Array 缩略图 |

## 验证

- `npm run design:check`、`npx tsc --noEmit`、`npm run lint`、`npm test`、`npm run build` 通过。测试为 133 文件、1201 项；Lint 0 errors，26 条已有 warnings。
- 用占位服务凭据启动实际 production build，运行只读 fixture。没有使用生产密钥或发起真实订单。
- 390×844 / 320×844 / 200% 字体及桌面 1440×1024：无整页横溢。
- 三档切换分别显示 $12 / $38 / $488；模拟结算回调收到相应 tier。新数字会员和 Initial 所有者均正确显示升级选项，Complete 所有者不显示购买单选项。
- seat 两个值无按钮或头像，并在价格前；权益中没有 Array 章节；$12 卡只有 Mission Briefings / Classified Intel / Member Votes；FAQ 和条款无付费观测表述。
- 浏览器没有 page errors。浏览器外部请求、API 请求及所有非 GET 请求均被拦截；真实支付未执行。
- 已检查 [手机完整页](local-full-390.png)、[320px 会员卡](local-membership-card-320.png)、[390px 会员卡](local-membership-card-390.png)、[桌面](local-desktop-1440.png)。机器结果见 [local-verification.json](local-verification.json)。

## 发布

### Package 1 月份更正 · 2026-12-09

用户指定将截图中的 Package 1 改为 **November 2026**。共享月份、英文标签和批次摘要已同步；FAQ 自动引用同一月份，Delivery & aftercare 也改为引用共享发货表。Package 2–4 仍按共享表的 December 2026 / January 2027 / February 2027 展示。未修改数据库或实际物流状态。已在 390×844 验证礼包卡、FAQ 和条款，并核对其余三个月份；[修正后截图](package-one-november-390.png)。设计检查、类型检查、Lint、1201 项测试及 production build 均通过。

通过 PR squash merge 到 main，等待 Vercel production READY 后复查实际页面。生产验证结果另存到本目录或本次发布记录；本文件不预先声明上线已完成。
