/** MCP 工具定义（tools/list 的条目）。 */
export type McpTool = {
  name: string
  description?: string
  inputSchema?: unknown
  [key: string]: unknown
}

/** MCP 工具结果里的内容块。 */
export type McpContent = {
  type: string
  text?: string
  [key: string]: unknown
}

/** tools/call 的结果；isError 为 true 表示工具执行失败，但不是协议错误。 */
export type McpToolResult = {
  content?: McpContent[]
  isError?: boolean
  [key: string]: unknown
}

export type McpInitializeResult = {
  protocolVersion: string
  capabilities?: unknown
  serverInfo?: { name?: string; version?: string }
  instructions?: string
}

export type McpJsonRpcError = {
  code: number
  message: string
  data?: unknown
}

export type McpResponse = {
  jsonrpc: '2.0'
  id?: string | number | null
  result?: unknown
  error?: McpJsonRpcError
}

/** 客户端错误：协议错误带数字 code，传输/桥接错误带字符串 code。 */
export class McpClientError extends Error {
  readonly code?: number | string
  readonly data?: unknown

  constructor(message: string, code?: number | string, data?: unknown) {
    super(message)
    this.name = 'McpClientError'
    this.code = code
    this.data = data
  }
}

/** 页面侧看到的 Web IDE MCP 客户端。 */
export interface WorkspaceMcpClient {
  connect(): Promise<McpInitializeResult>
  listTools(): Promise<McpTool[]>
  callTool(name: string, args?: Record<string, unknown>): Promise<McpToolResult>
  ping(): Promise<void>
  disconnect(): void
}
