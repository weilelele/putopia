# Explore 投票回执与圆内票数

2026-12-09。用户要求：投票后显示“投票已接收”，弹窗不关闭，在下方圆形选项里显示当前票数。

## 行为

- 仅在既有提交动作返回ok后显示回执，保持弹窗打开，并固定到刚提交的轮次，避免刷新推进到下一轮。
- 已确认的提交在本账户当前视图内按任务保留，立即禁止重复提交。关闭/再打开仍展示已投状态；切换轮次不会串用提示或票数。房间组件key包含账户ID，换账户不沿用前一账户的回执。
- 票数完全来自既有后端`task.distribution`，保持原有已投/已关闭/Architect可见规则；不更改数据写入、聚合查询、权限或schema。确认后等待服务端读取包含该票的结果，不在旧数字上自行+1，也不先显示假0。
- 加载时保留“投票已接收”和更新提示；结果读取失败提供“刷新票数”，只执行route refresh，不再投一次。即使刷新暂时没有调查数据，提交时的快照仍保留弹窗。
- 圆内用票数替换原序号标签，保留本人投票勾选；按钮可访问名称仍含选项序号和完整精确票数。千票以上采用紧凑视觉显示，完整数量保留在title和可访问名称里。真正的0显示0票，未知不显示0。

## 本地验证

实际`SignalVoteSheet`在开发页`/dev/explore-signals`渲染，模拟确认后返回回执，再延迟提供本地统计；`?counts=error`模拟票数读取失败。截图数字9/3/0/1全部是本地fixture，不是生产数据。

已验证：成功后弹窗仍打开、确认按钮消失、无乐观票数；收到服务端fixture后各圆显示9/3/0/1票；刷新票数只读且提交次数仍为1；再预览其他选项不改变本人投票；跨轮次与关闭再打开不串结果；320/390/768/1440无溢出，数字保持在圆内；无JS错误。截图见`received-390.png`和`received-320.png`，结构化结果见`verification.json`。

```sh
node scripts/verification/explore-signal-storage.mjs
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:4321 NEXT_PUBLIC_SUPABASE_ANON_KEY=local-fixture SUPABASE_SERVICE_ROLE_KEY=local-fixture NEXT_PUBLIC_AD_PIXELS_DISABLED=true PARALLAX_GENERATION_ENABLED=false npm run dev -- --hostname 127.0.0.1 --port 4320
node scripts/verification/explore-vote-receipt.mjs
```

类型检查、lint（零错误）、设计检查、1212个单元测试通过；生产构建另作发布前检查。没有用真实用户投票做测试，没有数据库迁移。
