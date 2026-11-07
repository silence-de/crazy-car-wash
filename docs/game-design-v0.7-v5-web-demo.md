# 泡泡车行 v0.7 实现规格：v5 网页版 demo（一笔洗净 · 关卡制）

日期：2026-11-06 规格定稿 / 2026-11-07 实现收尾（见附录 C）。对应 Demo：`claude-demo/` 的第五种玩法 `?v=5`。

适用范围：只做**网页版**，不改 `packages/`（Cocos 正式版）。本文既是玩法规格，也是可直接交付开发的实现规格与验收清单。

---

## 0. 结论

**一句话**：v5 把「洗车」从「持续按住拖动」改成「画一笔、松手、看它洗完」，用**有限笔数 + 每车一条明示规则**制造出手前的决策，用**30 个可重复挑战的关卡 + 笔数标准杆**制造长线目标；洗净即过关，省笔才给三星。

执行顺序：**先写完整实现文档（本文）→ 文档落盘后不中断，直接进入实现**。v1–v4 四套玩法原样保留、存档互不影响，`?v=5` 可与之对照试玩。

### 0.1 本轮已确认的决策

| 项 | 决定 |
|---|---|
| 平台 | 只做网页版，不做微信版；本轮不改 `packages/` |
| 版本形态 | `claude-demo` 新增 `?v=5`，独立存档 `bubblebay.claude.v1.play5`；v1–v4 保留 |
| 核心动作 | 画一笔、松手后水流沿路径自动走完；复用 `dirt.js` 四层清洁与全部反馈；**不做**完整水流物理 |
| 节奏结构 | **关卡制，不用「天／营业日」**；脱离 `dayPlan()` / `GOAL` / 倒计时；关卡可无限重玩 |
| 内容量 | 手工设计 **30 关**（5 区 × 6 关），完整节奏表见第 4 章 |
| 三星判据 | **笔数标准杆**：`≤par` 3 星、`par+1` 2 星、`par+2` 1 星；`par` 永久固定 |
| 回溯成就 | 后续解锁的新动词/喷头降低旧关可达笔数，`par` 不变 → 过去没三星的关更容易补星 |
| 关卡开放 | **按累计星数解锁新区**，区内仍逐关解锁；门槛设低，补旧关星数是推进主线的主要途径 |
| 界面 | 最小关卡选择页 + **沿用现有商店/升级弹窗**；不做独立升级页 |
| 交付 | 一份完整规格（本文），11 章 + 2 附录 |

### 0.2 明确不做

- ❌ 不做 v0.6 的完整水流物理：车身高度图、水往低处流、浑水留泥痕、干泥块当坝挡水、油污遇水抹开、泡沫向低处爬、求解器算标准杆（`v0.6:238-243` 的「要新做」清单）。
- ❌ 不做第 5 个并列的 demo 目录、不改 `?v=4` 本体、不删 v1–v4。
- ❌ 不做营业日、收入目标、排队顾客耐心、离线收益、广告位、排行榜、赛季、好友系统。
- ❌ 不做独立升级页、独立关卡地图、剧情/VO、内购。
- ❌ 不移植到 Cocos、不接微信 SDK、不做分包。

### 0.3 工程红线：parity 冻结区

`vitest.config.ts:5-6` 只跑 `packages/*/test/**/*.test.ts`；`packages/core/test/parity.test.ts:6-11,39-57` 直接 import `claude-demo/src/config.js`、`util.js`，逐值比对 13 张内容表、`TUNING`、RNG 序列、噪声、前 40 天 `dayPlan`；`day-parity.test.ts:9-14,66-143` 在 Node + DOM stand-in 下 import `wash.js`、`save.js`、`util.js`、`config.js` 并调用 `makeCustomer/layout/estimatePar`。

✅ **冻结区**：`config.js` 全表 / `util.js` / `save.js` 的 `freshSave()` 字段结构 / `wash.js` 的 `makeCustomer:356`、`layout:472`、`estimatePar:843` 函数本体与默认分支。
⚠️ **新增模块也必须 Node 安全**：`wash.js` 顶层 import 链上的 `v5.js` / `v5-levels.js` 在**模块加载期不得触碰 `document` / `localStorage` / `location`**，否则 151 个用例会在阶段 B 一开局全红。

---

## 1. 与 v0.6 原案的差异及理由

`docs/game-design-v0.6-mechanics-research.md:334` 给 v5 的原案是「6 辆车的教学序列；直喷、扇喷、泡沫三种喷头；水流、泥痕、干泥块、油污；标准笔数和结算。暂时不做地图、等级、排行」。本轮按产品决策做了 5 处扩展/收缩：

| # | v0.6 原案 | 本规格 | 理由 |
|---|---|---|---|
| 1 | 6 辆车玩具原型 | **30 关手工节奏表**（第 4 章） | 6 关只够验证动作；要观察「第 3 天还回不回来」需要足够的内容长度与成长线 |
| 2 | 暂时不做地图、等级、排行 | **最小关卡选择页 + 沿用现有商店/升级** | 用户明确要求「过去没三星的关卡，升级后更容易拿三星」，需要一个能回旧关的入口；不做独立升级页以控成本 |
| 3 | 完整水流物理 + 求解器算标准杆 | **复用 `dirt.js` 四层清洁**，标准杆手工填表 | 水流玩具模型（`docs/research/flow-sim.mjs`）是 22×44 单格泥量，与 `dirt.js` 的四层污渍 + 部位 + 噪声遮罩是两套体系，合并代价大；本轮优先验证「决策 + 反馈」而非物理真实感 |
| 4 | 一局 4:30 连续（v4 基线） | **关卡制、无倒计时、随时可退** | 对「打发碎片时间、年龄跨度大」的用户，连续高压局是负担；关卡制也让重玩与三星回溯自然成立 |
| 5 | 求解器/模拟器定标准杆 | **手工 `par` + 全表标 🔬 待真人校准** | `v0.6:312-315` 自认「只有一种车形、参数是我定的、机器人不是真人」；离散出手的清洁效率也没有实测，不能假装有精确解 |

**保留不变**：v0.6 的病根诊断（`:11`「这个动作里没有决定可做」）、「一笔 = 一次出手」的核心、标准杆/漂亮/神了的成就感分层（`:177-180`）、「过关只要求洗干净，省笔给想挑战的人」（`:180`，学 Opus Magnum）、失败可挽回（`:325` 最后找残渣兜底）、以及 v1 已验证的表现层爽点。

---

## 2. 玩法规格

### 2.1 单次循环（一辆车 30–90 秒，无倒计时）

```
车进场（车型 + 污渍组合固定）
  → 明示规则上屏（一条会改变洗法的文字）+ 标准杆 par + 剩余笔数 HUD
  → 出手前判断：从哪起笔、朝哪走、用哪个工具/动词
  → 手指画一笔（预览线 + 覆盖高亮，此时不喷水）
  → 松手：笔数 +1，水流沿路径自动走完（0.6–1.2 秒）
  → 反馈爆发：水花、部位「叮」、金币飞入、飘字、粒子、音效
  → 还有脏 → 回到「出手前判断」；洗净 → 收尾大高潮 + 结算
```

### 2.2 一笔的状态机

| 状态 | `pointer.down` | 行为 |
|---|---|---|
| `IDLE` | `false` | 等待输入；显示规则 / `par` / 已用笔数 / 最佳笔数 |
| `DRAWING` | `false`（**不喷洒**） | 记录屏幕折线，夹到车身范围；画半透明预览线与预估覆盖格 |
| `TAP`（辅助与退路） | `false` | 短按（<320ms、位移<14px）：用「最脏点」生成一条从车边到目标点的短路径。年长/不习惯画线的玩家可全程点按 |
| `PLAYING` | **`true`** | 松手提交时 `strokesUsed++`；逐帧把折线采样点写进 `p.px/p.py → p.x/p.y`，交给现有 `applyTool()` 插值喷洒 |
| `SETTLE` | `false` | 本笔收尾；`car.progress() >= 0.9` 时 `car.sweepUp()` 兜底找残渣；判 `isComplete()` |

**关键**：`pointer.down` 由控制器而非手指驱动，这是「去掉持续手操」的技术核心，也是与 v1–v4 共存的前提。

### 2.3 有限笔数与保底

- 笔数预算 = `par + 4`（前 6 关 `par + 5`）。🔬 待真人校准。
- 触顶仍未洗净：`sweepUp() + finishAll()` 自动收净，过关记 1 星。既守住「洗净即过关」，又不让玩家陷入 `v0.6:289`「哪脏搓哪 40 笔也洗不到 80%」的无决策刷洗。
- 剩余 `prog <= 10%` 时最后一遍清水自动冲净（`v0.6:137`、`:325`），不让玩家满车找残渣。

### 2.4 三星与标准杆

| 已用笔数 | 星 | 文案 |
|---|---|---|
| `≤ par - 2` | 3 | 神了 |
| `≤ par` | 3 | 标准杆 |
| `par + 1` | 2 | 漂亮 |
| `par + 2` | 1 | 洗净 |
| `> par + 2` | 1 | 洗净（保底） |

✅ **洗净即过关**，省笔只是成绩（`v0.6:180`）。`par` **永不随升级下调**——否则「旧关更容易拿三星」会退化成「标准放水」。

### 2.5 每车一条明示规则

每关固定一条、无随机，文本显示在顾客卡的 `[data-req]`（复用 `ui.js:220-222`），进场时再用 `ui.banner` / `ui.coach` 播报一次。规则必须是**会改变洗法**的，例如「先泡沫，再冲水」「别把小瓢虫冲下去」「车顶和车侧分两笔」「3 笔内收工」。

规则只作为**文案与判定条件**，不引入新的物理模拟。判定挂在笔数、工具顺序、部位覆盖上（见 4.3 的「三星阈值」列）。

### 2.6 零成本重试

- **撤销一笔**：每笔开始前快照 `car` 四层 `amt` 数组、`objects` 的 `dead/softened` 标志、`parts[].done`，撤销时回填并 `strokesUsed--`。
- **重洗本车**：用同一 `LEVELS[id].plan + seed` 重建 `prepareCar()`。`WashCar` 固定 seed，车况、污渍分布与首次完全一致。
- 两者都不扣笔数、不扣钱、不扣次数。休闲玩家不能接受「画错一笔就毁了」。

### 2.7 关卡、解锁与回溯性成就

- 30 关分 5 区（A–E），每区 6 关。**区内逐关解锁**（通关 `L_n` 才开 `L_{n+1}`，保证教学顺序）；**跨区按累计星数解锁**（第 4.4 节门槛表）。
- 所有已解锁关卡随时可重玩补星；关卡页显示历史星数、最佳笔数、`par`、累计星数与下一区门槛。
- **主线动词按区自动解锁**（进入该区第 1 关授予，保证对应关卡可玩）；**辅助动词/喷头由累计星数 + 沿用现有商店购买双通道解锁**，它们是「回旧关追三星」的主要手段。
- 解锁后旧关的**可达最优笔数下降，`par` 不变** → 过去没三星的关更容易补星。这就是回溯性成就，也是把「追三星」从可选变成推进主线必需动作的机制。
- 关卡进度写独立 localStorage key `bubblebay.v5.progress`，不写 `store.s`；金币/等级/升级仍用 `?v=5` 派生的 `bubblebay.claude.v1.play5`。

### 2.8 与现有反馈体系的关系

v1 已验证的爽点全部保留：污渍碎块剥落、部位完成「叮」、金币从泥里蹦出、白闪震屏、程序化水声、超压、连洗里程碑。v5 只是把**触发单位从「每帧」改成「每笔」**（详见第 8 章）。

---

## 3. 参数表

> 🔬 = 设计假设，**待真人试玩校准**；其余为已有代码实测值，可直接引用。

### 3.1 输入与回放（来自现有代码，✅ 已核实）

| 参数 | 值 | 出处 |
|---|---|---|
| `TAP_MS` | 320 ms | `nozzle.js:13` |
| `TAP_SLOP` | 14 px | `nozzle.js:14` |
| `CRUISE_T` | 0.9 s | `nozzle.js:18` |
| `WORK_T` | 2.6 s | `nozzle.js:20` |
| `AUTO_RATE` | 0.5 | `nozzle.js:22` |
| `STICK_R` | 56 px | `nozzle.js:16` |
| 圆刷插值上限 | 48 步 / 帧 | `wash.js:1283` |
| `vx/vy` 来源 | `p.px/p.py → p.x/p.y` 除以 `dt` | `wash.js:1270-1274` |
| 逻辑画布 | 390 × 844 CSS px | `main.js:40-41` |
| `dt` 上限 | 0.05 s（× `game.speed`） | `main.js:784` |

### 3.2 v5 专属参数（🔬 全部待校准）

| 参数 | 初值 | 说明 |
|---|---|---|
| 每笔回放时长 | 0.6–1.2 s（按折线长度缩放） | 太短看不清，太长变「看动画」 |
| 每笔最大折线长度 | 车宽 × 1.6 | 防止一笔绕全场 |
| 折线采样间隔 | 8 CSS px | 保证 `applyTool` 的 `steps` 不撞 48 上限 |
| 笔数预算 | `par + 4`，前 6 关 `par + 5` | 触顶自动收净记 1 星 |
| 自动扫尾阈值 | `car.progress() >= 0.9` → `car.sweepUp()` | 替代 v1 的「按住 3.5 秒」 |
| 星级阈值 | `≤par` / `par+1` / `par+2` | 见 2.4 |
| 每关 `seed` | 固定整数（第 4 章表内给） | 保证重洗/撤销可复现 |
| `V5_STATS` | 固定清洁力，不随 `store.s.upgrades` 变 | **必须**：否则 `toolStats()` 会让每笔效率变化，`par` 失效 |
| 独立存档 key | `bubblebay.v5.progress` | 进度：`{[id]:{stars,bestStrokes,plays}}` |
| 每关金币 | 按 `CARS[type].price` + 星级系数，重玩只给差额 | 防刷钱，保留重玩动机 |

### 3.3 数值依据与局限

可引用 `v0.6:267-315` 的模拟器数据作为**相对关系**的锚，不作绝对标定：

- 普通泥车洗到 80%：会规划 **8.4 笔**、随手画 **29.6 笔**、哪脏搓哪 **40 笔做不到**（`:283-289`）。
- 有干泥块和油污的车洗到 80%：会用泡沫 **17.0 笔** vs 不用泡沫 **28.6 笔**（`:293-298`）。
- 同一笔沿车顶中线扇喷洗掉 15.6%，横过车门只有 2.2%——画对地方差 6–7 倍（`:271-277`）。
- 顺序影响默认很小，主要策略是「画在哪、朝哪、用什么喷头、什么时候上泡沫」（`:307-310`）。

⚠️ `v0.6:312-315` 明确三条局限：**只有一种车形、参数人为设定、洗法是机器人不是真人**；`:315`「模拟能说明有没有策略深度，说明不了好不好玩」。因此本文所有 `par`、预算、时长都标 🔬，实现后用真人数据回填。

### 3.4 工具与动词映射

现有四工具（`config.js:100-105`）：`water` / `scraper` / `foam` / `polisher`，对应污渍见 `DIRT_INFO`（`config.js:199-208`）。v5 的「动词」是在这四工具上叠加**一笔能做什么**：

| 动词 | 效果（改规则，非 +X%） | 解锁方式 |
|---|---|---|
| 直喷 | 基础水枪一笔 | 默认 |
| 折线笔 | 一笔可画折线（默认只允许近似直线） | 累计星数 |
| 刮刀笔 | 一笔可处理小广告 / 干泥块 | B 区首关自动 |
| 泡沫笔 | 一笔铺泡沫，下一笔冲掉鸟屎 / 油污 | C 区首关自动 |
| 扇喷 / 宽笔 | 笔宽 ×1.3、路径 ×1.25，适合长平顶 | D 区首关自动 |
| 抛光笔 | 一笔处理氧化车漆 | E 区首关自动 |
| 预洗 | 出手前自动标出最脏格 | 商店 `nozzle` Lv.2 |
| 缓干泡沫 | 泡沫笔铺得更宽（×1.35），一次盖住更多污渍 | 商店 `foamer` Lv.1 |
| 温水 | 干泥块一笔即软化 | 商店 `pump` Lv.3 |
| 吹风机 | 洗到 88% 就自动收尾（默认 94%） | 累计星数 |

✅ 检验标准：**若解锁前后玩家的最优洗法完全一样，这个动词就是失败设计。** 纯 `+X%` 半径/力度不进这张表（沿用商店的 12 项升级在 v5 只作动词门槛，数值效果被 `V5_STATS` 冻结）。

---

## 4. 30 关手工节奏表

### 4.1 表结构（每关 9 字段）

`关卡号 | 车型（CARS id） | 污渍组合（plan 字段） | 明示规则文本 | par | 三星阈值 | 教学意图 | 本关引入的动词/喷头 | 难度区`

字段说明：
- **车型**取自 `config.js:37-52` 的 14 个 id；长车（`bus` / `firetruck` / `limo`）会触发 `wash.js:472 layout` 的分段 `segs`。
- **污渍组合**用 `wash.js:389-399` 的真实 `plan` 字段：`mud`（0.45–1.7 浮点）、`leaves` / `stickers` / `caked` / `poop` / `oil` / `ladybugs`（整数）、`dull`（bool）、`treasures`（数组）。
- **明示规则**固定、无随机，文案进 `c.request = { label }`（**不带 `id`**，避开 `wash.js:711` 的 `rush` 与 `computePay:1770` 特判）。
- **par** 笔数标准杆，同一存档版本内永久固定。首版为手工假设 🔬；2026-11-07 已按 30 关真实浏览器试玩的机器人最优笔数 +1 笔人工余量逐关回填（见 `docs/playtest-v5-2026-11-07.md` 与本轮审核报告），真人手感仍待校准。
- **seed** 由关卡号派生（`1000 + id`），保证重洗车况一致。
- **三星阈值**统一为 `≤par / par+1 / par+2`，表中简写为 `3:≤N / 2:N+1 / 1:N+2`。

### 4.2 编排原则

1. 每关只教 1 件事；前 6 关预算 `par+5`、其余 `par+4`（`v0.6:326`「一开始太难」）。
2. 规则固定、不加随机（`v0.6:324`）；车型本身就是题目（皮卡货箱、校车长平顶、消防车梯子、礼宾车长水路）。
3. 每区「教 1 / 练 2 / 变 2 / 考 1」（借 `v0.6:196` 任天堂式排法），区末「考」叠加本区全部规则；L30 为终考。
4. `par` 首版以 3.3 的模拟器相对关系为锚；实现后已用逐关真实试玩回填，**不再用模拟器推算**。
5. 主线动词按区首关自动解锁，保证「需要刮刀的关」一定能用刮刀；辅助动词靠星数/商店，提供回溯优势。

### 4.3 完整 30 行节奏表

| 关 | 车型 | 污渍组合 | 明示规则 | par（实测回填） | 三星阈值 | 教学 | 引入动词/喷头 | 区 |
|---|---|---|---|---|---|---|---|---|
| L1 | mini | mud .50 | 从车顶往下画一笔，看水自己走完；没洗净就再补一笔 | 5 | 3:≤5 / 2:6 / 1:7 | 教 | 直喷（默认） | A 小区 |
| L2 | sedan | mud .58 | 两片泥，试着一笔连起来 | 4 | 3:≤4 / 2:5 / 1:6 | 练 | — | A |
| L3 | taxi | mud .62, leaves 3 | 落叶顺路带走，别单独为它多画一笔 | 5 | 3:≤5 / 2:6 / 1:7 | 练 | — | A |
| L4 | mini | mud .70 ×2 片 | 先上后下，同一笔别来回折 | 5 | 3:≤5 / 2:6 / 1:7 | 变 | 折线笔（星数） | A |
| L5 | sedan | mud .75, leaves 4 | 车顶和车侧分两笔，别横着切 | 5 | 3:≤5 / 2:6 / 1:7 | 变 | — | A |
| L6 | taxi | mud .85, leaves 5 | 按标准杆收工（本区小考） | 4 | 3:≤4 / 2:5 / 1:6 | 考 | — | A |
| L7 | pickup | mud .9, stickers 3 | 小广告要用刮刀笔，水冲不掉 | 7 | 3:≤7 / 2:8 / 1:9 | 教 | 刮刀笔（自动） | B 工地 |
| L8 | suv | mud 1.0, caked 2 | 干泥块先刮碎，再一笔冲掉 | 5 | 3:≤5 / 2:6 / 1:7 | 练 | — | B |
| L9 | pickup | mud 1.0, stickers 4, caked 2 | 刮刀笔只能走直线，先想好起笔 | 7 | 3:≤7 / 2:8 / 1:9 | 练 | — | B |
| L10 | suv | mud 1.1, caked 4, leaves 3 | 干泥块挡路：绕开它，还是先刮？ | 7 | 3:≤7 / 2:8 / 1:9 | 变 | 温水（商店） | B |
| L11 | pickup | mud 1.2, stickers 5, caked 3 | 货箱那块泥最厚，留到最后一笔 | 9 | 3:≤9 / 2:10 / 1:11 | 变 | — | B |
| L12 | tractor | mud 1.4, caked 5, stickers 4 | 按标准杆收工（本区小考） | 7 | 3:≤7 / 2:8 / 1:9 | 考 | — | B |
| L13 | van | mud .9, poop 2 | 鸟屎要先铺泡沫，下一笔才冲得掉 | 6 | 3:≤6 / 2:7 / 1:8 | 教 | 泡沫笔（自动） | C 菜市场 |
| L14 | icecream | mud 1.0, oil 1 | 油污没泡沫几乎冲不动：先铺泡沫，下一笔冲 | 4 | 3:≤4 / 2:5 / 1:6 | 练 | — | C |
| L15 | scooter | mud .8, poop 3, leaves 4 | 两笔一组：泡沫笔 + 冲水笔 | 6 | 3:≤6 / 2:7 / 1:8 | 练 | — | C |
| L16 | van | mud 1.1, oil 2, poop 2 | 顺序错了要多两笔，先想再画 | 6 | 3:≤6 / 2:7 / 1:8 | 变 | 缓干泡沫（商店） | C |
| L17 | icecream | mud 1.1, oil 2, stickers 3 | 泡沫、刮刀、冲水，三笔别乱序 | 8 | 3:≤8 / 2:9 / 1:10 | 变 | — | C |
| L18 | van | mud 1.2, poop 3, oil 2, caked 2 | 按标准杆收工（本区小考） | 9 | 3:≤9 / 2:10 / 1:11 | 考 | — | C |
| L19 | bus | mud 1.2, leaves 6 | 长车分两段：前半段洗完会往前挪 | 6 | 3:≤6 / 2:7 / 1:8 | 教 | 扇喷／宽笔（自动） | D 公园 |
| L20 | vintage | mud 1.1, dull true | 先把泥冲净，再用抛光笔提亮氧化车漆 | 4 | 3:≤4 / 2:5 / 1:6 | 练 | — | D |
| L21 | firetruck | mud 1.3, caked 3, leaves 5 | 梯子那一段单独留一笔 | 9 | 3:≤9 / 2:10 / 1:11 | 练 | — | D |
| L22 | bus | mud 1.25, ladybugs 3 | 小瓢虫会自己飞走，别为它多画一笔 | 6 | 3:≤6 / 2:7 / 1:8 | 变 | 预洗（商店） | D |
| L23 | vintage | mud 1.2, dull true, oil 1 | 抛光前先把泥和泡沫都冲干净 | 5 | 3:≤5 / 2:6 / 1:7 | 变 | — | D |
| L24 | firetruck | mud 1.35, caked 4, dull true, leaves 6 | 按标准杆收工（本区小考） | 10 | 3:≤10 / 2:11 / 1:12 | 考 | — | D |
| L25 | limo | mud 1.2, dull true, oil 1 | 先冲净泥和泡沫，最后一笔抛光 | 6 | 3:≤6 / 2:7 / 1:8 | 教 | 抛光笔（自动） | E 车展 |
| L26 | convertible | mud 1.0, stickers 4, poop 2 | 敞篷车顶窄，竖着一笔更划算 | 9 | 3:≤9 / 2:10 / 1:11 | 练 | — | E |
| L27 | tractor | mud 1.5, caked 6, oil 2 | 最脏的车：先规划，别急着画 | 11 | 3:≤11 / 2:12 / 1:13 | 练 | — | E |
| L28 | limo | mud 1.3, dull true, poop 3, stickers 4 | 泡沫 → 刮 → 冲，三笔链别断 | 11 | 3:≤11 / 2:12 / 1:13 | 变 | 吹风机（星数） | E |
| L29 | firetruck | mud 1.4, caked 5, oil 2, ladybugs 3 | 规则叠加：顺序 + 绕开车窗 | 11 | 3:≤11 / 2:12 / 1:13 | 变 | — | E |
| L30 | limo | mud 1.5, caked 5, stickers 5, oil 2, poop 3, dull true, leaves 6 | 终考：按标准杆收工，全部规则都算 | 17 | 3:≤17 / 2:18 / 1:19 | 考 | — | E |

⚠️ 上表 `par` 已于 2026-11-07 回填为 `机器人最优笔数 + 1`，与 `claude-demo/src/v5-levels.js` 一致。**回填只改实现参数表，不改存档语义**（`par` 对同一存档版本固定）。机器人有完美信息且能沿精确中心线出手，是可达笔数的上界；真人通常多 1–2 笔，故留 1 笔余量。⚠️ 回填后 `par` 曲线不再严格递增（如 L1=5、L20=4），原因是**内容表里纯泥小车与贴纸+干泥长车的实测难度差异大**，这是内容配平问题，应在策划确认后按区重排 `plan/type`，不要靠调 `par` 掩盖。

### 4.4 累计星数门槛表（已按死锁实测修订）

每区满星 18，累计满星 90。**原门槛 8/18/30/44 假设玩家平均 1.4–1.8 星，实测造成永久死锁**：全 1 星玩家通关 A 区只有 6 星，进不了 B 区（需 8 星），而补星只能靠重玩旧关——于是后 24 关永远看不到。现门槛等于「前面所有关各拿 1 星」的累计值，保证任何能持续通关的玩家都能继续：

| 解锁 | 原门槛 🔬 | 现门槛 | 前置关数 × 1 星 | 说明 |
|---|---|---|---|---|
| B 工地 | 8 | **6** | 6 | 通关 A 区即可进入 |
| C 菜市场 | 18 | **12** | 12 | 通关 A+B 即可进入 |
| D 公园 | 30 | **18** | 18 | 通关 A+B+C 即可进入 |
| E 车展 | 44 | **24** | 24 | 通关 A+B+C+D 即可进入 |

补星的回报改由 `V5_VERBS` 的星数门槛（折线笔 12 ★、吹风机 60 ★）与旧关三星记录承担；区内逐关解锁 `L_n` 通关（≥1 星）才开 `L_{n+1}`，跨区后所有已解锁关卡仍可重玩补星。数据见审核报告第 3 章。

---

## 5. 工程落点

> 体例参考 `docs/mini-game-port.md:5-62`（目录结构 → 代码去向表 → 具体步骤）。
> 「冻结」= 被 parity 测试逐值比对，函数本体不得改；「可改」= 不在 import 图内；「钩子」= 只允许前置 `if` / 三元默认值不变。

| # | 文件:行号 | 改动 | parity | 隔离策略 |
|---|---|---|---|---|
| 1 | `claude-demo/src/save.js:10` | `['1','2','3','4']` → 加 `'5'` | 冻结文件但 IIFE 有 try/catch，Node 下 `location` 未定义静默返回 null | 只改数组字面量 |
| 2 | `save.js:15` | **不改**；`?v=5` 自动派生 KEY `bubblebay.claude.v1.play5` | — | 文档记录派生规则 |
| 3 | `save.js:35` | **不改** `settings.version:'v4'` 默认值 | 冻结结构 | 由 `main.js:95` 覆盖 |
| 4 | `save.js:112-118` | `PLAY_VERSIONS` **追加** `{id:'v5',name:'一笔洗净',short:'v5 一笔'}` | 低（数组不被断言） | `playVersion()` fallback `'v4'` 不变；`ui.js:767 versionButtons()` 自动多一个按钮 |
| 5 | `save.js:122 bayCount()` | **不改** | 冻结函数 | 由 `startLevel()` 强制 `bays=[bays[0]]` |
| 6 | `claude-demo/src/main.js:95` | 第二处白名单加 `'5'` | 可改 | 与 #1、#4 **三处必须同时改** |
| 7 | `main.js:306-333 beginDay()` | 首行 `if (playVersion()==='v5') { openLevelSelect(); return; }` | 可改 | 其余 v1–v4 分支一字不动 |
| 8 | `main.js:501-502` | 注册 `level / levelPlay / levelReplay / levelNext / levelUndo / levelWash / levelClose` | 可改 | 统一走 `ui.js:112-120` 的 `data-act` 委托 |
| 9 | `main.js:163-186 / 229-242 / 695-699` | home 按钮文案「选关」、`goHome`、`quitDay` 回关卡页 | 可改 | v5 前置分支 |
| 10 | `main.js:846 / 886 / 758 / 713-716` | 阶段 0 四项止损（第 10.4 节） | 可改 | `import.meta.env.DEV` 保护，生产产物不含 |
| 11 | `main.js:729-750` | **不改** pointer 事件绑定 | 可改 | v5 接管点在 `wash.js` 的 pointer hook 内 |
| 12 | `claude-demo/src/wash.js:12` | 新增 `import { startLevel, LevelRun, ... } from './v5.js'` | ⚠️ **最高风险** | `v5.js` 顶层零 DOM；纯数据拆到 `v5-levels.js` |
| 13 | `wash.js:84` 后 | `get levelMode() { return playVersion() === 'v5'; }` | 钩子 | 与 `:71-84` 三个 getter 同构 |
| 14 | `wash.js:165-167` | `this.level = this.levelMode ? new LevelRun(this) : null;` | 钩子 | 与 `this.run` 并列；`setRogueMode(false)` 对 v5 成立 |
| 15 | `wash.js:907-921` | `if (!this.levelMode) { updateClock / updateArrivals / updateQueue }`；`:921` 后加 `if (this.level) this.level.update(dt)` | 钩子 | `updateClock:1006` 本就 `if(!timed) return`，外层再隔离 |
| 16 | `wash.js:932` | `endDay(true)` 守卫加 `!this.levelMode` | 钩子 | **关键**：否则关卡结束误走营业日结算 |
| 17 | `wash.js:706` | `c.par = this.levelMode ? this.level.par : this.estimatePar(...)` | 钩子 | `estimatePar` 本体零改动，保 `day-parity.test.ts:122-143` |
| 18 | `wash.js:1083 onCarReady()` | 顶部 `if (this.level) { this.level.onCarReady(); return; }` | 钩子 | 否则 `:1088-1092` 对 v5 新存档弹 v1「按住拖动」教练 |
| 19 | `wash.js:1149 / 1151` | 星级与 `setMood` 走 v5 分支 | 钩子 | v5 不用时间星级 |
| 20 | `wash.js:1164` | `if (car.isComplete() && (!this.levelMode || this.level.canFinish())) this.finishCar();` | 钩子 | 保证最后一笔播完再结算 |
| 21 | `wash.js:1821/1822/1838` | 星级用 `level.stars()`；`computePay(..., !this.levelMode)`；`level.onFinish(stars)` | 钩子 | 复用 `:1810-1865` 全部收车高潮 |
| 22 | `wash.js:2036/2052/2066` | 顶部 `if (this.levelMode) return this.level.pointerDown/Move/Up(...)` | 钩子 | v1 拖动 / v2 nozzle 默认分支一字不动 |
| 23 | `wash.js:1178/1366/1394/addRush` | 顶部 `if (this.levelMode) return;` | 钩子 | 扫尾 / 连洗 / 超压由 v5 自管 |
| 24 | `wash.js:2139/2134` | `if (!this.levelMode) drawFlow(ctx)`；`if (this.level) this.level.draw(ctx)` | 钩子 | 预览线与笔数 HUD 由 `LevelRun.draw` 画 |
| 25 | `wash.js` 其余 v4 钩子 | **不改**（`if (this.run)` 对 v5 恒 false） | — | 文档写明 v5 不复用 run 钩子 |
| 26 | `claude-demo/src/v5-levels.js`（新增） | 30 行关卡表 + `V5_STATS` + `V5_VERBS` + 星数门槛 | 传递 import | **零 import、零 DOM** |
| 27 | `claude-demo/src/v5.js`（新增） | `StrokeController` / `LevelRun` / `startLevel` / `progress` / `starsForStrokes` | 传递 import | 顶层只放类与常量；浏览器 API 在函数内 + try/catch |
| 28 | `claude-demo/src/ui.js` | `levelSelectHTML` / `levelResultHTML` / `setV5Mode` / `setStrokeHUD` | 可改 | `upgradesHTML:577` **不改**（沿用商店） |
| 29 | `claude-demo/src/style.css` | 追加 `.v5` HUD / 预览线 / 关卡页样式 | 可改 | 纯追加 |
| 30 | `claude-demo/pages/index.html:136-174` | 「四种玩法」→五种，加 `play.html?v=5` 卡片 | 可改 | `pages.mjs` 只 copy，不改逻辑 |
| 31 | `claude-demo/README.md:26-37` | 版本表加 v5 行 | 可改 | — |
| 32 | 构建配置 | `vite.config.js`、`package.json`、`scripts/{inline,pages,artifact}.mjs` **功能零改动** | — | 三脚本不扫描 src，Vite 依赖图自动收集；仅 `pages.mjs` 顶部注释同步 |

✅ **构建红利**：新增 `v5.js` 被 `wash.js` import 后自动进 bundle，产物仍是 1 个 JS + 1 个 CSS，单文件内联与 Pages 链路无需改代码。

---

## 6. 关卡制新路径

### 6.1 `startLevel(levelId)` 的最小改法

先例：v4 的 `rogue.js:104-120 Run.setup()` 在 `wash.js:167` 被 `startDay()` 调用后「劫持」`sc.timed/pending/plan/mods`。v5 沿用同一手法，方向相反（关掉计时）：

```
main.js:
  openLevelSelect()  → ui.modal(levelSelectHTML(progress()), { dismiss:false })
  startLevel(id):
    game.screen='wash'; ui.show('wash'); sound.startMusic('shift'); resize();
    wash.startDay();              // 复用 wash.js:88-173 的状态初始化
    v5StartLevel(wash, id);       // v5.js：覆盖为单关状态 + 固定车
    ui.setLevel(); syncCoins();
  beginDay():306 首行分流到 openLevelSelect()
```

`v5StartLevel(scene, id)` 在 `v5.js` 内完成（**复用既有方法，不改其本体**）：
- `timed=false`、`tutorial=false`、`pending=[]`、`queue=[]`、`total=1`、`challenge=null`、`mods={}`；`plan` 置零值对象（`{timed:false,time:0,goal:0,stars:[0,0,0],challenge:null}`），**不调用 `dayPlan()`**。
- `ui.setTimer(false,0,1)` / `setGoal(null,0)` 隐藏计时与目标条；`setDay(id,0,0,0,'关')`。
- `bays=[bays[0]]; bi=0;` 强制单工位（见 8.3）。
- `stats=V5_STATS`；`sprayMul=sprayRMul=1`；`rushT=0`；`flow` 清零。
- 按 `LEVELS[id]` 造固定顾客 `c`（固定 `type/plan/seed/paint/species`，`request={label}` 不带 `id`，`par=LEVELS[id].par`），调 `prepareCar(c)`（`wash.js:701`）→ 写入 `bays[0]` → `loadBay(0):622` → `showBay():665` → `onCarReady():1083`（由 #18 钩子接管，播报规则与标准杆）。
- `scene.level = new LevelRun(scene,id)`；`ui.setV5Mode(true)`。

### 6.2 结算、写入与重玩

- **判定**：`wash.js:1164` 加 `canFinish()` 闸门 → `finishCar():1810` → `LevelRun.onFinish(stars)` 用 `starsForStrokes(used,par)`，与 `computePay()` 的 `washT` 解耦（`rushOk` 因 `request` 无 `id` 恒 false）。
- **写入**：`progress()` 读 `bubblebay.v5.progress`，结构 `{[levelId]:{stars,bestStrokes,plays}}`；仅当 `stars > prev.stars` 或 `used < prev.bestStrokes` 才覆盖。**不写 `store.s.dayStars`、不递增 `s.day`**（`endDay:2007-2010` 在 v5 永不触发）。
- **重玩**：关卡页任意已解锁关再次 `startLevel(id)`；「重洗本车」= 同 seed 重新 `prepareCar`；「撤销一笔」= 快照回填。
- **经济**：首通给全额，重玩只给差额（🔬），防无限刷钱。

### 6.3 「无倒计时」下旧机制的处置

| 机制 | 处置 | 理由 |
|---|---|---|
| `updateClock():1005` | 本体不动，`timed=false` 时 `:1006` 直接 return，外层再加隔离 | 保持默认分支 |
| `timeUp():1918` | 不删不改，v5 下不可达 | 删了反而动到冻结区 |
| `estimatePar():843` | 本体不动；v5 不读其秒数，`c.par` 被 #17 覆盖 | `day-parity.test.ts:122-143` 直接断言 |
| `starsFor():863` | 本体不动；v5 用 `starsForStrokes()` | 同上 |
| `GOAL / dayPlan()`（`config.js:150,158`） | **完全不动**；`sc.plan` 换成零值对象 | `parity.test.ts:14-20` 比对前 40 天 |
| `dayStars():1945 / endDay():1950` | v5 永不调用（#16 守卫） | 营业日结算不适用 |
| `refreshHome():167 dayPlan(s.day)` | v5 分支跳过「第 N 天」文案 | 仅显示层 |

⚠️ **不做 v3 `GOAL` 校准**：v5 完全绕开 `dayPlan/GOAL`，星级来自笔数；且 `GOAL` 是 parity 冻结区，改它必红且零收益。`docs/game-design-v0.4-shop-boss.md:167` 的「目标表没为 v3 调过」在 v5 不再是问题。

---

## 7. 输入模型改造

### 7.1 与 `pointer.down` 解耦

`wash.js:1134` 的 `if (p.down && slideT<=0) applyTool(dt)` 是唯一喷洒开关。v5 由 `StrokeController` 写 `p.down`：`IDLE/DRAWING` 恒 `false`，`PLAYING` 恒 `true`。松手后水流照常走完，`sound.stopLoops()` 由 `:1135` 在 `SETTLE` 自动触发。

**逐帧喂点**：`PLAYING` 每帧把折线的上一采样点写 `p.px/p.py`、当前采样点写 `p.x/p.y`，`applyTool():1270-1274` 就能算出正确的 `vx/vy/speed`，`:1283` 的 ≤48 步插值与 `car.water/foamSpray/polish/scrape`（`dirt.js:1071/1121/1133/1153`）全部零改动复用。**四层清洁、部位判定、遮罩重绘、事件反馈，一行都不用重写。**

### 7.2 不引入水流物理

「水流沿路径走」= 折线回放 + 现有圆刷插值，视觉用 `sprayFx:1406` + `drawTool`。`docs/research/flow-sim.mjs` 的高度图 / `ORDER` 邻居表 / `stroke()` 不移植；v0.6 的规则表只作明示规则文案，不作模拟。

### 7.3 可复用的现成能力

| 能力 | 位置 | 用法 |
|---|---|---|
| 最脏点 | `dirt.js:1533 dirtiestSpot` / `:1552 remainingSpots` / `nozzle.js:288 pickSpot` | `TAP` 模式生成目标路径、预览高亮 |
| 点击涟漪 | `nozzle.js:108 taps` + `wash.js:2156-2163` | 出手确认视觉 |
| 自动换工具 | `nozzle.js:349 toolHere` / `rogue.js:362 autoTool` | 按笔起点污物选动词 |
| 快照/收尾 | `dirt.js:1501 sweepUp` / `:1517 finishAll` / `:1671 addWholeSweep` | 撤销、保底、收尾扫光 |
| 部位几何 | `carArt.js:1021 glassPart` / `:1102 m.parts` / `dirt.js:931 partName` | 「别流过车窗」类规则判定 |

⚠️ **不实例化 `Nozzle.update()`**：`nozzle.js:275` 每帧无条件写 `p.down=true` 并永久循环，与本状态机冲突。只借用其静态概念与 `pickSpot`。

### 7.4 16 条离散出手风险逐条处置

| # | 风险（行号） | 处置 | 做法 |
|---|---|---|---|
| 1 | `pointer.down` 是喷洒总开关 `wash.js:1134`；`pointerUp:2066-2075` 同时被 `finishCar:1815`、`timeUp:1930`、`rogue.js:725` 当「收手」 | **保留** | 控制器写 `p.down`；不复用 `pointerUp()` 的语义，新增 `commitStroke()` |
| 2 | 3.5s 扫尾要求 `pointer.down`（`:1181`） | **改写** | `updateTail` 顶部 `if (levelMode) return`；改由 `SETTLE` 在 `prog>=0.9` 主动 `sweepUp()` |
| 3 | 连洗 `flow` 0.55s 衰减（`:1371/:1397-1402`）+ `drawFlow:2495` 要求 `p.down` | **禁用** | `addFlow/updateFlow` 顶部 return；`drawFlow` 加 `!levelMode`；改用「第 n 笔 / 标准杆 m」HUD |
| 4 | auto 模式已有「不给连洗」先例（`:1369`） | **禁用** | v5 不进 nozzle 分支，该早退不可达；每笔反馈由 `LevelRun` 自管 |
| 5 | 超压充能靠每帧 `work`（`:1360/:1457-1465/:1532/1548/1562/1581`） | **禁用** | `addRush` 顶部 return；`V5_STATS` 冻结清洁力，保证 `par` 可复现 |
| 6 | 工具循环音假设持续按住（`:1301/1317/1340`；`stopLoops:1135/1353/2075`） | **保留＋补强** | PLAYING 期间 `loopLevel` 正常，SETTLE 自动停；另加 one-shot `pop/splat/coin` |
| 7 | `applyTool` 的 `vx/vy` 依赖 `px/py`（`:1270-1274`），长路径 >48 步会漏刷（`:1283`），帧末提交 `p.px=p.x`（`:1361-1362`） | **保留** | 采样间隔 8px；每帧写 `px/py`；回放中途禁止 `setTool` |
| 8 | `washT`（`:1128`）/ `estimatePar`（`:843-861`）/ `starsFor`（`:863`）/ `rush.limit`（`:711`）/ `rushOk`（`:1770`）按持续水枪标定 | **禁用（本体不动）** | `c.par` 由关卡表覆盖；星级由 `starsForStrokes`；`washT` 只作埋点 |
| 9 | 收尾状态机 `stateT`（`:922/:1813-1814/:1867/:1891/:1896`）会在 `isComplete()` 为真时立刻切 `finishing`，吞掉未播完的笔画 | **改写** | `:1164` 加 `canFinish()` 闸门（状态为 `IDLE` 且 sweep 已做） |
| 10 | `handleEvents()` 只在 `updateWash:1137` 调用；后台 `updateBackgroundBay:790-794` 吞掉除 coin/part 外全部事件 | **关卡制下不存在** | 强制单工位，`:996` 循环空转；所有事件经 `handleEvents:1504` 完整播放 |
| 11 | `car.update(dt,time)`（`:1136/:967/:957`）必须每帧调，否则软化/宝物/部位检查/遮罩停滞（`dirt.js:1386-1394`） | **保留** | 回放期间照常走 `updateWash`，不另起定时器 |
| 12 | v4 强化挂钩主喷洒（`:1297/:1277`、`rogue.js:619/336`）；BOSS 的 `sc.pointerUp()`（`rogue.js:522`）会中断笔画 | **禁用** | v5 的 `this.run === null`，全部钩子不可达 |
| 13 | 闲置提示依赖 `!pointer.down`（`:2121/:1679/:1142`） | **改写** | v5 分支隐藏 v1 红圈提示，改由笔数 HUD 承担引导 |
| 14 | 金币起点取 `p.down ? p.x : carPos`（`:1198`）；收尾 `pointerUp()`（`:1815/:1930`）、`finishAll()`（`dirt.js:1517`）会清空正在播的笔画 | **改写** | 金币起点在 PLAYING 正常；`finishAll()` 延后到笔画播完 |
| 15 | `slideT` / 切工位 `pointerUp()`（`:1131/1134/:648/:242/:1252`）会截断一笔；长车分段也强制收手 | **改写** | 单工位 + `canFinish()` 保证分段切换只在 `IDLE` 发生 |
| 16 | 多指只认第一根（`:2059/:2073`、`nozzle.js:62/68/87`） | **保留** | v5 明确单指一笔，第二根丢弃；文档写明「多指不叠加」 |

**实现前另需核对的 5 处（探查新发现）**：`wash.js:1088-1092` 新存档误弹 v1 拖动教练（#18 已覆盖）、`main.js:831-832` boot 路径必须走 v5 分支、`save.js:122 bayCount()` 多工位泄漏（#5 覆盖）、`toolStats()` 随升级改变每笔清洁力（3.2 的 `V5_STATS` 覆盖）、`v5.js` 被 `wash.js` import 的 Node 加载期安全（0.3 红线）。

### 7.5 v1–v4 行为不变性论证

1. `wash.js` 所有改动都是「前置 `if (this.levelMode) {…; return;}`」或「三元默认值 = 原表达式」，v1–v4 走原分支。
2. `nozzle.js`、`rogue.js`、`dirt.js`、`config.js`、`util.js`、`save.js:freshSave` 零改动。
3. `PLAY_VERSIONS` 只**追加**一行；`playVersion()` fallback 仍 `'v4'`；`?v=1..4` 的 KEY 由 `save.js:15` 派生不变。
4. `ui.js` 只新增函数与 `.v5` class，不改 `upgradesHTML / resultsHTML / pauseHTML / dayIntroHTML` 的既有输出。
5. 回归证据：`npm run check` 151/151 + 人工 `?v=1..4` 对照清单（10.3）。

---

## 8. 表现层与反馈规格

复用现成资产：`wash.js:19 FLOW_MILESTONES`（v5 不用）、`:1514-1535 case 'part'`、`:1190-1203 payCleanCoins`、`:1406 sprayFx`、`:1810-1865 finishCar`、`:1867-1898 updateFinale`；`particles.js`（900 槽对象池 + `Floaters` / `CoinFlyers` / `CoinBurst`，`CoinBurst.add` 支持 `delay/rest/onArrive`）；`audio.js`（45+ one-shot + `loopLevel/stopLoops`）。

| 段 | 触发点 | 验收项（每段 ≥1 视觉 + 1 音频，100ms 内出现） |
|---|---|---|
| **出手前** | `onCarReady:1083`（v5 hook） | 规则文本上 `[data-req]`（`ui.js:220-222`）；标准杆 / 剩余笔数 HUD；预览线与覆盖高亮；最脏点提示（`dirt.js:1533`）；`ui.coach` 一句话教学；`sound.pop()` |
| **出手** | `commitStroke()` | 「第 n 笔 / 标准杆 m」飘字；`sound.click/splash` one-shot；`p.down=true` 起喷；`sprayFx:1406` 水花；`loopLevel('water',0.42)`；`game.shake(2,0.08)` + `vibrate` |
| **水流走** | `applyTool:1283-1295` 逐圆刷 | `car.water/foamSpray/polish/scrape` → `checkParts:1426` / `completePart:1439` → `emit({type:'part'})` → `handleEvents:1514` 全套：`ding+glint`、`✓ 部位` 飘字、10 shine + ring、`burstCoins`、`shake(2.5,0.1)`、`vibrate(8)`；sticker/caked/poop/oil 专属音效粒子（`:1537-1560+`）；`payCleanCoins:1190` 的 CoinBurst；每笔一个「笔数里程碑」飘字替代被禁用的连洗里程碑 |
| **收尾** | `finishCar:1810` + `updateFinale:1867` | 全量复用 `boom/cash/happy`、`flash(0.5)`、`shake(7,0.32)`、40 confetti + 18 shine + 2 ring + 6 heart、`vibrate([20,40,30])`、banner、逐星 `★` + jackpot + `+¥` 飘字；**v5 追加**：「用了 n 笔 / 标准杆 m」结算、星级、最佳笔数刷新提示、按钮「再试一次 / 下一关 / 选关」 |

### 8.3 后台 / 员工侧事件被吞的处理

`wash.js:790-794` 的后台路径会吞掉除 `coin/part` 外的全部事件，是 v3 反馈稀疏的根因之一。**v5 关卡制没有后台工位、没有员工自动洗车**（`bays` 强制 1、`shopMode=false`、`helperRate` 不参与），`wash.js:996` 的 `updateBackgroundBay` 循环不执行 → 吞事件路径不存在，`handleEvents()`（`:1137`）完整消费全部事件。

✅ 因此 v5 无需修补后台反馈；⚠️ 但要把「若误引入第 2 工位则事件被吞」列为回归检查项。

---

## 9. 真人试玩方案

> 这是全项目至今唯一没做、却决定成败的一环。机器人只能验数值（`npm run balance`），不能验好玩。

- **样本**：10–15 人，**必须含年龄偏大、平时不玩小游戏的人**；2–3 天。
- **设备**：**手机浏览器真机**（现成 GitHub Pages 链接或 `npm run dev -- --host 0.0.0.0`），不是桌面 F12 模拟器。鼠标 + 大屏的疲劳感与手机手指 + 小屏 + 手指遮挡完全不同。
- **对照**：`?v=5` 与 `?v=4` 顺序打乱，消除顺序效应（`v0.6:340` 自己要求「和 v4 一起发给朋友」）。
- **主判据**：**第 3 天还有没有人主动打开**。v1–v3「玩到第 3、4 天就没兴趣」（`v0.5:9`）、v4「玩 3 局就升满」（`v0.6:3`），两版失败点都在第 3 天，用同一把尺子最公平。
- **辅判据**：① 有没有人主动问「还能更少笔吗」或画错后主动重洗（`v0.6:336`）；② 「手累」评分过线；③ `v0.6:337-339` 另三问：不看说明能否看懂路径、一辆车要多久、有没有「原来可以这样」的时刻。
- **埋点字段**（写独立 key，不碰 `store.s`）：每关 `used / par / 撤销次数 / 重洗次数 / 每笔覆盖率 / 耗时 / 退出时点 / 已解锁动词`。
- **试玩前必须完成**第 10.4 节四项止损，否则刷钱与未校验的广告会污染全部数据。
- **判据不过关**：回第 2 章重做动作层，**不要回去调数值**。若两版第 3 天都没人回来，说明问题不在版本选择，而在「洗车这个动作没有决定可做」。

---

## 10. 验收标准与测试

### 10.1 可量化验收项

| 项 | 阈值 |
|---|---|
| 30 关 | 均可在 `≤par+2` 笔洗净且记 ≥1 星；`≤par` 记 3 星；无倒计时 |
| 标准杆精度 | 手工 `par` 与实测最优笔数偏差 ≤1 笔（🔬 试玩后回填） |
| 零成本重试 | 同 `seed` 重洗后车况、污渍分布与首次完全一致；撤销后笔数与车况回到上一笔起点 |
| 反馈密度 | 四段每段在出手/命中后 100ms 内 ≥1 视觉 + 1 音频；单笔内 `case 'part'` 事件不被吞 |
| 关卡页 | 显示每关历史星数 + 最佳笔数 + `par` + 累计星数与下一区门槛；已解锁关可重玩 |
| 回溯性成就 | 解锁 1 个新动词后，≥3 个旧关实测最优笔数下降 ≥1 笔，且 `par` 未变 |
| 隔离 | `store.s` 无 v5 关卡字段；冻结区函数体无 diff 影响 |
| 工程 | `npm run check` 151/151；`build` / `build:single` / `build:pages` 成功；`?v=1..4` 回归 100% |

### 10.2 构建命令

```bash
# 根仓库（parity 门禁）
npm run check          # typecheck + vitest run，13 文件 / 151 用例

# claude-demo
npm run build          # dist/
npm run build:single   # dist/bubble-bay.html 单文件
npm run build:pages    # dist-pages/index.html + play.html（五张卡片）
```

重点验证 `day-parity.test.ts:9-14` 在 DOM stand-in 下 `import wash.js → v5.js → v5-levels.js` 不抛错（顶层零 DOM）。

### 10.3 `?v=1..4` 人工回归清单

- v1：按住拖动、连洗、超压、3.5s 扫尾；v2：点按/转向喷头（`nozzle.js:275` 自动 `p.down`）；v3：员工/老板出手与全店视图；v4：4:30 肉鸽 + 三选一 + BOSS（`rogue.js`）。
- 四版存档互不污染；`PLAY_VERSIONS` 追加 v5 后，设置/暂停的版本按钮不影响四版 KEY；四版画面与文案零变化。

### 10.4 阶段 0 止损（实现第一批，数据可信度前提）

| 项 | 位置 | 修复 |
|---|---|---|
| 调试后门 | `main.js:846`（`/debug/` 无 DEV 保护）、`:886 window.__bb` | 用 `import.meta.env.DEV` 包裹，生产 `build:pages` 不含；本机 `npm run dev` 仍可调试 |
| NaN 守卫 | `save.js:252-260 offlineEarnings` | 补 `Number.isFinite` + clamp，防止 `addCoins(NaN):163` 污染钱包 |
| 广告次数 | `main.js:713-716 offline2` | 补 `adsLeft()/noteAd()`（对齐 `:401-407 tuAd`） |
| Esc 发奖励 | `main.js:758` Escape 关弹窗 | 审计 `ui.js` 各奖励型 modal 的 `onClose`，避免关弹窗仍发/漏发 |

### 10.5 手机浏览器真机检查项

参考 `mini-game-port.md:174-197` 的真机表结构，但对象换成 v5 网页版：

- 单车进场耗时（Node 16–43ms，手机可能 2–4 倍 → **32–170ms**，`mini-game-port.md:100`）不得吃掉即时反馈；
- 首笔按下到首帧水花延迟、回放帧率、笔数 HUD 竖屏单手可读、无长按疲劳；
- 静音/振动开关、`prefers-reduced-motion`（`main.js:54`）、弱网单文件加载；
- `?v=5` 与 `?v=4` 可切换对照。

---

## 11. 风险、待答问题与下一步

### 11.1 工程返工风险（高 → 低）

1. ⚠️ **`v5.js` 顶层触碰 DOM** → `day-parity.test.ts` 的 Node import 直接崩，151 用例全红。缓解：纯数据拆 `v5-levels.js`，浏览器 API 全放函数内 + try/catch；实现第一天就跑 `npm run check`。
2. ⚠️ **30 关手工 `par` 一次定不准**。离散出手无 `estimatePar` 可用，模拟器又只有一种车形。缓解：全标 🔬、集中参数表、每笔覆盖率埋点、试玩后批量回填；`par` 对同一存档版本永不改。
3. ⚠️ **「画一笔松手看水流」手感未验**。这是 `v0.6:323` 明列的头号风险「看水流不如亲手搓爽」。缓解：`TAP` 点按模式是现成退路，状态机不写死为唯一解；真人试玩主判据不过就回动作层。
4. 误改 parity 冻结区（`config.js`/`util.js`/`save.js:freshSave`/`wash.js` 被测函数）。缓解：第 5 章落点表逐条标注。
5. `toolStats()`（`save.js:95-109`）随升级改变每笔清洁力 → 污染标准杆、回溯成就不可验证。缓解：`V5_STATS` 覆盖。
6. 未特判导致显示错乱：v1 拖动教练、boot 路径、多工位、「第 N 天」文案。缓解：第 5 章 #9/#16/#18。
7. 经济后门污染试玩数据。缓解：10.4 四项纳入实现第一批。
8. 累计星数门槛过高卡住休闲用户。缓解：4.4 门槛按满星 50–60% 设，区内可回刷补星，🔬 试玩后调。
9. 单文件体积与手机性能（现约 294 KB，新增两模块）。缓解：真机量测列为验收项。

### 11.2 必须留给团队 / 真人回答的问题（不由 AI 代答）

- 笔数预算取 `par+4` 还是 `par+5`？触顶「自动兜底洗净记 1 星」是否被接受？
- 「撤销一笔」是否必要，还是「重洗本车」已够？（决定要不要做逐笔快照）
- 辅助动词解锁用商店购买、累计星数、还是两者？（本规格建议两者）
- 4.4 各区星数门槛的具体值；`par` 是否允许试玩后整体放宽、放宽后回溯成就如何解释？
- `> par+2` 是否仍算过关且记 1 星？「洗净即过关」与「有限笔数」的边界在哪？
- 年长 / 非玩家用户是否默认给「点按模式」而非「画一笔」？
- 明示规则复用 `[data-req]` 是否够醒目，还是要新 HUD 条？
- 试玩样本招募、埋点隐私口径（`v0.6:109` 微信分享合规虽本轮不涉及，但公开链接仍需注意）。

### 11.3 下一步

1. 实现阶段 B：按第 5 章落点改代码，先做 10.4 四项止损 → 三处白名单 → `v5-levels.js` / `v5.js` → `wash.js` 钩子 → UI → Pages/README。
2. 跑 10.2 三条构建 + `npm run check` 151/151；人工过 10.3 四版回归。
3. 手机浏览器真机自测 10.5，再按第 9 章招募 10–15 人试玩。
4. 用试玩数据回填 🔬 参数；主判据不过则回第 2 章，不调数值。
5. 设计过关后再谈 Cocos 移植 / 微信版（那时是照规格移植，不是边做边改）。

---

## 附录 A：引用索引

| 来源 | 位置 | 用于本文章节 |
|---|---|---|
| `docs/game-design-v0.6-mechanics-research.md` | `:11-16` 病根与模拟器结论、`:130-180` 玩法骨架、`:182-203` 难度递进、`:204-217` 成就感与爽感、`:230-243` 复用清单、`:267-315` 模拟器数据、`:319-329` 风险表、`:332-341` 下一步与四问、`:334` v5 范围 | 1 / 2 / 3.3 / 9 / 11 |
| `docs/research/flow-sim.mjs`、`experiments.mjs` | 玩具模型与跑数脚本（`node docs/research/experiments.mjs`） | 3.3（仅引用，不移植） |
| `docs/game-design-v0.5-wash-roguelite.md` | `:9` 试玩反馈、`:28-34` 节奏、`:104-109` 范围与验证标准、`:111-124` 四档机器人、`:126-130` 风险 | 0 / 9 |
| `docs/game-design-v0.4-shop-boss.md` | `:167/192/194` 目标表未校准、`:198-204` 五问 | 6.3 |
| `docs/mini-game-port.md` | `:5-62` 结构模板、`:82` M2 待做、`:100` 造车耗时、`:174-197` 真机表 | 5 / 8 / 10.5 |
| `docs/tech-architecture-v1.md` | `:247-254` M0–M5 路线（阶段编号与 mini-game-port 不同，勿混用） | 11.3 |
| `claude-demo/src/config.js` | `:37-52 CARS`、`:100-105 TOOLS`、`:107-120 UPGRADES`、`:150 GOAL`、`:158 dayPlan`、`:187-197 LEVEL_UNLOCKS`、`:199-208 DIRT_INFO`、`:254-272 TUNING` | 3 / 4 / 6.3 |
| `claude-demo/src/wash.js` | `:88-173 startDay`、`:356-467 makeCustomer`、`:701-715 prepareCar`、`:888-1003 update`、`:1134/1264 applyTool`、`:1504 handleEvents`、`:1810-1898 结算`、`:2036-2076 pointer` | 5 / 6 / 7 / 8 |
| `claude-demo/src/dirt.js` | `:1071/1121/1133/1153` 笔刷、`:1426/1439` 部位、`:1494/1501/1517` 完成与收尾、`:1533/1552` 最脏点 | 3 / 7 / 8 |
| `claude-demo/src/nozzle.js` | `:13-22` 常量、`:108 taps`、`:288 pickSpot`、`:275` auto 写 `p.down` | 3.1 / 7.3 |
| `claude-demo/src/ui.js` | `:112-127` act 委托、`:145 setRogueMode`、`:201-224 setCustomer`、`:577 upgradesHTML`、`:767 versionButtons` | 5 / 8 |
| `claude-demo/src/save.js` | `:7-17` 版本 KEY、`:112-122 PLAY_VERSIONS/bayCount`、`:140-152` 广告、`:252-262` 离线收益 | 5 / 6 / 10.4 |
| `packages/core/test/parity.test.ts`、`day-parity.test.ts` | import 图与断言 | 0.3 / 5 / 10.2 |
| `.workbuddy/memory/2026-11-06.md` | 前几轮策略结论（会话记忆，非项目规格） | 0 / 9 |

## 附录 B：术语表

| 词 | 含义 |
|---|---|
| 一笔 / 出手 | 玩家画一条折线并松手，等于一次有分量的操作；水流随后自动沿路径走完 |
| 标准杆 `par` | 手工设定的目标笔数；`≤par` 给 3 星，永久固定 |
| 明示规则 | 每关一条会改变洗法的文字，如「先泡沫再冲水」；只作提示与判定，不引入物理模拟 |
| 动词 | 一笔「能做的事」（折线、扇喷、泡沫炮…）；与 `+X%` 数值升级相对 |
| 回溯性成就 | 后续解锁的动词降低旧关可达笔数、`par` 不变，使过去没三星的关更容易补星 |
| 冻结区 | 被 parity 测试逐值比对的原型函数与数据表，v5 不得改其本体 |
| 钩子 | `wash.js` 中「前置 `if (levelMode) return`」或「三元默认值不变」的最小改动 |
| 🔬 | 设计假设，待真人试玩校准 |
| ✅ / ⚠️ / ❌ | 已核实可用 / 需注意 / 本轮不做（沿用 `tech-architecture-v1.md:7` 的标记约定） |

---

## 附录 C：实现收尾记录（2026-11-07）

本附录记录规格落盘后的实际实现状态，供后续会话区分「已验证」与「仍待真人验证」。

### C.1 已落地

| 文件 | 内容 |
|---|---|
| `claude-demo/src/v5-levels.js` | 30 关手工表、5 区星数门槛、10 个动词、固定 `V5_STATS`、集中调参 `V5_TUNING`；零 import / 零 DOM |
| `claude-demo/src/v5.js` | `StrokeController`（`IDLE/DRAWING/PLAYING/SETTLE`）、逐笔快照撤销、同 seed 重洗、`LevelRun` 单关装配、独立进度 key `bubblebay.v5.progress`、出手前覆盖范围预览 |
| `claude-demo/src/wash.js` / `main.js` | 最小钩子、关卡页 / 结果页流程、`beginDay()` 分流、`quitDay()` 回关卡页、阶段 0 四项止损 |
| `claude-demo/src/ui.js` / `style.css` | `levelSelectHTML` / `levelResultHTML` / `setV5Mode` / `setStrokeHUD` / `setTools(…, allowedTools)`、笔数 HUD 与关卡页样式 |
| `claude-demo/pages/index.html` / `README.md` / `scripts/pages.mjs` | 五种玩法入口、v5 卡片、版本表与代码结构同步 |

### C.2 已验证（本轮）

- `npm run check`：**13 个测试文件 / 151 用例全绿**，含 `day-parity.test.ts` 在 Node + DOM stand-in 下 `import wash.js → v5.js → v5-levels.js`（顶层零 DOM 红线通过）。
- `npm run build` / `build:single` / `build:pages`：全部成功；单文件 313 KB，Pages 产物 `index.html` + `play.html`。
- 无头浏览器 `?v=1..5` 冒烟：五版均无 `pageerror` / console error；生产构建 `window.__bb === undefined`，`?debug` 不再出调试栏。
- `?v=5` 端到端：关卡页 30 张卡、初始仅第 1 关可进 → 画 1 笔计 1 → 撤销回到 0 → 用满 7 笔自动兜底洗净 → 结算弹窗 → 进度写 `{"1":{"stars":1,"bestStrokes":7,"plays":1}}` → 回关卡页后第 2 关解锁。
- 覆盖范围预览：拖动时显示与实际播放路径一致的直线 + 工具半径半透明带 + 起止点，未解锁「折线笔」时自由曲线不会被误当成折线。

### C.3 与第 5 章落点表的差异（均已复核，不影响 v1–v4）

1. `pauseHTML()` 增加 v5 分支文案（「回到关卡页 / 本关不算」）；v1–v4 输出字符串与实现前完全一致。
2. `main.js` 的 `pointercancel` 改为 `wash.pointerUp()`（不传 id），避免后台切换误记一笔；`pointerup` 不变。
3. handler 命名为 `level` / `levelSelect`（落点表写的 `levelPlay` / `level`），功能一致。
4. `case 'leaving'` 对 v5 直接弹结算，不做车开走动画；收尾反馈仍走完整 `finishCar` + `updateFinale`。
5. 关卡进度用独立 key `bubblebay.v5.progress`，与 `bubblebay.claude.v1.play5`（金币 / 等级 / 商店）分开，满足 10.1「`store.s` 无 v5 关卡字段」。

### C.4 仍未验证 / 明确未达标（实现收尾时的状态，保留作历史记录）

| 验收项 | 状态 |
|---|---|
| 10.1「30 关均可在 `≤par+2` 笔洗净」 | ❌ 未做逐关求解；`par` 全是 🔬 手工假设，需真人 + 逐关实测回填 |
| 10.1「标准杆与实测最优笔数偏差 ≤1」 | ❌ 未验证 |
| 10.1「反馈四段 100ms 内 ≥1 视觉 + 1 音频」 | ⚠️ 复用既有反馈链路，未逐段打点计时 |
| 10.1「解锁 1 个新动词后 ≥3 个旧关最优笔数下降」 | ❌ 未验证；动词目前只影响笔宽 / 折线 / 工具可用集，尚未逐关打通「旧关变容易」的实测闭环 |
| 9 章真人试玩（10–15 人、第 3 天回访） | ❌ 未开始，AI 不能代做 |
| 9 章埋点字段（撤销 / 重洗 / 覆盖率 / 退出时点） | ❌ 未写埋点，仅 HUD 显示笔数 |
| 明示规则 | ⚠️ 目前是**文字提示**，不是物理判定：油污 / 干泥块 / 抛光仍按 `dirt.js` 既有规则处理，与第 3 章「规则表只作判定条件，不作物理模拟」一致，但「顺序错了要多两笔」等文案属设计意图，尚未被强制实现 |

### C.5 下一步（按 11.3 继续）

1. 手机浏览器**真机**自测（本轮只做了桌面无头浏览器，手指遮挡与触感不可代验）。
2. 逐关跑一遍「最少几笔能洗净」，回填 `v5-levels.js` 的 `par` 与 `V5_TUNING`。
3. 补独立埋点 key，再按第 9 章招募真人；主判据是第 3 天主动回访，不过关就回第 2 章重做动作层，**不要调数值**。

---

## 附录 D：自动化真实试玩后的状态更新（2026-11-07）

完整报告与原始数据：[`playtest-v5-2026-11-07.md`](playtest-v5-2026-11-07.md)、[`playtest-v5/`](playtest-v5/)。可复现脚本：`claude-demo/scripts/playtest-v5.cjs`、`playtest-experience.cjs`。**机器人试玩 ≠ 真人试玩**，本附录不替代第 9 章主判据。

| C.4 验收项 | 试玩后状态 |
|---|---|
| 30 关 `≤par+2` 洗净 | ❌ 仍不达标：修复前 8/30、参数校准后 **17/30**；`par` 全部未回填（设计决策，见报告 8.3） |
| 标准杆精度 | ❌ 仍不达标：修复前平均超杆 **3.17 笔**；校准后逐关实测笔数已产出，可直接用于回填 |
| 反馈四段 100ms | ⚠️ 部分打点：出手飘字 0.3 ms、首粒子 8.8 ms、首个清洁变化 10.5 ms、60 fps；**收尾段与音频未测** |
| 解锁动词让旧关变容易 | ❌ 仍未逐关验证 |
| 真人试玩 / 埋点 | ❌ 仍未开始 / 仍未写埋点（报告 8.1 附记录表模板） |
| 明示规则 | ⚠️ 仍是文字提示；另发现「抛光笔」规则与 `dirt.js` 的 blocked 条件冲突 |

**试玩发现并已修的 P0**：① 原 `V5_STATS` 沿用 v1 基线（半径 28 / 功率 7.5），每笔只覆盖窄带，导致 **15/30 关靠 `finishAll()` 兜底、23/30 关恒定 1 星**；校准为半径 70 / 功率 30 / 刮刀 2.5 后，兜底降到 4 关、3 星升到 13 关。② 全 1 星玩家在 B 区星数门槛（8★）**永久卡死**，校准后机器人成绩可开五区（B 9/8、C 18/18），但容错仍≈0。③ `.cust` 顾客卡 `pointer-events:auto` 吞掉起笔且零反馈，已在 `.wash-ui.v5` 下改为 `none`。

**C.5 进度更新**：第 2 条的「逐关跑最少笔数」已完成（30 关 × 3 轮），但**回填 `par` 未执行**，需先按车型缩放笔宽再回填；第 1、3 条仍待真人。

> ⚠️ C.4 与附录 D 均为**历史快照**，其「未回填 / 未达标」结论已被附录 E 取代。

---

## 附录 E：反复审核与优化后的最终状态（2026-11-07）

完整报告：[`audit-v5-2026-11-07.md`](audit-v5-2026-11-07.md)；交付数据：[`playtest-v5/data-shipped.json`](playtest-v5/data-shipped.json)。本附录为**当前有效状态**，C.4 / 附录 D 保留作历史记录。

两轮独立审核（静态通读 + 真实浏览器动态交叉验证）+ 6 轮 30 关全量试玩 + 1 次主动失败试验，最重要的结论是**上一轮的校准过度修正**：归一化把平均笔数压到 3.87、29/30 关三星、L19/L22 一笔洗净，标准杆失效。本轮重新校准并按逐关实测回填了全部 30 个 `par`。

| C.4 / D 验收项 | 当前状态 |
|---|---|
| 30 关均可在 `≤par+2` 笔洗净 | ✅ **30/30**，`prog=1`，**0 关兜底** |
| 标准杆与实测最优笔数偏差 ≤1 | ⚠️ **29/30** 偏差 ≤1（`par = 实测最优 + 1` 笔真人余量）；L7 因两次试玩 6→5 笔的噪声出现偏差 2，未再为单次测量微调 |
| 累计星数解锁新区 | ✅ 门槛改 **6/12/18/24**，全 1 星玩家 30 关全通、零死锁（原 8/18/30/44 会永久卡死） |
| 反馈四段 100 ms 内 ≥1 视觉 | ✅ 飘字 0.6 ms / 首粒子 2.3 ms / 清洁变化 5.1 ms；**音频与收尾段仍未单独打点** |
| 解锁新动词让旧关变容易 | ⚠️ 4 个商店动词均已实现，但旧关补星只验证 1 关（3 笔 → 2 笔） |
| 9 章真人试玩 / 埋点 / 真机 | ❌ 仍未开始；AI 不能代做 |
| 明示规则 | ⚠️ 仍是文字提示 + `dirt.js` 既有判定，未做物理判定化 |

**本轮同步修订**：第 4.1「par」字段说明、第 4.2 编排原则第 1/4 条、第 4.3 完整 30 行表（规则 / par / 三星阈值）、第 4.4 累计星数门槛表。

**仍未达标、不要用本附录代替**：① `par` 曲线不再严格递增（内容表 `plan/type` 的难度差异所致，需策划确认后按区重排，不要靠调 par 掩盖）；② 泡沫笔让 `progress()` 倒退 19 笔；③ 机器人 30/30 三星是可达上界，真人星级分布未知；④ 真人第 3 天回访（主判据）、真机、埋点。

**C.5 进度更新**：第 2 条「逐关跑最少笔数并回填 par」**已完成**；第 1、3 条（真机 / 埋点 / 真人）仍待办。设计定稿前不碰 Cocos / 微信移植。
