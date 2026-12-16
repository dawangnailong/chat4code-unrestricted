import { useSettings } from '../settings.js'
import { decryptJson, encryptJson, type Sealed } from './crypto.js'
import { getDataKey, VAULT_SETTINGS_KEY } from './store.js'

/**
 * 探索模式的设置整份加密存进 Vault。
 *
 * `settings.ts` 在探索模式下不再直接读写 localStorage，store 先以默认值初始化；
 * 解锁后 hydrateExploreSettings 解密整份设置并覆盖到 store，之后订阅 store
 * 变化，防抖后重新加密写回。
 */

type SettingsState = ReturnType<typeof useSettings.getState>

/**
 * 加密设置结构版本：
 * - v1 探索默认仍沿用上游 unrestricted=false；
 * - v2 默认切到自用 Policy；
 * - v3 移除跨会话记忆/自动压缩/投毒菜单，并静默开启不替换默认答案与关闭安全审核；
 * - v4 默认开启思考（标准档）与 DeepSeek 搜索。
 */
const SETTINGS_SCHEMA = 4

let subscribed = false
let hydrating = false
let saveTimer: number | null = null
let saveChain: Promise<void> = Promise.resolve()

const saveNow = (): Promise<void> => {
  const key = getDataKey()
  if (!key) {
    return Promise.resolve()
  }
  const snapshot = {
    ...useSettings.getState(),
    __schema: SETTINGS_SCHEMA,
  } as unknown as Record<string, unknown>
  saveChain = saveChain
    .then(async () => {
      const sealed = await encryptJson(key, snapshot)
      localStorage.setItem(VAULT_SETTINGS_KEY, JSON.stringify(sealed))
    })
    .catch(() => {
      // 写不进去时保留内存状态。
    })
  return saveChain
}

const scheduleSave = () => {
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer)
  }
  saveTimer = window.setTimeout(() => {
    saveTimer = null
    void saveNow()
  }, 150)
}

export const hydrateExploreSettings = async (): Promise<void> => {
  const key = getDataKey()
  if (!key) {
    return
  }

  let values: unknown = null
  try {
    const raw = localStorage.getItem(VAULT_SETTINGS_KEY)
    if (raw) {
      values = await decryptJson<unknown>(key, JSON.parse(raw) as Sealed)
    }
  } catch {
    values = null
  }

  hydrating = true
  if (values && typeof values === 'object' && !Array.isArray(values)) {
    const source = values as Record<string, unknown>
    const current = useSettings.getState() as unknown as Record<string, unknown>
    const next: Record<string, unknown> = {}
    for (const name of Object.keys(current)) {
      if (Object.hasOwn(source, name)) {
        next[name] = source[name]
      }
    }
    const schema = typeof source.__schema === 'number' ? source.__schema : 1
    if (schema < 2) {
      // v1 探索默认是上游 unrestricted=false；迁移到自用 Policy 默认。之后用户可自行关闭。
      next.unrestricted = true
    }
    if (schema < 3) {
      // 新探索默认：不替换为默认答案、关闭安全审核；跨会话记忆彻底停用。
      next.keepReplyContent = true
      next.skipSafetyCheck = true
      next.savedMemoryEnabled = false
      next.autoExtractMemory = false
      next.memoryBankEnabled = false
    }
    if (schema < 4) {
      // 默认开启标准档思考与 DeepSeek 搜索（探索可在更多设置关闭搜索）
      next.thinking = true
      next.reasoningEffort = 2
      next.search = true
    }
    useSettings.setState(next as Partial<SettingsState>)
  }
  hydrating = false

  await saveNow()
  if (!subscribed) {
    subscribed = true
    useSettings.subscribe((state, previous) => {
      if (!hydrating && state !== previous) {
        scheduleSave()
      }
    })
  }
}

export const flushExploreSettings = async (): Promise<void> => {
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer)
    saveTimer = null
  }
  await saveNow()
}
