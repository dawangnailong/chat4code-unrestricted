# chat4code Workspace MCP

一个**纯插件、无 service worker** 的浏览器扩展：让 chat4code 页面调用 `modelscope-workspace-bridge`（web IDE MCP server）提供的工作区文件与终端工具。

v0.4.0 起不再需要用扩展页承载聊天应用，也不需要手动填写 MCP 扩展 ID：

- 弹窗直接打开**普通站点上的 chat4code**（GitHub Pages 或 localhost），数据仍保存在聊天站点自己的域名存储里；不再出现扩展页顶部栏，也不存在“域名数据 / 扩展数据”两份。
- 页面里带有 `<meta name="chat4code-app">` 标记时，content script 自动注入一个隐藏的扩展同源中继 iframe（`web_accessible_resources`）。
- 中继通过 `management` 权限列出已启用扩展、按名称发现 `WMC Workspace Bridge`（`modelscope-workspace-bridge`）并 ping 验证；Firefox 另有固定 ID `wmc-workspace-bridge@local` 兜底。无需复制粘贴扩展 ID。
- 页面仍只和扩展中继做 `postMessage`，中继再以扩展页身份用 `runtime.sendMessage` 调 workspace-bridge（满足它的扩展源发送者检查）。

MCP server 见 <https://github.com/dawangnailong/modelscope-workspace-bridge>（v0.5.0，gh 可能尚未同步；以仓库内 README 为准）。

## 结构

| 文件 | 作用 |
| --- | --- |
| `manifest.json`（Firefox）/ `manifest.chrome.json`（Chrome） | MV3 manifest：无 `background`/service worker；`permissions: ["management"]`；`content_scripts` 匹配聊天站点；`web_accessible_resources` 暴露 `src/relay.html` / `src/relay.js`。`manifest.json` 让 Firefox 可直接把 `extension/` 当作临时附加组件载入 |
| `src/popup.html` / `popup.js` / `popup.css` | 入口：打开普通聊天工作区页 / 打开 ModelScope Code Workspace；折叠的“应用地址（本地开发用）” |
| `src/content.js` | 仅在匹配站点且检测到 `<meta name="chat4code-app">` 标记后注入隐藏中继 iframe |
| `src/relay.html` / `src/relay.js` | 扩展同源中继：校验页面来源、自动发现并 ping workspace-bridge、转发 JSON-RPC |
| `src/app.html` / `app.css` / `app.js` | 旧版扩展页（诊断/兼容用）；仍支持扩展页 iframe 承载应用的嵌入通道 |
| 应用侧 `src/services/connectors/workspaceBridge.ts` | chat4code 里的 MCP 客户端：普通页走中继 iframe 握手；旧扩展页 iframe 走 parent 通道 |
| 应用侧 `src/app/EmbedApp.tsx` | `?embed=1` 的 MCP 连接测试页 |

## 消息路径

1. 弹窗“打开聊天工作区”打开普通站点页面（默认 `https://dawangnailong.github.io/chat4code-unrestricted/?mode=guard`）。
2. content script 发现 `<meta name="chat4code-app" content="1">` 后，注入隐藏的扩展源 `src/relay.html` iframe（Chrome `chrome-extension://…`，Firefox `moz-extension://…`）。
3. 应用探测到 `#chat4code-relay-frame`，向中继发 `hello`；中继从 `management.getAll()` 找到名为 `WMC Workspace Bridge` 的扩展并 ping，随后回 `ready { capabilities: { mcp: true } }` 或 `{ mcp: false, reason: 'bridge-missing' }`。
4. 应用的 JSON-RPC 请求经 `postMessage` 交给中继；中继用 `runtime.sendMessage(serverExtensionId, message)` 调用 workspace-bridge，再把响应返回页面。
5. workspace-bridge 把任务派发到打开的 Code Workspace 标签页，执行后沿原路返回。

## 加载

先装好 `modelscope-workspace-bridge` 扩展（Chrome 开发者模式加载已解压；Firefox 按它仓库的说明准备 Firefox manifest），打开 `https://www.modelscope.cn/code/workspace` 并保持标签页打开。

构建本插件的 Chrome / Firefox 两个产物：

```bash
npm run build:extension
```

输出 `build/extension-chrome/manifest.json` 与 `build/extension-firefox/manifest.json`。

Chrome：

1. `chrome://extensions` → 开发者模式 → 加载已解压的扩展程序 → 选 `build/extension-chrome`（目录根有生成的 `manifest.json`）。更新后需在扩展卡片点“重新加载”（版本应为 v0.4.0，弹窗显示版本）。
2. 点插件图标 → “打开聊天工作区”。它打开的是普通站点页面，不是 `chrome-extension://` 页；不再看到扩展顶部栏，聊天数据保存在站点域名下。
3. 无需填写 MCP 扩展 ID；安装并启用 `WMC Workspace Bridge` 后，聊天页会在设置中把沙盒环境显示为“已连接”。
4. 本地开发：弹窗展开“应用地址（本地开发用）”，填 `http://localhost:8090/?mode=guard` 保存，再点“打开聊天工作区”。线上 GitHub Pages 只有 push 后才更新，本地验证请用这个地址。

Firefox：

1. `about:debugging#/runtime/this-firefox` → 临时载入附加组件 → 选 `build/extension-firefox/manifest.json`。也可以直接载入源码目录里的 `extension/manifest.json`（该文件就是 Firefox manifest）。
2. 如果报 **doesn't contain a valid manifest**，通常是选错了路径：Firefox 要求所选目录或文件的父目录根部有名为 `manifest.json` 的文件。不要选仓库根目录、`extension/` 里的其他文件，也不要选不存在的 `manifest.firefox.json`（已更名为 `manifest.json`）；改选上面的 `build/extension-firefox/manifest.json` 或 `extension/manifest.json` 即可。临时附加组件在 Firefox 重启后需重新载入。
3. 中继优先用 `management.getAll()` 按名称查找（部分 Firefox 版本可能不在扩展页返回全部附加组件），失败时使用固定 ID `wmc-workspace-bridge@local` 兜底。

## 配置

- 弹窗的“应用地址（本地开发用）”保存在扩展 `localStorage` 的 `chat4code:workspace:app-url`；默认是 GitHub Pages。
- 不再需要填写 `chat4code:workspace:server-id`；旧版手动值只作为中继发现失败时的兜底候选之一。
- 没有 token、端口或中转进程；workspace-bridge 的扩展 ID 也不需要在应用里出现。

## 测试

打开聊天工作区后，进入守护模式设置应显示沙盒环境“已连接”（普通页面由中继注入；旧扩展页 iframe 仍保留兼容）。旧 `?embed=1` MCP 连接测试页可手动访问验证：

1. `initialize` → 显示 server 名称 / 协议版本；
2. `tools/list` → 列出 `read_file`、`list_directory_tree`、`apply_patch`、`execute_terminal_command` 等工具；
3. 选中 `execute_terminal_command`，参数 `{"command":"pwd"}`，点“调用”应返回工作区容器里的目录。

## 注意

- `manifest` 申请 `management` 权限用于列出扩展并按名称自动发现 `WMC Workspace Bridge`；`content_scripts` / `web_accessible_resources` 需要聊天站点（GitHub Pages 与 localhost）的站点访问权限。不会读取 cookie 或访问聊天站点以外的网页。
- 中继只接受 `https://dawangnailong.github.io` 与 localhost/127.0.0.1 来源页面的消息，且只在页面声明 `chat4code-app` 标记时由 content script 注入。
- 需要保持 ModelScope Code Workspace 标签页打开；任务在 server 侧串行执行。
- server 默认接受任何浏览器扩展；若在 workspace-bridge 弹窗里开启白名单，请把本插件 ID 加入：Firefox 是 `chat4code-workspace-bridge@local`，Chrome 在 `chrome://extensions` 查看。
- 旧的扩展页 `src/app.html` 仍保留用于诊断，但它承载应用时会形成扩展源 iframe，与普通站点数据分开；正常使用请从弹窗打开普通聊天工作区。
