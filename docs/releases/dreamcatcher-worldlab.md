# Parallax Array 的 WorldLab 生成接入

完成注册的账号可以提交观测、参与公开投票。每个账号同时只能有一个进行中的观测，第三轮结算并发布最终结果后才释放名额。Dashboard 的入口和 Bay Area 的已有 Cosmo 直播沿用本次分支中的界面改动。

## 生成与发布

- 每轮用确定的 `requestId`，发送原观测和四个 `targets`，分别请求一条描述和一个候选视频。下轮按投票顺序带上同一世界已完成的 `vid_` 作为参考。旧 Cosmo 资产不满足 WorldLab 的参考格式，迁移轮会以原观测开出候选。
- 调用前保存完整请求。网络超时后会重发同一请求。Supabase 租约防止多个 cron 同时处理同一条请求，过期租约的写入会被拒绝。
- 用现有 Vercel 一分钟 cron 轮询，每次领最多四条。已知可重试的失败只自动重试一次，重试 ID 和选项在发出前持久化。已成功素材不参与重试。
- 同一轮有两个及以上可用候选时可以发布。未知生成结果交给 WorldLab 值班人员处理，处理后可在后台点 **RECHECK GENERATION**。此操作保留原请求 ID。没有足够的候选时后台保留错误和请求记录，用户的提交名额继续被占用。
- 合格视频归档到 Putopia 的 `signal-assets` 下，以 `vid_` 保留外部身份。封面提取单帧并压缩为最长边 320 像素的静态 WebP，供投票和 Observe 展示。设备到时前，结果留在后台。正式发布后沿用原投票与邮件机制。

## 部署顺序

1. 确认分支预览和真实 WorldLab 测试批次通过。检查候选 ID、视频和封面、公开素材地址可读取，以及一次完整的兼容发布流程。预览 cron 明确关闭，避免写入共用的生产数据。
2. 按 [Explore 上线流程](explore-to-observe.md) 依次应用 `schema_v136.sql` 至 `schema_v139.sql`。将 `PARALLAX_GENERATION_PROVIDER=worldlab` 和 `DREAMCATCHER_WORLDLAB_TOKEN` 配为 Vercel **Production** 的服务端环境变量。测试批次合格后设置 `PARALLAX_GENERATION_ENABLED=true` 并重新部署。Mongo 配置仍用于已有直播和旧请求回传。
3. 从 cron 和 `/admin/dreamcatchers/rounds` 确认新请求已进入 WorldLab、能归档并进入 `ready`。查看一个已跑完设备计时的轮次，确认 Observe 可投、邮件进入队列、第三轮发布最终结果。

## 旧队列

上线动作不会重发已下发的旧 Cosmo 请求。旧结果仍可导入。对超时且仍在等素材的旧轮次，先在旧 Cosmo 检查对应请求及工作单，确定没有未完成的生成或可用结果，再逐条使用 **MOVE TO WORLDLAB**。这会产生一笔新的 WorldLab 生成。旧请求 ID 和已发布内容会保留。切换后，该轮只接受 WorldLab 的结果。恢复操作对同一条旧轮次是幂等的。
