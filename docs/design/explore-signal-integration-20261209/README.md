# Explore 信号：实际组件接入与本地验证

上线前验证快照：2026-12-09 用户确认视觉效果后完成代码接入，随后已授权提交与生产发布。下文记录本地验证时的状态；最终发布状态以关联PR和部署为准。独立分支 `codex/explore-signal-clarity`，基于此前的 origin/main `d6e4a729990390c06d28a2f3e291f0250c63412f`。共享主工作区及其内部规则文档未改动。

## 实际行为

- `SignalVoteSheet` 大圆使用 `ExploreSignalVideo`，播放当前选中的候选；静音、inline、循环、画布最多12fps，使用已确认的104×104采样、4条断带、3px位移、16%叠色。
- 候选选项仍为静态图片，32×32采样、固定亮度颗粒±18/255、4条断带；32px缩略图不因视频帧更新而重绘。
- `ExploreSignalStill` 的圆形孔径成为共享默认，始终居中裁切1:1。宽矩形容器内也只显示内切圆，不拉伸成椭圆、不显示额外角落；投票选中边框、序号和已投标记适应圆形。
- 覆盖投票选项、Explore列表、Observation、World Archive列表与详情、Signal Dispatch的封面模式、Dashboard Explore vote/Signal Tuning，以及Established world Updates。设备直播和普通Intel/人物图片保持原有处理。
- 播放器有可访问的暂停/播放/重试控制，位于圆形下方，不遮挡轮廓。减少动态默认仅显示封面，用户点击后才请求视频；离屏、后台暂停；关闭或切换候选会卸载旧video，避免晚到的帧覆盖当前选项；失败显示封面，不加载原片兜底。

## 压缩与按需缓存

链路为：产品投票组件 → `/api/signals/playback?src=…` → 当前项目公开`signal-assets`原始视频 → 服务端压缩 → 独立版本化Storage缓存 → 302到压缩副本 → 浏览器解码并加故障效果。

原先生产归档只有原始MP4与WebP封面，并没有预览中的小播放副本。这次补齐了按需生成路径，不改原始文件、既有worker、队列、schema或记录URL，旧的已归档视频同样可以在首次观看时生成副本。

播放副本：MP4/H.264、320×320、12fps、最多4秒、无音轨、CRF24、faststart。编码另有500k maxrate/bufsize约束，且对输出执行350KiB硬上限；缓存也验证大小。浏览器只拿到所选压缩副本，转码器与原片留在服务端。首次冷缓存会保留封面直到视频可播放，之后复用缓存。

服务端打包固定版本 `ffmpeg-static@5.3.0`；Next配置只为播放API显式追踪二进制。没有在普通访客浏览器下载ffmpeg.wasm。原片下载上限20MiB，读取时累积计数；不跟随重定向；验证MP4格式；ffmpeg超时45秒，临时目录在finally清理。

接口只允许配置中同源的公开`signal-assets/*.mp4`，拒绝凭据、查询/片段、编码路径、其他bucket、私有/签名地址、外部URL及播放副本的递归转码。公开原片已经能被URL持有者读取，派生缓存不扩大内容访问权限。写缓存仅用服务端既有service-role客户端，且`upsert:false`不会改写原片。相同URL和编码版本使用相同SHA256键；单实例相同请求合并，最多两个不同编码并发；跨实例同键竞争复用已存在文件。

## 本地检查

实际入口：http://127.0.0.1:4320/dev/explore-signals 。这是开发环境专用fixture，直接渲染产品 `SignalVoteSheet`、`ArchiveSheet`、`WorldFeed`、`EventRail`、`UpdateTimeline`和共享缩略图，没有另造投票样式。fixture的确认操作仅修改内存。

本地Storage模拟：http://127.0.0.1:4321 。真实Supabase项目/数据库、真实投票、队列和设备直播均未连接；广告像素在本地验证启动配置中关闭。所有浏览器上下文另限制到localhost。开发fixture写死本地源，若误以生产Supabase配置启动，源验证会拒绝这些本地地址。生产构建下fixture返回not-found内容（Next流式布局可能返回HTTP200；已按本版Next文档检查内容而非误判状态码）。

```sh
node scripts/verification/explore-signal-storage.mjs
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:4321 NEXT_PUBLIC_SUPABASE_ANON_KEY=local-fixture SUPABASE_SERVICE_ROLE_KEY=local-fixture NEXT_PUBLIC_AD_PIXELS_DISABLED=true PARALLAX_GENERATION_ENABLED=false npm run dev -- --hostname 127.0.0.1 --port 4320
node scripts/verification/explore-signal-browser.mjs
```

本地历史样本来自仓库已有`public/dreamcatcher/signals`，四个候选重复用于三轮的切换检查；并非最初用户截图的真实在线投票。已逐一查看390px手机实际截图：`vote-playing-390.png`、`vote-options-390.png`、`thumbnail-contexts-390.png`；桌面见`vote-desktop.png`。投票Dialog保留既有外壳和固定footer，长内容通过原滚动区查看，没有覆盖ArchiveSheet shell。

## 检查结果

- 通过：`tsc --noEmit --incremental false`；`npm run lint`（零错误、26条既有warning）；`npm test`（134文件、1204测试）；`npm run build`；`npm run design:check`；`git diff --check`。
- 浏览器通过：打开弹窗前零播放请求；打开后只有当前候选；大圆真实运动、缩略图静止；三轮×四候选匹配；暂停/继续、减少动态、失败/重试；关闭卸载；320/390/768/1440无横向溢出；宽容器孔径保持正圆；无原片请求、无JS异常；确认没有投票提交。
- Storage证据见`storage-evidence.json`。四段实际服务端产物经ffprobe确认均320×320、12fps、4秒、只有H.264视频轨，体积116,948–163,053字节。
- 生产standalone打包验证：路由trace与standalone目录均包含ffmpeg二进制；从构建后的独立服务器成功生成冷缓存。两个同时请求只下载一次原片、上传一次副本；后续复用同一缓存URL；外部源拒绝为400。见`standalone.json`。

未在真实云端调用Storage或验证云端CDN/CORS，未应用任何数据库迁移（无schema变化）。这里的production build/standalone是本机构建与本机运行，不是上线或部署；未来发布仍需按项目正常流程做环境验证。


## 关闭提示修复

用户补充：只查看内容却出现“Discard your changes”。原投票弹窗将点击候选的预览高亮`pendingChoice`标成dirty，误用了通用编辑草稿提示。投票只有Confirm vote才提交，预览不属于文本编辑，因此移除投票页的dirty标记；busy保护、明确确认投票以及评论/观测输入草稿的关闭保护保持。浏览器回归覆盖只打开/关闭、预览其他候选后关闭，都不会出现丢弃编辑提示。
