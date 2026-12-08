# Briefing 视频交接修复 · 2026-12-08

## 问题与范围

扫码直达 `/voyager-initiation?briefing=1` 后，开场字标结束时第一步可能只显示静止封面。生产基线为 `e15c58c4`：下载失败或超过 12 秒会放行；Blob 下载完成也没有验证播放器；第一步 800ms 后显示画面，并忽略播放拒绝。

本次只修复接收画面到第一步的视频交接。复用原字标、视频、首屏构图及共享 ArchiveButton；没有更换二维码目的地、调整支付或操作数据库。

## 修复行为

- 接收画面下预先准备第一步的同一个 video 元素，保留原整段下载缓存；iOS 需要视频在布局中可见，因此仅用不透明接收画面遮盖它。
- 文件可用、播放器处于播放状态且已呈现前进的视频帧后，才允许字标结束并淡出。支持 requestVideoFrameCallback，以 timeupdate 作为兼容路径。
- 淡出期间如果缓冲或暂停，停止交接；淡出结束后沿用同一个 video，不暂停、换源或重新加载。交接完成前禁用翻页，避免跳过尚未完成的准备过程。
- 自动播放拒绝显示 PLAY VIDEO；下载/播放失败显示 RETRY VIDEO；12 秒仍未开始播放显示等待和重试，不会自动进入封面帧。
- 重试按钮同步调用 play()，保留用户手势；可回退到直接播放官网视频 URL，以恢复下载失败或 Blob URL 播放失败。
- 减少动态偏好维持原来的静态展示，先等待封面加载；不强制启动视频。

## 验证

本地独立工作目录；服务只监听 127.0.0.1，使用本地无效 Supabase 地址和 fixture key，未使用生产凭据。通过 `/dev/voyager-initiation?state=guest&briefing=1&qa=1` 与临时本地媒体故障 fixture 验证；临时 fixture 已删除，不进入发布。

| 情况 | 浏览器证据 |
| --- | --- |
| 正常首次进入 | 接收画面消失后 video paused=false、readyState=4，currentTime 从 0.6555 前进到 9.1371；最终代码另一次进入为 7.1707 |
| 模拟 NotAllowedError | 保持 Receiving the briefing，显示 PLAY VIDEO；点击后开始播放，再进入 Page 1 of 9 |
| 延迟下载 14.5 秒 | 下载期间保持接收画面且首屏未 active；下载及播放完成后进入第一步 |
| 模拟 fetch 失败 | 保持接收画面，显示 RETRY VIDEO；点击后使用原视频 URL，paused=false，currentTime=7.1414 |
| 下载完成但 play 一直等待 | 超过 12 秒后仍为接收画面，paused=true、readyState=4、currentTime=0；点击 RETRY VIDEO 后进入首屏，currentTime=4.037 |
| 翻页并返回 | Page 1 → Page 2 → Page 1，返回后 paused=false、readyState=4、currentTime=0.1874 |

在 390×844 手机竖屏与默认宽屏检查了原首屏和新增等待/重试画面；沿用品牌深蓝、灰白、Courier Prime、共享按钮与字号 token。没有新增视觉资产、装饰效果或字体。

检查通过：design:check、tsc --noEmit、lint（0 errors，26 条既有 warnings）、133 个测试文件 / 1196 项测试、production build。按 React best practices 复查了引用、Effect 清理、事件、共享按钮与可访问状态。

## 默认封面与失败备用图修订

用户进一步要求替换旧白色贴纸机身封面。默认视频 poster、减少动态时的静态图，以及播放被拦截／失败／慢加载提示使用同一张现有 `console-workshop.jpg`：无贴纸新版机身、森林世界、两侧屏幕点亮；900×675，约 105KB，4:3 与 briefing 电影区比例一致。未生成新图片，未覆盖旧媒体。

失败提示中的图片使用原始 JPEG 地址，与原生 video poster 共用缓存，不依赖视频下载或图片优化接口。统一封面配置也覆盖 `/new` 的同一 Console 影片。

本地模拟影片下载失败，在 390×844 与 320×568 检查新封面：图片加载成功（naturalWidth=900），与 video.poster 的 URL 一致，无水平溢出；320×568 下重试按钮位于 y=411.9–459.9，完整可见。另检查了桌面构图。用于故障模拟的临时页面已删除。

## 微信真机验收

这里验证的是浏览器中的播放机制、慢网及拒绝行为模拟，不能声称已在 iOS/Android 微信真机验收。分支预览还需用微信扫码确认实际 WebView 行为；生产是否生效以合并和生产部署状态为准。
