# 疯狂洗车行

竖屏、单手的休闲洗车经营小游戏，计划同时发行微信小游戏和抖音小游戏。游戏名 2026-10-21 暂定。

## 仓库内容

| 目录 | 内容 |
|---|---|
| [`claude-demo/`](claude-demo/) | 可玩的网页原型（Vite + Canvas 2D，不依赖任何图片和音频文件）。玩法、数值和爽感都先在这里验证。游戏内标题还是工作名“泡泡湾洗车铺” |
| [`docs/`](docs/) | 设计和技术文档 |
| [`publishing/`](publishing/) | 上线手续：微信和抖音的上线清单、软著申请材料、隐私政策和自审自查报告模板、合伙协议模板 |

## 运行原型

```bash
cd claude-demo
npm install
npm run dev
```

然后打开 <http://127.0.0.1:5175/>。玩法说明、调试参数和打包方式见 [`claude-demo/README.md`](claude-demo/README.md)。

## 文档

| 文档 | 内容 |
|---|---|
| [`docs/game-design-v0.1.md`](docs/game-design-v0.1.md) | 最初的规划 |
| [`docs/game-design-review-v0.2.md`](docs/game-design-review-v0.2.md) | 规划复核和新的核心设计 |
| [`docs/game-design-v0.3-juice-gates-bays.md`](docs/game-design-v0.3-juice-gates-bays.md) | 爽感、卡点、激励广告、多工位，附机器人校准数据 |
| [`docs/tech-architecture-v1.md`](docs/tech-architecture-v1.md) | 正式版技术架构和分阶段路线（Cocos Creator 3.8 + TypeScript，2D） |
| [`publishing/README.md`](publishing/README.md) | 双端上线总览和已定的决策：个人主体、只做广告变现、软著登记方式、游戏名 |
| [`publishing/tech-stack-evaluation.md`](publishing/tech-stack-evaluation.md) | 早先的另一份技术评估，按“3D + 实时联机”的设想写的，目前搁置 |

## 现在在哪一步

- 网页原型 v0.3 已完成。在线试玩版是 claude.ai 的私有分享页，链接在 [`claude-demo/README.md`](claude-demo/README.md)。
- 下一步是技术架构里的 M0（软著、开发者账号、域名备案）和 M1（Cocos 技术验证）。

## 不在仓库里的

`kimi-demo/` 和 `codex-demo/` 是其他模型做的早期 3D Demo，只在本机保留作参考。
