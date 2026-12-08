# Feed 评论回复验收

2026-12-09。复用既有 Feed、ArchiveTextarea 与按钮；仅使用品牌变量，12px 字号下限。先验证手机竖屏，再检查桌面。

- [手机：选择评论与取消入口](mobile-selected.png)
- [手机：发布后显示被回复者与原文](mobile-published.png)
- [手机：目标评论删除后保留其他人的回答](mobile-deleted-target.png)
- [手机：旧分页目标在新回复中的引文](mobile-pagination.png)
- [桌面：同一回复编辑器](desktop-selected.png)
- [浏览器断言结果](browser-result.json)
- [完整检查结果](checks.json)：137 个测试文件、1,238 项测试、71 项隔离 SQL 断言；lint 无错误（26 项既有警告），设计、类型和构建通过。

实际检查截图与计算样式：无横向溢出，正文/标签/控件不低于 12px，键盘焦点可见，引用长文自然换行，目标取消保留输入。原有 Share an update 入口与帖子操作不变。此处为仅本地的内存 QA，未向生产发布任何内容；完整数据、权限、迁移状态见 [实现记录](../../operations/feed-comment-replies.zh.md)。
