import { APP_MODE, type AppMode } from './mode.js'
import { useSettings } from './settings.js'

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
  }
}

/**
 * 浏览器控制台辅助：
 * - `window.__chat4codeExportSettings()` 返回对象；
 * - `window.__chat4codeExportSettingsJson()` 返回格式化 JSON（可直接 copy）。
 * 探索模式需解锁进入 App 后才安装；会按当前模式分别导出守护 / 探索配置。
 */
export const installSettingsProfileHelper = () => {
  if (typeof window === 'undefined') {
    return
  }
  window.__chat4codeExportSettings = exportSettingsProfile
  window.__chat4codeExportSettingsJson = () => JSON.stringify(exportSettingsProfile(), null, 2)
}
