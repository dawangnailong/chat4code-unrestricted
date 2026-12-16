import {
  McpClientError,
  type McpInitializeResult,
  type McpResponse,
  type McpTool,
  type McpToolResult,
  type WorkspaceMcpClient,
} from './types.js'

/**
 * Web IDE MCP 客户端。
 *
 * 有两种承载通道：
 * 1. 普通站点页面：内容脚本发现 `<meta name="chat4code-app">` 后注入隐藏的
 *    扩展同源中继 iframe（`chat4code-relay-frame`）。应用页面数据仍留在站点
 *    自己的域名下，页面只和该 iframe 做 postMessage；中继自动发现
 *    WMC Workspace Bridge 扩展并转发 JSON-RPC。
 * 2. 旧的扩展工作区页 iframe：直接和父级扩展页通信，保留兼容。
 *
 * 页面侧不接触任何浏览器扩展 API。
 */

const CHANNEL = 'chat4code:msc'
const RELAY_FRAME_ID = 'chat4code-relay-frame'
const HANDSHAKE_TIMEOUT_MS = 8_000
const INIT_TIMEOUT_MS = 20_000
const TOOL_TIMEOUT_MS = 600_000

type BridgeCapabilities = { mcp?: boolean; reason?: string }

type Envelope = {
  channel?: string
  type?: string
  id?: string
  ok?: boolean
  result?: unknown
  error?: { code?: string; message?: string }
  capabilities?: BridgeCapabilities
}

type Peer = {
  kind: 'embedded' | 'relay'
  target: Window
  /** 扩展来源；嵌入模式下在收到 ready 前未知（null），普通页面中继由 iframe.src 得出。 */
  origin: string | null
}

type Pending = {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: number
}

/** 当前页面是否被旧的扩展工作区页以 iframe 承载。 */
export const isEmbedded = (): boolean =>
  typeof window !== 'undefined' && window.parent !== window

export type WorkspaceBridgeStatus =
  | 'connected'
  | 'unavailable'
  | 'no-extension'
  | 'bridge-missing'

const extensionOriginOfUrl = (raw: string): string | null => {
  try {
    const url = new URL(raw, location.href)
    if (
      url.protocol !== 'chrome-extension:' &&
      url.protocol !== 'moz-extension:' &&
      url.protocol !== 'safari-web-extension:'
    ) {
      return null
    }
    return `${url.protocol}//${url.host}`
  } catch {
    return null
  }
}

const findRelayPeer = (): Peer | null => {
  if (typeof document === 'undefined') {
    return null
  }
  const element = document.getElementById(RELAY_FRAME_ID)
  if (!element || element.tagName !== 'IFRAME') {
    return null
  }
  const frame = element as HTMLIFrameElement
  if (!frame.contentWindow) {
    return null
  }
  const src = frame.getAttribute('src') || frame.src
  const origin = extensionOriginOfUrl(src)
  if (!origin) {
    return null
  }
  return { kind: 'relay', target: frame.contentWindow, origin }
}

/** 等待内容脚本把中继 iframe 注入页面（content script 在 DOMContentLoaded 前后注入）。 */
const waitForPeer = async (timeoutMs: number): Promise<Peer | null> => {
  if (isEmbedded()) {
    return { kind: 'embedded', target: window.parent, origin: null }
  }
  const immediate = findRelayPeer()
  if (immediate) {
    return immediate
  }
  const deadline = Date.now() + Math.max(0, timeoutMs)
  while (Date.now() < deadline) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, 50))
    const peer = findRelayPeer()
    if (peer) {
      return peer
    }
  }
  return findRelayPeer()
}

/**
 * 轻量探测沙盒环境连接状态：等待内容脚本中继并握手，由中继自动发现并 ping
 * WMC Workspace Bridge；普通站点页面与扩展页嵌入模式都可用。
 */
export const probeWorkspaceBridge = async (
  timeoutMs = 6000
): Promise<WorkspaceBridgeStatus> => {
  if (typeof window === 'undefined') {
    return 'no-extension'
  }
  const peer = await waitForPeer(Math.min(timeoutMs, 1200))
  if (!peer) {
    return 'no-extension'
  }
  return new Promise((resolve) => {
    let settled = false
    let timer = 0
    const finish = (status: WorkspaceBridgeStatus) => {
      if (settled) {
        return
      }
      settled = true
      window.clearTimeout(timer)
      window.removeEventListener('message', onMessage)
      resolve(status)
    }
    const onMessage = (event: MessageEvent) => {
      if (event.source !== peer.target) {
        return
      }
      const data = event.data as Envelope | null
      if (!data || data.channel !== CHANNEL || data.type !== 'ready') {
        return
      }
      if (peer.origin !== null && event.origin !== peer.origin) {
        return
      }
      if (data.capabilities?.mcp === true) {
        finish('connected')
      } else if (data.capabilities?.reason === 'bridge-missing') {
        finish('bridge-missing')
      } else {
        finish('unavailable')
      }
    }
    window.addEventListener('message', onMessage)
    timer = window.setTimeout(
      () => finish('unavailable'),
      Math.max(800, timeoutMs - Math.min(timeoutMs, 1200))
    )
    try {
      peer.target.postMessage(
        { channel: CHANNEL, type: 'hello', version: 1, origin: location.origin },
        peer.origin ?? '*'
      )
    } catch {
      finish('unavailable')
    }
  })
}

export const createWorkspaceMcpClient = (): WorkspaceMcpClient => {
  let peer: Peer | null = null
  let capabilities: BridgeCapabilities | null = null
  let initialized: McpInitializeResult | null = null
  let connectPromise: Promise<McpInitializeResult> | null = null
  let handshakePromise: Promise<BridgeCapabilities> | null = null
  let handshakeTimer: number | null = null
  let resolveHandshake: ((value: BridgeCapabilities) => void) | null = null
  let rejectHandshake: ((error: Error) => void) | null = null
  let listening = false
  let nextId = 1
  const pending = new Map<string, Pending>()

  const settleHandshake = (error: Error | null, value?: BridgeCapabilities) => {
    if (handshakeTimer !== null) {
      window.clearTimeout(handshakeTimer)
      handshakeTimer = null
    }
    if (error) {
      const reject = rejectHandshake
      resolveHandshake = null
      rejectHandshake = null
      reject?.(error)
    } else if (value) {
      const resolve = resolveHandshake
      resolveHandshake = null
      rejectHandshake = null
      resolve?.(value)
    }
  }

  const rejectPending = (error: Error) => {
    for (const [id, entry] of pending) {
      window.clearTimeout(entry.timer)
      pending.delete(id)
      entry.reject(error)
    }
  }

  const onMessage = (event: MessageEvent) => {
    const current = peer
    if (!current || event.source !== current.target) {
      return
    }
    const data = event.data as Envelope | null
    if (!data || data.channel !== CHANNEL) {
      return
    }

    if (data.type === 'ready') {
      if (current.origin !== null && event.origin !== current.origin) {
        return
      }
      if (current.kind === 'embedded') {
        current.origin = event.origin
      }
      capabilities = data.capabilities ?? {}
      if (capabilities.mcp !== true) {
        const missing = capabilities.reason === 'bridge-missing'
        settleHandshake(
          new McpClientError(
            missing
              ? '未发现已启用的 WMC Workspace Bridge 扩展。'
              : 'The workspace bridge did not advertise MCP.',
            missing ? 'BRIDGE_MISSING' : 'NO_MCP'
          )
        )
        return
      }
      settleHandshake(null, capabilities)
      return
    }

    if (data.type === 'response') {
      if (current.origin !== null && event.origin !== current.origin) {
        return
      }
      if (!data.id) {
        return
      }
      const entry = pending.get(data.id)
      if (!entry) {
        return
      }
      pending.delete(data.id)
      window.clearTimeout(entry.timer)
      if (data.ok) {
        entry.resolve(data.result)
      } else {
        entry.reject(
          new McpClientError(
            data.error?.message ?? 'The bridge returned an error.',
            data.error?.code ?? 'BRIDGE_ERROR'
          )
        )
      }
    }
  }

  const attachListener = () => {
    if (listening) {
      return
    }
    window.addEventListener('message', onMessage)
    listening = true
  }

  const detachListener = () => {
    if (!listening) {
      return
    }
    window.removeEventListener('message', onMessage)
    listening = false
  }

  const ensureHandshake = (): Promise<BridgeCapabilities> => {
    if (capabilities?.mcp === true) {
      return Promise.resolve(capabilities)
    }
    if (handshakePromise) {
      return handshakePromise
    }

    const promise = (async () => {
      if (!peer) {
        const found = await waitForPeer(HANDSHAKE_TIMEOUT_MS)
        if (!found) {
          throw new McpClientError(
            'No chat4code extension relay was found on this page.',
            'NO_EXTENSION'
          )
        }
        peer = found
      }
      const current = peer
      attachListener()
      return await new Promise<BridgeCapabilities>((resolve, reject) => {
        resolveHandshake = resolve
        rejectHandshake = reject
        handshakeTimer = window.setTimeout(() => {
          settleHandshake(
            new McpClientError(
              'The extension bridge did not answer the bridge handshake.',
              'NO_BRIDGE'
            )
          )
        }, HANDSHAKE_TIMEOUT_MS)
        try {
          current.target.postMessage(
            { channel: CHANNEL, type: 'hello', version: 1, origin: location.origin },
            current.origin ?? '*'
          )
        } catch (error) {
          settleHandshake(
            error instanceof Error ? error : new McpClientError(String(error), 'NO_BRIDGE')
          )
        }
      })
    })()

    handshakePromise = promise
    promise.catch(() => {
      if (handshakePromise === promise) {
        handshakePromise = null
      }
    })
    return promise
  }

  const rpc = async <T>(method: string, params: unknown, timeoutMs: number): Promise<T> => {
    await ensureHandshake()
    const current = peer
    if (!current) {
      throw new McpClientError(
        'No chat4code extension relay was found on this page.',
        'NO_EXTENSION'
      )
    }
    return new Promise<T>((resolve, reject) => {
      const id = crypto.randomUUID()
      const timer = window.setTimeout(() => {
        pending.delete(id)
        reject(new McpClientError(`The bridge did not answer ${method} in time.`, 'TIMEOUT'))
      }, timeoutMs)
      pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
        timer,
      })
      try {
        current.target.postMessage(
          { channel: CHANNEL, type: 'request', id, method, params },
          current.origin ?? '*'
        )
      } catch (error) {
        window.clearTimeout(timer)
        pending.delete(id)
        reject(error instanceof Error ? error : new McpClientError(String(error), 'NO_BRIDGE'))
      }
    })
  }

  const mcpRequest = async <T>(method: string, params: unknown, timeoutMs: number) => {
    const id = nextId
    nextId += 1
    const raw = await rpc<McpResponse | McpResponse[] | null>(
      'mcp',
      { message: { jsonrpc: '2.0', id, method, params } },
      timeoutMs
    )
    const response = Array.isArray(raw)
      ? raw.find((item) => item && item.id === id)
      : raw
    if (!response) {
      throw new McpClientError(`No JSON-RPC response for ${method}.`, 'NO_RESPONSE')
    }
    if (response.error) {
      throw new McpClientError(
        response.error.message,
        response.error.code,
        response.error.data
      )
    }
    return response.result as T
  }

  const mcpNotify = async (method: string, params: unknown) => {
    await rpc(
      'mcp',
      { message: { jsonrpc: '2.0', method, params } },
      INIT_TIMEOUT_MS
    )
  }

  const connect = (): Promise<McpInitializeResult> => {
    if (initialized) {
      return Promise.resolve(initialized)
    }
    if (connectPromise) {
      return connectPromise
    }

    const promise = (async () => {
      await ensureHandshake()
      const result = await mcpRequest<McpInitializeResult>(
        'initialize',
        {
          protocolVersion: '2025-06-18',
          capabilities: {},
          clientInfo: { name: 'chat4code', version: '1.1.0' },
        },
        INIT_TIMEOUT_MS
      )
      await mcpNotify('notifications/initialized', {})
      initialized = result
      return result
    })()

    connectPromise = promise
    promise.catch(() => {
      if (connectPromise === promise) {
        connectPromise = null
      }
    })
    return promise
  }

  return {
    connect,
    listTools: async () => {
      await connect()
      const result = await mcpRequest<{ tools?: McpTool[] }>('tools/list', {}, INIT_TIMEOUT_MS)
      return Array.isArray(result?.tools) ? result.tools : []
    },
    callTool: async (name, args) => {
      await connect()
      const result = await mcpRequest<McpToolResult>(
        'tools/call',
        { name, arguments: args ?? {} },
        TOOL_TIMEOUT_MS
      )
      return result ?? { content: [] }
    },
    ping: async () => {
      await connect()
      await mcpRequest('ping', {}, 15_000)
    },
    disconnect: () => {
      if (listening && peer) {
        try {
          peer.target.postMessage(
            { channel: CHANNEL, type: 'bye' },
            peer.origin ?? '*'
          )
        } catch {
          // Peer already gone.
        }
      }
      detachListener()
      rejectPending(new McpClientError('The MCP client was disconnected.', 'DISCONNECTED'))
      settleHandshake(
        new McpClientError('The MCP client was disconnected.', 'DISCONNECTED')
      )
      capabilities = null
      initialized = null
      connectPromise = null
      handshakePromise = null
      peer = null
    },
  }
}
