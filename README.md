<h1 align="center">chat4code-unrestricted</h1>

<p align="center">
  <strong>面向浏览器的静态聊天前端</strong> · DeepSeek API / OpenCode Bridge / 工作区 MCP Agent<br>
  <a href="https://dawangnailong.github.io/chat4code-unrestricted/">在线版</a> ·
  <a href="https://github.com/dawangnailong/chat4code-unrestricted">仓库</a> ·
  <a href="https://github.com/dawangnailong/opencode-bridge">OpenCode Bridge</a>
</p>

---

## 简介

chat4code-unrestricted 是一个**只在浏览器里运行**的静态聊天前端：没有应用后端，数据保存在当前浏览器支持的存储里，页面直接连接 DeepSeek API 或经 OpenCode Bridge 转发到 OpenCode Console / Go。

本仓库只支持现代浏览器（Chrome / Edge / Firefox / Safari），不提供 Android APK、Windows `.bat` 启动脚本或原生壳。经典界面（`?legacy=1`）保留上游的实验台、统计、记忆、扰动等高级能力；日常聊天默认使用更收敛的守护 / 探索模式。

这是 `xiaohuangbo/chat-demo-unrestricted` 的 fork（并基于 `deepseek-ai/chat-demo`）。更细的旧行为说明见[上游 README](https://github.com/xiaohuangbo/chat-demo-unrestricted/blob/main/README.zh-CN.md)。

## 模式

入口页 `/` 用于选择模式，模式在页面加载时确定：

| 模式 | 地址 | 定位与数据 |
| --- | --- | --- |
| **守护** | `?mode=guard`（默认） | 固定防御性系统提示词，设置面板只保留 OpenCode Bridge 自动检查、DeepSeek API Key 与沙盒连接状态。安全审核每轮开启；DeepSeek 直连时服务端搜索常开；思考默认标准档。数据键 `chat-demo:guard:*`，数据库 `chat-demo-guard`。 |
| **探索** | `?mode=explore` | 设置与聊天数据由 **Vault** 加密保护（PBKDF2-SHA-256 60 万次派生 KEK，包裹随机 AES-256-GCM DEK）。首次进入创建强密码（默认 6 词 diceware，可自定义 ≥16 字符）；解锁后才加载聊天模块；空闲 15 分钟自动锁定；抹除只丢弃包裹后的 DEK，实现密码学擦除。默认使用自用 Policy 提示词，静默关闭审核与拒绝撤回；“更多设置”仅包含定位开关（默认开）与搜索策略（DeepSeek 搜索默认开，可关）。数据键 `chat-demo:explore:*`，数据库 `chat-demo-explore`。 |
| **经典界面** | `?legacy=1` | 沿用原来的完整旧界面与 `chat-demo` 数据；保留实验台、统计、记忆、扰动、提示词/模型参数等旧能力以及旧聊天记录。 |

守护 / 探索的输入框只有文本与发送 / 停止；设置入口在侧栏底部，顶部模式菜单可切换模式、锁定探索 Vault 或返回模式选择页（解锁页提供“返回模式选择”）。

## 聊天能力

- 流式回复、深度思考与思考强度档位、自定义思维链快照；直连 DeepSeek 时按官方 Anthropic 兼容接口发送 `thinking: {type}` 与 `output_config.effort`，经 OpenCode Bridge 时发送标准 `thinking.budget_tokens`，服务端不识别强度字段时自动降级重试。
- 智能搜索、链接阅读、引用角标与来源面板（DeepSeek 直连时可用；OpenCode Bridge 不支持服务端托管搜索）。
- Markdown、代码高亮、KaTeX 公式、Mermaid 图表；移动端布局、明暗主题跟随系统。
- 附件上传（守护 / 探索沿用硬编码限制：单文件 64/32 MB、单会话 50 个、扩展名白名单；桥接模式图片以 base64 内联，默认最近 4 张），图片查看、回复编辑、重新生成、分支版本切换、继续生成。
- 经典界面额外保留越狱实验台（可连接本地 `mcp-server/` 的 EasyJailbreak 后端）、统计与用量、跨会话 / 网状记忆、搜索与附件投毒、变体赛跑、提示词预设等；守护 / 探索中已隐藏或移除。

### 工作区 MCP Agent loop

守护 / 探索模式下，如果沙盒环境已连接，聊天会接入 `modelscope-workspace-bridge` 的工作区工具（`read_file`、`create_new_file`、`list_directory_tree`、`search_file`、`search_text`、`search_regex`、`apply_patch`、`execute_terminal_command`）：

- 模型返回 `tool_use` 时由页面顺序执行并回传 `tool_result`，最多 8 轮工具往返；一次请求的所有模型调用复用同一套 thinking 参数。
- 每个用户回合只构建一次初始请求；工具往返期间只在内存里维护临时 append-only transcript（原始 assistant 内容块 + 对应工具结果），不从界面消息反推续写。
- 回合结束只把最终回答写入既有 `AssistantMessage` 模型；工具调用与中间内容不进入消息列表，也不进入后续历史上下文。
- 完整工具历史单独存进 IndexedDB 的 `toolRuns` 存储（仅发生过客户端工具调用的回合记录）：包含每轮原始 assistant 内容块（正文、带签名的思考、`tool_use`）、工具调用参数与 `tool_result`；探索模式随 Vault 加密；删除会话或整体替换历史时一并清理；不随历史归档导出。
- 开发者可在控制台查看工具轨迹：`await window.__chat4codeListToolTraces()`（可选 sessionId）、`await window.__chat4codeLoadToolTrace(replyId)`、`copy(await window.__chat4codeExportToolTracesJson())`。探索模式需解锁进入 App 后可用。

经典界面不启用该工具循环；沙盒未连接时自动退回普通聊天。

### 工作区 MCP 扩展

`extension/` 是一个**纯插件、无 service worker** 的客户端扩展：

- 弹窗直接打开普通站点上的 chat4code（默认 GitHub Pages，也可填本地地址），聊天数据仍留在站点自己的域名存储里。
- 页面带有 `<meta name="chat4code-app" content="1">` 标记时，content script 注入隐藏的扩展同源中继 iframe；中继通过 `management` 权限按名称自动发现 `WMC Workspace Bridge`（`modelscope-workspace-bridge`）并 ping 验证，Firefox 另用固定 ID `wmc-workspace-bridge@local` 兜底。无需手填 MCP 扩展 ID。
- 页面只向中继发 `postMessage`，中继再以扩展身份调用 workspace-bridge，满足后者只接受扩展源发送者的限制。

## 快速开始

### 1. 在线使用

打开 <https://dawangnailong.github.io/chat4code-unrestricted/>，选择「守护」或「探索」：

- 守护模式：进入后打开左下角「设置」，填写 DeepSeek API Key。
- 探索模式：先创建并记住 Vault 密码，解锁后进入设置填写 DeepSeek API Key；忘记密码无法找回。
- API Key 只留在当前浏览器，本前端不经过第三方中转。模型默认 `deepseek-flash`，思考默认开启标准档。

### 2. 可选：OpenCode Go / OpenCode Bridge

应用启动和打开设置时会自动探测 OpenCode Bridge 中继，并尝试连接、拉取模型目录；可用且 `openCodeBridgeEnabled`（默认开）开启时自动切到 `opencode-bridge`，否则回退 DeepSeek API。设置页会显示状态与开关，未就绪时可点“重新检查”。

1. 安装 opencode-bridge 扩展（Chrome 开发者模式加载；Firefox 对应版本；Safari 16.4+ 可用 `xcrun safari-web-extension-converter` 转换）。
2. 在扩展选项页把当前页面 Origin 加入 Allowed origins，User-Agent 设为 `chat4code-unrestricted/1.0.0`，选择 Console 或 Go 的 Base URL，并把 OpenCode API Key 保存在扩展里。
3. 扩展 ID 通常留空，走 content-script 中继自动发现；需要 Chrome 直连或自动发现失败时再填写扩展 ID。
4. Bridge 模式只发送标准 Anthropic Messages：不支持文档附件、语音识别 / 朗读、服务端托管搜索与实验台；图片以 base64 内联。

价格、额度与条款以 [OpenCode Go](https://opencode.ai/go) 官方页面为准；本项目与 OpenCode 无隶属关系，请自行核对并遵守其条款。

### 3. 可选：工作区 Agent（ModelScope Code Workspace）

1. 安装并启用 [modelscope-workspace-bridge](https://github.com/dawangnailong/modelscope-workspace-bridge) 扩展，打开 `https://www.modelscope.cn/code/workspace` 并保持标签页打开（任务在服务端侧串行执行）。
2. 在本地构建本仓库的扩展客户端：

   ```bash
   pnpm install
   pnpm build:extension
   ```

   输出 `build/extension-chrome/manifest.json` 与 `build/extension-firefox/manifest.json`。

3. **Chrome**：`chrome://extensions` → 开发者模式 → 加载已解压的扩展程序 → 选 `build/extension-chrome`（目录根部有生成的 `manifest.json`），更新后在扩展卡片点“重新加载”。
4. **Firefox**：`about:debugging#/runtime/this-firefox` → 临时载入附加组件 → 选 `build/extension-firefox/manifest.json`（也可以直接选源码目录里的 `extension/manifest.json`，它本身就是 Firefox manifest）。如果报 `doesn't contain a valid manifest`，通常是选错了路径：Firefox 要求所选目录或文件父目录的根部有名为 `manifest.json` 的文件；不要选仓库根目录、旧文件名 `manifest.firefox.json` 或其他源码文件。临时附加组件在 Firefox 重启后需重新载入。
5. 点扩展图标 →“打开聊天工作区”，在聊天页设置里应看到“沙盒环境：已连接”。扩展弹窗折叠项可改本地开发地址（如 `http://localhost:8090/?mode=guard`）。
6. 需要时在扩展弹窗里把本插件 ID 加入 workspace-bridge 白名单：Chrome 在 `chrome://extensions` 查看，Firefox 为 `chat4code-workspace-bridge@local`。详细消息路径与原理见 [`extension/README.md`](extension/README.md)。

### 4. 本地开发

```bash
pnpm install
pnpm dev              # http://localhost:8090
pnpm build            # 输出 dist/
pnpm build:extension  # 输出 Chrome / Firefox 扩展产物到 build/
pnpm type
pnpm lint
```

仓库只面向浏览器，不再包含 Android、Windows `.bat` 或 APK 构建。经典界面的越狱实验台可选使用 `mcp-server/` 本地 Python 后端（见 [`mcp-server/README.md`](mcp-server/README.md)）；它不属于前端运行必需项。

## 数据与隐私

- 聊天列表、附件原件在 IndexedDB；设置、会话、附件、toolRuns 等按模式隔离。同一浏览器下守护 / 探索 / 经典三套数据互不干扰。
- 探索模式：Vault 解锁前只用默认值，设置整份、会话与附件、长期记忆、上下文占用、用量账本和工具轨迹全部用 DEK 加密；锁定清除内存密钥；抹除丢弃包裹后的 DEK 并删除探索数据库。
- 守护 / 探索不显示聊天记录导入导出与实验台入口；经典界面保留原有导入导出。附件限制与请求体能力字段沿用上游实现。
- 控制台辅助（探索模式需解锁后）：
  - `window.__chat4codeExportSettings()` / `window.__chat4codeExportSettingsJson()` 导出当前模式设置（不含 API Key）；可 `copy(...)` 复制 JSON。
  - `window.__chat4codeListToolTraces()` / `__chat4codeLoadToolTrace(id)` / `__chat4codeExportToolTracesJson()` 查看独立存储的完整工具历史。
- 本应用是纯客户端：服务端的安全审核、模型对齐与撤回无法被客户端取消；`unrestricted` 等开关只是请求侧配置，不是服务端无限制。

## 已知边界

- 本项目与 DeepSeek、OpenCode 均无隶属关系，不是官方项目；使用前请确认所接服务的条款与费用。
- OpenCode Bridge 只转发标准 Anthropic Messages，不透传 DeepSeek 专属字段；服务端搜索、文档附件、语音与实验台在该通道不可用。
- Agent 工作区工具循环只在守护 / 探索模式接入，依赖 `modelscope-workspace-bridge` 扩展与保持打开的 ModelScope Code Workspace 标签页；需要保持扩展启用。工具历史不进入聊天上下文，长期保存完整工具链需依赖 `toolRuns` 存储（不导出）。
- 经典界面与守护 / 探索使用不同设置命名空间和数据库；旧配置与聊天只在 `?legacy=1` 可见。
- Go 的价格、额度、可用性与执行力度可能随时变化；共号违反其条款，本项目不提供相关做法。

## 许可证与致谢

- 代码基于 [deepseek-ai/chat-demo](https://github.com/deepseek-ai/chat-demo) 与 [xiaohuangbo/chat-demo-unrestricted](https://github.com/xiaohuangbo/chat-demo-unrestricted)，遵循 [MIT](LICENSE) 许可；构建会把许可证复制到 `dist/LICENSE`，分发时请保留。
- `src/services/unrestricted/` 下的引擎代码（输入扰动、AutoTune、STM、赛跑打分、GODMODE 提示词）移植自 [G0DM0D3](https://github.com/elder-plinius/G0DM0D3)，遵循 [AGPL-3.0](src/services/unrestricted/COPYING-AGPL-3.0)；该目录保留原始许可证，与仓库其余 MIT 代码分别适用。
- 上游的头图（`brand.jpg` 等玩笑素材）在本 fork 已移除；本仓库不是 DeepSeek 官方项目。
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
