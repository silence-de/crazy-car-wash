# 泡泡车行 · Claude Demo

竖屏、单手、触控的「解压洗车 + 轻经营」可玩 Demo（曾用名「泡泡湾洗车铺」「疯狂洗车行」，2026-10-26 定名「泡泡车行」，微信平台注册名已通过）。和 `kimi-demo/`、`codex-demo/` 完全独立，不依赖任何图片、音频或字体文件：车辆、顾客、店面全部用 Canvas 程序化绘制，音效和背景音乐用 Web Audio 实时合成。

设计依据和对原规划的复核见 [`../docs/game-design-review-v0.2.md`](../docs/game-design-review-v0.2.md)；v0.3 的爽感、卡点、激励广告和多工位设计见 [`../docs/game-design-v0.3-juice-gates-bays.md`](../docs/game-design-v0.3-juice-gates-bays.md)；v0.4 经营 · 老板出手见 [`../docs/game-design-v0.4-shop-boss.md`](../docs/game-design-v0.4-shop-boss.md)；v0.5 洗车肉鸽见 [`../docs/game-design-v0.5-wash-roguelite.md`](../docs/game-design-v0.5-wash-roguelite.md)；v0.6 洗车动作机制研究见 [`../docs/game-design-v0.6-mechanics-research.md`](../docs/game-design-v0.6-mechanics-research.md)；v0.7「一笔洗净 · 关卡制」的完整实现规格见 [`../docs/game-design-v0.7-v5-web-demo.md`](../docs/game-design-v0.7-v5-web-demo.md)；正式版（微信 / 抖音小游戏）的技术架构与路线见 [`../docs/tech-architecture-v1.md`](../docs/tech-architecture-v1.md)。

## 运行

```bash
npm install
npm run dev
```

打开 <http://127.0.0.1:5175/>。电脑上会显示一个手机外框；建议在浏览器开发者工具里切成手机尺寸，或者用手机访问（见下）。

手机访问：`npm run dev -- --host 0.0.0.0`，然后在同一 Wi‑Fi 下用手机打开终端里显示的局域网地址。

打包：

```bash
npm run build          # dist/：index.html + assets
npm run build:single   # 额外生成 dist/bubble-bay.html，单文件 200 KB，可直接发到手机打开
npm run build:artifact # 生成 claude.ai 分享页用的版本 dist-artifact/bubble-bay.html（去掉下载按钮，不带 html/head 外壳）
```

在线试玩（GitHub Pages，公开可直接打开）：<https://silence-de.github.io/crazy-car-wash-demo/>。首页是五种玩法的介绍页，五个版本各有自己的链接和存档：

| 版本 | 链接 | 玩法 |
|---|---|---|
| v1 | [`play.html?v=1`](https://silence-de.github.io/crazy-car-wash-demo/play.html?v=1) | 按住车身拖动洗车（v0.3） |
| v2 | [`play.html?v=2`](https://silence-de.github.io/crazy-car-wash-demo/play.html?v=2) | 泡泡喷头：喷头自己走，点一下或拖动转向 |
| v3 | [`play.html?v=3`](https://silence-de.github.io/crazy-car-wash-demo/play.html?v=3) | 经营 · 老板出手（设计见 [`../docs/game-design-v0.4-shop-boss.md`](../docs/game-design-v0.4-shop-boss.md)） |
| v4 | [`play.html?v=4`](https://silence-de.github.io/crazy-car-wash-demo/play.html?v=4) | 洗车肉鸽：一局 4 分半，三选一强化叠组合，3 分钟来 BOSS（设计见 [`../docs/game-design-v0.5-wash-roguelite.md`](../docs/game-design-v0.5-wash-roguelite.md)） |
| v5 | [`play.html?v=5`](https://silence-de.github.io/crazy-car-wash-demo/play.html?v=5) | 一笔洗净 · 关卡制：30 关、画一笔松手自动洗、笔数标准杆三星、累计星数解锁新区（规格见 [`../docs/game-design-v0.7-v5-web-demo.md`](../docs/game-design-v0.7-v5-web-demo.md)） |

不带 `?v` 打开时用原来的存档；新存档默认进 v4，暂停菜单里可以切换玩法。v1–v4 的存档互不影响；v5 另外用 `bubblebay.v5.progress` 单独记录 30 关的星星和最少笔数，所以切换玩法不会污染关卡进度。

`npm run build:pages` 生成整个站点到 `dist-pages/`（介绍页 `pages/index.html` + 单文件游戏 `play.html`），再推到 [silence-de/crazy-car-wash-demo](https://github.com/silence-de/crazy-car-wash-demo) 的 `gh-pages` 分支。

另有一份 claude.ai 分享页：<https://claude.ai/artifact/9K1Zw2ZRzEh3UJe6fpFsaz>（旧名「泡泡湾洗车铺」版本，需在作者账号里更新）。默认只有你能打开，要在页面的分享菜单里开放后朋友才能访问。

`gallery.html`（开发服务器下访问 `/gallery.html`）是美术图鉴：14 种车的干净 / 脏版本和 12 种动物顾客的 6 种表情。

## 怎么玩

- **按住车身拖动**：用当前工具清洗。车身先盖着一层灰褐色的污垢膜，一扫就露出鲜亮的车漆；泥块要多冲几遍。洗的过程中金币不断从泥里蹦出来飞进钱包；每洗完一个部位（引擎盖、车顶、车窗……）会“叮”一声；整车洗完有白闪、震屏和金币爆发。
- **连洗**：手不停地洗，手指旁会出现“连洗 ×N”，到 20 / 50 / 100 … 有额外奖励。
- **工具**（底部，键盘 1–4）：
  - 水枪：冲泥巴、冲掉泡沫、冲走已软化的鸟屎 / 油污。
  - 刮刀（Lv.2）：在小广告上划过去撕下来；刮碎干泥块。
  - 泡沫（Lv.3）：盖住鸟屎、油污让它们软化；泡沫下的泥巴冲得更快；泡沫最后要冲干净。
  - 抛光（Lv.5）：打蜡订单里的氧化车漆要先冲干净再抛光。
- 落叶碰一下就飞走；小瓢虫靠近会飞走，有的还会飞回来。
- 泥巴下面藏着硬币、顾客的失物（找到给大额小费）和收藏品。
- **星级**看速度：在标准时间内洗完三星，三星连击会加小费。排队的顾客有耐心，等太久会走。
- **超压**：持续清洗会充能，满了自动进入 6 秒超压（水柱更粗、更快、部位奖励翻倍）。
- 长车（校车、消防车、加长礼宾车）会分两段开过洗车位，洗完前半段车子往前挪。
- **限时营业**（第 2 天起）：每天有营业时长和收入目标（★ / ★★ / ★★★）。时间到没达标，可以看广告（演示）再营业 30 秒、用加时卡，或者收工。没达标时赚的钱照样保留，但天数不前进，可以升级后再来。每 5 天一个挑战日（泥巴越野赛、VIP 车队、暴雨夜）。
- **道具**（Lv.2 起，升级礼包赠送）：加时卡、泡泡炸弹、超压瓶、安抚咖啡。用完了点它可以看广告（演示）领一个。
- **多工位**：店铺里建第二工位（Lv.4）、第三工位（Lv.8）后，洗车区顶部出现工位标签，点标签切换。没在洗的工位会自动预冲洗（学徒等级越高越快），只剩泥巴的车会在后台自动洗完结算。
- 打烊后结算：收入构成、今日最脏车的前后对比（可生成分享图）、下一级解锁预告。
- 店铺主页：升级工具和店铺（沙发、咖啡角、霓虹招牌、鸭鸭学徒会真的出现在店门口）、图鉴、每日任务。雇了学徒后离线也有收益。

**v4 洗车肉鸽**（`?v=4`）：一局是 4 分半的一个班次，只有一个洗车位，工具按手指下的污渍自动切换。开局先选一个强化，之后洗完车就三选一（前 5 辆每辆都选，越往后隔得越久）；同一个强化能升到 5 级，两个指定强化都到 3 级会出现进化卡。1:30、2:30、3:45 各来一个车队；3 分钟时大泥车 BOSS 插队，泥又厚又会甩，60 秒内洗完换金色强化（BOSS 在洗车位时别的车不来、排队的人也不扣耐心）。3 个差评关门，撑到时间就算通关；分数是这局赚的钱，钱照样进钱包，可以回店铺买永久升级。每打完一局解锁一个新强化。

**v5 一笔洗净 · 关卡制**（`?v=5`）：没有营业日、没有倒计时、没有排队。主页点「选择关卡」进入关卡页，30 关分成 5 个区（小区 / 工地 / 菜市场 / 公园 / 车展），区内逐关解锁，新区按累计星数开放。每关有一句明示规则和一条笔数标准杆：在车上画一笔、松手，水会自己沿这条线走完；轻点一下等于从下往上画一小笔。不超过标准杆 3 星，多 1 笔 2 星，再多 1 星；笔数用满会自动收尾，不会出现「找最后一点泥」的死局。HUD 常驻显示已用笔数 / 标准杆 / 历史最少，并提供「撤销」（不算笔数）和「重洗」（同一辆车、同一随机种子）。标准杆永久固定，商店升级与星数只解锁新笔法（刮刀笔、泡沫笔、扇喷宽笔、折线笔、抛光笔、预洗、缓干泡沫、温水、吹风机），让旧关更容易补到三星，而不是把每笔变强。关卡可无限重复挑战，重玩只给 30% 车费；关卡进度存在 `bubblebay.v5.progress`。完整规则、30 关节奏表和验收标准见 v0.7 规格文档。

Esc 暂停。切到后台会自动暂停。进度存在浏览器 localStorage（键 `bubblebay.claude.v1`，带 `?v=` 时是 `bubblebay.claude.v1.playN`）。

## 调试

开发服务器下在地址后加 `?debug`：左下角出现调试按钮（加钱、加经验、直接洗完、结束当天、模拟离线 2 小时、重置）。`?debug&speed=3` 让游戏时间加速 3 倍，方便快速看后期内容。调试面板和 `window.__bb` 只在 `import.meta.env.DEV` 下存在，不会打进公开的 Pages / 单文件构建。

每天的营业时长、目标、挑战日在 `src/config.js` 的 `GOAL` / `dayPlan` / `CHALLENGES` 里调；v4 的班次长度、BOSS、强化出现的时机（`PICK_AT`）、车队（`CONVOYS`）和强化数值在 `src/rogue.js` 顶部；v5 的 30 关表、分区门槛、笔法解锁和标准杆在 `src/v5-levels.js`（所有数值集中在 `V5_TUNING`），一笔状态机、撤销 / 重洗和关卡进度在 `src/v5.js`；道具和升级礼包在 `PROPS` / `LEVEL_GIFTS`；工位在 `UPGRADES` 的 `bay2` / `bay3` 和 `TUNING.helper*`。

浏览器控制台里的 `window.__bb` 可以读取状态，例如 `__bb.store.s`（存档）、`__bb.wash.car.progress()`（当前车清洁度）、`__bb.wash.level.strokes.used`（v5 已用笔数）。

## 代码结构

| 文件 | 内容 |
|---|---|
| `src/config.js` | 所有数据与调参：车型、顾客、台词、工具、升级、等级解锁、事件、宝物、每日任务 |
| `src/carArt.js` | 14 种俯视角车辆的程序化绘制、部位划分、清洁轮廓 |
| `src/avatar.js` | 12 种动物顾客：UI 头像（6 种表情）和车内俯视头像 |
| `src/dirt.js` | 清洁核心：格子化污渍量 + 噪声阈值遮罩、泡沫 / 氧化层、离散污渍对象（小广告、鸟屎、油污、干泥块、落叶、瓢虫、宝物）、部位完成判定 |
| `src/wash.js` | 一个营业日：限时与目标、顾客到达与排队、多工位、工具作用、爆金币与连洗、道具、星级 / 小费 / 连击、超压、长车分段、结算 |
| `src/nozzle.js` | v2 泡泡喷头：自己走的喷头、点击 / 拖动转向 |
| `src/staff.js` | v3 员工：在工位上自动洗车的动物员工 |
| `src/rogue.js` | v4 洗车肉鸽：一局的节奏（来车、车队、BOSS）、强化与进化、三选一、结算和局外解锁 |
| `src/v5-levels.js` | v5 纯数据：30 关手工节奏表、5 区累计星数门槛、笔法解锁表、固定清洁力 `V5_STATS` 和全部调参 `V5_TUNING`（无 DOM / 无 import，Node parity 测试可安全加载） |
| `src/v5.js` | v5 一笔状态机（`IDLE / DRAWING / PLAYING / SETTLE`）、关卡装配、撤销 / 重洗、独立关卡进度存档、关卡页 / 结算页数据 |
| `src/home.js` | 店铺主页插画（随等级和升级变化） |
| `src/ui.js` | DOM 界面：HUD、工具栏、顾客卡、排队、提示、所有弹窗（含 v5 关卡页、笔数 HUD、v5 模式切换） |
| `src/save.js` | 存档、派生数值（工具强度、经济倍率）、每日任务、离线收益 |
| `src/audio.js` | 合成音效、工具循环声、程序化背景音乐 |
| `src/particles.js` | 粒子、飘字、会弹跳再飞进钱包的金币 |
| `src/main.js` | 画布与尺寸、屏幕切换、弹窗流程、输入、主循环、调试面板 |

### 清洁是怎么做的

每辆车按 4 个车身单位划分逻辑格子，记录泥巴 / 泡沫 / 氧化层的剩余量。笔刷按衰减半径减少格子里的量；显示时用双线性插值后的剩余比例去和一张预生成的噪声图比较阈值，生成遮罩，所以污渍是一块块碎掉、而不是整体变淡。逻辑和画面用同一份数据：部位是否完成按“还看得见的残留”判断，完成后统一清空残留；万一还剩一点找不到的薄层，在快洗完的车上持续擦 3.5 秒会自动扫干净，不会卡在 99%。

正式版建议把这一步搬到 GPU 着色器（遮罩纹理 + 噪声阈值），见复核文档第 6 节。

## 已知局限

- 这是浏览器验证版：界面用 HTML/CSS 写成，微信 / 抖音小游戏没有 DOM，正式版需要在引擎里重做 UI，并接入平台的登录、分享、激励视频、震动、音频接口。
- 音效和音乐是合成的占位声音，正式版需要录制和设计过的音效。
- 数值用自动化机器人（强玩家和拟人玩家两档）跑营业日校准过（见 v0.3 文档的校准数据），没有做过真人试玩。
- 广告位都是演示：点了 1.5 秒后直接发奖励，没有接任何广告 SDK。
- 每辆新车生成纹理时会有一次 30–90 ms 的卡顿（发生在换车的过场里）。
