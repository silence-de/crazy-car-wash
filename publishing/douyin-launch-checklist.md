# 抖音小游戏上架清单

> 主入口：[抖音开放平台](https://developer.open-douyin.com/) · [注册与入驻（官方）](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/guide/minigame/register)
> ⚠️ 主体认证后**不可变更主体**（统一信用代码不可改），入驻前先确认 `README.md` 决策 1。
> 核实状态：本清单关键结论已于 2026-10-20 对照官方原文核实，详见 `README.md` 核实状态表。

## 阶段 0：决策与启动（第 0 周）

- ✅ 主体类型：**个人主体**（2026-10-21 确定）——官方 FAQ 确认个人身份可创建小游戏（每人上限 50 个）
- ✅ 游戏名：**疯狂洗车行**
- ☐ `【你】` 软著申请（与微信共用同一份，见 `wechat-launch-checklist.md` 阶段 0），软著名称「疯狂洗车行」、著作权人本人
  - 抖音资质规范四性（[GameLook 对官方规范的报道，2023-11-27](http://www.gamelook.com.cn/2023/11/532556/)，官方规范页为动态渲染未能直接抓取）：**真实性**（版权局官方渠道可查）、**唯一性**（同一软著仅可对应一款在线小游戏）、**规范性**（著作权人与入驻主体完全一致，不一致需提交盖鲜章的授权证明）、**一致性**（游戏名与软著登记名称基本一致，仅可加「畅玩版/新春版」类前后缀，不能加数字后缀）
  - 注意：**电子软著可用于资质准入，但不能用于备案**，备案需要国家版权局发放的软著证书（2023-11 官方论坛口径，办理前再核实一次）
- ☐ `【你】` 入驻抖音开放平台：手机号/邮箱/抖音号注册 → 主体认证（**个人主体**：按后台提示完成个人实名/人脸验证；「对公验证」为企业主体要求，个人主体流程以入驻页实际提示为准 ⚠️ 未能官方逐字核实）→ 创建小游戏
- ☐ `【你】` 创建小游戏后记录 AppID：____________

## 阶段 1：开发期（与软著并行）

- ☐ `【我】` 下载[抖音开发者工具（IDE）](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/developer-instrument/developer-instrument-update-and-download)，Cocos 工程接入抖音构建目标
- ☐ `【我】` 平台 API 收敛到抽象层（`tt.*` 与 `wx.*` 封装，见 `tech-stack-evaluation.md`）
- ☐ `【我】` 配置服务器安全域名白名单（必须 https/wss）——未配置是高频驳回原因
- ☐ `【我】` 规避红线：简介与游戏内**不出现「下载」「安装」「App」字样**，不做外链引流（官网/加微信按钮是绝对红线）
- ☐ `【我】` IDE 上传测试版本（最多 25 个测试通道）
- ☐ `【你】` 控制台「开发版本管理」扫码真机测试

## 阶段 2：备案

- ☐ 小游戏备案：基础信息 + 版本审核通过后**由平台自动申报**，无需手动提交；需确保主体信息、软著已补齐
  - 参考：[小游戏备案申报（官方）](https://partner.open-douyin.com/docs/resource/zh-CN/mini-game/guide/minigame/game-filing-application-works)
- ☐ `【你】` ICP 备案：开发者后台「设置 → 基础设置 → 资质信息 → ICP 备案」提交
  - 参考：[ICP 备案指引（官方）](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/guide/minigame/icp-filings)
  - ⚠️ 修改软著/版号导致名称变动时需**重新备案**——所以游戏名定稿后再走这步
- ☐ 备案号：____________

## 阶段 3：提审与发布

参考：[版本提审指引（官方）](https://partner.open-douyin.com/docs/resource/zh-CN/mini-game/guide/minigame/examineguide)

- ☐ `【我】` 准备提审材料：**3 张游戏内截图**（官方[版本提审指引](https://partner.open-douyin.com/docs/resource/zh-CN/mini-game/guide/minigame/examineguide)明确要求）、简介（`【我】可代写草稿`）、软著证书 `【你】提供`、《游戏自审自查报告》（`templates/self-review-report.md` `【我】已备好`，抖音同样要求）
- ☐ `【你】` 提交审核 → QA 回归（官方口径 1–3 个工作日）
  - ⚠️ 2026-04-20 起：一次提审自动上线所有合作 App（多端 QA 回归），**任一宿主端不过则需修改重提**
- ☐ 审核通过后：选择全量发布或灰度发布（灰度满 15 天自动全量）
- ☐ `【你】` 按官方「自审自查指引」过一遍自查（提审指引内链）

## 阶段 4：变现与运营（发布后）

- ☐ `【你】` 流量主开通：开发者后台「商业化 → 流量主」申请——官方[发布小游戏](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/guide/minigame/release)原文为「完成相关主体资质认证和对公验证后」即可申请，**无 UV 门槛**
- ☐ `【我】` 接入广告组件：`tt.createRewardedVideoAd`（激励视频）、插屏等，在「流量主 → 广告管理」创建广告位
- 分成（官方[小游戏结算政策导览](https://partner.open-douyin.com/docs/resource/zh-CN/mini-game/guide/business-guide/revenue/sharingclause/game-settlement-guide)原文）：广告收入非投广场景开发者得 **60%**、投广场景得 **90%**，另有相当于广告收入 5% 的投放金激励（限时活动，注意活动期限）
- ☐（后续内购）后台「功能管理 → 支付」申请：**版号必须**，企业还需接入中宣部实名认证系统（企业注册 → 添加游戏 → 渠道绑定）

## 高频驳回原因自查表（提审前逐项过一遍）

- ☐ 软著主体、名称与游戏一致，且未用于其他游戏；《游戏自审自查报告》已签署
- ☐ 简介与游戏内无「下载/安装/App」字样、无外链引流
- ☐ 服务器域名已配白名单且全部 https/wss
- ☐ 3 张截图均为真实游戏内画面
- ☐ 未成年人防沉迷平台兜底已生效（未实名用户禁止登录由平台统一执行，无需自测复现）
