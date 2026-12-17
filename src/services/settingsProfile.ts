import { APP_MODE, type AppMode } from './mode.js'
import { useSettings } from './settings.js'
import * as db from './chat/db.js'
import type { AgentToolTrace } from './agent/trace.js'

/** 供从 GUI 调好的配置导出为代码默认值；不含 API Key。 */
export type SettingsProfile = {
  mode: AppMode
  exportedAt: string
  settings: Record<string, unknown>
}

const EXPORT_EXCLUDED = new Set(['apiKey'])

export const exportSettingsProfile = (): SettingsProfile => {
  const state = useSettings.getState() as unknown as Record<string, unknown>
  const settings: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(state)) {
    if (!EXPORT_EXCLUDED.has(key)) {
      settings[key] = value
    }
  }
  return { mode: APP_MODE, exportedAt: new Date().toISOString(), settings }
}

declare global {
  interface Window {
    __chat4codeExportSettings?: () => SettingsProfile
    __chat4codeExportSettingsJson?: () => string
    /** 列出完整工具历史轨迹；不传 sessionId 返回全部，按更新时间倒序 */
    __chat4codeListToolTraces?: (sessionId?: string) => Promise<AgentToolTrace[]>
    /** 按回复 id 读取单条完整工具历史轨迹（探索模式会先用当前 Vault 密钥解密） */
    __chat4codeLoadToolTrace?: (replyId: string) => Promise<AgentToolTrace | undefined>
    /** 导出完整工具历史轨迹为格式化 JSON */
    __chat4codeExportToolTracesJson?: (sessionId?: string) => Promise<string>
  }
}

/**
 * 浏览器控制台辅助：
 * - `window.__chat4codeExportSettings()` 返回对象；
 * - `window.__chat4codeExportSettingsJson()` 返回格式化 JSON（可直接 copy）；
 * - `await window.__chat4codeListToolTraces()` / `__chat4codeLoadToolTrace(id)` /
 *   `copy(await window.__chat4codeExportToolTracesJson())` 查看独立存储的完整工具历史。
 * 探索模式需解锁进入 App 后才安装；会按当前模式分别导出守护 / 探索配置与轨迹。
 */
export const installSettingsProfileHelper = () => {
  if (typeof window === 'undefined') {
    return
  }
  window.__chat4codeExportSettings = exportSettingsProfile
  window.__chat4codeExportSettingsJson = () => JSON.stringify(exportSettingsProfile(), null, 2)
  window.__chat4codeListToolTraces = (sessionId?: string) => db.listToolTraces(sessionId)
  window.__chat4codeLoadToolTrace = (replyId: string) => db.loadToolTrace(replyId)
  window.__chat4codeExportToolTracesJson = async (sessionId?: string) =>
    JSON.stringify(await db.listToolTraces(sessionId), null, 2)
}
