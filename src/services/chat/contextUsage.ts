import { create } from 'zustand'
import type { MessageUsage } from '../api/types.js'
import { modeKey } from '../mode.js'
import { secureGetItem, secureSetItem } from '../vault/auxStorage.js'

/**
 * 上下文占用：记录每个会话最近一次请求的完整上下文大小。
 *
 * message_start 上报的 input + cache_read + cache_creation 就是本次请求真正发出去的
 * 上下文体量（含命中缓存的部分），比按字符估算准确，所以只认服务端数值。
 * 数值按会话存到 localStorage，刷新页面后仍能看到上次的占用。
 */

const WINDOW: Record<string, number> = {
  // 官方定价页标注两个模型的上下文长度均为 1M
  'deepseek-flash': 1_000_000,
  'deepseek-v4-pro': 1_000_000,
}

/** 接口没有给出上下文窗口时按 128k 兜底 */
const FALLBACK_WINDOW = 128_000

export const contextWindowFor = (model: string): number => WINDOW[model] ?? FALLBACK_WINDOW

const CACHE_KEY = modeKey('context-usage')
/** 只保留最近 200 个会话，避免键无限增长 */
const MAX_ENTRIES = 200

export type Usage = { tokens: number; at: number }
type ContextState = { byId: Record<string, Usage> }

const readCache = (): Record<string, Usage> => {
  try {
    const raw = secureGetItem(CACHE_KEY)
    if (!raw) {
      return {}
    }
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) {
      return {}
    }
    const result: Record<string, Usage> = {}
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      const entry = value as Partial<Usage> | null
      if (typeof entry?.tokens === 'number' && typeof entry.at === 'number') {
        result[id] = { tokens: entry.tokens, at: entry.at }
      }
    }
    return result
  } catch {
    return {}
  }
}

const writeCache = (byId: Record<string, Usage>) => {
  try {
    const entries = Object.entries(byId).sort((a, b) => b[1].at - a[1].at)
    secureSetItem(
      CACHE_KEY,
      JSON.stringify(Object.fromEntries(entries.slice(0, MAX_ENTRIES)))
    )
  } catch {
    // 隐私模式下写不进去也不影响本次显示
  }
}

export const useContextUsage = create<ContextState>(() => ({ byId: readCache() }))

/** 一轮请求开始时记下它的上下文大小；同一会话只保留最新值 */
export const noteContextUsage = (sessionId: string, usage: MessageUsage | undefined) => {
  if (!usage) {
    return
  }
  const tokens =
    (usage.input_tokens ?? 0) +
    (usage.cache_read_input_tokens ?? 0) +
    (usage.cache_creation_input_tokens ?? 0)
  if (tokens <= 0) {
    return
  }
  const previous = useContextUsage.getState().byId[sessionId]
  if (previous && previous.tokens === tokens) {
    return
  }
  const byId = { ...useContextUsage.getState().byId, [sessionId]: { tokens, at: Date.now() } }
  useContextUsage.setState({ byId })
  writeCache(byId)
}

/** 清除某个会话的上下文记录；不传 id 时清空全部，供统计页的「上下文统计管理」使用 */
export const clearContextUsage = (sessionId?: string) => {
  const current = useContextUsage.getState().byId
  if (sessionId === undefined) {
    useContextUsage.setState({ byId: {} })
    writeCache({})
    return
  }
  if (!Object.hasOwn(current, sessionId)) {
    return
  }
  // 用过滤重建而不是 delete：避免动态键删除把对象打进字典模式
  const byId = Object.fromEntries(Object.entries(current).filter(([id]) => id !== sessionId))
  useContextUsage.setState({ byId })
  writeCache(byId)
}

/** 上下文记录条目，按最近使用时间从新到旧 */
export const contextUsageEntries = (byId: Record<string, Usage>) =>
  Object.entries(byId)
    .map(([id, usage]) => ({ id, ...usage }))
    .sort((a, b) => b.at - a.at)
