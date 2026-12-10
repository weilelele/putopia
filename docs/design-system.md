# Multiverse Collective / Multiverse Console UI 规范

> **2026-10-09 弹窗更正（用户已选定）：** 手机与宽屏均默认使用独立居中的 Dialog，不再使用底部上拉 Sheet。统一采用无围框深蓝面板、左上短橙线、右上关闭、紧凑标题；遮罩覆盖底部 Tab 栏并阻止背景交互。短说明、带按钮、成员详情和长文共享同一外壳，高度由内容决定。正式尺寸、接口与示例见 [C24](design/ui-components.md#c24--独立-dialog) 和 [选定参考](design/reference/dialogs-20261009/README.md)。本条取代所有“手机默认 BottomSheet”的旧规则。

> **2026-09-29 最新更正：** 游客 Dashboard 采用原始大字标 → 140px 图形 Logo → 介绍 → 两个入口的居中纵向布局，取代该页游客态的左上紧凑品牌区；原品牌图片完整等比显示。其他一级页及登录态保留紧凑品牌区。登录态欢迎语按身份区分：Voyager / Architect 显示 WELCOME, VOYAGER，Applicant 及尚未取得成员身份的账户显示 WELCOME, APPLICANT，且不显示已被选中探索的说明。本条取代下方统一 VOYAGER 的旧规则。

> **2026-09-29 Dashboard 游客入口恢复：** 未登录用户在紧凑品牌区下、数字看板前显示原介绍 “We own devices looking into parallel worlds.”，随后并排显示 REQUEST ACCESS（主按钮，`/new`）与 LOG IN（次按钮，`/login`）。窄屏及放大字体允许自然换行。登录后保留 WELCOME, VOYAGER 与身份状态，不显示这组游客入口。原数字看板、Updates、Events 顺序不变。

> **2026-09-10 最新展示规则：游客与登录态头部互斥。** 游客显示原三个数字指标，登录后统一显示 WELCOME, VOYAGER 欢迎与个人身份状态（实际身份在角色标签显示）；两块不叠加。五个一级 Tab 在移动端恢复紧凑原图形＋文字 Logo；二级及更深页面无 Logo；桌面/横屏统一侧栏保留品牌，内容区不重复。Intel 列表、新闻详情及 Updates 中的新闻条目保留作者头像（紧邻昵称）和图片。Updates 只收录 Intel、Voyager Activated、Established World、Device Update；Events 只收录开放 Vote 与 Signal Tuning。

**影像设计第一原则：照片级真实感。** 设备效果图、场景背景、世界画面与宣传帧首先必须像真实相机拍摄的画面，真实感优先于氛围、风格、构图与制作速度。明显重复纹理、伪文字、不成立的光影／几何或渲染感均须返工或替换，不得作为正式素材发布。执行[图片生成规范与逐图准入检查](device-reference/image-generation-spec.zh.md)。本原则约束影像素材；原始产品结构、UI 母版及界面设计规则分别保持其依据。

版本：2.4 · 2026-10-09 · 全站改版的权威入口。

> **本文件是唯一权威设计规范。** 配套文档属于同一套规范。本文件定义设计标准；预览分支已迁移共享组件和一批页面，具体改动与验收范围见 [实现进度](design/implementation/README.md)。不能将共享样式覆盖等同于所有页面已完整验收。
>
> 视觉冲突优先级：用户最新明确决定 → 本规范及配套文档 → 已选图的构图 → 旧示例。原始品牌资产始终受保护。权限、价格、库存、审核、支付与服务端结果遵守真实业务契约，不参与视觉优先级排序；设计规范不能改写业务事实。页面不得通过局部覆盖另造一套标准。

## 阅读与交付索引

| 文档 | 用途 |
| --- | --- |
| 本文 | 品牌、变量、排版、布局、视觉语言与全局行为 |
| [UI 组件完整说明](design/ui-components.md) | 组件结构、尺寸、变体、交互、状态、现有实现与待补能力 |
| [导航与交互合同](design/interaction-contracts.md) | 页面层级、返回、底栏与键盘、草稿、退出、连续状态与样板验收 |
| [页面与内容模板](design/page-patterns.md) | 五个主 tab、详情、参与、身份、后台等页面的内容组织 |
| [迁移与验收手册](design/migration-playbook.md) | 路由清单、改版顺序、UI Kit、验证与交接 |
| [已选视觉参考](design/reference/README.md) | 每张图的适用范围与已作废的细节 |

业务规则仍由产品文档和数据契约决定；视觉改版不改变权限、订单、审核、队列或发货逻辑。

### Dashboard 身份卡入口 · 2026-10-27

最初用户确认：保留实际角色与 `VOYAGER INITIATION` 原文案（2026-12-08 最新修订：按钮内去掉重复身份行，仅保留入口标题；身份仍由账户数据与页面欢迎区表达），右上入口使用品牌橙整块背景、深蓝文字和箭头。上行身份／入口、下行 Signal Dispatch／设备天数的分界均为 `/` 方向斜线，统一与垂直方向成 20°，通过组件内同一倾斜变量实现；这是该身份卡的局部几何约定，不推广为其他卡片的装饰。保留原路由、数据、原始头像及设备标记，字体不得小于 12px；仅背景裁切，键盘焦点轮廓完整保留。复用 `DashboardVoyagerHeader`，在 `/ui-kit` 的 Applicant 样例查看。[参考及验收记录](design/dashboard-initiation-20261027/design-qa.md)。

### Voyager Initiation 浮动入口 · 2026-12-08

用户确认：Guest／Applicant 在有主导航的浏览页显示右下角 `VOYAGER INITIATION` 浮动链接，Dashboard 原入口可见时隐藏。2026-12-10 修正：直接进入、刷新或从外部链接打开其他浏览页时同样显示，不依赖先访问 Dashboard 或先滚动激活；切换主导航及详情页持续保留。入口状态随当前账户隔离；Initiation 目的页、独立任务页、弹窗和软键盘期间隐藏。2026-12-08 进一步修订：浮动入口沿用原按钮的 20° 左斜边，右侧贴屏幕右边缘，手机下侧无缝贴住 Tab 栏上沿；宽屏及侧栏横屏下侧贴住视口下沿。按实际底栏高度（含安全区及放大文字）定位，按钮文字保留安全区内边距；边缘上的键盘焦点轮廓改为内缩，保证可见。2026-12-10 最新身份规则取代历史付款规则：当前身份为 Voyager／Architect 时隐藏；Guest／Applicant 显示，即使有历史付款或退款也显示。使用账户实际 profile role，不用有效权限或订单记录代替身份；身份加载期间暂时隐藏，避免会员登录闪现。Feed 发布入口移至列表上方右侧，随正文滚动，详情页移除。沿用品牌橙、深蓝文字、Courier Prime 与共享链接组件。

更新提醒最新修订：只显示在 Dashboard 原入口中；Voyager／Architect 不借通知恢复右下角入口。按钮只保留 `VOYAGER INITIATION` 标题，不重复上方角色；移除 NEW 和摘要行，保持原 88px 最小高度。有真实未读更新时，箭头略加粗、持续往返 10px，周期 1.6 秒，查看对应更新并确认已读后恢复普通状态；摘要保留在可访问名称，点击仍定位具体版本。不闪烁、不改变品牌色。提醒来自真实的账户／包裹事件，或人类 Architect 在 `/admin/initiation-updates` 明确发布的内容版本；普通部署和存量状态不产生新提醒。

已读按账户、具体更新 ID 保存到服务端。对应更新内容需在前台、无弹窗遮挡并实际进入视野持续 1.5 秒后才确认已读；只打开页面不清空其他区块，后台和屏幕外均不计时。接口失败不清除。旧页面只可确认其已渲染的来源版本，不会覆盖新到更新；其他设备返回／刷新后同步。入口链接定位到具体更新；缓存或打开中的页面发现新版本时先刷新数据，不直接确认未渲染内容。实现及生产迁移状态见 [接入记录](operations/initiation-update-notifications.zh.md)。开发预览：`/dev/initiation-entry`（外观）、`/dev/initiation-updates`（内存服务的完整阅读／发布流程）。

用户最新确认的局部动效例外：Guest／Applicant 状态下，原入口和浮动入口的箭头向右轻移 4px、回位、停顿，以 2.8 秒为周期持续重复；身份变为 Voyager／Architect 且无未读更新时停止；Dashboard 有未读更新时使用上文更明显的更新动效。身份加载时不显示浮动入口；系统开启减少动态时取消全部位移提示。不改变按钮尺寸或背景，此循环不推广到其他按钮。[实现与验收记录](design/initiation-entry-20261208/design-qa.md)。

## 1. 设计方向与品牌

### Android 安装引导 · 2026-10-29

Dashboard 在 Android 普通浏览器中将安装邀请放在 Updates 首行，复用普通纯文字 Intel 的完整样式：当日日期、INTEL、标题、发布者及摘要，不显示 PINNED、不增加配图或箭头。标题为 “Keep Collective within reach.”。该行是前端系统入口，不写入 Intel 数据库，不占用最近 10 条业务动态的名额。点击打开共享居中 ArchiveSheet，再由用户确认系统安装；不支持直接安装时显示浏览器菜单操作说明。iOS、电脑、原生 iOS 壳和独立 PWA 不显示此 Dashboard 邀请。旧浮动安装提示移除；公开 `/install` 用于邮件等外部入口，不在邮件中直接调用安装。

### 主次按钮排版统一 · 2026-10-28

用户确认：同组主、次操作按钮（含导航型 LinkButton）统一使用 Courier Prime、`--fs-body`（16px）、400 字重和 1.5 行高（24px）。默认与紧凑尺寸只改变触控区域和内距，不通过变体改变字体、字号、字重或行高。主次关系由底色、边框与位置表达。普通操作复用共享规则，清除页面内的小号、加粗或短行高覆盖；导航、筛选、身份与数据卡片的独立内容层级保持各自语义。[验收记录](design/button-typography-20261028/design-qa.md)。

### 1.1 已确认的方向

沿用已选 Devices 效果图的档案式界面：深空蓝底、原品牌橙、灰白文字、Courier Prime、真实媒体、明确的文字层级、克制的细线和留白。层次来自内容组织，不依赖增加边框与装饰。

| 已确认决定 | 执行规则 |
| --- | --- |
| 原始第二款 Devices 的整体风格 | 作为密度、媒体与文字关系的参考；旧品牌区不再沿用；二级页头及尺寸以 2.3 分层规则为准 |
| 第一款 Quiet Rail 底栏 | 无围框、无竖分隔、无底边；轻顶线与短橙色选中标记 |
| 五个主入口 | **DASHBOARD / INTEL / DEVICES / WORLDS / VOYAGERS**，顺序固定 |
| 一级入口权限 | Dashboard、Intel、Devices、Worlds、Voyagers 及 World Archive 对所有用户开放；公开详情同样允许游客浏览。登录仅用于参与、个人资料及受限内容。进入登录/注册页时主导航常驻 |
| Dashboard 不是 Home | 页面和首入口使用 Dashboard，不能为了排版缩成 HOME |
| Updates | 四类动态合并后的最近 10 条；Voyager 最多 2 条且仅 7 天内，Established World 最多 3 条 |
| Events | 最多 3 个开放 Vote + 最多 3 个当前 Signal Tuning；横向滑动且露出下一张 |
| My Profile | 放在 Voyagers；Dashboard 保留身份状态头像，但不提供个人资料编辑入口或资料管理面板 |
| 应用内页头 | 移动端一级 Tab 显示紧凑品牌区；二级及更深不放 Logo；桌面/横屏只在统一侧栏显示品牌；一级无重复 Tab 标题，二级保留返回/标题；浏览器、PWA、原生壳一致 |
| 品牌保护 | 主配色、文字 logo、图形 logo 保持不变；调整出现位置与频率，不改变资产 |

本文补齐的具体尺寸、宽度、时长是**实施默认值**，不是声称用户逐项确认过的像素值。按这些值统一构建后，在真实 390×844 视口校准；调整共享规范与组件，不各页分叉。

### 1.2 原始资产

| 资产 | 使用约束 |
| --- | --- |
| [vi-icon.png](../public/assets/vi-icon.png) | 唯一图形 logo，完整显示原比例 |
| [vi-wordmark.png](../public/assets/vi-wordmark.png) | 唯一文字 logo，保留原字形、纹理、两行构造，不用字体重打 |
| [device-console.jpg](../public/assets/device-console.jpg) | 保留既有设备原图，不用生成图覆盖 |
| [FlipWordmark](../src/components/flip-wordmark.tsx) | 保留既有品牌动画序列 |
| [ArchiveBrandHeader](../src/components/archive-brand-header.tsx) | 仅明确品牌展示场景使用；应用内容页不使用 |
| [最新设备素材库](device-reference/README.md) | 新设备展示按型号选原始素材；AI 辅助图不定义硬件结构 |

禁止重绘、重着色、滤镜、裁切 logo 或以 AI 近似图替换原图。设备新旧素材按型号使用，不把旧照片误称为最新款，也不覆盖受保护的旧资产。`brand-logo.tsx` 是旧代码近似图形，不用于新界面。

下述明确品牌展示场景可使用组合 logo：等比缩放、四周至少 8px 净空。欢迎/宣传等品牌展示可从图形宽 48px、字标宽 184px、间距 12px 起校准。所有尺寸是容纳原图的范围，不能拉伸、裁切或改画资产。

### 1.3 页面层级与紧凑操作区（最新更正）

**五个一级 Tab 在移动端使用紧凑的原图形＋文字 Logo，二级及更深页面不放 Logo。** 原图形宽 28px、原字标宽 108–120px，等比完整显示；与右侧既有操作共用 56px 高的首行。没有操作时仅显示左侧品牌。桌面及有侧栏的横屏布局只在侧栏显示品牌，内容区省略重复 Logo。Voyager 身份状态卡中的设备符号和启动动画继续保留原资产。

一级 Tab 不显示重复页面名称；页面名称保留为不占布局空间的 sr-only h1。必要次级入口位于顶部右侧，使用无边框、无满宽容器的轻量链接，命中至少 44px；没有动作时，移动端保留品牌；侧栏布局省略空操作行。二级页移除 Logo 时同时移除其高度、留白和分隔线。二级页面保留返回与自己的可见标题。

| 页面 | 顶部与动作顺序 |
| --- | --- |
| Dashboard | 原口径数字看板 → Updates → Events；无个人资料入口 |
| Intel | 右上 Voting Hub → 分类筛选 → 最新 Intel 重点内容 → Recent 轻列表 |
| Devices | 右上 Archive → 批次选择 → 实际媒体 → 当前行动 → 内容 Tabs |
| Worlds | 右上 Archive → 房间选择 → 实际媒体与状态 → 当前行动 → 内容 Tabs |
| Voyagers | 右上 My Profile → FEED / MEMBERS / LOGS；默认 FEED，成员统计、Architects 和批次目录放入 MEMBERS，长文放入 LOGS |
| 二级列表 / 详情 / 任务 | 实际返回上下文 + 可见标题 → 内容；无 Logo |

页面内容左右 16px，顶部 16px，必要操作行最小 44px。二级/任务栏内容最小高 56px，标题 24px/700（正文上下文可用 20px/700）。长文、200% 字体放大允许增高。默认随正文滚动，安全区由平台适配一次。

Dashboard 数字看板是原有产品内容，必须保留，不能与重复 Tab 标题一同删除。Events 公开可浏览；登录和权限只控制实际参与，不能作为隐藏整个活动区域的前置条件。

Updates 不设置 Intel 子类型保留位，NOTICE / DEVICE / ORG 只要符合时间排序都可进入。Classified Intel 对游客保留锁定卡，正文、作者和媒体不下发；点击后由详情权限拦截。Established World 只认世界正式进入 stable 的事件，同一世界去重。Device Update 使用正式发布的 Latest Update 与显式设备事件，同一设备去重，普通资料修订不产生独立动态。

Dashboard 的 Voting 向所有访客展示最近开放的五个 Explore 世界投票，按开票时间倒序，每个世界只出现一次。卡片平铺当前轮次的候选缩略图，支持左右滑动。View and Vote 在 Dashboard 原地打开与 Worlds 共用的投票弹窗，弹窗处理投票资格和已投状态。首轮隐藏轮次栏，后续只显示已开放轮次并突出当前选中轮次。Observation 的长内容在弹窗正文内滚动，标题和关闭键保持可见。Signal Dispatch 统计待处理的 Explore 投票，点击后定位到 Worlds 的 Explore Votes 页签。

每个改动页面必须记录选定参考、实际截图、字号/字体/间距/动作位置/媒体对照，以及按最新产品要求保留的差异。没有逐页截图对照就标记待验收；构建、组件替换和无溢出检查不能代替效果图验收。

### 2.1 唯一变量体系

运行时定义在 [globals.css](../src/app/globals.css)：`--color-*`、`--bd-*`、`--font-mono`、`--fs-*`、`--s-*`。页面不得重定义品牌变量。`visual-refresh.css` 只负责呈现，不改变量、路由、内容或数据契约。

以下为运行时基础值；实现与规范使用同一组变量。

| 用途 | 当前变量 | 值 | 边界 |
| --- | --- | --- | --- |
| 页面背景 | `--color-deep` | `#080C20` | 默认整页底色 |
| 面板 | `--color-void` | `#10162D` | 有分组必要才使用，普通列表不必铺底 |
| 输入/抬升面板 | `--bg-panel` | `#0C1228` | 已存在的表面变量例外 |
| 面板上的卡片 | `--bg-card` | `#121A35` | 避免过多表面层级 |
| 品牌橙 | `--color-nucleus` | `#E35205` | logo、主动作、选中、重点文字 |
| 浅橙 | `--color-nucleus-2` | `#F2783E` | 少量强调，不形成渐变 |
| 深橙 | `--color-nucleus-3` | `#A92F06` | 少量强调，不能假设适合按钮文字配色 |
| 焦橙 | `--color-burnt` | `#C84406` | 次级橙线或强调 |
| 正文 | `--color-star` | `#F5F5F5` | 主要内容 |
| 次级文字 | `--color-star-dim` | 白色 55% | 时间、短说明、元信息 |
| 极弱层 | `--color-star-deep` | 白色 35% | 非必要装饰，不用于必要小字 |
| 成功 | `--color-ok` | `#20D890` | 真实成功的小点/图标/局部进度 |
| 警告 | `--color-warn` | `#FFB020` | 仅警告语义 |
| 错误 | `--color-fault` | `#E83030` | 仅错误语义 |
| 普通细线 | `--bd-faint` | 白色 10% | 内容分隔；不能作为可交互边界的唯一提示 |
| 橙色边线 | `--bd-orange` | 橙色 62% | 少量强调 |
| 兼容橙线 | `--bd-cyan` / `--bd-cyan-2` | 橙色 48% / 24% | 名称虽含 cyan，实际为橙色 |

其他现有表面色优先收敛到上表。照片、世界视频可包含自然色；UI 结构不因此新增青色、灰色或其他品牌色。

### 2.2 配色与可读性

实施目标：普通文字对背景至少 4.5:1；必要图标、边界、焦点和大字至少 3:1。透明色按实际底色合成后检查；不是用了变量就自动合格。

| sRGB 实测组合（约值） | 对比度 | 结论 |
| --- | --- | --- |
| 灰白字 / `#10162D` | 17.77:1 | 正文适用 |
| 品牌橙字 / `#10162D` | 5.05:1 | 普通强调文字适用 |
| 深蓝 `#10162D` 字 / 品牌橙底 | 5.05:1 | 主按钮默认配对 |
| 灰白字 / 品牌橙底 | 3.52:1 | 不用于普通小字号按钮 |
| 白 55% / `#10162D` | 5.80:1 | 次级小字适用 |
| 白 35% / `#10162D` | 2.99:1 | 不用于必要小字 |

主按钮用橙底、深蓝字。hover/pressed 默认保留这组配色，用边线或轻微位移反馈；不要直接压暗底色造成对比度下降。语义色不铺满成功卡、角色卡、进度面板；错误说明用可读正文配错误图标。状态不能只靠颜色。

### 2.3 字体与字号角色

全站拉丁字母与数字使用 **Courier Prime 400 / 700**，沿用既有字体加载。不能混入 Space Mono，标题不能另配字体，不使用未提供的 800/900 合成粗体。中文字形使用系统中文回退并保持行高；不声称 Courier Prime 自带中文。

| 角色 | 当前变量 / 目标 | 字重 | 行高 | 用法 |
| --- | --- | --- | --- | --- |
| 宣传大标题 | `--fs-display`：40–72px | 700 | 1.1 | 仅宣传页 |
| 宽屏大标题 | `--fs-h1`：48px | 700 | 1.15 | 不作为手机默认 |
| 较大标题 | `--fs-h2`：32px | 700 | 1.2 | 当前已存在 |
| 二级 / 任务标题栏 | `--fs-h3`：24px | 700 | 1.2 | 默认紧凑标题；不新增独立 28px 页头字号 |
| 详情上下文标题 | `--fs-title`：20px | 700 | 1.3 | 导航上下文；完整长标题可放正文 |
| 次级大标题 | `--fs-h3`：24px | 700 | 1.25 | 详情重要区块 |
| 区块/卡片标题 | `--fs-title`：20px | 700 | 1.3 | Updates、Events、主卡 |
| 正文/输入 | `--fs-body`：16px | 400 | 1.5 | 输入优先保持 16px |
| 紧凑列表标题 | **拟新增** `--fs-compact`：14px / .875rem | 700 | 1.4 | 时间轴等紧凑列表 |
| 标签/短说明 | `--fs-label`：13px | 400/700 | 1.4 | 不承载长文 |
| 元信息/导航 | `--fs-caption`：12px / .75rem | 400/700 | 1.4 | 全站下限 |

2.1 中拟新增的 `--fs-page: 28px` 提案已撤回，紧凑标题栏复用现有 24/20px 角色。`--fs-compact: 14px` 已加入 `globals.css`，用于紧凑内容。HTML h1/h2/h3 表示内容层级，与变量名不必相同；一页一个 h1。

主导航和短分类可大写，正文用自然句式。正文字距 0，短标签 0–.04em；禁用通篇宽字距。姓名、世界名、标题允许换行；列表摘要最多两行，详情提供全文。不能通过缩字或省略号隐藏必要内容。

### 2.4 间距与几何

| 变量 | px | 用途 |
| --- | --- | --- |
| `--s-1` | 4 | 标签内部、微间距 |
| `--s-2` | 8 | 元信息、label 到控件 |
| `--s-3` | 12 | 图文、行内间距 |
| `--s-4` | 16 | 手机页边距、卡片内距 |
| `--s-5` | 24 | 模块/表单组间距 |
| `--s-6` | 32 | 主要区块间距 |
| `--s-7` / `--s-8` | 48 / 64 | 宽屏章节或宣传留白 |

通常 1px 边框，`--radius: 2px`。突出主动作可使用 `--archive-notch: 10px` 的**单个右上切角**；普通输入、列表、页签、头像、底栏默认无切角。每个突出容器最多一个，避免容器、媒体、按钮层层重复。焦点轮廓不能被切角裁掉。

不用渐变、投影、光晕、模糊玻璃、CRT/扫描线、装饰网格、假坐标、HUD 仪表和伪系统编号。原始 logo 的既有纹理属于资产，不等于允许给 UI 添加纹理。

## 3. 布局与视口：竖屏优先

约 90% 用户来自手机竖屏。以 **390×844 CSS px** 为首要设计和验证视口，不把生成图像素当 CSS 尺寸。

| 场景 | 实施默认值 |
| --- | --- |
| 手机内容 | 单列，左右各 16px，模块间 24–32px |
| 320–359px | 保留字号下限与触控尺寸，按组件规则调整图文比例，不整体缩放 |
| ≥768px | 使用完整共享 Sidebar：原品牌 + 五个导航 + 账号区；不同时出现 BottomNav；内容左右至少 24px |
| 手机横屏（宽≥600px，高≤500px） | 使用 180px 紧凑侧栏；保留所有信息与可达操作；Dashboard 欢迎与身份状态并排，不挤占大部分高度 |
| 宽≥1100px Dashboard | 欢迎/身份区横向组织，Updates 与 Events 双栏；Events 继续横滑；一个主纵向滚动容器 |
| 内容最大宽度 | 应用 1120px，阅读列 720px，表单 560px；宽屏居中 |
| 宽屏增强 | 可加辅助列或卡片数量，保留内容顺序和完整功能 |
| 底栏 | 内容区高 72px + `env(safe-area-inset-bottom)` |
| 内容尾部 | 底栏实际高度 + 24px 补白，确保最后操作可见 |
| 滚动 | 一个主要纵向滚动容器；Events 横滚；模态锁背景 |

这些布局尺寸尚未新增为 CSS token；实施时集中于共享 shell/组件，不每页复制计算。移动高度需适配地址栏与键盘，不固定为 844px。检查顶部、横屏安全区。

一级页通常为「必要操作（若有）→ 主要内容」；二级及更深页面为「紧凑标题栏 → 主要内容」，不含品牌块。标题栏自然参与纵向滚动；手机默认只固定底栏。如任务确需标题栏吸顶，须明确记录并纳入滚动/锚点遮挡验证，不能默认增加双重固定栏。浏览/任务的导航显示、键盘和层级规则见导航与交互合同 §3，不能照搬旧调用方的隐藏策略。顶部采用安全区适配，原生壳已提供 inset 时避免重复补白。模态打开时底栏不能浮在遮罩上。必须固定的页面操作条放在底栏之上，并共同计入补白。

Tailwind 基础类表达手机布局，响应式前缀仅增强。宽表格优先移动卡片模式；必须对比时用有提示的局部横滚。整页不横溢，不在手机隐藏必要信息或主操作。

正常字号下底栏五项完整显示。320px 时先移除多余外侧留白、收紧少量字距，再实测真实字体。200% 文字放大可让标签换行、栏高增长，不能截字、重叠、缩写或降低字号。触控区域至少 44×44px。

## 4. 共享视觉与交互语法

### 4.1 组件组合

完整规则见 [组件说明](design/ui-components.md)。动态用轻列表，活动用行动卡，状态用短标签，身份放 Voyagers；不能把所有内容都变成框中框。

同一个决策区域只有一个主动作。Events 是独立活动集合，每张卡可以有自己的主动作，这是有意的集合例外。取消、返回用次要样式。

| 元素 | 语法 |
| --- | --- |
| 主按钮 | 橙底、深蓝字，可选一个右上切角 |
| 次按钮 | 平面深底/透明底，可辨识灰白边线 |
| 文字动作 | 无框，明确动词，hover/focus 下划线，触控仍达标 |
| 普通卡 | 平面深蓝、细线、16px 内距；并非每项必加框 |
| 列表 | 行间细线，标题优先、元信息退一级 |
| 页内页签 | 无围框，橙字与短下划线；不复制主导航图标栏 |
| 状态 | 小点/图标 + 文字，颜色辅助 |
| 进度 | 中性轨道、真实完成段与当前节点 |
| 媒体 | 来源明确、比例稳定；logo 使用 contain |

### 4.2 全组件状态合同

| 状态 | 表现与行为 |
| --- | --- |
| 默认 | 数据、说明和下一步明确，语义元素正确 |
| hover | 克制的文字/边线反馈，不是内容的唯一入口 |
| focus-visible | 2px 橙色轮廓，3px offset，不被切角或滚动层裁掉 |
| pressed | 可选下移 1px，不跳布局、不降低对比度 |
| selected/current | 颜色 + 标记 + 语义属性；页签 selected、路由 current |
| disabled | 原配色弱化并解释原因；真实禁止触发，不能仅降低 opacity |
| loading | 骨架或按钮内进度；保留标签、输入和布局，防重复提交 |
| empty | 原因与适用下一步，不补假数据，不冒充错误 |
| error | 描述失败范围、提供重试；局部失败不抹掉成功内容 |
| success | 显示实际结果与下一步，不能只用短暂 toast |

禁用主按钮可保留橙底并弱化至约 48%，仅用于真正不可用。登录后可操作通常提供可点击登录引导。鉴权未完成时不先显示访客锁定状态。

状态不是孤立的样式集合：超时/断网可能属于“结果未知”，不直接等于失败；退出不等于取消服务端操作。提交、上传、投票和队列的转换、草稿与退出保护统一遵守 [导航与交互合同](design/interaction-contracts.md)。

### 4.3 动效、辅助技术与数据

一般反馈 120–180ms，抽屉/对话框 180–240ms。不循环呼吸、扫描、自动轮播。遵循减少动态偏好：取消位移和无必要过渡；既有品牌动画保留原序列，提供静态降级。

导航用链接，操作用按钮；不能让只有 hover 的 div 冒充按钮。输入 label 常驻，错误关联输入。Tabs 支持方向键；模态管理焦点、Esc 和关闭后焦点返回。图标按钮需可访问名称。图片使用有意义 alt，装饰图片空 alt，避免重复播报同一链接内容。

时间保存完整时间戳，相对时间附可访问绝对时间和时区。排序按发生时间。价格、库存、名额、在线、开放、发货、倒计时必须有真实来源。缺失值省略或说明暂不可用，不能当 0，不能展示假的 LIVE。

### 4.4 文案与内容清理

每段文字服务于目的、对象、状态、证据或下一步。清除装饰性 `EXEC 01`、`REQ 02`、`//`、假权限级别和重复状态；保留真正的设备编号、产品名、叙事内容。

Multiverse Collective 是产品/社群，Multiverse Console 是硬件。Dashboard 是总览；Updates 是近期动态；Events 是参与入口集合；My Profile 是 Voyagers 内的个人资料。不能为视觉风格把世界、批次、成员全部改名成同一种 Record。

界面文案按产品语言一致呈现，不在同一控件重复中英双标签。按钮用动词和对象，如 View details、Identify signal、Submit dream。空态不只写 No data，错误不直接输出技术异常。

## 5. 实现状态与历史兼容

Archive 系列组件和 `/ui-kit` 已按 2.3 更新。原 Golden examples 已退役，不能作为新界面的开发依据。具体实现、检查结果与待验证项见 [实施记录](design/implementation/README.md)。

`globals.css`、`visual-refresh.css` 有多轮兼容规则。迁移时检查最终计算样式与真实页面，不能仅搜索到一个旧选择器就断言正在生效。避免继续在文件尾部叠一套新主题。

### 5.1 废弃变量映射

不新增旧名。现有调用逐页迁移，避免未经验证的全仓替换。

| 废弃名 | 规范名 / 处理 |
| --- | --- |
| `--or-retro` / `--nucleus-orange` | `--color-nucleus` |
| `--or-burnt` / `--nebula-cyan` / `--color-nebula` | `--color-burnt` |
| `--or-deep` | `--color-nucleus-3` |
| `--tx-primary` / `--star-white` / `--color-cream` | `--color-star` |
| `--tx-muted` / `--text-muted` | `--color-star-dim`；旧 .45 与新 .55 有值差 |
| `--tx-faint` / `--text-dim` | `--color-star-deep`；不能用于必要小字 |
| `--bg-base` / `--deep-space` | `--color-deep` |
| `--void-grey` | `--color-void` |
| `--sig-ok` / `--sig-fault` | `--color-ok` / `--color-fault` |
| `--sig-warn` | `--color-warn`；旧 #E8A020 与新 #FFB020 有值差 |
| `--border-subtle` | `--bd-faint`；旧透明度有值差 |
| `--archive-paper` | `--color-star`；旧米白与灰白有值差 |
| `--archive-surface` / `--archive-surface-raised` | `--bg-panel` / `--bg-card` |
| `--archive-line` / `--archive-line-soft` | 分隔线用 `--bd-faint`；交互边界不能机械换成极淡线 |
| `--archive-shadow` / `--glow-*` / `--archive-grid` | 新系统不消费，不新增替代装饰 |

`--bg-panel`、`--bg-card` 保留为表面例外，`--archive-notch` 保留为几何变量。`.hr-cyan` 和 `--bd-cyan*` 实际是橙色，不恢复青色。

## 6. 交付与治理

每次改版检查视觉一致、内容清楚、行为保留。先更新共享组件，再迁移页面。新变量、全局变体与规则同时登记本文和 UI Kit；页面一次性排版不必升格为全局变量。

最终验收包括手机真实渲染、键盘/放大/安全区、加载与失败状态、权限/数据和 `npm run design:check`。发布前按仓库要求完成类型、lint、测试与构建。详见迁移手册。

本版继续取代旧版「底栏围框和竖分隔」「所有输入默认切角」「橙底小白字可直接使用」等规则。最新更正为一级 Tab 恢复紧凑品牌区，二级及更深不放 Logo。旧图的大尺寸品牌留白与重复 Tab 标题不再作为实施依据，其余构图按参考目录逐项对照。

### 6.1 批准与实现状态

每条规范分别标记已确认方向、实施默认值或待确认提案，同时登记待实现、已实现待验证或已验证。批准设计不等于已经发布产品组件。各模块状态与可执行样板合同见 [导航与交互合同 §7](design/interaction-contracts.md)；产品样板继续在现有 `/ui-kit` 实施，不在说明站另造第二套组件库。

### 6.2 版本记录

- **Signal vote 弹窗重组 · 2026-10-06**：弹窗按「状态 → 描述 → 问题 → 选项 → 固定行动栏」重排，规则说明常驻不折叠；游客的参与按钮保持可点并打开统一注册引导（见 C16 后的游客参与规则）；修复投票成功提示在打开其他弹窗时残留的问题。
- **Worlds 改版 · 2026-10-01**：Worlds 分为 Observe（已建立世界列表，默认）与 Explore（Dreamcatcher）；列表为「当前最值得关注 → 普通行 → 点击展开上报操作」，详情页为大图 → 标题（右侧 tuning 过程图标）→ 发现者 → 描述（ⓘ 查看全部）→ OBSERVED / ANOMALIES / DISCUSSION 三页签，页签带数量；类别 tag 只按「世界里有什么」划分（地外文明、废墟等），不使用科幻/奇幻等类型；新增 [C16 硬性规则](design/ui-components.md)：所有用户内容条目必须显示头像并可点开资料；所有页面取消底部 slogan 页脚；信息类图标（ⓘ、tuning 过程）使用中性灰白，不高亮。
- **2.3 最新更正 · 2026-09-10**：移动端一级 Tab 恢复紧凑 Logo、二级无 Logo；保留原数字看板；Events 公开展示；恢复参考稿中的右上轻量入口与列表底部主按钮位置，逐页截图对照验收。
- **2.3 补充（页头品牌规则已被上条取代）· 2026-09-10**：五个一级 Tab 不显示重复页面名称，也不保留标题行占位；Logo、必要动作、二级标题保持。Web、可交互 UI Kit 与 iOS 离线默认页同步。
- **2.3 · 2026-09-09**：用户确认一级可保留 Logo、二级及更深不显示；通过返回/底栏/退出/状态/治理与样板建议。补充统一默认值及导航与交互合同。Dashboard 仍为 Updates → Events，不添加顶部 Events 跳转。
- **2.2（已被 2.3 修正）· 2026-09-09**：用户确认应用内减少重复品牌露出。根页面、详情、任务、弹层与工作台默认不展示 logo；新增场景矩阵与紧凑标题栏尺寸，撤回 28px 页头字号提案，更新全部页面模板、迁移清单与参考图适用范围。
- **2.1 · 2026-09-09**：确立档案式视觉、Quiet Rail、Updates + Events 和 My Profile 归属。

2.3 是当前产品 UI、组件 API 与可执行 UI Kit 的唯一规范。实现与发布状态单独记录；三组图中符合已批准交互合同的行为有正式依据，具体画面仍为视觉提案，不能推断全部像素和业务状态已获批。

### 2.3 紧凑呈现补充 · 2026-09-10

- Devices 主导航图标使用原 `vi-icon.png`，保持原比例；导航未选中显示白色，选中显示原橙色，与其他主导航的状态一致，不重绘原始图形。Web、UI Kit、原生离线导航一致。
- 登录后的欢迎标题统一为 WELCOME, VOYAGER。实际 Applicant / Voyager / Architect 身份只在角色标签显示，游客仍显示统计。
- Intel 首条为宽幅主图；Recent 后续条目为左文右缩略图，标题 16px、图片 88–160px 宽，保留作者头像和评论入口。详情仍可查看全部原图。
- Devices 城市标签不拉伸填满轨道；单选、多选均从左侧排列，与 Worlds 对齐。
- Voyagers 批次箭头独立于可滚动标签，44px 方形命中区，无椭圆框、不覆盖文字；首尾禁用，支持键盘和触屏。
- Worlds Live 拥有同布局加载占位，不展示归档页标题。区块间距默认 20–24px，紧凑条目上下 12–16px，保留字号与点击区下限。

欢迎标题修正：统一 WELCOME, VOYAGER；此前 Broker 为错误文案。Voyager Batches 首次进入默认选 Batch S2，用户主动切换后保留本次会话选择；S2 不存在时回退到可用首批。设备导航白色/橙色状态为用户明确指定的展示变体，不修改原品牌文件。

### Updates 紧凑时间轴

所有类型统一为日期轨道、左侧缩略图、右侧信息。手机缩略图宽 88px（窄屏 72px），桌面 120px，比例 5:4。右侧依次显示类型、最多两行标题、紧邻昵称的作者头像、最多一行摘要。多图只展示首图并标注剩余数量，完整图片在详情查看；无图用类型图标占位，机密条目只显示锁图标及访问提示。字号不低于 12px，不改变内容池、排序、时效与权限规则。

### 一级 Tab 切换与启动比例

五个一级 Tab 使用统一的内容结构骨架。点击后立即高亮目标 Tab，底栏或侧栏不消失；数据未准备完成时显示一级紧凑品牌区、`RETRIEVING ARCHIVE`、三段导航或数字占位、主内容占位和三条列表占位。Dashboard / Voyagers 使用数字结构，Devices / Worlds 使用媒体结构，Intel 使用集合结构。骨架保持静态深蓝表面与细分隔线，不使用空白帧、扫光、虚构百分比或重复 Tab 名称。已有缓存时保留真实内容并后台更新。

启动动画在手机端将字标控制在可用宽度的 82%、最大 520px；下方原图形 Logo 固定为 48px 宽并保持原比例，与字标间隔 24px。网页与原生使用同一比例；完整动画结束后另停留 3 秒才进入 Dashboard。

### Device introduction simplification · 2026-10-29

User-approved revision supersedes the older introduction layouts below: remove the dense pricing paragraph and the View missions / Meet voyagers / Explore worlds actions. Keep the current hero media and title, followed by “It's a device that we own to explore parallel worlds.” and one full-width orange primary “How it works” button matching the former View missions action (shared ArchiveButton, deep-blue text, label left and arrow right). It opens a centered `ArchiveSheet` with `size="wide"`, showing the existing current-model Console image with numbered arrows to the left Frequency knob, right Band knob and top Quantum Energy Button. Keep three brief matching instructions grounded in `docs/device-reference/console-operations.zh.md`; labels remain at least 12px at every viewport. Use SVG/HTML annotations without altering the original hardware image. Keep batch browsing and Claim in their existing positions. Device showcases devices available for future claims; do not explain Initial Pack, Complete Pack, upgrade options or pricing here. The ineligible Claim dialog only says “Complete Voyager Initiation and payment to apply for a Console.” Actual entitlement, inventory and payment checks remain authoritative.

### Device introduction · 2026-09-16

User-approved exception: the Console introduction may auto-cycle world images inside its central circular screen with a brief screen-only glitch at transitions. Keep the housing and surrounding UI still; honor reduced motion. Device has no repeated visible page title. The introduction leads into “Found Around the World”; “Explore the function” opens a centered accessible modal with Confirmed and Unconfirmed groups.

### Device scene · 2026-09-18

User-approved revision: keep the device in a compact archival workshop photograph (16:9), with automatic static-to-world transitions confined to the circular screen and no world-selection controls. Reduced motion shows a still frame; offscreen/hidden/modal-open states suspend playback. The heading breaks after Multiverse. Copy: “Our collective's exclusive instrument for exploring parallel worlds.” Remove the Devices Archive top action; keep batch navigation and ALL unchanged.

### Device collective introduction · 2026-09-25

User-approved layout revision: use the selected reference for structure only and retain existing brand assets, Courier Prime, tokens and shared buttons. Show the existing 16:9 workshop image first, followed by “Multiverse Console” (break after Multiverse) and “Our collective's exclusive device. Own it to unlock exploration of parallel worlds.” Below, View missions links to `/intel` as the full-width primary action; Meet voyagers (`/voyagers`) and Explore worlds (`/worlds`, the recorded-world archive) sit side by side as secondary actions. Keep the function dialog as a compact text action. “Found Devices Around The World” and “Multiverse Console” share the same h2 styling: `--fs-h2` on portrait phones, `--fs-h1` from 768px, weight 700 and line-height 1.15. Preserve the screen animation, existing authorization, batch navigation and ALL. The introduction is content-sized (roughly three quarters of a 390×844 viewport); allow natural growth on narrower screens and with enlarged text.

### Device static introduction · 2026-09-25

Latest user revision supersedes the animated introduction: use the complete Kyoto One warehouse image `/assets/kyoto-one-20260910/01-warehouse-hero.png`, whose central display already contains a starry world. Render the original 3:2 composition without cropping. Remove the procedural snow, separately positioned circular-screen layers and playback timers. The introduction currently uses one static image; the user also permits a simple whole-image carousel in a later iteration. Keep the approved heading, explanation, three navigation actions and function dialog.

### Device carousel and public navigation · 2026-09-25

Latest revision: use three complete static device photographs (Kyoto star screen, robot library, shepherd); all three displays must be populated. Previous/next controls manually cycle whole images, with a polite image-count announcement. Fit every image without cropping inside a stable 3:2 frame. Device location tabs share one scroll position with `/devices`; switching batches and browser history must preserve the introduction and scroll position. All five primary tabs and World Archive are public, while personal actions and classified content retain their authorization.

### Device automatic slideshow · 2026-09-25

Latest user revision replaces the manual image controls with automatic whole-image changes every 6 seconds. No arrows, counter or separate switching bar. Configure image sources, dimensions, alternative text and interval in `src/lib/console-hero.ts`; one image remains static. Keep the fixed frame and uncropped images. Pause while offscreen, hidden, hovered, keyboard-focused, the function dialog is open, or reduced motion is requested.

### Voyager Feed · 2026-10-13

Feed 默认展示紧凑图文动态：15px/20px 正文、40px 头像、8px 内容间距；发布入口只在 Feed 列表顶部右侧，详情页保留回复操作。点击正文、图片或回复数进入独立帖子详情路由。Voyager / Architect 可以发帖，已完成注册的 Applicant 可以点赞和回复；任何身份只可编辑、删除自己的内容。2026-12-08 权限更新：Feed 列表、帖子详情、回复和帖子图片对所有人开放浏览；注册登录后才可回复和投票，只有 Voyager 可发主帖，Architect 保留既有管理发布能力。游客点击互动时显示登录／注册引导，未完成注册账户显示完成注册入口，不以注册门槛遮住内容。Applicant 点击 POST 使用居中 ArchiveSheet，文案仅保留成为 Voyager 才能发布的说明，主按钮为 Voyager Initiation；删除以 “As an Applicant” 开头的说明段。

Feed NPC publishing 补充：已注册的 human Architect 发帖时可选择本人或现有 NPC；默认本人，回复仍用本人身份。显示作者与实际发布者分离，NPC 帖子仍仅由实际发布者编辑、删除，其他 Architect 无越权编辑权限。发帖后作者不可变更。

Feed 分享入口修订（用户确认）：Feed 列表页顶部右侧入口使用「＋ Share an update」，随正文滚动，详情页不显示，52px 高、16px/400、橙底深蓝字、单个右上 10px 切角。复用 ArchiveButton 并作此入口的局部尺寸与表面变体；仅裁切背景，保留完整键盘焦点轮廓。编辑器提示为 “What’s happening in your world?”，最终提交仍为 POST。权限说明不添加装饰图标。

2026-10-14 已确认补充：Feed 游客只保留紧凑页头品牌，不再显示正文内的大字标、图形 Logo 或品牌介绍标语；2026-12-08 更新：游客直接看到 Feed 内容；Join the conversation 仅在尝试互动时出现。Feed 文字与身份选择使用账户/任务隔离的 sessionStorage 草稿，24 小时失效；未确认提交保留请求编号直到明确处理，刷新后恢复前提示。原始图片不持久化，恢复时提示重新选择；已提交图片重试校验内容摘要。

### Voyager Initiation 首访简报 · 2026-10-21

用户确认的例外：未付费访客（游客、Applicant、$12 老用户）首次进入 `/voyager-initiation` 时，自动弹出全屏 9 页简报（`src/app/voyager-initiation/briefing/`）。每页是独立构图，允许叙事型动效：进场动画之后持续播放（灯光 3 秒明灭，每次全暗时按洗牌顺序切到下一段 Console 视频的随机时刻，一轮内每段只出现一次、成员头像淡入淡出、座位环缓慢旋转、手电光在档案问题间移动、提案轮流展开），以及画布绘制的电视雪花、冲击波和柔边手电光。这些动效只用于该简报，不推广到其他页面；颜色仍限于橙、深空蓝与灰白，字体仍为 Courier Prime。系统开启「减少动态」时显示静态画面。

结构：顶部左侧返回/关闭、右侧音乐开关与 Skip；右下角紧凑 NEXT（44px 高）；最后一页隐藏 NEXT，由两个付费选项卡片（与结算区同一组价格与选项）和 Learn more 承担动作。点屏幕左右侧、左右滑动、键盘方向键都可翻页。关闭、Skip 后到最后一页、Learn more 或选择付费项都会在本浏览器记住，之后不再自动弹出；页面 intro 区的「Watch the briefing」可随时重看；直达链接 `/voyager-initiation?briefing=1` 对同一人群直接打开简报（不受已看过记录影响）。成员页只使用公开的 S26 成员头像与昵称，点击打开现有成员资料弹窗；设备地区页使用已发布 Batch 的城市与阶段，未开放地区显示 CLASSIFIED。

背景音乐：简报自带一段原创 96 秒循环配乐（`public/assets/voyager-briefing/briefing-theme.mp3`，由 `scripts/audio/briefing-theme.py` 合成），默认开启。浏览器禁止有声自动播放，所以在简报里第一次点击、滑动或按键时 2 秒淡入；右上角喇叭按钮可静音，选择记在本浏览器（`mc:initiation:briefing-sound`），之后重看也保持静音。用 Web Audio 无缝循环，切到后台时暂停，关闭简报时淡出。这是简报专属例外，其他页面不加背景音乐。

### 激活完成引导 · 2026-10-27

用户确认的局部影像动效例外：`/register/complete` 使用四块现有／扩景 Pack 照片，单一柔边聚光灯在照片内移动并平滑改变半径。Console 停留 4 秒，其他图各 1.82 秒，转场 1.1 秒；不增加 Pause 控件、背景音乐或 UI 光晕。离屏／隐藏页暂停，减少动态时显示静态照片。左下欢迎 Pack 边界最终为 60.45%，右侧保留压缩后的斜切；不留缩图黑条。原始设备与品牌资产不被覆盖。

这是独立注册完成页，不显示全局导航；照片和 EXPLORE INITIATION 都进入现有 `/voyager-initiation?briefing=1` onboarding 简报，BACK TO DASHBOARD 到 `/console`。使用共享按钮、Courier Prime 和现有字号／配色。完整合同、素材来源和验收见 [激活完成引导](design/activation-welcome-20261027/README.md)。

### 留资完成 B 组邀请函 · 2026-11-20

用户确认的局部入场动效：仅 B 组本次成功留资后使用邀请函照片；先黑屏，再从 badge 中心的一个亮点向外揭开照片，随后出现标题、START INITIATION 和紧凑邮箱入口。按最新反馈，展开、淡入及其间隔均放慢为初版的两倍，单次约 3.1 秒；起点随照片 cover 裁切保持对准 badge。静音，不增加光晕或装饰 HUD。减少动态时直接显示完整页面；图片失败或加载超时也须显示可用操作。标题为 “Your initiation starts here.”，邮箱说明保留 “Activation email sent to”。短屏以实色深蓝承载文案和操作以确保可读；移动竖屏为主要验收对象。返回访问继续使用原邮箱引导；分组、指标和购买路径不变。实现与验收见 [邀请函 QA](design/onboarding-invitation-20261120/design-qa.md)。

### 邮箱留资完成邀请函统一 · 2026-12-08

用户确认结束留资成功页 A/B 分流，新留资及回访用户统一走邮箱激活流程。本条取代上一条 B 组限定范围。
保留原 B 组的照片、cover 裁切、布局、横排邮箱区及约 3.1 秒静音 badge 展开动效；不采用预览中另加的纵向邮箱区或桌面重新裁切。
标题为 “Your invitation is waiting.”，说明为 “Open your email. Activate your access.”。
原大按钮位置用于 Open Gmail / 对应邮箱，原右下小按钮位置用于 Explore，进入 Dashboard；保留 “Activation email sent to”、邮箱地址和 Change。
未知邮箱服务仍手动打开邮箱应用，并保留浏览入口。成功页移除旧视频；问卷及邮箱表单不变，onboarding 继续静音，音乐仍仅在 briefing 内。
旧实验停用，不再给新留资写入实验曝光或覆盖历史浏览器分组；历史价格、注册及实付归因保留。
实现与验收见 [邮箱激活邀请函 QA](design/onboarding-email-activation-20261208/design-qa.md)。


### Explore 信号媒体 · 2026-12-09

用户确认：投票大圆播放当前候选的视频，相关信号缩略图保持静态，统一圆形中心裁切，不以方形缩略图展示额外角落信息。共享 `ExploreSignalStill` 默认32px采样、固定颗粒；视频104px采样、4条轻微断带，轮廓略清楚，保留中等故障感。动态干扰由解码后的画布统一添加：亮度颗粒±8/255、断带纵向漂移±3px、横向位移最多3px，随视频时钟以最多12fps更新，不依赖源片是否自带故障处理；暂停时干扰一同冻结。该颗粒/断带仅属于信号媒体处理，不推广到UI背景或其他图片。Dashboard相关事件与Established world更新、Explore/Observation、World Archive采用同一孔径。

视频由服务端生成并缓存320×320、12fps、最多4秒、无音轨的H.264/MP4副本，仅加载选中的候选。投票预览默认静音循环播放，离屏或切到后台时暂停，关闭弹窗时释放。系统开启减少动态或播放失败时显示静态封面。投票状态位于候选图下方，原始报告由 Observation 查看。初始接入与验证见[接入记录](design/explore-signal-integration-20261209/README.md)。


### Explore 投票回执 · 2026-12-09

用户确认：提交成功后弹窗保持打开，在行动栏显示“Vote received”，仅在当前用户已投票后，将各候选的真实票数以英文单复数“1 vote / 2 votes”显示在下方圆形缩略图内部，保留本人投票标记。结果来自已有后端统计，刷新前不虚增或猜测票数；读取失败可重试读取，不重复投票。确认后固定刚投的轮次，回执按账户/任务隔离，允许继续预览其他信号。见[本地验证记录](design/explore-vote-receipt-20261209/README.md)。

2026-12-09 英文与可见性更正：回执、加载/失败提示、重试按钮和票数单位统一为英文。无论后端是否提供了历史/Architect统计，本轮尚未投票的用户都不显示票数；确认提交但最新统计未返回时继续显示加载状态。圆内数值与vote/votes分行，保留12px字号下限。
