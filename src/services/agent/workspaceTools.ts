import type { ClientToolDefinition, JsonSchema, ToolResultBlockParam } from '../api/types.js'
import {
  McpClientError,
  type McpTool,
  type McpToolResult,
  type WorkspaceMcpClient,
} from '../connectors/types.js'
import { createWorkspaceMcpClient, probeWorkspaceBridge } from '../connectors/workspaceBridge.js'
import type { AgentToolCall } from './transcript.js'

/**
 * 把 Workspace MCP（modelscope-workspace-bridge）的工具接到聊天 agent loop 上。
 *
 * 工具只在内存里注册给模型；执行结果作为 tool_result 回传，不写入聊天记录。
 * MCP 工具名会收敛到 DeepSeek 接受的 ^[a-zA-Z0-9_-]+$；调用时再映射回原名。
 */

export type WorkspaceAgentTool = {
  /** 下发给模型的合法工具名 */
  name: string
  /** MCP 服务端的原始工具名 */
  mcpName: string
  definition: ClientToolDefinition
}

export type WorkspaceAgent = {
  /** 本轮可用的客户端工具定义，与 tools 的客户端部分直接拼进请求 */
  definitions: ClientToolDefinition[]
  /** 按下发名查找执行目标 */
  byName: Map<string, WorkspaceAgentTool>
  client: WorkspaceMcpClient
}

const MAX_TOOL_NAME = 64
/** 沙盒不可用时这段时间内不再等待探测，避免每条消息都卡 1 秒以上 */
const UNAVAILABLE_RETRY_MS = 30_000
/** 单个工具结果回传的字符上限；MCP 服务端通常已截断，这里兜底防止撑爆上下文 */
const MAX_TOOL_RESULT_CHARS = 100_000

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const sanitizeSchema = (schema: unknown): JsonSchema => {
  if (!isRecord(schema)) {
    return { type: 'object', properties: {} }
  }
  const properties: Record<string, unknown> = {}
  if (isRecord(schema.properties)) {
    for (const [key, value] of Object.entries(schema.properties)) {
      if (isRecord(value)) {
        properties[key] = value
      }
    }
  }
  const result: JsonSchema = { type: 'object', properties }
  if (Array.isArray(schema.required)) {
    const required = schema.required.filter(
      (item): item is string => typeof item === 'string' && Object.hasOwn(properties, item)
    )
    if (required.length > 0) {
      result.required = required
    }
  }
  if (typeof schema.additionalProperties === 'boolean') {
    result.additionalProperties = schema.additionalProperties
  }
  return result
}

const exposedToolName = (raw: string, used: Set<string>): string => {
  let base = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, MAX_TOOL_NAME)
  if (!/^[a-zA-Z0-9_-]+$/.test(base)) {
    base = 'workspace_tool'
  }
  let candidate = base
  let suffix = 2
  while (used.has(candidate)) {
    const tail = `_${suffix}`
    candidate = `${base.slice(0, MAX_TOOL_NAME - tail.length)}${tail}`
    suffix += 1
  }
  used.add(candidate)
  return candidate
}

const toAgentTool = (tool: McpTool, used: Set<string>): WorkspaceAgentTool | null => {
  if (typeof tool.name !== 'string' || tool.name.trim() === '') {
    return null
  }
  const name = exposedToolName(tool.name, used)
  return {
    name,
    mcpName: tool.name,
    definition: {
      name,
      description:
        typeof tool.description === 'string' && tool.description.trim() !== ''
          ? tool.description
          : `Workspace tool: ${tool.name}`,
      input_schema: sanitizeSchema(tool.inputSchema),
    },
  }
}

const formatMcpResult = (result: McpToolResult): string => {
  const blocks = Array.isArray(result.content) ? result.content : []
  const text = blocks
    .map((block) => {
      if (block && typeof block.text === 'string') {
        return block.text
      }
      try {
        return JSON.stringify(block)
      } catch {
        return `[${block && typeof block.type === 'string' ? block.type : 'content'}]`
      }
    })
    .join('\n')
  const body = text === '' ? '(no output)' : text
  return body.length > MAX_TOOL_RESULT_CHARS
    ? `${body.slice(0, MAX_TOOL_RESULT_CHARS)}\n\n…（结果已截断，共 ${body.length} 字符）`
    : body
}

let cachedAgent: WorkspaceAgent | null = null
let pendingLoad: Promise<WorkspaceAgent | null> | null = null
let unavailableUntil = 0

const invalidate = (expected?: WorkspaceAgent) => {
  if (expected && cachedAgent !== expected) {
    return
  }
  const current = cachedAgent
  cachedAgent = null
  pendingLoad = null
  try {
    current?.client.disconnect()
  } catch {
    // 断开失败不影响下次重连
  }
}

const loadAgent = async (): Promise<WorkspaceAgent | null> => {
  if (cachedAgent) {
    return cachedAgent
  }
  if (Date.now() < unavailableUntil) {
    return null
  }
  let client: WorkspaceMcpClient | null = null
  try {
    const status = await probeWorkspaceBridge(2500)
    if (status !== 'connected') {
      unavailableUntil = Date.now() + UNAVAILABLE_RETRY_MS
      return null
    }
    client = createWorkspaceMcpClient()
    await client.connect()
    const list = await client.listTools()
    const used = new Set<string>()
    const tools = list.flatMap((tool) => {
      const entry = toAgentTool(tool, used)
      return entry ? [entry] : []
    })
    if (tools.length === 0) {
      client.disconnect()
      unavailableUntil = Date.now() + UNAVAILABLE_RETRY_MS
      return null
    }
    const agent: WorkspaceAgent = {
      definitions: tools.map((tool) => tool.definition),
      byName: new Map(tools.map((tool) => [tool.name, tool])),
      client,
    }
    cachedAgent = agent
    unavailableUntil = 0
    return agent
  } catch {
    try {
      client?.disconnect()
    } catch {
      // 断开失败不影响回退为普通聊天
    }
    unavailableUntil = Date.now() + UNAVAILABLE_RETRY_MS
    return null
  }
}

/**
 * 获取本轮可用的工作区工具；沙盒未连接时返回 null（正常聊天，不带工具）。
 * 发现过程只做一次并缓存；提供 signal 时可在用户停止生成后立刻放弃等待。
 */
export const getWorkspaceAgent = (signal?: AbortSignal): Promise<WorkspaceAgent | null> => {
  if (cachedAgent) {
    return Promise.resolve(cachedAgent)
  }
  if (Date.now() < unavailableUntil) {
    return Promise.resolve(null)
  }
  pendingLoad ??= loadAgent().finally(() => {
    pendingLoad = null
  })
  const load = pendingLoad
  if (!signal) {
    return load
  }
  if (signal.aborted) {
    return Promise.resolve(null)
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      signal.removeEventListener('abort', onAbort)
      resolve(null)
    }
    signal.addEventListener('abort', onAbort, { once: true })
    load.then(
      (value) => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (error) => {
        signal.removeEventListener('abort', onAbort)
        reject(error)
      }
    )
  })
}

const withAbort = <T>(promise: Promise<T>, signal: AbortSignal): Promise<T> => {
  if (signal.aborted) {
    return Promise.reject(signal.reason ?? new Error('Aborted'))
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason ?? new Error('Aborted'))
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (error) => {
        signal.removeEventListener('abort', onAbort)
        reject(error)
      }
    )
  })
}

/**
 * 执行一次客户端工具调用并返回标准 tool_result 块。
 * 参数错误、未知工具、执行失败都作为 is_error 结果回给模型，让模型自己改正；
 * 只有用户中止正在进行的调用时才抛出，交给上层按已停止收尾。
 */
export const runWorkspaceToolCall = async (
  call: AgentToolCall,
  agent: WorkspaceAgent | null,
  signal: AbortSignal
): Promise<ToolResultBlockParam> => {
  const failed = (content: string): ToolResultBlockParam => ({
    type: 'tool_result',
    tool_use_id: call.id,
    content,
    is_error: true,
  })
  if (call.inputError) {
    return failed(`工具参数错误：${call.inputError}`)
  }
  const tool = agent?.byName.get(call.name)
  if (!agent || !tool) {
    return failed(`未知或不可用的工具：${call.name}`)
  }
  if (signal.aborted) {
    throw signal.reason ?? new Error('Aborted')
  }
  try {
    const args = isRecord(call.input) ? call.input : {}
    const result = await withAbort(agent.client.callTool(tool.mcpName, args), signal)
    return {
      type: 'tool_result',
      tool_use_id: call.id,
      content: formatMcpResult(result),
      is_error: result.isError === true,
    }
  } catch (error) {
    if (signal.aborted) {
      throw error
    }
    if (error instanceof McpClientError && typeof error.code === 'string') {
      invalidate(agent)
    }
    const message = error instanceof Error ? error.message : String(error)
    return failed(`工具执行失败：${message}`)
  }
}
