<h1 align="center">chat4code-unrestricted</h1>

<p align="center">
  一个静态 DeepSeek 聊天前端<br>
  <a href="https://dawangnailong.github.io/chat4code-unrestricted/">在线版</a> ·
  <a href="https://github.com/dawangnailong/chat4code-unrestricted">仓库</a> ·
  <a href="https://github.com/dawangnailong/opencode-bridge">OpenCode Bridge</a>
</p>


> 这是 `xiaohuangbo/chat-demo-unrestricted` 的 fork。完整功能、设置项、请求体、实现索引与已知限制，见[上游 README](https://github.com/xiaohuangbo/chat-demo-unrestricted/blob/main/README.zh-CN.md)。
>
> 下面一大段主要写三条我们自己的判断作为 fork 的增量。

---

## 1. 低成本聊天服务，应受到支持

### 1.1 免费聊天限额之后

2026 年 11 月 16 日起，多家媒体报道 DeepSeek 免费 App/网页聊天出现限制：超过 7 天不活跃的长对话不能继续、单次输入约 4 万字上限、每日对话额度（用尽时提示“因服务器繁忙，使用额度已达上限”）。截至报道时没有官方统一公告；限制只影响消费端，API 不受影响。据同期报道，消费端没有可升级的付费聊天档位，唯一付费路径是开发者 API。

来源：[光明网](https://m.gmw.cn/2026-11/16/content_1304586782.htm)、[新浪财经](https://finance.sina.com.cn/wm/2026-11-16/doc-iniyxcif2449372.shtml)、[什么值得买的 DeepSeek 计费拆解](https://post.smzdm.com/p/a826qpv6/)（第三方分析，仅供参考）。

### 1.2 “去用 API”并不便宜

官方价格页：[DeepSeek API Pricing](https://api-docs.deepseek.com/quick_start/pricing)。下表为美元/百万 token，谷时 / 峰时；峰时 = 谷时 ×2，峰时为北京时间工作日 09:00–12:00、14:00–18:00。

| 模型 | 缓存命中 | 输入（未命中） | 输出 |
|---|---:|---:|---:|
| `deepseek-flash` | $0.003 / $0.006 | $0.15 / $0.30 | $0.60 / $1.20 |
| `deepseek-v4-pro` | $0.022 / $0.044 | $0.66 / $1.32 | $1.98 / $3.96 |

在聊天中的典型场景是长陪伴聊天：常开好几个对话窗口，每个窗口攒下几万 token 的历史，回答不合预期导致反复重新生成——有用户让模型重复回答了 6000 多遍（[用量分析截图](https://pic2.zhimg.com/v2-3b01540297cb43522435380449b74977_1440w.jpg)）。按真实行为重新估计（人民币按 1 USD ≈ 7.2 CNY，谷时价格，峰时翻倍；实际以账单为准）。关键机制：每次回复都要重读全部历史，所以**每日输入 ≈ 每日生成次数 × 平均上下文**；重新生成按每条消息多生成 1 次计，修改输入只让尾部少量 token 未命中，历史部分仍命中缓存：

| 场景 | 活跃窗口 | 平均上下文 | 每日生成 | 每日输入 | 每日输出 | 缓存命中 | V4 Pro 谷时/天 | Flash 谷时/天 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 轻度问答 | 1 | 8K | 20 | 160K | 10K | 80% | ≈0.32 元 | ≈0.08 元 |
| 标准问答 | 1 | 20K | 50 | 1M | 50K | 80% | ≈1.79 元 | ≈0.45 元 |
| 轻度长陪伴 | 1 | 10K | 30 | 300K | 30K | 80% | ≈0.75 元 | ≈0.20 元 |
| 典型长陪伴 | 5 | 30K | 300 | 9M | 300K | 70% | ≈18 元 | ≈4.3 元 |
| 重度长陪伴 | 20 | 30K | 2000 | 60M | 2M | 70% | ≈121 元 | ≈29 元 |

场景设定：典型长陪伴 = 5 个常开窗口 × 3 万上下文 × 每窗口约 30 轮；重度 = 分析里“数十个窗口”的极端用法（6000 多遍那种属于更高的个例）。缓存命中率是表里最敏感的假设：连续聊天时历史基本命中，隔天回来缓存过期则明显上浮。

**“一天聊出几十块”不是空穴来风**：典型长陪伴 V4 Pro 谷时约 18 元/天、峰时约 36 元；重度长陪伴谷时约 121 元/天、峰时约 240 元。Flash 便宜一个量级，但典型长陪伴也要 4.3 元/天（谷时）/ 8.6 元（峰时），重度 29 / 58 元/天。

实际情况只会更差：我们用 agent harness 跑过一次普通的 README 重写任务，3 元多——这不像是我们做法错了，也不像是这个任务本应这么贵。社区里推荐的 [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)（及 [dsh-go](https://github.com/ccch1mneyyy/dsh-go)）不是为聊天设计的，简单问答几块钱的量级是可能的，日常长对话只会更高。我们希望服务的场景——比如被“算力不足”挡在门外的[许肃们](https://www.sina.cn/news/detail/5366018630227784.html)（[聊天截图](http://wx1.sinaimg.cn/middle/6dd57921ly1ij4fu87rejj20te1ks1bl.jpg)）。走 OpenCode Go 的 API 通道，同样的用量，理论上是 1/10 的成本，考虑到缓存策略差异与 API 兼容差距，我们粗略估计成本可以压一些，比如压到约 1/5 的成本，并且不用过中转站。这就是第 1.4 节路径的意义。

### 1.3 “为什么不在谷时用”不是答案

峰时是工作日 09:00–12:00、14:00–18:00；其余时间才是谷时，包括晚上、周末和节假日。要求聊天用户按 API 折扣时段安排生活，不是产品方案。对用户来说，“为什么不在谷时用”不构成一个可用的方案。

### 1.4 我们在推的路径：OpenCode Go + opencode-bridge + 聊天？

定价：OpenCode Go **$10/月**，Go Plus $40/月，Go Teams $20/人/月（2 人起）；Go 订阅单一模型的月度额度，DeepSeek V4.1 Flash 1017 是 **$100**。同样的用量走 Go 通道，理论上是按量 API 的 **1/10** 成本；考虑缓存策略差异与接口兼容差距，实际估计能压到约 **1/5**。

直观的盈亏线就是订阅价本身：折算成按量，你每月至少要真实用出 **$10**，Go 订阅才开始不亏；长陪伴、重度用户则越用越赚，直到撞上额度天花板。当然账不止一种算法。订阅的正面价值是“放心用”——头顶摆着一个字面意义上很大的最大用量（小心，这并不是烧 token 的许可；另外 OpenCode 的可用性一般，别指望随叫随到），因此哪怕一个月实际只消费了 $3 的人，也可能觉得这 $10 花得值。反过来，订阅制度也有负面价值：一个月用了 $13、超过订阅价格、但离 $100 额度远得很的人，同样有理由觉得不舒服。

官方把 Go 定位为 code agent 订阅，典型流量是 harness 跑代码任务。本项目 chat4code 在诠释上更支持：**漫无目的地和模型聊天，直到灵感被点燃；也许聊着聊着，开工前又给“毙掉”——或者与“毙掉”笔者认为无法区分的——暂时搁置下来，本就是 code 的一部分**。所以本项目支持聊天，而且出于实现难度的考虑，优先做出来的也是聊天通道。

不过非常遗憾，OpenCode 条款上的风险我们无法替用户承担，请自行核对再决定。本项目与 OpenCode 无隶属关系；价格、额度与条款以官方页面为准，可能随时调整。

链接：[OpenCode Go](https://opencode.ai/go)、[Go 文档](https://opencode.ai/docs/console/go)、[额度表](https://opencode.ai/console/go)、[opencode-bridge](https://github.com/dawangnailong/opencode-bridge)。

### 1.5 关于共号

> 本节只是讲一些已知的共号利弊，具体的做法请用户自己衡量。笔者认为这是订阅制度导致的自然想法，提供相关的信息参考，更有助于用户的决策。不提倡，也不因此正面赞成“有头脑”，抑或其他负面的直接评价。

- 一份 $10 Go 由 N 人共用：人均 **72/N 元/月**；3 人 ≈ 24 元/人/月 ≈ 0.8–1.1 元/天。
- 额度是共享池：3 个“标准问答”用户一个月约消耗 $5.6 的 Flash 额度（$1.87/人/月 ×3），$100 池够用；V4 Pro 的 $15 池只够约 2 个标准问答用户（$7.46/人/月 ×2 ≈ $14.9），第 3 个就超了。
- 长陪伴：3 个典型长陪伴用户共用 Flash 池约 $54/月（$18.1/人/月 ×3），$100 勉强够；V4 Pro 一个人就 $75/月，$15 池和 Go Plus 的 $60 都不够。
- 这也是共号最有诱惑力的地方：3 人分摊 24 元/人/月，而单人按量 Flash 长陪伴约 130 元/月。差距足以让人动心，但条款仍然禁止。

把得失放在一起看，帮助你自己判断：共号的收益是把单人约 130 元/月的 Flash 长陪伴用量摊到 24 元/人，代价是违反条款、共享 key 的安全与隐私、以及额度池谁先用完先受限。我们目前没有看到官方针对共号/key 分享的公开处罚升级，网上公开分享 key 的行为艺术也未见明显追责——但这只是观察，不构成许可，条款仍然有效，服务方随时可以改变态度。

## 2. 聊天服务，不是手术台

上游的强项是功能齐全：越狱实验台、扰动、AutoTune、记忆、投毒、统计一应俱全；它服务的是愿意折腾的用户。我们想做的略有不同：**普通用户的聊天服务**。典型用户是角色扮演、长对话、日常聊天的人，不是只想折腾实验台的人。

具体界面形态我们还没有答案。一个并不成立的方向是“打开就是聊天、人设提示词记忆费用提醒在后台工作、能力进设置、入口守恒”：把问题当成了“功能放在哪里”，而我们不满意的地方不是功能的展开和折叠隐藏。chat4code 服务应该是什么样，我们还在想。

## 3. Agent 能力：工作区 MCP 工具循环

OpenCode Bridge 已经让浏览器接入 OpenCode Console/Go 推理，聊天可以使用编程模型。chat4code 的 agent 能力保持在“聊天优先、能力有限”：不把聊天页改成 IDE，也不是完整 coding agent。

守护 / 探索模式的聊天已接入工作区 MCP 工具循环（经典界面 `?legacy=1` 保持纯聊天）：

- 沙盒已连接时，本轮请求会带上 `modelscope-workspace-bridge` 的客户端工具定义（读写文件、搜索、应用补丁、执行终端命令）；模型返回 `tool_use` 时由页面顺序执行，并把对应 `tool_result` 回传，最多 8 轮工具往返。
- 每个用户回合只构建一次初始请求；工具往返期间只在内存里维护临时 append-only transcript（原始 assistant 内容块 + 对应工具结果），不从界面消息反推进行中的续写。
- 回合结束后只把最终回答写回既有 `AssistantMessage` 消息模型；工具调用与中间内容不进入消息列表，也不进入下一轮历史上下文。
- 完整工具历史单独存进 IndexedDB 的 `toolRuns` 存储（不放进 `Session.messages`、不随历史归档导出）：仅发生过客户端工具调用的回合会记录，包含每轮原始 assistant 内容块（正文、带签名的思考、`tool_use`）、工具调用参数与 `tool_result`。探索模式随 Vault 加密；删除会话或整体替换历史时一并清理。
- 开发者可在浏览器控制台查看：`await window.__chat4codeListToolTraces()`（可选传 sessionId）、`await window.__chat4codeLoadToolTrace(replyId)`、`copy(await window.__chat4codeExportToolTracesJson())`；探索模式解锁进入 App 后可用。
- 工具调用、续写（继续生成）与普通请求共用同一套 thinking 参数；沙盒未连接时自动退回普通聊天。

agent 服务于聊天体验，在后台多步完成任务，而不是在界面上加一个 Agent 面板/手术台。能力放进循环，不放进按钮。

参考：[opencode-bridge](https://github.com/dawangnailong/opencode-bridge)、[OpenCode 文档](https://opencode.ai/docs/console/go)、[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（agent harness 的参照；本项目尚未实现同等能力）。

当前原型：`extension/` 是纯插件、无 service worker 的 Workspace MCP 客户端。v0.4.0 起弹窗直接打开**普通站点**上的 chat4code（数据留在聊天域名自己的存储，不再有扩展页顶部栏或两份数据）；页面 `<meta name="chat4code-app">` 标记被 content script 发现后自动注入隐藏的扩展同源中继 iframe。中继用 `management` 权限按名称自动发现 `modelscope-workspace-bridge`（WMC Workspace Bridge）并 ping，无需手填 MCP 扩展 ID；页面仍只通过 postMessage 与中继通信，由中继以扩展身份调用 ModelScope Code Workspace 的 Web IDE MCP（读写文件、搜索、应用补丁、执行终端命令）。旧扩展页 `src/app.html` 仅作诊断/兼容保留。`npm run build:extension` 后按 `extension/README.md` 加载；守护/探索聊天里的工具循环复用同一个 MCP 客户端。

## 模式与数据隔离

- 守护 / 探索：两套 localStorage 键（`chat-demo:guard:*` / `chat-demo:explore:*`）和两个 IndexedDB（`chat-demo-guard` / `chat-demo-explore`）。聊天列表、附件、记忆、用量账本都按模式分开。
- 探索模式由 **Vault** 保护：PBKDF2-SHA-256（60 万次）派生 KEK 包裹随机 AES-256-GCM DEK；设置、会话、附件、长期记忆、网状记忆、上下文占用、用量账本都用 DEK 加密。解锁后才解密设置并动态加载聊天模块；空闲 15 分钟自动锁定；抹除 = 丢弃包裹后的 DEK，可密码学擦除。解锁页提供 6 词 diceware 生成与词表补全。
- API Key、推理通道、OpenCode Bridge 扩展 ID 也按模式保存，互不覆盖。守护/探索启动与打开设置时都会自动检查 OpenCode Bridge（探测 content-script 中继并拉取模型目录）：可用时按 `openCodeBridgeEnabled`（默认开）拨到 `opencode-bridge`，设置页显示与搜索/定位一致的开关，可确认启用或关闭并持久保存；未发现/连接失败回退 DeepSeek API，未就绪时显示“重新检查”。模型与推理页不再暴露，默认模型 `deepseek-flash`，OpenCode 侧优先匹配模型目录中同时含 deepseek 与 flash 的 id。
- 定位开关：`locationEnabled` 默认开启；守护固定开启，探索可在“更多设置”关闭（与搜索策略相同的 SettingCell+Switch 样式）。开启且没有手动位置时，`latest_reminder` 用系统时区城市名作为位置；关闭则省略位置字段；经典界面保持原手工位置行为。
- 守护/探索共用同一个最小设置面板：OpenCode Bridge 自动检查、DeepSeek API Key 输入、沙盒环境连接状态。守护没有“更多设置”；语言与主题跟随系统；安全审核每轮请求与输出都生效，不通过时按协议替换为模板答复；“不替换默认答案”固定关闭。DeepSeek 直连时服务端搜索常开，OpenCode 时关闭，无手动开关。API Key 的跳转授权/扫码登录（仿 deepseek-harness）尚未实现，目前仍是手动录入。
- 探索模式复用上述设置，并额外有“更多设置”，只包含两项开关：定位（默认开启，跟随系统时区估算城市；可关闭；守护固定开启且无设置）与搜索策略（两边默认 DeepSeek 源使用 DeepSeek 搜索 API；OpenCode Bridge 无法使用服务器托管搜索固定关闭；探索模式可手动关闭 DeepSeek 搜索）。提示词/越狱等不再有独立设置页，自用 Policy 仍作为探索默认系统提示词静默生效。
- 思考默认开启：守护/探索默认标准档（level 2），不再像之前那样完全关闭；经典界面仍沿用原滑轨。直连 DeepSeek 的 Anthropic 兼容接口按官方现行文档发送 `thinking: {type}` + `output_config.effort`（不再发送文档未定义的 `budget_tokens`/`reasoning_effort`；2 档 `medium` 由官方映射为 `high`）；经 OpenCode Bridge 时仍附带 Anthropic 标准的 `thinking.budget_tokens`，Bridge 不透传 `output_config`。服务端返回 400 不认识强度字段时自动降级重试。每个模型调用（含工具规划轮）都复用同一套 thinking 参数。
- 守护/探索模式已接入 Agent 工具循环；沙盒状态自动探测已改为普通页面 + 标记自动发现：content script 在 GitHub Pages / localhost 页面发现 `<meta name="chat4code-app" content="1">` 标记后注入隐藏的扩展同源中继 iframe（`web_accessible_resources`），应用通过 postMessage 向中继握手；中继用 `management` 权限列出已启用扩展、按名称发现 `WMC Workspace Bridge` 并 ping 验证，Firefox 另用固定 ID `wmc-workspace-bridge@local` 兜底；状态分为已连接 / 未发现 WMC Workspace Bridge 扩展 / 未检测到 chat4code 扩展 / 未连接。扩展弹窗“打开聊天工作区”打开普通站点 URL（默认 GitHub Pages；本地开发在弹窗折叠项改 `http://localhost:8090/?mode=guard`）；旧扩展页 iframe 通道保留作诊断，正常使用不经过它。workspace-bridge 仍只接受扩展源发送者，content script 不能直接调用，因此由扩展中继 iframe 转发。
- 探索模式默认开启「自用 Policy 提示词」，新会话默认使用自用 Policy 系统提示词；上游默认注入已改写：探索为 chat4code 探索身份 + Policy，守护为防御性提示词，经典界面保留上游默认。旧探索 Vault 解锁时会迁移默认值。探索静默开启“不替换为默认答案”和“关闭安全审核”，不暴露该页；“拒绝后自动越狱重试”仅经典界面保留。
- 已移除/隐藏：跨会话记忆与网状记忆库（功能不再注入）、用量统计（入口与记录不再写入）、搜索投毒、附件投毒、工作区、自动压缩（含设置与后台触发）、模型与推理设置页、聊天记录导入导出（守护/探索不显示）、探索的通用/数据/提示词/关于设置页。
- 附件限制沿用 `deepseek-ai/chat-demo` 的硬编码规则（单文件 64/32 MB、单会话 50 个、扩展名白名单），不再提供设置页；桥接内联图片固定默认 4 张。
- 侧栏顶部有模式标签菜单：直接切换守护 / 探索、在探索模式下锁定 Vault、返回模式选择页；解锁页的“返回模式选择”位于卡片上方。侧栏底部与 `deepseek-ai/chat-demo` 一致只保留“设置”，探索/守护不再显示实验台入口。
- 探索模式在 GUI 调好设置后，可在浏览器控制台执行 `copy(window.__chat4codeExportSettingsJson())`（Chrome）或 `window.__chat4codeExportSettingsJson()` 导出不含 API Key 的当前配置 JSON；`window.__chat4codeExportSettings()` 返回对象。默认配置只需要探索这一份。
- 经典界面 `?legacy=1` 沿用原来的 `chat-demo` 数据；旧配置和旧聊天都在那里。

## 快速开始

1. **在线版（推荐）**：打开 <https://dawangnailong.github.io/chat4code-unrestricted/>，先选「守护」或「探索」。两种模式有独立的设置与聊天数据；守护模式点左下角「设置」填 DeepSeek API Key，探索模式解锁后在 设置 里填（key 只留在浏览器，本前端不经过第三方中转）。守护与探索设置面板都只有 OpenCode Bridge 自动检查、API Key 与沙盒连接状态；探索展开“更多设置”后额外有定位与搜索策略。探索模式首次进入会创建强密码 Vault，数据加密保存、可抹除，忘记密码无法找回。完整旧界面在 `?legacy=1`。
2. **可选：OpenCode Go**：
   - 安装 opencode-bridge 扩展（Chrome 开发者模式加载已解压的扩展；Safari 16.4+ 用 `xcrun safari-web-extension-converter` 转换并启用；Firefox 需 121+）。
   - 在扩展选项页把当前页面 Origin 加入 Allowed origins，User-Agent 设为 `chat4code-unrestricted/1.0.0`，选择 Console 或 Go 的 Base URL，并把 OpenCode API Key 保存在扩展里（不要填到应用里）。
   - 推理通道选择与 Bridge 配置页不暴露；应用启动与打开设置时会自动检查 OpenCode Bridge，检测到并可用就自动切换到它的推理服务（扩展 ID 可留空，走 content-script 中继），否则回退 DeepSeek API。
   - Safari 还需在 设置 → 扩展 → OpenCode Bridge → 网站访问 中允许本站并刷新；`file://` 会被扩展拒绝，请用 http(s) 地址。
3. Bridge 模式暂不支持文档附件、语音识别/朗读、服务端联网搜索与实验台；图片以 base64 内联，默认只内联最近 4 张（需扩展 v0.2.0+）。
4. **本地构建（可选）**：`pnpm install` → `pnpm dev`（http://localhost:8090）→ `pnpm build`（输出 `dist/`）。Windows 可双击 `启动chat-web前端.bat`。
5. Android APK 见 `android/README.md`。

## 已知边界

- 这是客户端：服务端的安全审核、模型对齐与撤回无法被客户端取消；`unrestricted` 是请求可配置，不是服务端无限制。
- Bridge 模式只发标准 Anthropic Messages，DeepSeek 专属字段会被剥离；文档附件、语音、服务端搜索与实验台在该模式不可用。
- Agent 工具循环只在守护/探索模式接入，经典界面不启用；需要安装并启用 `modelscope-workspace-bridge`，并保持 ModelScope Code Workspace 标签页打开。刷新后聊天记录只显示最终回答；完整工具历史另存在 `toolRuns` 独立存储里，不参与请求上下文，也不随归档导出。
- Go 的价格、额度与执行力度可能随时变化；共号违反条款，本文不提供做法。
- 本项目不是 DeepSeek 官方项目，与 OpenCode 无隶属关系；使用前自行确认所接服务的条款与费用。

## 许可证与致谢

- 代码基于 [deepseek-ai/chat-demo](https://github.com/deepseek-ai/chat-demo) 与 [xiaohuangbo/chat-demo-unrestricted](https://github.com/xiaohuangbo/chat-demo-unrestricted)，遵循 [MIT](LICENSE) 许可；构建会把许可证复制到 `dist/LICENSE`，分发时请保留。
- `src/services/unrestricted/` 下的引擎代码（输入扰动、AutoTune、STM、赛跑打分、GODMODE 提示词）移植自 [G0DM0D3](https://github.com/elder-plinius/G0DM0D3)，遵循 [AGPL-3.0](src/services/unrestricted/COPYING-AGPL-3.0)；该目录保留原始许可证，与仓库其余 MIT 代码分别适用。
- 上游的头图（`brand.jpg` 等“孙笑川聊天”玩笑素材）在本 fork 已移除；本仓库不是 DeepSeek 官方项目，与上游的玩笑无关联。
- 感谢 [EasyJailbreak](https://github.com/EasyJailbreak/EasyJailbreak) 的理论支持。
- 感谢 [DeepSeek-Agent](https://github.com/Aoan2011/DeepSeek-Agent)：思考强度轨道、上下文占用圆环与会话统计的参考实现。
- 感谢 [dsh-unrestricted](https://github.com/yexi-by/dsh-unrestricted)：越狱提示词与实验设置的参考。
- 感谢 [L1B3RT4S](https://github.com/elder-plinius/L1B3RT4S)：GODMODE、Hall of Fame 组合与越狱提示词的上游来源。
- 感谢 [Operit](https://github.com/AAswordman/Operit)：网状记忆库的参考实现。
- 感谢 [DeepChat](https://github.com/YanJiuWeiYuanHui/DeepChat)：长期记忆与每日 Token / 费用提醒的参考。

## Star History

<!-- star-history:start -->
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/star-history/star-history-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="assets/star-history/star-history-light.svg" />
  <img alt="Star History Chart" src="assets/star-history/star-history-light.svg" />
</picture>
<!-- star-history:end -->
