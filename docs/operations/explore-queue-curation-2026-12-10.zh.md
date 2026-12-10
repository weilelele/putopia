# Explore 队列重排方案

> 2026-12-10。数据来自生产库 `explore_replay_queue` 的只读导出，导出时间见同目录 `explore-queue-curation-2026-12-10.json`。实现为 `supabase/schema_v149.sql` 和数据脚本 `supabase/explore_queue_curation_2026_12.sql`（回滚：`explore_queue_curation_2026_12.rollback.sql`）。是否已在生产执行，以 PR 说明为准。

**已确认（Will，2026-12-10）**

- 新用户提交的报告插在下一个待处理的精华之后，多条新报告按提交顺序排列。
- 9 条垃圾/重复和 3 条暂缓（#71、#108、#138）不做，撤回出队列。世界记录保留，作者的提交名额释放。

## 1. 现状

- 未进入设备的报告共 **141 条**，来自 110 个账号，没有测试标记的记录。另外有 8 个世界正在设备处理或在等第 2 轮，不参与这次重排。
- 现在的排序是 `priority_report desc, submitted_at, world_id`：先排新提交的报告，其余完全按提交时间。
- 每条搜索 60–120 分钟，跑完整个队列大约要 9 天。按每 7 条放 1 条精华算，平均约每 10 小时出一个精华世界，正好能跟上社媒"每日信号"的节奏。

## 2. 分级标准

我逐条读了全部 141 条报告的原文，按以下标准分级：

| 分级 | 数量 | 标准 |
| --- | --- | --- |
| ★ 精华 | 18 | 有完整画面，最好再有一点故事或反转；适合做社媒连载 |
| 标准 | 52 | 有能生成画面的具体描述 |
| 偏单薄 | 59 | 一两句话、太抽象，或者写的是设备而不是世界 |
| 垃圾/重复 | 9 | 空内容、乱码、恶搞，或同一段文字重复提交 |
| 暂缓 | 3 | 需要你决定：内部测试提交、毒品致幻经历、性化内容 |

另外两个标记：

- **no-social**（17 条）：内容涉及逝者、疾病、自杀、真实地点或族群、毒品、影视版权等。可以正常排队，但不建议上社媒。
- **internal / internal?**：内部账号的提交，包括 Weile Yang、Arthur，以及疑似内部的 Fly LINK。

## 3. 排序规则

1. 每 7 条组成一段，段首放 1 条精华，后面 6 条从标准和偏单薄的报告里**按原提交顺序**补齐，优劣混排，也对早提交的人保持公平。
2. 同一段里同一作者最多出现一次。比如 Deikai 有 8 条、Seraphina 有 4 条，会被分散到不同段。
3. 精华不按提交时间排，而是**最强的放最前面**，因为社媒推广是从现在开始的。前三名：
   - The backstage
   - Mall World（作者说约有 3000 人梦到同一个商场）
   - AR.ET-0323（红月废城，梦里拍的照片醒来还在手机上）
4. 垃圾/重复和暂缓的 12 条撤回出队列（见上方"已确认"）。附表里它们仍列在第 130–141 位，方便核对。

## 4. 官方内容

建议精华位不只由用户报告来填，也可以放官方内容：

- **形式**：由 Architect NPC（Ryo、Maren、Valentina）提交官方报告，插到指定位置的精华位。也可以把排序规则从"每 7 条 1 条精华"放宽为"每 7 条 1 条精华或官方内容"。
- **适合的场景**：
  - 用户精华不够的时段
  - 配合社媒主题周，比如 Waters Week 需要一个水下世界
  - 需要讲一段官方剧情的时候
- **还没有做的**：官方报告的文案必须按 AGENTS.md 先读完 NPC 规则那五份文件再写，所以这份方案里还没有草稿。你确认方向后，我会按 runbook 写草稿给你审。
- **技术上的限制**：现有的提交函数会把新报告当作"优先报告"插到队首，并且限制每个账号同时只能有一条。官方报告需要一个后台入口，能指定插入位置，不走优先通道。

## 5. 入选社媒的邮件通知（人工发送）

建议**不做自动发送**，流程分四步：

1. **登记**：社媒同事选中某个世界后，在后台"Social features"里登记世界、平台和计划发布时间。系统用模板生成一封邮件草稿，但不发送。
2. **审核**：Architect 在后台预览收件人、世界和全文，确认后逐封点"发送"。每个世界加每条帖子只能发一次，重复点击不会重发。
3. **时机**：在发布**之前**发一封"入选通知"，说明会用到用户名和画面，并给 48 小时回复退出的时间。发布之后再补一封带帖子链接的邮件。
   - 这样既保证用户知情，又不用等用户点同意。
   - 如果只想发一封，就把两封合成发布前那一封，帖子链接发布后另行补发。
4. **记录**：每封邮件记录发送人、时间和帖子链接，方便以后复查。

no-social 的条目不进入这个流程。

**在后台做好之前**：可以先用 Resend 后台，或者支持邮箱按模板手动发，同时用一张表格记录发过的邮件。

## 6. 实现

1. **迁移 `schema_v149.sql`**（只追加，不改任何已有记录的提交时间）
   - `explore_replay_queue` 增加 `queue_rank`（排名，间隔 1000）和 `curated_highlight`（是否精华）两列。
   - 调度器取队首的顺序改为 `queue_rank nulls last, priority_report desc, submitted_at, world_id`。没有排名时，行为和原来完全一样。
   - 带排名的报告进入设备后立即开始搜索，保证实际处理顺序和排名一致。
   - 新报告由 `explore_rank_for_new_report()` 分配排名：取下一个待处理精华之后的第一个空位。没有精华了就排到最前，多条新报告按提交顺序排。
2. **应用代码**：Worlds 页和 Dashboard 的队列显示 `deviceQueueOrder` 先按排名排，和调度器的顺序一致。
3. **数据脚本 `explore_queue_curation_2026_12.sql`**
   - 先把待处理队列以及 12 条撤回对象的任务、轮次、生成请求备份到四张 `explore_queue_curation_2026_12_*` 表。
   - 再写入 129 条排名，撤回 12 条。导出之后新提交的报告按新规则补上排名。
   - 回滚脚本从备份表恢复。
4. **执行顺序**：先在生产执行 v149，再部署应用，最后执行数据脚本。每个脚本单独确认后通过 Supabase CLI 执行。

## 7. 仍待决定

1. **第 2 轮排队**：调度器按"进入等待的时间"挑下一个任务。第 2 轮的时间是上一轮的结算时间（12 月），排队的新报告用的是原始提交时间（6–11 月），所以第 2 轮实际排在整条队列后面。导出时已经有 7 个世界在等第 2 轮。这次改动保持了这个行为。如果要让一个世界在 3 天左右走完三轮（社媒连载需要这样），就要让第 2、3 轮优先，或者和新报告交替进行。
2. **#18 的状态**："The place behind our world" 的状态是 `stable`，可能已经是确立的世界，需要确认它是否还应该在队列里。
3. **内部账号**：Fly LINK 的 #109（云海天文台）质量很高，是否把它算作官方内容。
4. **撤回通知**：撤回的 12 条目前不发邮件通知作者。

## 附：完整新顺序

| 新位置 | 原位置 | 世界 | 作者 | 分级 | 标记 | 说明 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 32 | The backstage | Chuffmastaclout | ★ 精华 |  | 全队列最佳：被遗忘之物的垃圾场、三足独眼“观察者”围着电视屏幕，完整故事 |
| 2 | 1 | Unknown | Joshua.Mason | 标准 | no-social | 第一人称，情感浓度极高；但涉及配偶住院与截肢，不适合社媒 |
| 3 | 3 | Dunes of War | RouxGarou | 标准 |  | 沙漠篝火与纹身分身，画面清楚 |
| 4 | 4 | The down side up | Jonathan11 | 偏单薄 |  | 抽象概念，几乎没有画面 |
| 5 | 5 | Green Echo? | Drifter | 标准 |  | 水面倒影异常，细节可信 |
| 6 | 6 | The fading grove | Arthur | 标准 | internal | Arthur 为内部 Architect 账号；意象很美但很短 |
| 7 | 8 | Dark Angels | Stephanie_Morris | 偏单薄 |  | 一句话，无画面 |
| 8 | 39 | Mall world | Alexandrama | ★ 精华 |  | Mall World：作者称有约 3000 人梦到同一个商场，社媒话题性最强 |
| 9 | 10 | Hieropolis | Se3d | 偏单薄 |  | 极短 |
| 10 | 11 | The grove shadow world | Cloudbear69 | 偏单薄 |  | 树林人影，短 |
| 11 | 12 | Clouded Mountains | LlamaGetYou | 标准 |  | 高原沙漠，画面清楚但平淡 |
| 12 | 14 | Deciduous Epsilon | Srjohnharington | 偏单薄 |  | 短 |
| 13 | 15 | The Darwinverse | Subhuman-Consciousness | 标准 |  | 概念为主 |
| 14 | 16 | The Joyous Islands | Gigi_D | 偏单薄 |  | 短 |
| 15 | 53 | AR.ET-0323 | Age0r7c | ★ 精华 |  | 红月废城，梦中拍的照片醒来还在手机里 |
| 16 | 17 | The place behind worlds bleeding through | HammerinSpankyHankeDPW333 | 标准 |  | 描述“世界背后”的感知 |
| 17 | 19 | The Aethereum | CrazyKaos24 | 标准 |  | 奇幻设定，白发血脉 |
| 18 | 20 | Earth July 2012 | Morgan | 偏单薄 |  | 目击描述，无画面 |
| 19 | 21 | Déjà vu | Sten | 标准 |  | 预知梦，画面弱 |
| 20 | 22 | Pole North Jill | J1361 | 标准 | no-social | 寻找已故姐姐 |
| 21 | 24 | The Library of Shards | Madmaenad | 偏单薄 |  | 短 |
| 22 | 52 | The Eternal Plauground | SandrockJohnE | ★ 精华 |  | 永恒日落中的失落孩童游乐场，树林里有虫鸣 |
| 23 | 18 | The place behind our world. | HammerinSpankyHankeDPW333 | 标准 | check | lifecycle=stable，可能已是确立世界，需确认是否应在队列中 |
| 24 | 26 | Distant shore | Brenus the 1st | 偏单薄 |  | 短 |
| 25 | 27 | Whoverse | Lazarus | 偏单薄 | no-social | 直接引用 Doctor Who 版权元素 |
| 26 | 28 | Void of the double entendre | Blaqxreaper | 标准 |  | 废墟深渊 |
| 27 | 29 | STRANGE WATERS | Grant Albritton | 偏单薄 |  | 一句话 |
| 28 | 30 | The Shadow | Salamander77 | 标准 |  | 概念为主 |
| 29 | 7 | The Shattered Shoals | Tyryt | ★ 精华 |  | 风暴眼另一侧的漂浮群岛，叙事和画面都强 |
| 30 | 31 | Hidden | Mavelries420 | 偏单薄 |  | 4 个词 |
| 31 | 33 | The Dyson sphere machine | Shay | 标准 |  | 白色晶体房间与戴森球 |
| 32 | 34 | Veneris | Nivation | 标准 |  | 11:11 与灰人 |
| 33 | 38 | The Backrooms | ST34LTH | 标准 |  | Backrooms 是网络传说，偏衍生 |
| 34 | 40 | The path less traveled... | Ziguty | 标准 |  | 林间小径 |
| 35 | 41 | Korrin 6 | Ultralast | 标准 |  | 鲨鱼人 |
| 36 | 49 | The Bronze World | Sir_Towerjack | ★ 精华 |  | 青铜色天空、会呼吸的衣物、巨大的影子 |
| 37 | 42 | The last wyandot county Indian reserve in upper… | Architect 144-32-33 | 标准 | no-social | 涉及真实原住民保留地与地点 |
| 38 | 43 | The surface changes color all the time \n And i… | Froebyjuankenobi | 偏单薄 | no-social | 绑架男性的女性外星人，不宜外宣 |
| 39 | 44 | West 43rd Street, 9th floor, Room 904. New York… | Smokingelk | 偏单薄 |  | 一句话 |
| 40 | 45 | The Flesh Prison | Hierophant | 标准 | no-social | 血肉洞穴，偏重口 |
| 41 | 46 | The Dark Parallel. | D3vilboy | 标准 |  | 黑暗平行选择 |
| 42 | 48 | Left Sox | Deikai | 标准 |  | 左脚袜子世界，幽默，适合轻松内容 |
| 43 | 82 | A desert world with a single enormous river tha… | Mannwulf | ★ 精华 |  | 赤道巨河与背负文明的六足巨龟 |
| 44 | 50 | Primara | Topi | 标准 |  | 部落与频率科技；含种族外貌描述，外宣需谨慎 |
| 45 | 51 | Faces in a Crowd | Deikai | 标准 |  | 砾石人形土丘（Deikai，同作者已有精华） |
| 46 | 54 | A Rip In Time | Tyler | 偏单薄 |  | AI 与复古潮流的感想，不是世界 |
| 47 | 58 | The first utopia, a world before time began. I … | CiscoTheFabled | 标准 |  | 黑色恒星与原初世界 |
| 48 | 59 | The True world | Mitch_Explorer | 偏单薄 |  | 概念 |
| 49 | 60 | Underlying base code for reality | Distro | 偏单薄 | no-social | DMT |
| 50 | 35 | Vintage amusement park in the future | Crystalkey55 | ★ 精华 |  | 复古未来游乐园、玻璃花、水银般的水道 |
| 51 | 56 | Anothers Other | Deikai | 偏单薄 |  | 碎片化 |
| 52 | 61 | The hunting | Brian666 | 偏单薄 |  | “手机收到图片”，无文字内容 |
| 53 | 63 | The same as the world today, but different life… | DrMfDoom | 偏单薄 |  | 短 |
| 54 | 64 | clear Axas | AprilX28 | 偏单薄 |  | 极短 |
| 55 | 65 | The Village | HappyPhantom | 标准 |  | 另一边的生活 |
| 56 | 69 | Time bleeding earth | SlightlyGamaged | 标准 | no-social | 提到自杀与家人去世 |
| 57 | 25 | CRT | Drehgz | ★ 精华 |  | 整个世界像 CRT 电视画面，概念鲜明、天然契合品牌 |
| 58 | 57 | Morning Light | Deikai | 标准 |  | 晨光越来越重 |
| 59 | 66 | The Building | HappyPhantom | 标准 | no-social | 涉及阴谋论与已故伴侣 |
| 60 | 67 | The work hole | DrMfDoom | 偏单薄 |  | 抽象 |
| 61 | 72 | It was an Urban street that felt...wrong | Grant Albritton | 偏单薄 |  | 一句话 |
| 62 | 73 | A trail winding through a mountain dotted with … | Weile Yang | 标准 | internal | Weile Yang 账号：星光山路与长者的歌 |
| 63 | 74 | There are lots of concrete structures, the wind… | Fly LINK | 标准 | internal? | Fly LINK 账号（疑似内部） |
| 64 | 113 | I looked around wondering how we had all gotten… | Gloaf Hatimoto | ★ 精华 |  | 崇拜机器神的社会，以小说片段呈现，反转有力 |
| 65 | 68 | Dis-franchise | Deikai | 标准 |  | 被电流指挥消费的社会 |
| 66 | 75 | I saw myself being in a city where vehicles spe… | Solidraven | 偏单薄 |  |  |
| 67 | 77 | There may be somewhere in which I cautioned my … | KRMarlo | 标准 | no-social | 朋友溺亡 |
| 68 | 78 | A world much like ours, but where technology st… | WVISION | 标准 |  | 机械科技路线的世界 |
| 69 | 81 | A world where I live a life without emotional a… | ZeroCool79 | 偏单薄 |  |  |
| 70 | 83 | The most recent one is a world where my parents… | Ereisor | 标准 | no-social | 已故亲人 |
| 71 | 37 | The Split | Gerk | ★ 精华 |  | 霓虹摩天楼与古堡并存，多处具体异常 |
| 72 | 70 | Waiting Room | Deikai | 标准 |  | 等待室 |
| 73 | 76 | I saw a world much more advanced, where cars wo… | Solidraven | 偏单薄 |  |  |
| 74 | 79 | The monitoring device seems to have initialized… | WVISION | 偏单薄 | device | 描述的是设备而非世界 |
| 75 | 84 | The sky is very clear today | Core | 偏单薄 |  |  |
| 76 | 87 | I witnessed a glitch only once in my life, but … | Rio Bongiovi | 偏单薄 |  |  |
| 77 | 88 | I see things as an adult and know that is not w… | Benztec | 偏单薄 |  |  |
| 78 | 23 | The Inorganics | Cap'n Crow | ★ 精华 |  | 太阳系尺度的几何巨构与无定形巨物 |
| 79 | 85 | The Grass is green here and water blue. How abo… | Core | 偏单薄 |  |  |
| 80 | 89 | An oasis, a blue lagoon, with a giant statue in… | Bells | 标准 |  | 绿洲、蓝色泻湖、巨像 |
| 81 | 92 | The opposite of any choice that I have made on … | Suzan | 偏单薄 |  |  |
| 82 | 93 | The sky shifting from Day to Night, too quickly | Shojo | 偏单薄 |  |  |
| 83 | 94 | I have noticed that things are starting to diff… | Matt | 偏单薄 |  |  |
| 84 | 95 | My dreams have been super vivid but as soon as … | Jabbajones666 | 偏单薄 |  |  |
| 85 | 13 | Earth-x5-2026 | ShadowHound | ★ 精华 |  | 选择分岔的镜像地球 + 无星天空转极光，概念与画面兼具 |
| 86 | 90 | An impossible highway in a universe that is alw… | Bells | 标准 |  | 永夜里横跨黑水的过山车公路 |
| 87 | 96 | A giant, state size, tornado whirling through c… | Episcopicide | 标准 |  | 州那么大的龙卷风 |
| 88 | 97 | A world where I became a land owner and I got f… | Earth | 偏单薄 |  |  |
| 89 | 101 | A world enfolded inside of our own which vibrat… | Hololeaper11 | 偏单薄 |  |  |
| 90 | 102 | A world of my imaginary dreams are real | Anthony | 偏单薄 |  |  |
| 91 | 104 | A time during the nazi era | luistrodomus | 偏单薄 | no-social | 纳粹时期 |
| 92 | 2 | Forest of Shadows | Spackerdave | ★ 精华 |  | 视觉完整：永恒黄昏、千尺影橡、发光真菌、会移动的路径 |
| 93 | 91 | The long hallway. Is it another gateway? Softly… | Bells | 标准 |  | 紫雾长廊 |
| 94 | 98 | A light blinking and the device shaking | Earth | 偏单薄 | device |  |
| 95 | 99 | a world with giant tornados that destroy everyt… | Episcopicide | 标准 |  | 巨型龙卷风与地下堡垒 |
| 96 | 105 | A wind blew past perpendicular to the car...a c… | HumanPurple | 标准 |  | 风、乌鸦、落叶，诗意 |
| 97 | 106 | our sun's fallen binary twin, returning as a ma… | upgraedd | 偏单薄 |  |  |
| 98 | 107 | One where my step mom is still alive | Mitchell Bump | 偏单薄 | no-social | 已故继母 |
| 99 | 55 | 99-Tide | MidwestMellow | ★ 精华 |  | 永不落的金色午后、玻璃般的河 |
| 100 | 100 | The old house, with it's thick, dark, wooden wa… | Bells | 标准 |  | 暗木老宅，氛围好 |
| 101 | 109 | An observatory above an ocean of clouds. Every … | Fly LINK | 标准 | internal? | Fly LINK：云海天文台与机械鸟，质量高但疑似内部账号 |
| 102 | 110 | There is a world filled with people that are mu… | erobertg | 标准 |  | 亡魂世界 |
| 103 | 111 | Metagate. IT, LOTR, ST, Hunger Games, Star Wars… | CourtlandtPlace | 偏单薄 | no-social | 罗列多个影视版权 |
| 104 | 112 | A hidden door in a haunted forest made from the… | Glibmongo | 标准 |  | 树间空隙做成的门 |
| 105 | 114 | The world of my TLS( timeline skippers) stories… | RobertRacek | 偏单薄 |  |  |
| 106 | 62 | The Tower | Carson_Evra | ★ 精华 |  | 山谷高塔里的人通过无线电发魔法报告 |
| 107 | 115 | The universe of John lemons song"imagine" is be… | RobertRacek | 偏单薄 | no-social | 引用约翰·列侬歌曲 |
| 108 | 116 | One that mirrors our world, but with slight dif… | Burncycle | 偏单薄 |  |  |
| 109 | 117 | I once watched a bird fly into what looked like… | Smokingelk | 标准 |  | 撞上隐形墙的鸟 |
| 110 | 119 | Sunset Heaven, Arctic Hell, Smokescreen Purgato… | GusGalaxy | 偏单薄 |  |  |
| 111 | 120 | I believe a parallel world exists where we have… | River | 偏单薄 |  |  |
| 112 | 121 | Observed that the light pulses at regular inter… | JiminyCricket | 偏单薄 | device |  |
| 113 | 47 | Lazy Daze Baby | Deikai | ★ 精华 |  | Deikai 的“婴儿幽灵”，温柔又诡异，文字有质感 |
| 114 | 118 | It was the array in black and white | Smokingelk | 偏单薄 |  |  |
| 115 | 122 | The locals wore masks made of from the bones of… | Clax | 标准 |  | 兽骨面具 |
| 116 | 123 | I believe there is a world of spheres. In that … | hefa | 标准 |  | 球形生物的世界，有趣 |
| 117 | 124 | A red light shined over the area. | mrcemetery | 偏单薄 |  |  |
| 118 | 126 | Odd device. Vaguely resembling a small electric… | Me | 偏单薄 | device |  |
| 119 | 129 | London site an old looks like a geiger counter … | Azgiath | 偏单薄 | device |  |
| 120 | 128 | An ancient tree stump stands as a mysterious do… | celestialdouglasfir022 | ★ 精华 |  | 树桩传送门后的永恒月光森林 |
| 121 | 130 | This is not the US. Look on the walls. Those ar… | Azgiath | 标准 | device | 和室里的设备，较完整 |
| 122 | 131 | A forest that is cold and ash like and then at … | OrpheusBlack | 标准 |  | 灰烬森林傍晚爆发光色 |
| 123 | 132 | Light is flashing.... | Seraphina | 偏单薄 |  |  |
| 124 | 136 | The plane of existence that manifests itself in… | Zenpoet | 偏单薄 |  |  |
| 125 | 137 | A neon-lit shopping mall with many attached are… | BooksNBacon | 标准 |  | 霓虹商场 + 大学宿舍 |
| 126 | 140 | Just seeing a blinking light. | Bishop | 偏单薄 |  |  |
| 127 | 135 | May be just me.. but I see a white aura around … | Seraphina | 偏单薄 |  |  |
| 128 | 139 | Astral long corridors | Seraphina | 偏单薄 |  |  |
| 129 | 141 | The two lights seem out of place and the tape i… | Bishop | 偏单薄 |  |  |
| 130 | 9 | The upside down | ELK2702 | 垃圾/重复 | duplicate | 与 #4 几乎逐字相同（不同账号） |
| 131 | 36 | 123 | Fly LINK | 垃圾/重复 | junk/internal | 乱码测试（Fly LINK） |
| 132 | 80 | I don't know | Brad | 垃圾/重复 | empty | “I don't know” |
| 133 | 86 | None yet. | Clay | 垃圾/重复 | empty | “None yet.” |
| 134 | 103 | None | Georgethepirate | 垃圾/重复 | empty | “None” |
| 135 | 125 | I see London I see france omg wth whrs ur dsm u… | Lilmzshortnez | 垃圾/重复 | troll | 恶搞 |
| 136 | 127 | Writing An ancient tree stump stands as a myste… | celestialdouglasfir022 | 垃圾/重复 | duplicate | 与 #128 同作者同内容（带 "Writing" 前缀） |
| 137 | 133 | None | Bishop | 垃圾/重复 | empty | “None” |
| 138 | 134 | So far nothing is going on | Seraphina | 垃圾/重复 | empty | “So far nothing is going on” |
| 139 | 71 | It is a bit of a boring dream, just walking aro… | Weile Yang | 暂缓 | internal | Weile Yang 自己的测试提交 |
| 140 | 108 | We'll if you must ask my last meth induced psyc… | Capacio | 暂缓 | no-social | 冰毒致幻经历，建议暂缓 |
| 141 | 138 | One where I am the ruler and well loved. I have… | Akriloth | 暂缓 | no-social | 性化内容，建议暂缓 |
