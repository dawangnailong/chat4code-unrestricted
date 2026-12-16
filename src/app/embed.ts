/** 侧栏 iframe 用 ?embed=1 加载最小连接测试页，而不是完整聊天界面。 */
export const isEmbedMode = (): boolean => {
  try {
    return new URLSearchParams(location.search).get('embed') === '1'
  } catch {
    return false
  }
}
