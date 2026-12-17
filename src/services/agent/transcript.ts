import type {
  AssistantBlockParam,
  MessageParam,
  MessageStreamEvent,
  ToolResultBlockParam,
} from '../api/types.js'

/**
 * 一次工具往返里的原始 assistant 内容收集器。
 *
 * 只在内存里存在：直接记录服务端流式事件下发的原始内容块（正文、带签名的思考、
 * 客户端工具调用），不经过界面回复的展示/归并逻辑，也不写进聊天记录。
 * 工具结果回传只依赖这份 append-only transcript，绝不从界面消息反推续写前缀。
 */

export type AgentToolCall = {
  /** tool_use.id，与 tool_result.tool_use_id 对应 */
  id: string
  name: string
  /** 解析后的参数；解析失败时为空对象，inputError 说明原因 */
  input: unknown
  inputError: string | null
}

type TextSlot = { type: 'text'; text: string }
type ThinkingSlot = { type: 'thinking'; thinking: string; signature: string }
type ToolSlot = {
  type: 'tool_use'
  id: string
  name: string
  /** content_block_start 里可能已经带了完整 input（非流式） */
  initialInput: unknown
  /** input_json_delta 累积的参数字符串 */
  json: string
}
type Slot = TextSlot | ThinkingSlot | ToolSlot

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const resolveToolInput = (slot: ToolSlot): { input: unknown; error: string | null } => {
  if (slot.json.trim() !== '') {
    let parsed: unknown
    try {
      parsed = JSON.parse(slot.json)
    } catch {
      return { input: {}, error: '工具参数不是有效的 JSON' }
    }
    if (!isRecord(parsed)) {
      return { input: {}, error: '工具参数必须是 JSON 对象' }
    }
    return { input: parsed, error: null }
  }
  if (isRecord(slot.initialInput)) {
    return { input: slot.initialInput, error: null }
  }
  return { input: {}, error: '工具参数必须是 JSON 对象' }
}

export type TurnSegment = {
  /** 喂入原始流式事件；必须在任何展示层变换（如搜索投毒）之前调用 */
  observe(event: MessageStreamEvent): void
  /** 本次 assistant 响应的原始内容块，按事件序号排序，可直接作为 transcript 的 assistant 消息 */
  assistantContent(): AssistantBlockParam[]
  /** 本次响应里的客户端工具调用 */
  toolCalls(): AgentToolCall[]
}

export const createTurnSegment = (): TurnSegment => {
  const slots = new Map<number, Slot>()
  const ordered = () => [...slots.entries()].sort(([a], [b]) => a - b).map(([, slot]) => slot)

  return {
    observe(event) {
      if (event.type === 'content_block_start') {
        const block = event.content_block
        if (block.type === 'text') {
          slots.set(event.index, { type: 'text', text: block.text })
        } else if (block.type === 'thinking') {
          slots.set(event.index, {
            type: 'thinking',
            thinking: block.thinking,
            signature: block.signature ?? '',
          })
        } else if (block.type === 'tool_use') {
          slots.set(event.index, {
            type: 'tool_use',
            id: block.id,
            name: block.name,
            initialInput: block.input,
            json: '',
          })
        }
        return
      }
      if (event.type !== 'content_block_delta') {
        return
      }
      const slot = slots.get(event.index)
      if (!slot) {
        return
      }
      const { delta } = event
      if (slot.type === 'text' && delta.type === 'text_delta') {
        slot.text += delta.text
      } else if (slot.type === 'thinking' && delta.type === 'thinking_delta') {
        slot.thinking += delta.thinking
      } else if (slot.type === 'thinking' && delta.type === 'signature_delta') {
        slot.signature += delta.signature
      } else if (slot.type === 'tool_use' && delta.type === 'input_json_delta') {
        slot.json += delta.partial_json
      }
    },

    assistantContent() {
      return ordered().flatMap((slot): AssistantBlockParam[] => {
        if (slot.type === 'text') {
          return slot.text === '' ? [] : [{ type: 'text', text: slot.text }]
        }
        if (slot.type === 'thinking') {
          return [
            {
              type: 'thinking',
              thinking: slot.thinking,
              signature: slot.signature,
            },
          ]
        }
        const { input } = resolveToolInput(slot)
        return [{ type: 'tool_use', id: slot.id, name: slot.name, input }]
      })
    },

    toolCalls() {
      return ordered().flatMap((slot): AgentToolCall[] => {
        if (slot.type !== 'tool_use') {
          return []
        }
        const { input, error } = resolveToolInput(slot)
        return [{ id: slot.id, name: slot.name, input, inputError: error }]
      })
    },
  }
}

/** 把同一批工具结果包成一条 user 消息；tool_result 全部排在最前面 */
export const createToolResultMessage = (
  results: ToolResultBlockParam[]
): Extract<MessageParam, { role: 'user' }> => ({
  role: 'user',
  content: results,
})
