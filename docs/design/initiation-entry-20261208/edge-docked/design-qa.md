# 贴边入口与更新提醒提案 · 2026-12-08

## 已实施的样式修订

浮动入口与 Dashboard 原入口一致：品牌橙背景、深蓝字、左侧与垂直方向 20° 的 `/` 斜边。右侧贴屏幕边缘；手机下侧无缝贴住 Tab 栏上沿，侧栏布局下贴视口下沿。只裁背景，文字保留安全区内距；焦点框内缩 4px，避免屏幕边缘裁切。

`FloatingInitiationEntry` 从显隐逻辑中独立出来，正式入口仍沿用前版的滚动与跨页行为。ResizeObserver 测量实际可见的底栏和控件高度，写入内部布局变量 `--initiation-entry-bottom` 与 `--initiation-entry-height`；只用于该入口的定位、Feed 按钮避让和内容尾部补白，不属于品牌 token。隐藏的缓存导航不作为位置依据。

## 更新提醒：设计提案，尚未启用正式通知

建议在现有标题上方增加深蓝底灰白字 `NEW` 标签及具体摘要：

- Initiation 内容更新：`NEW · Initiation updated`。
- 包裹更新：`NEW · Pack 2 shipped`，后续可按实际事件显示准备中、发货或已送达。
- 多条未读可合并为摘要；用户查看对应更新内容后消退。不同账户各自保存已读状态，设备同步需要服务端记录。

橙色斜面、原标题与箭头始终保留。提醒用文字与面积变化强化，不闪烁，不增加红色等新品牌色。页面打开失败或尚未展示到对应内容时，不应直接标记已读。

当前数据已有账户 Initiation 和包裹进度，但没有统一的已发布内容版本与未读更新契约。此次只完成展示组件的可选 `update` 参数及本地可交互样例，正式 `SiteInitiationEntry` 不传模拟更新，不请求新的账户数据，不更改数据库。

预览地址：`/dev/initiation-entry`（仅开发环境）。可切换 Normal / Initiation update / Package update；Simulate viewed 只修改本页状态。

## 实际截图与验证

先验证 390×844，再验证 320×740、1440×900、844×390 和 200% 文字。

| 状态 / 检查 | 证据 |
| --- | --- |
| 普通贴边态 | [完整手机画面](normal-mobile.png)、[局部](normal-detail.png) |
| 包裹更新态 | [完整手机画面](package-mobile.png)、[局部](package-detail.png) |
| Initiation 更新态 | [手机画面](initiation-mobile.png) |
| 320px 与 200% 文字 | [320px](package-320.png)、[200%](package-200-percent.png)；保留字号，摘要允许换行，文字处于橙色斜面内 |
| 宽屏与横屏 | [桌面](package-desktop.png)、[横屏](package-landscape.png) |
| 键盘焦点 | [手机](focus-mobile.png)，内缩框完整可见 |

Browser bounding-box 检查：按钮右边 = 视口右边；手机按钮底边 = 实际 Tab 栏顶边；无底栏时按钮底边 = 视口底边。放大文字及额外加高 Tab 栏后仍相等。状态与尺寸检查见 [design-state-results.json](design-state-results.json)。

原入口滚出 / 滑回、跨页保留、Feed 间距、弹窗及键盘隐藏的回归检查通过，见 [browser-results.json](browser-results.json)。两组检查均未捕获 pageerror。回归继续使用首版记录中说明的本地样例，无真实账户或订单写入。

设计检查（含新增/未跟踪文件）、相关 TSX lint、应用源码 TypeScript 和 diff 空白检查通过。Vitest：100 个文件、887 项测试通过。全仓构建/类型检查中既有 `outputs/` 导出快照错误仍由首版记录说明，本次未修改那些文件。当前未发布。
