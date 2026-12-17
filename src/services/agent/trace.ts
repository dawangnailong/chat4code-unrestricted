import type {
  AssistantBlockParam,
  MessageUsage,
  StopReason,
  ToolResultBlockParam,
} from '../api/types.js'
import type { ReplyStatus } from '../chat/types.js'
import type { AgentToolCall } from './transcript.js'

/**
 * 完整工具历史（独立于聊天消息模型）。
 *
 * 只在发生过客户端工具调用的回合里生成，写入 IndexedDB 的独立 `toolRuns` 存储：
 * 不进 Session.messages、不进入后续请求上下文、也不随历史归档导出。
 * 探索模式的 Vault 会把它和会话一起加密；删除会话或替换历史时一并清理。
 */

export type AgentToolTraceRound = {
  /** 本回合中的第几轮 assistant 响应（从 0 开始） */
  round: number
  startedAt: number
  endedAt?: number
  /** 服务端原始内容块：正文、带签名的思考、tool_use */
  assistant: AssistantBlockParam[]
  stopReason?: StopReason
  usage?: MessageUsage
  /** 本轮模型发起的客户端工具调用 */
  toolCalls?: AgentToolCall[]
  /** 对应的工具结果块；顺序与 toolCalls 一致 */
  results?: ToolResultBlockParam[]
}

export type AgentToolTrace = {
  /** 对应 AssistantMessage.id，同时作为存储主键 */
  id: string
  sessionId: string
  createdAt: number
  updatedAt: number
  model: string
  status: ReplyStatus
  stopReason?: StopReason
  rounds: AgentToolTraceRound[]
}

export const createAgentToolTrace = (
  id: string,
  sessionId: string,
  model: string
): AgentToolTrace => {
  const now = Date.now()
  return {
    id,
    sessionId,
    createdAt: now,
    updatedAt: now,
    model,
    status: 'streaming',
    rounds: [],
  }
}
