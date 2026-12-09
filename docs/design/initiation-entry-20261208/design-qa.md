# Voyager Initiation 浮动入口验收 · 2026-12-08

> 后续用户修订已改为左斜边、右侧与底部贴边，并增加更新提醒设计预览。当前结果见 [贴边版验收与更新态提案](edge-docked/design-qa.md)。下文保留首版记录。

依据：用户提供的 Dashboard 手机截图及两项要求；`docs/design-system.md` 的身份卡入口、竖屏优先、字体下限和动效规则。

## 实现

- `DashboardVoyagerHeader` 原入口保持位置、身份文案、橙色背景和斜分界；添加可见性标记，箭头首次播放两次 4px 右移动效后静止。减少动态偏好下禁用该动效。
- 根布局挂载 `SiteInitiationEntry`，使用 IntersectionObserver 判断原入口是否在视野内。看过原入口后，滚出即显示、滑回即隐藏，切换浏览页面后保留；切换账户时重置。无需额外数据请求或数据库写入。
- 入口位于右下角，手机底栏上方留 16px；宽屏与横屏距离底部至少 24px。沿用共享链接组件、品牌橙与深蓝、Courier Prime，文案按两行紧凑显示。
- Feed 发布按钮在其上方错开；内容尾部增加空间。弹窗、软键盘、Initiation 目的页和无主导航的独立任务页隐藏浮动入口。

## 浏览器验证

本地 Chrome，先 390×844，再 320×740、1440×900 和 844×390。13 项检查通过，未捕获 pageerror；结果见 [browser-results.json](browser-results.json)。

Dashboard 使用真实组件在 `/dev/dashboard-install` 渲染出的 Applicant 头部，作为 DOM 中的本地样例植入游客 Dashboard；保留原 React DOM，滚动后移除样例并通过真实主导航切换至 Intel。Feed 使用现有 `/dev/voyager-feed-integrated` 的真实组件与本地 services，通过 Next.js 原生 history 集成切换共享控件的路由上下文，并短暂植入原入口标记。未登录、冒用或修改任何真实 Applicant / Voyager 账户，未发表 Feed 或执行支付。

| 检查 | 证据 |
| --- | --- |
| 原按钮尺寸、斜分界、文字层级保留；箭头播放两次 | [手机原入口](mobile-original.png)，浏览器计算样式 iteration-count = 2 |
| 减少动态偏好 | 浏览器计算样式 animation-name = none |
| 原入口可见时隐藏，滚出显示，滑回隐藏 | 实际滚轮 + 可见性断言；[浮动位置](mobile-floating.png) |
| 跨页保留 | 真实 Dashboard → Intel 客户端导航；[Intel](mobile-intel.png) |
| Feed 两个入口无重叠 | bounding box 断言间距至少 8px；[手机 Feed](mobile-feed.png)、[桌面 Feed](desktop-feed.png) |
| 弹窗打开和软键盘状态隐藏 | 本地 Feed 真实 Dialog 与共享 keyboard 状态验证 |
| 窄屏与横屏安全位置 | [320px](mobile-320.png)；横屏 bottom ≥ 24px |
| 点击进入 Initiation 后隐藏 | 真实链接导航与目的页断言 |

视觉检查：字体继承 Courier Prime，标签不低于 12px；固定入口橙底深蓝字；安全边距、箭头和两行文字无裁切；Feed 原按钮保留既有切角。原卡无布局改动，新增样式只控制浮动入口、Feed 避让和尾部补白。截图中的 Local QA 工具栏与样例内容属于验证环境，不进入产品。

## 静态检查

- `npm run design:check` 通过；额外将三个新增/未跟踪的组件样式文件完整输入相同检查器，也通过。
- 本次修改的四个 TSX 文件独立 ESLint 检查通过。
- 应用源码的 TypeScript 检查通过（临时配置继承仓库配置，只纳入 `src/`、Next 类型和 Next 环境类型）。
- `npm test`：99 个文件、884 项测试通过。
- `git diff --check` 通过。
- 全仓 `npx tsc --noEmit` 和 `npm run build` 被已有 `outputs/analytics/shopify-checkout-20261125/capture-audit/production-src/` 导出快照的缺失模块阻挡。生产 webpack 编译已成功，失败发生在后续类型检查。
- 全仓 `npm run lint` 的唯一 error 在已有 `outputs/appstore-five-directions-20261129/compose.mjs:15`（`@next/next/no-assign-module-variable`），另有既有 warnings。本次相关文件无 lint error。

改动仅在本地，未发布部署。真实账户与真实手机上的预览验证仍可在后续发布验收时补充。
