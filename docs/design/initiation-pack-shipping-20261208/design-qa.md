# Voyager Initiation Pack 物流入口 · 2026-12-08

依据：用户要求沿用最新界面的简短说明，将状态与动作合为 `Shipping →`，文字和箭头都能打开物流弹窗。已核对 GitHub main 的 `initiation.module.css`（52706e9d）和 `antenna-copy.ts`（f447d9c1），同步 Pack 区域的小图布局、Antenna 一句说明及现有 archive-case 图片，保留本次修订的发货月份和个人物流详情。

- 手机使用 72px 缩略图，768px 起 120px，1100px 起 160px；图片原样显示，无新生成或编辑。
- Courier Prime 与既有品牌变量；正文、状态入口使用 `--fs-body`，日期使用既有 caption/label。列表图文间距 8px，宽屏 16px。
- 删除重复的 Status 标题和 View shipping details 文案；状态文字与箭头在同一个原生 button 内，触摸高度至少 44px，保留键盘焦点轮廓。
- 有单号或查询链接时可打开现有 ArchiveSheet；无物流信息时保留只读状态。Delivered 同样可查看历史物流。弹窗继续显示状态、快递公司、单号和查询动作。
- 在 390×844、320×844、1440×844 验证文字点击、箭头点击、弹窗内容、Esc、焦点返回、无水平溢出；无页面脚本错误。截图为模拟账户。
- `design:check`、修改文件 ESLint、应用源码类型检查通过；独立发布工作区基于主干 7400069d，完整 design:check、tsc、lint、132 个测试文件 / 1,189 个测试与生产构建全部通过；构建仅使用 CI 占位配置。原工作区的 outputs 文件未迁入提交。

实际手机截图：[Pack 状态](pack-status-mobile.png)、[物流弹窗](pack-tracking-dialog-mobile.png)。

发布范围：只读使用现有 initiation_shipments 及主干 v116 的 tracking_number 字段；无需新迁移，未修改生产数据库。当前 S26 预计月份在展示层统一，原始物流状态、单号和发货历史保留。发布前已在独立工作区重跑 390/320/1440px 浏览器流程并替换本目录截图。
