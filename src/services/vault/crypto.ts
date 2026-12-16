/**
 * 探索 Vault 的密码学原语。
 *
 * - 口令经 PBKDF2-SHA-256（60 万次）派生 KEK；
 * - 随机 AES-256-GCM DEK 用 KEK 包裹，数据只用 DEK 加密；
 * - 抹除 = 删除包裹后的 DEK；残留密文不可解。
 *
 * 全部使用浏览器 WebCrypto，不引入第三方库。
 */

export type Sealed = {
  iv: string
  data: string
}

/** IndexedDB 里用原始字节存密文，避免 base64 膨胀。 */
export type SealedBytes = {
  iv: Uint8Array<ArrayBuffer>
  data: ArrayBuffer
}

export type VaultMeta = {
  version: 1
  kdf: 'PBKDF2-SHA-256'
  iterations: number
  salt: string
  wrapped: Sealed
}

export const VAULT_KDF_ITERATIONS = 600_000
const SALT_BYTES = 16
const IV_BYTES = 12

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export const randomBytes = (length: number): Uint8Array<ArrayBuffer> => {
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  return bytes
}

export const bytesToBase64 = (bytes: Uint8Array): string => {
  let binary = ''
  const chunk = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk))
  }
  return btoa(binary)
}

export const base64ToBytes = (value: string): Uint8Array<ArrayBuffer> => {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

const deriveKek = async (
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number
): Promise<CryptoKey> => {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

/** 生成新 Vault：返回元数据（可明文保存）和内存里的 DEK。 */
export const createVault = async (
  password: string
): Promise<{ meta: VaultMeta; key: CryptoKey }> => {
  const salt = randomBytes(SALT_BYTES)
  const kek = await deriveKek(password, salt, VAULT_KDF_ITERATIONS)
  const dek = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  )
  const rawDek = new Uint8Array(await crypto.subtle.exportKey('raw', dek))
  const iv = randomBytes(IV_BYTES)
  const wrapped = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, kek, rawDek)
  const key = await crypto.subtle.importKey('raw', rawDek, 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ])
  return {
    meta: {
      version: 1,
      kdf: 'PBKDF2-SHA-256',
      iterations: VAULT_KDF_ITERATIONS,
      salt: bytesToBase64(salt),
      wrapped: { iv: bytesToBase64(iv), data: bytesToBase64(new Uint8Array(wrapped)) },
    },
    key,
  }
}

/** 用口令解开包裹的 DEK；口令错误时 WebCrypto 抛 OperationError。 */
export const unwrapVault = async (meta: VaultMeta, password: string): Promise<CryptoKey> => {
  const salt = base64ToBytes(meta.salt)
  const kek = await deriveKek(password, salt, meta.iterations)
  const raw = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(meta.wrapped.iv) },
    kek,
    base64ToBytes(meta.wrapped.data)
  )
  return crypto.subtle.importKey('raw', new Uint8Array(raw), 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ])
}

export const isVaultMeta = (value: unknown): value is VaultMeta => {
  if (!value || typeof value !== 'object') {
    return false
  }
  const meta = value as Partial<VaultMeta>
  return (
    meta.version === 1 &&
    meta.kdf === 'PBKDF2-SHA-256' &&
    typeof meta.iterations === 'number' &&
    Number.isInteger(meta.iterations) &&
    meta.iterations > 0 &&
    typeof meta.salt === 'string' &&
    !!meta.wrapped &&
    typeof meta.wrapped.iv === 'string' &&
    typeof meta.wrapped.data === 'string'
  )
}

export const encryptJson = async <T>(key: CryptoKey, value: T): Promise<Sealed> => {
  const iv = randomBytes(IV_BYTES)
  const plaintext = encoder.encode(JSON.stringify(value))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext)
  return { iv: bytesToBase64(iv), data: bytesToBase64(new Uint8Array(data)) }
}

export const decryptJson = async <T>(key: CryptoKey, sealed: Sealed): Promise<T> => {
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(sealed.iv) },
    key,
    base64ToBytes(sealed.data)
  )
  return JSON.parse(decoder.decode(plaintext)) as T
}

export const encryptJsonBytes = async (key: CryptoKey, value: unknown): Promise<SealedBytes> => {
  const iv = randomBytes(IV_BYTES)
  const plaintext = encoder.encode(JSON.stringify(value))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext)
  return { iv, data }
}

export const decryptJsonBytes = async <T>(key: CryptoKey, sealed: SealedBytes): Promise<T> => {
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: sealed.iv },
    key,
    sealed.data
  )
  return JSON.parse(decoder.decode(plaintext)) as T
}

export const encryptRawBytes = async (key: CryptoKey, bytes: Uint8Array<ArrayBuffer>): Promise<SealedBytes> => {
  const iv = randomBytes(IV_BYTES)
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes)
  return { iv, data }
}

export const decryptRawBytes = async (key: CryptoKey, sealed: SealedBytes): Promise<Uint8Array<ArrayBuffer>> => {
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: sealed.iv },
    key,
    sealed.data
  )
  return new Uint8Array(plain)
}
