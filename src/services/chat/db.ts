import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { APP_MODE } from '../mode.js'
import {
  decryptJsonBytes,
  decryptRawBytes,
  encryptJsonBytes,
  encryptRawBytes,
  type SealedBytes,
} from '../vault/crypto.js'
import { getDataKey } from '../vault/store.js'
import { toSessionSummary, type Session, type SessionSummary } from './types.js'
import type { AgentToolTrace } from '../agent/trace.js'

/** IndexedDB 存储结构版本；新增或调整存储、索引时递增。 */
const DB_VERSION = 12

/** 每种模式一个独立数据库；经典界面沿用原来的 chat-demo。 */
const DB_NAME = APP_MODE === 'legacy' ? 'chat-demo' : `chat-demo-${APP_MODE}`

/** 探索模式：所有会话、摘要、原件用 Vault DEK 加密后写入。 */
const VAULTED = APP_MODE === 'explore'

/** 文件原件按附件的本地 id 存储，所有引用同一 id 的消息共用一份；用于缩略图、打开查看，以及没有 serverId 时补传。 */
export type StoredFile = {
  id: string
  blob: Blob
}

/** 文件引用留在摘要中，删除会话时通过索引判断原件是否仍被引用。 */
type StoredSessionSummary = SessionSummary & { fileIds: string[] }

interface ChatDB extends DBSchema {
  /** 当前使用的会话，界面读写都在这里 */
  sessions: { key: string; value: Session }
  sessionSummaries: {
    key: string
    value: StoredSessionSummary
    indexes: { fileIds: string }
  }
  /** 当前使用的文件原件 */
  files: { key: string; value: StoredFile }
  /** 完整工具历史：独立于 Session.messages 的调试轨迹，按回复 id 存储并按会话索引 */
  toolRuns: {
    key: string
    value: AgentToolTrace
    indexes: { sessionId: string }
  }
  /**
   * 历史导入的暂存：导入过程中会话与原件只写入这两个存储，`sessions` / `files` 保持不变；
   * 全部校验通过后在一个事务中替换正式数据并清空暂存，失败时只清空暂存。
   */
  sessionsStaging: { key: string; value: Session }
  filesStaging: { key: string; value: StoredFile }
}

type SealedEnvelope = {
  __vault: 1
  id: string
  sealed: SealedBytes
}

const isSealedEnvelope = (value: unknown): value is SealedEnvelope => {
  if (!value || typeof value !== 'object') {
    return false
  }
  const record = value as { __vault?: unknown; id?: unknown; sealed?: unknown }
  const sealed = record.sealed as Partial<SealedBytes> | undefined
  return (
    record.__vault === 1 &&
    typeof record.id === 'string' &&
    !!sealed &&
    sealed.iv instanceof Uint8Array &&
    sealed.data instanceof ArrayBuffer
  )
}

const requireDataKey = (): CryptoKey | null => {
  if (!VAULTED) {
    return null
  }
  const key = getDataKey()
  if (!key) {
    throw new Error('Exploration vault is locked.')
  }
  return key
}

const sealSession = async (session: Session): Promise<Session> => {
  const key = requireDataKey()
  if (!key) {
    return session
  }
  const sealed = await encryptJsonBytes(key, session)
  return { __vault: 1, id: session.id, sealed } as unknown as Session
}

const openSession = async (record: Session): Promise<Session> => {
  const key = requireDataKey()
  if (!key) {
    return record
  }
  if (!isSealedEnvelope(record)) {
    throw new Error('Not an encrypted vault session record.')
  }
  return decryptJsonBytes<Session>(key, record.sealed)
}

const sealSummary = async (summary: StoredSessionSummary): Promise<StoredSessionSummary> => {
  const key = requireDataKey()
  if (!key) {
    return summary
  }
  const sealed = await encryptJsonBytes(key, summary)
  return {
    __vault: 1,
    id: summary.id,
    fileIds: summary.fileIds,
    sealed,
  } as unknown as StoredSessionSummary
}

const openSummary = async (record: StoredSessionSummary): Promise<StoredSessionSummary> => {
  const key = requireDataKey()
  if (!key) {
    return record
  }
  if (!isSealedEnvelope(record)) {
    throw new Error('Not an encrypted vault session summary.')
  }
  return decryptJsonBytes<StoredSessionSummary>(key, record.sealed)
}

const sealToolTrace = async (trace: AgentToolTrace): Promise<AgentToolTrace> => {
  const key = requireDataKey()
  if (!key) {
    return trace
  }
  const sealed = await encryptJsonBytes(key, trace)
  return {
    __vault: 1,
    id: trace.id,
    sessionId: trace.sessionId,
    sealed,
  } as unknown as AgentToolTrace
}

const openToolTrace = async (record: AgentToolTrace): Promise<AgentToolTrace> => {
  const key = requireDataKey()
  if (!key) {
    return record
  }
  if (!isSealedEnvelope(record)) {
    throw new Error('Not an encrypted vault tool trace record.')
  }
  return decryptJsonBytes<AgentToolTrace>(key, record.sealed)
}

const sealFile = async (file: StoredFile): Promise<StoredFile> => {
  const key = requireDataKey()
  if (!key) {
    return file
  }
  const bytes = new Uint8Array(await file.blob.arrayBuffer())
  const sealed = await encryptRawBytes(key, bytes)
  return {
    __vault: 1,
    id: file.id,
    type: file.blob.type,
    sealed,
  } as unknown as StoredFile
}

const openFile = async (record: StoredFile): Promise<StoredFile> => {
  const key = requireDataKey()
  if (!key) {
    return record
  }
  if (!isSealedEnvelope(record)) {
    throw new Error('Not an encrypted vault file record.')
  }
  const envelope = record as unknown as SealedEnvelope & { type?: unknown }
  const bytes = await decryptRawBytes(key, envelope.sealed)
  const type = typeof envelope.type === 'string' ? envelope.type : ''
  return { id: envelope.id, blob: new Blob([bytes], { type }) }
}

let dbPromise: Promise<IDBPDatabase<ChatDB>> | null = null

const storedSummary = (session: Session): StoredSessionSummary => ({
  ...toSessionSummary(session),
  fileIds: [
    ...new Set(
      session.messages.flatMap((message) =>
        message.role === 'user' ? message.files.map((file) => file.id) : []
      )
    ),
  ],
})

const abortTransaction = (tx: { abort(): void }) => {
  try {
    tx.abort()
  } catch {
    // 事务已因请求失败中止。
  }
}

// 每个操作拿到连接后立即创建事务；IndexedDB 按创建顺序执行范围重叠的事务，读取总能看到之前发起的写入。
const getDB = () =>
  (dbPromise ??= openDB<ChatDB>(DB_NAME, DB_VERSION, {
    upgrade(db, _oldVersion, _newVersion, tx) {
      // 初始化当前格式需要的存储与索引，不迁移旧消息。
      for (const name of ['sessions', 'files', 'sessionsStaging', 'filesStaging'] as const) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: 'id' })
        }
      }
      const summaries = db.objectStoreNames.contains('sessionSummaries')
        ? tx.objectStore('sessionSummaries')
        : db.createObjectStore('sessionSummaries', { keyPath: 'id' })
      if (!summaries.indexNames.contains('fileIds')) {
        summaries.createIndex('fileIds', 'fileIds', { multiEntry: true })
      }
      const toolRuns = db.objectStoreNames.contains('toolRuns')
        ? tx.objectStore('toolRuns')
        : db.createObjectStore('toolRuns', { keyPath: 'id' })
      if (!toolRuns.indexNames.contains('sessionId')) {
        toolRuns.createIndex('sessionId', 'sessionId')
      }
    },
  }).catch((error: unknown) => {
    // 打开失败后允许界面重试，避免一直复用已拒绝的 Promise。
    dbPromise = null
    throw error
  }))

export const loadSessionSummaries = async (): Promise<SessionSummary[]> => {
  const records = await (await getDB()).getAll('sessionSummaries')
  const opened = await Promise.all(records.map((record) => openSummary(record)))
  return opened.map(toSessionSummary)
}

export const loadSession = async (id: string): Promise<Session | undefined> => {
  const record = await (await getDB()).get('sessions', id)
  return record ? openSession(record) : undefined
}

export const saveSession = async (session: Session, files: StoredFile[] = []): Promise<void> => {
  const summary = storedSummary(session)
  const [sealedSession, sealedSummary, sealedFiles] = await Promise.all([
    sealSession(session),
    sealSummary(summary),
    Promise.all(files.map(sealFile)),
  ])
  const tx = (await getDB()).transaction(['sessions', 'sessionSummaries', 'files'], 'readwrite')
  await Promise.all([
    (async () => {
      try {
        for (const file of sealedFiles) {
          await tx.objectStore('files').put(file)
        }
        await tx.objectStore('sessions').put(sealedSession)
        await tx.objectStore('sessionSummaries').put(sealedSummary)
      } catch (error) {
        abortTransaction(tx)
        throw error
      }
    })(),
    tx.done,
  ])
}

/** 未打开的会话也可重命名，只读取该会话，更新详情和列表。 */
export const renameSession = async (id: string, title: string): Promise<void> => {
  const session = await loadSession(id)
  if (!session) {
    return
  }
  session.title = title
  const sealedSession = await sealSession(session)
  const sealedSummary = await sealSummary(storedSummary(session))
  const tx = (await getDB()).transaction(['sessions', 'sessionSummaries'], 'readwrite')
  await Promise.all([
    tx.objectStore('sessions').put(sealedSession),
    tx.objectStore('sessionSummaries').put(sealedSummary),
    tx.done,
  ])
}

/** 删除会话，仅清理已无会话引用的本地原件；远端文件不删。 */
export const deleteSession = async (sessionId: string): Promise<void> => {
  const tx = (await getDB()).transaction(
    ['sessions', 'sessionSummaries', 'files', 'toolRuns'],
    'readwrite'
  )
  await Promise.all([
    (async () => {
      try {
        const summaries = tx.objectStore('sessionSummaries')
        const summary = await summaries.get(sessionId)
        await tx.objectStore('sessions').delete(sessionId)
        await summaries.delete(sessionId)
        const traces = tx.objectStore('toolRuns')
        for (const key of await traces.index('sessionId').getAllKeys(sessionId)) {
          await traces.delete(key)
        }
        for (const id of summary?.fileIds ?? []) {
          if ((await summaries.index('fileIds').count(id)) === 0) {
            await tx.objectStore('files').delete(id)
          }
        }
      } catch (error) {
        abortTransaction(tx)
        throw error
      }
    })(),
    tx.done,
  ])
}

const putFiles = async (store: 'files' | 'filesStaging', files: StoredFile[]): Promise<void> => {
  const sealed = await Promise.all(files.map(sealFile))
  const tx = (await getDB()).transaction(store, 'readwrite')
  await Promise.all([...sealed.map((file) => tx.store.put(file)), tx.done])
}

export const saveFiles = (files: StoredFile[]): Promise<void> => putFiles('files', files)

export const loadFile = async (id: string): Promise<Blob | undefined> => {
  const record = await (await getDB()).get('files', id)
  if (!record) {
    return undefined
  }
  return (await openFile(record)).blob
}

/** 清空导入暂存：开始导入前清除上次中断（如关闭页面）遗留的数据，导入失败后清除本次写入。 */
export const clearStaging = async (): Promise<void> => {
  const tx = (await getDB()).transaction(['sessionsStaging', 'filesStaging'], 'readwrite')
  await Promise.all([
    tx.objectStore('sessionsStaging').clear(),
    tx.objectStore('filesStaging').clear(),
    tx.done,
  ])
}

export const addStagingSession = async (session: Session): Promise<void> => {
  const sealed = await sealSession(session)
  await (await getDB()).add('sessionsStaging', sealed)
}

export const saveStagingFiles = (files: StoredFile[]): Promise<void> =>
  putFiles('filesStaging', files)

/** 图片位于会话 JSON 之后；全部读完后回填具体 MIME，保留归档给出的 isImage 标识。 */
export const updateStagingFileTypes = async (types: ReadonlyMap<string, string>): Promise<void> => {
  const db = await getDB()
  const records = await db.getAll('sessionsStaging')
  const updated: Session[] = []
  for (const record of records) {
    const session = await openSession(record)
    let changed = false
    for (const message of session.messages) {
      if (message.role !== 'user') {
        continue
      }
      for (const file of message.files) {
        const type = types.get(file.id) ?? ''
        if (file.mimeType !== type) {
          file.mimeType = type
          changed = true
        }
      }
    }
    if (changed) {
      updated.push(await sealSession(session))
    }
  }
  if (updated.length === 0) {
    return
  }
  const tx = db.transaction('sessionsStaging', 'readwrite')
  await Promise.all([...updated.map((session) => tx.store.put(session)), tx.done])
}

/**
 * 导入完成后用暂存替换正式数据：同一事务中替换会话、摘要和原件，并清空暂存。
 * 解密与加密在事务外完成；事务内只做 IndexedDB 请求，避免事务因 await 加密而提前提交。
 */
export const commitStaging = async (): Promise<SessionSummary[]> => {
  const db = await getDB()
  const stagingSessions = await db.getAll('sessionsStaging')
  const opened = await Promise.all(stagingSessions.map((record) => openSession(record)))
  const sealedSummaries = await Promise.all(
    opened.map((session) => sealSummary(storedSummary(session)))
  )
  const summaries = opened.map(toSessionSummary)

  const tx = db.transaction(
    ['sessions', 'sessionSummaries', 'files', 'sessionsStaging', 'filesStaging', 'toolRuns'],
    'readwrite'
  )
  try {
    await tx.objectStore('sessions').clear()
    await tx.objectStore('sessionSummaries').clear()
    await tx.objectStore('files').clear()
    // 导入归档不含工具轨迹；整体替换历史时同时清掉旧轨迹，避免留下孤立记录
    await tx.objectStore('toolRuns').clear()
    for (const record of stagingSessions) {
      await tx.objectStore('sessions').put(record)
    }
    for (const summary of sealedSummaries) {
      await tx.objectStore('sessionSummaries').put(summary)
    }
    for (
      let cursor = await tx.objectStore('filesStaging').openCursor();
      cursor;
      cursor = await cursor.continue()
    ) {
      await tx.objectStore('files').put(cursor.value)
    }
    await tx.objectStore('sessionsStaging').clear()
    await tx.objectStore('filesStaging').clear()
    await tx.done
  } catch (error) {
    abortTransaction(tx)
    throw error
  }
  return summaries
}

// ---------- 完整工具历史（独立存储，不进入聊天消息模型） ----------

export const saveToolTrace = async (trace: AgentToolTrace): Promise<void> => {
  const sealed = await sealToolTrace(trace)
  await (await getDB()).put('toolRuns', sealed)
}

export const loadToolTrace = async (id: string): Promise<AgentToolTrace | undefined> => {
  const record = await (await getDB()).get('toolRuns', id)
  return record ? openToolTrace(record) : undefined
}

/** 按会话列出工具轨迹；不传 sessionId 时返回全部，按更新时间倒序。 */
export const listToolTraces = async (sessionId?: string): Promise<AgentToolTrace[]> => {
  const db = await getDB()
  const records = sessionId
    ? await db.getAllFromIndex('toolRuns', 'sessionId', sessionId)
    : await db.getAll('toolRuns')
  const opened = await Promise.all(records.map((record) => openToolTrace(record)))
  return opened.sort((a, b) => b.updatedAt - a.updatedAt)
}

/** 本地存储失败不打断对话，只在控制台留痕 */
export const reportStorageError = (action: string) => (error: unknown) => {
  // eslint-disable-next-line no-console
  console.error(`[storage] ${action} failed`, error)
}
