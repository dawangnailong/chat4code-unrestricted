import { createVault, isVaultMeta, unwrapVault, type VaultMeta } from './crypto.js'

/**
 * 探索 Vault 的元数据与内存密钥。
 *
 * 元数据（盐、KDF 参数、包裹后的 DEK）是明文，可以放 localStorage；
 * 密文可以留在共享源，抹除只需要删掉元数据和内存密钥。
 */

export const VAULT_META_KEY = 'chat-demo:explore:vault'
export const VAULT_SETTINGS_KEY = 'chat-demo:explore:vault:settings'
export const VAULT_AUX_KEY = 'chat-demo:explore:vault:aux'
export const EXPLORE_STORAGE_PREFIX = 'chat-demo:explore:'
const EXPLORE_DB_NAME = 'chat-demo-explore'

let dataKey: CryptoKey | null = null

export class VaultError extends Error {
  readonly code: 'WRONG_PASSWORD' | 'NO_VAULT' | 'LOCKED'

  constructor(code: 'WRONG_PASSWORD' | 'NO_VAULT' | 'LOCKED') {
    const messages = {
      WRONG_PASSWORD: 'Incorrect vault password.',
      NO_VAULT: 'No exploration vault exists.',
      LOCKED: 'The exploration vault is locked.',
    }
    super(messages[code])
    this.name = 'VaultError'
    this.code = code
  }
}

export const getDataKey = (): CryptoKey | null => dataKey

export const readVaultMeta = (): VaultMeta | null => {
  try {
    const raw = localStorage.getItem(VAULT_META_KEY)
    if (!raw) {
      return null
    }
    const parsed: unknown = JSON.parse(raw)
    return isVaultMeta(parsed) ? parsed : null
  } catch {
    return null
  }
}

export const hasVault = (): boolean => readVaultMeta() !== null

export const isUnlocked = (): boolean => dataKey !== null

const deleteExploreDatabase = (): Promise<void> =>
  new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve()
        return
      }
      const request = indexedDB.deleteDatabase(EXPLORE_DB_NAME)
      request.onsuccess = () => resolve()
      request.onerror = () => resolve()
      request.onblocked = () => resolve()
    } catch {
      resolve()
    }
  })

/** 删除探索模式的全部本地数据；密文即使因连接占用暂时残留，也失去密钥。 */
export const clearExploreData = async (): Promise<void> => {
  dataKey = null
  try {
    const keys: string[] = []
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (key?.startsWith(EXPLORE_STORAGE_PREFIX)) {
        keys.push(key)
      }
    }
    for (const key of keys) {
      localStorage.removeItem(key)
    }
  } catch {
    // localStorage unavailable
  }
  await deleteExploreDatabase()
}

/** 首次创建：先清掉旧的探索数据，再写新 Vault 元数据。 */
export const setupVault = async (password: string): Promise<void> => {
  await clearExploreData()
  const { meta, key } = await createVault(password)
  localStorage.setItem(VAULT_META_KEY, JSON.stringify(meta))
  dataKey = key
}

export const unlockVault = async (password: string): Promise<void> => {
  const meta = readVaultMeta()
  if (!meta) {
    throw new VaultError('NO_VAULT')
  }
  try {
    dataKey = await unwrapVault(meta, password)
  } catch {
    dataKey = null
    throw new VaultError('WRONG_PASSWORD')
  }
}

export const lockVault = (): void => {
  dataKey = null
}

export const wipeVault = async (): Promise<void> => {
  await clearExploreData()
  await deleteExploreDatabase()
}
