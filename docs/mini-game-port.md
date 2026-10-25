# 小游戏移植：目录结构与进度

日期：2026-10-25。总体架构见 [技术架构与路线 v1](tech-architecture-v1.md)。本文是 M1（技术验证）阶段的具体落地：目录怎么分、网页原型的代码搬到哪里、现在做到哪一步。

## 目录结构

```
crazy-car-wash/
├── package.json            npm workspaces 根：统一跑类型检查、单测、构建
├── tsconfig.base.json      所有包共用的 TypeScript 设置（strict）
├── vitest.config.ts        单测入口
├── claude-demo/            网页原型（继续作为玩法参考，不再加新功能）
├── docs/  publishing/
└── packages/
    ├── core/               @ccw/core：玩法核心，纯 TypeScript，不依赖引擎和平台
    │   └── src/
    │       ├── util/       数学、带种子的随机数、噪声、日期
    │       ├── content/    内容表：车型、顾客、台词、工具、升级、道具、营业日与挑战日、宝物、每日任务、调参
    │       ├── economy/    解锁、工具强度、车费与小费、星级、经验等级、升级购买
    │       ├── save/       存档结构、版本迁移、读写（存储由外部注入）、钱包与道具、广告次数、每日任务、离线收益
    │       ├── sim/        （下一步）清洗模拟：格子、四层污渍、笔刷、部位判定、污渍物体
    │       ├── day/        （下一步）营业日状态机、顾客与排队、多工位
    │       └── events.ts   领域事件
    ├── platform/           @ccw/platform：平台服务层
    │   └── src/
    │       ├── types.ts        统一接口：屏幕与安全区、存储、前后台、震动、登录、激励视频、分享、录屏、侧边栏、网络
    │       ├── minigame-api.ts 用到的那部分 wx / tt 接口的类型
    │       ├── minigame.ts     微信和抖音共用的实现（两端 API 大多同名，差异按平台分支）
    │       ├── rewarded.ts     激励视频服务：按广告位管理，只在看完时发奖
    │       ├── web.ts          浏览器实现（广告是模拟的）
    │       └── index.ts        运行环境检测，createPlatform()
    ├── minigame-probe/     平台层探针：一个很小的小游戏，在微信 / 抖音开发者工具里逐项测试平台层
    ├── game/               （待建）Cocos Creator 3.8.8 工程，表现层
    ├── tools/              （待建）资源烘焙（从原型导出车型贴图和格子数据）、Node 版数值模拟
    └── server/             （M3）云函数：登录、存档、远程配置、埋点
```

依赖方向：`game` → `core`、`platform`；`core` 和 `platform` 互不依赖；`minigame-probe` 只用 `platform`。

`game`（Cocos 工程）怎么用 `core` 和 `platform`：先用同步脚本把两个包的源码复制到 `game/assets/scripts/lib/`（只读、由脚本生成），由 Cocos 自己编译；如果验证下来 Cocos 能直接用 npm workspaces 的软链接包，再改成依赖引用。

## 网页原型的代码搬到哪里

| 原型文件 | 去处 | 状态 |
|---|---|---|
| `config.js` | `core/content/` | ✅ 已移植 |
| `save.js` | `core/save/`、`core/economy/` | ✅ 已移植（函数改成显式传入存档、日期和时间，便于测试） |
| `util.js` 的数学、随机数、噪声 | `core/util/` | ✅ 已移植 |
| `util.js` 的颜色、路径 | `tools/`（烘焙用）或 `game/` | 待定 |
| `wash.js` 的车费、小费、连击、星级、经验 | `core/economy/` | ✅ 已移植 |
| `wash.js` 的营业日、顾客、排队、多工位 | `core/day/` | 下一步 |
| `dirt.js` 的格子、图层、笔刷、部位判定、物体 | `core/sim/` | 下一步 |
| `dirt.js` 的遮罩生成和绘制 | `game/` 的污渍视图 + 着色器 | M1 技术验证 |
| `carArt.js`、`avatar.js`、`home.js` | `tools/` 烘焙成贴图和格子数据 | 下一步 |
| `ui.js`、`style.css` | `game/` 的 Cocos UI | M2 |
| `audio.js` | `game/` 的音频（换成录制的音效） | M2 |
| `particles.js` | `game/` 的特效 | M2 |
| `main.js` | `game/` 的启动和主循环；平台调用改走 `platform` | M1–M2 |

## M1 的具体步骤

1. ✅ monorepo 骨架；`core` 的内容表、经济、存档；`platform` 的微信 / 抖音 / 网页实现和激励视频服务；平台层探针。
2. `tools/bake`：在无头浏览器里运行原型的车型绘制代码，导出每种车的格子数据（哪些格子在车上、属于哪个部位）和初始污渍量。
3. `core/sim`：移植清洗模拟，读取烘焙数据；单测覆盖笔刷、部位完成、自动扫尾、长车分段。
4. `core/day` + Node 版机器人：移植营业日；用和原型相同的机器人策略重跑 v0.3 的校准，对照数字。
5. 安装 Cocos Creator 3.8.8，在 `packages/game` 新建 2D 空工程（需要你操作，见下）。
6. `game`：代码搭建场景；污渍视图先做“数据纹理”方案；一辆车从开进来到洗完；在微信和抖音开发者工具、真机上看帧率和手感。
7. 量出两端的包体基线。

## 测试现状

- `@ccw/core`：53 个单测，其中“和原型对照”的测试直接加载原型的 `config.js` 和 `util.js` 比较，确认前 40 天的目标表、到店间隔、经验曲线、升级价格和描述、全部内容表、随机数序列和噪声都和原型一致。
- `@ccw/platform`：25 个单测，用模拟的微信 / 抖音宿主覆盖存储、安全区、侧边栏入口判断、登录、分享、录屏、网络，以及激励视频的各种结果（看完、中途关闭、旧版基础库、抖音 `count`、无广告 1004、并发、监听只挂一次、微信兜底分享页）。
- 平台层探针：3 个单测，其中一个把打包好的 `game.js` 放进隔离环境、用模拟的 `wx` 全局对象启动并点击按钮。

以上都是模拟宿主下的结果。下面这张表要在开发者工具和真机上填。

## 真机验证记录

用平台层探针测，结果填在这里。

| 项目 | 微信开发者工具 | 微信真机 | 抖音开发者工具 | 抖音真机 | 备注 |
|---|---|---|---|---|---|
| 屏幕、安全区 | 待测 | 待测 | 待测 | 待测 | |
| 胶囊按钮位置 | 待测 | 待测 | 待测 | 待测 | 抖音的接口是否存在要确认 |
| 存储读写 | 待测 | 待测 | 待测 | 待测 | |
| 前后台切换 | 待测 | 待测 | 待测 | 待测 | |
| 震动 | — | 待测 | — | 待测 | |
| 登录 | 待测 | 待测 | 待测 | 待测 | 需要正式 AppID |
| 激励视频 | 待测 | 待测 | 待测 | 待测 | 需要广告位 id |
| 分享 | 待测 | 待测 | 待测 | 待测 | |
| 侧边栏入口 | — | — | 待测 | 待测 | |
| 录屏与分享录屏 | — | — | 待测 | 待测 | |

## 需要你做的

- **安装 Cocos Creator**：从 <https://www.cocos.com/creator-download> 装 Cocos Dashboard，登录 Cocos 账号，在 Dashboard 里安装 Creator 3.8.8。然后在 Dashboard 里用“Empty (2D)”模板，把工程建在 `packages/game`。
- **试一下平台层探针**（可选）：按 [`packages/minigame-probe/README.md`](../packages/minigame-probe/README.md) 构建，然后在微信开发者工具和抖音开发者工具里导入。
- **小游戏 AppID**：登录、激励视频要用正式 AppID 才能测，按 `publishing/` 的清单注册两端账号后告诉我。
