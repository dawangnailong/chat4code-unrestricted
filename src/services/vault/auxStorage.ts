import { decryptJson, encryptJson, type Sealed } from './crypto.js'
import { getDataKey, VAULT_AUX_KEY } from './store.js'

/**
 * 探索模式下的小型 localStorage（记忆、记忆库、上下文占用、用量账本）的加密层。
 *
 * 非探索模式直接读写 localStorage；探索模式在解锁后把整份键值解密进内存，
 * 写入时防抖整份重新加密。模块要等解锁、loadAuxStorage 完成后才加载，
 * 这样各模块在导入时读取到的是已经解锁的数据。
 */

let auxMap = new Map<string, string>()
let loaded = false
let saveTimer: number | null = null
let saveChain: Promise<void> = Promise.resolve()

export const loadAuxStorage = async (): Promise<void> => {
  auxMap = new Map()
  const key = getDataKey()
  if (!key) {
    loaded = false
    return
  }
  try {
    const raw = localStorage.getItem(VAULT_AUX_KEY)
    if (raw) {
      const sealed = JSON.parse(raw) as Sealed
      const data = await decryptJson<Record<string, unknown>>(key, sealed)
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        for (const [name, value] of Object.entries(data)) {
          if (typeof value === 'string') {
            auxMap.set(name, value)
          }
        }
      }
    }
    loaded = true
  } catch {
    auxMap = new Map()
    loaded = false
  }
}

const persistAux = (): Promise<void> => {
  const key = getDataKey()
  if (!key) {
    return Promise.resolve()
  }
  const snapshot = Object.fromEntries(auxMap)
  saveChain = saveChain
    .then(async () => {
      const sealed = await encryptJson(key, snapshot)
      localStorage.setItem(VAULT_AUX_KEY, JSON.stringify(sealed))
    })
    .catch(() => {
      // 配额或隐私模式失败时只保留内存。
    })
  return saveChain
}

const scheduleSave = () => {
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer)
  }
  saveTimer = window.setTimeout(() => {
    saveTimer = null
    void persistAux()
  }, 120)
}

export const flushAuxStorage = async (): Promise<void> => {
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer)
    saveTimer = null
  }
  await persistAux()
}

export const clearAuxMemory = (): void => {
  auxMap = new Map()
  loaded = false
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer)
    saveTimer = null
  }
}

export const isAuxLoaded = (): boolean => loaded

export const secureGetItem = (key: string): string | null => {
  if (key.startsWith('chat-demo:explore:')) {
    return auxMap.get(key) ?? null
  }
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export const secureSetItem = (key: string, value: string): void => {
  if (key.startsWith('chat-demo:explore:')) {
    if (!loaded) {
      return
    }
    auxMap.set(key, value)
    scheduleSave()
    return
  }
  try {
    localStorage.setItem(key, value)
  } catch {
    // 存储不可用时只保留内存状态
  }
}

export const secureRemoveItem = (key: string): void => {
  if (key.startsWith('chat-demo:explore:')) {
    if (!loaded) {
      return
    }
    auxMap.delete(key)
    scheduleSave()
    return
  }
  try {
    localStorage.removeItem(key)
  } catch {
    // ignore
  }
}
