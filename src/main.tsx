import { createRoot } from 'react-dom/client'
import { isEmbedMode } from './app/embed.js'
import { setupTheme } from './app/theme.js'
import { ensureKatex } from './services/markdown/katex.js'
import { hydrateWorkspace, refreshWorkspaceQuota } from './services/workspace/store.js'
import { APP_MODE } from './services/mode.js'
import './app/theme.css'
import './app/global.css'

ensureKatex()
setupTheme()
// 工作区仅经典界面保留；守护/探索不再挂载本地 OPFS 工作区
if (APP_MODE === 'legacy') {
  void hydrateWorkspace()
  void refreshWorkspaceQuota()
}

const params = new URLSearchParams(location.search)
const mode = params.get('mode')

// 探索模式必须等 Vault 解锁后才能加载聊天模块，因此这里统一按需加载根组件。
const loadRoot = async () => {
  if (isEmbedMode()) {
    const { EmbedApp } = await import('./app/EmbedApp.js')
    return EmbedApp
  }
  if (params.get('legacy') === '1' || mode === 'guard') {
    const { App } = await import('./app/App.js')
    return App
  }
  if (mode === 'explore') {
    const { ExploreGate } = await import('./components/vault/ExploreGate.js')
    return ExploreGate
  }
  const { ModeEntry } = await import('./shell/ModeEntry.js')
  return ModeEntry
}

void loadRoot().then((Root) => {
  createRoot(document.getElementById('root') as HTMLElement).render(<Root />)
})
