import { create } from 'zustand'
import { useSettings } from '../../services/settings.js'

/**
 * 设置弹窗分组。基础分组只有「通用」「数据」；
 * 其余合并为：模型与推理 / 提示词与越狱 / 搜索投毒 / 记忆 / 附件 / 工作区 / 统计 / 偏好与用量 / 关于与更新。
 */
export type SettingsSection =
  | 'general'
  | 'data'
  | 'model'
  | 'prompt'
  | 'poison'
  | 'memory'
  | 'attachments'
  | 'workspace'
  | 'stats'
  | 'preferences'
  | 'about'

/** 设置弹窗：侧边栏底部、没有 API Key 时的操作与 401 提示都可以打开；section 为打开时选中的分组 */
export const useSettingsDialog = create(() => ({
  open: false,
  section: 'general' as SettingsSection,
}))

export const openSettings = (section: SettingsSection) =>
  useSettingsDialog.setState({ open: true, section })

export const closeSettings = () => useSettingsDialog.setState({ open: false })

/** 没有可用凭据时打开设置并选中「数据管理」，返回是否已配置 */
export const ensureApiKey = () => {
  const { apiKey, apiProvider } = useSettings.getState()
  if (apiKey) {
    return true
  }
  // Bridge 模式的 Key 在扩展里，扩展 ID 可留空自动发现
  if (apiProvider === 'opencode-bridge') {
    return true
  }
  openSettings('data')
  return false
}
