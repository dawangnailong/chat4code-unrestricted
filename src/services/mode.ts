/**
 * 应用模式。每种模式有自己的设置命名空间和聊天数据库：
 *
 * - guard：守护，严格配置；
 * - explore：探索，独立配置与聊天数据；
 * - legacy：完整旧界面，沿用原来的 chat-demo:* 键和 chat-demo 数据库。
 *
 * 模式在页面加载时确定；入口页通过整页跳转切换模式，因此设置和数据库
 * 可以在模块初始化时直接选中对应命名空间，不需要运行时热切换。
 */
export type AppMode = 'guard' | 'explore' | 'legacy'

export const getAppMode = (): AppMode => {
  if (typeof location === 'undefined') {
    return 'guard'
  }
  try {
    const params = new URLSearchParams(location.search)
    if (params.get('legacy') === '1' || params.get('embed') === '1') {
      return 'legacy'
    }
    return params.get('mode') === 'explore' ? 'explore' : 'guard'
  } catch {
    return 'guard'
  }
}

export const APP_MODE: AppMode = getAppMode()

/** 生成模式内唯一的存储键；经典界面保持原来的 chat-demo:<name>。 */
export const modeKey = (name: string): string =>
  APP_MODE === 'legacy' ? `chat-demo:${name}` : `chat-demo:${APP_MODE}:${name}`
