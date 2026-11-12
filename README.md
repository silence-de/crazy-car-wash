# 泡泡车行

当前网页版开发主线、游戏规则、内容与试玩记录见 [设计索引](docs/design/README.md)。

竖屏、单手的休闲洗车经营小游戏，计划同时发行微信小游戏和抖音小游戏。游戏名 2026-10-26 定名（微信平台注册名通过；曾用名：泡泡湾洗车铺、疯狂洗车行）。

## 仓库内容

| 目录 | 内容 |
|---|---|
| [`claude-demo/`](claude-demo/) | 可玩的网页原型（Vite + Canvas 2D，不依赖任何图片和音频文件）。玩法、数值和爽感都先在这里验证 |
| [`packages/`](packages/) | 小游戏正式版的代码（移植中）：玩法核心 `core`、平台层 `platform`（微信 / 抖音 / 网页）、平台层探针 `minigame-probe` |
| [`docs/`](docs/) | 设计和技术文档 |
| [`publishing/`](publishing/) | 上线手续：微信和抖音的上线清单、软著申请材料、隐私政策和自审自查报告模板、合伙协议模板 |

## 在自己电脑上运行原型

不想装环境的话，也可以等仓库主人在 claude.ai 分享页的分享菜单里开放访问，然后直接用手机打开在线试玩版（链接在 [`claude-demo/README.md`](claude-demo/README.md)）。

### 1. 准备

- **Node.js 22.12 或更高版本**：到 <https://nodejs.org/> 下载 LTS 版安装即可（20.x 的话要 20.19 以上，这是 Vite 7 的要求）。装好后在终端里运行 `node -v`，能看到版本号就行。npm 会随 Node.js 一起装好。
- **仓库访问权限**：这是私有仓库，需要仓库主人在 Settings → Collaborators 邀请你，你在邮件或 GitHub 通知里接受邀请。
- **Git**，或者图形界面的 GitHub Desktop。

### 2. 下载代码

```bash
git clone https://github.com/silence-de/crazy-car-wash.git
```

第一次用 git 访问私有仓库时会要求登录 GitHub。不想用命令行的话，可以用 GitHub Desktop 克隆同一个地址。

### 3. 安装并启动

```bash
cd crazy-car-wash/claude-demo
npm install
npm run dev
```

终端里出现 `Local: http://127.0.0.1:5175/` 以后，用浏览器打开这个地址。要停止，在终端按 Ctrl+C。

### 4. 怎么看效果最好

- 电脑上会显示一个手机外框。按 F12 打开开发者工具，切到手机尺寸，更接近真实效果。
- **用手机玩**：把启动命令换成 `npm run dev -- --host 0.0.0.0`，终端会多出一行 `Network: http://192.168.x.x:5175/`。手机连同一个 Wi‑Fi，打开这个地址。电脑防火墙弹出提示时选“允许”。
- 第一次打开会直接进入第 1 天的教学。
- **想快速看后面的内容**：在地址后面加 `?debug&speed=3`，例如 <http://127.0.0.1:5175/?debug&speed=3>。游戏以 3 倍速运行，左下角会出现加钱、加经验、直接洗完、结束当天等调试按钮。
- 进度存在浏览器里。想从头玩，点调试按钮里的“重置”。
- 美术图鉴：<http://127.0.0.1:5175/gallery.html>，能看到全部车型干净和脏的样子，以及动物顾客的表情。

### 5. 常见问题

| 现象 | 解决办法 |
|---|---|
| `npm install` 很慢或失败（国内网络） | 先运行 `npm config set registry https://registry.npmmirror.com`，再重新 `npm install` |
| 提示 Node.js 版本太低 | 按第 1 步装新版 Node.js |
| 提示端口 5175 被占用 | 关掉占用它的程序，或者换个端口：`npm run dev -- --port 5180` |
| 手机打不开局域网地址 | 确认手机和电脑连的是同一个 Wi‑Fi，并允许了防火墙提示；公司或公共 Wi‑Fi 可能禁止设备之间互访 |

Windows 上命令完全一样，在 PowerShell 或命令提示符里运行。

更多玩法说明、调试参数和打包方式见 [`claude-demo/README.md`](claude-demo/README.md)。

## 小游戏代码（移植中）

在仓库根目录运行（`npm install` 只需第一次）：

```bash
npm install
npm run check
npm run probe:build
npm run calibrate
```

`npm run check` 跑类型检查和全部单测；`npm run probe:build` 构建平台层探针，可以导入微信 / 抖音开发者工具试用，步骤见 [`packages/minigame-probe/README.md`](packages/minigame-probe/README.md)；`npm run calibrate` 让数值机器人从新存档连续打 10 天，看每天的收入和目标（十几秒），`npm run balance` 检查数值底线。目录规划和移植进度见 [`docs/mini-game-port.md`](docs/mini-game-port.md)。

## 文档

| 文档 | 内容 |
|---|---|
| [`docs/game-design-v0.1.md`](docs/game-design-v0.1.md) | 最初的规划 |
| [`docs/game-design-review-v0.2.md`](docs/game-design-review-v0.2.md) | 规划复核和新的核心设计 |
| [`docs/game-design-v0.3-juice-gates-bays.md`](docs/game-design-v0.3-juice-gates-bays.md) | 爽感、卡点、激励广告、多工位，附机器人校准数据 |
| [`docs/tech-architecture-v1.md`](docs/tech-architecture-v1.md) | 正式版技术架构和分阶段路线（Cocos Creator 3.8 + TypeScript，2D） |
| [`docs/mini-game-port.md`](docs/mini-game-port.md) | 小游戏移植：目录结构、原型代码的去处、M1 步骤和进度 |
| [`publishing/README.md`](publishing/README.md) | 双端上线总览和已定的决策：个人主体、只做广告变现、软著登记方式、游戏名 |
| [`publishing/tech-stack-evaluation.md`](publishing/tech-stack-evaluation.md) | 早先的另一份技术评估，按“3D + 实时联机”的设想写的，目前搁置 |

## 现在在哪一步

- 网页原型 v0.3 已完成，在线试玩链接在 [`claude-demo/README.md`](claude-demo/README.md)。
- 小游戏移植进入 M1（技术验证）：玩法核心（内容表、经济、存档、清洗模拟、营业日）和平台层已完成，并用对照测试确认和原型一致；Node 版数值机器人重跑了 v0.3 的校准。下一步是 Cocos 工程。

## 不在仓库里的

`kimi-demo/` 和 `codex-demo/` 是其他模型做的早期 3D Demo，只在本机保留作参考。
