import { create } from 'zustand'
import { APP_MODE } from '../mode.js'
import { setApiProvider, setOpenCodeBridgeEnabled, useSettings } from '../settings.js'
import { getBridgeTransport, listBridgeModels, probeBridgeRelay } from './bridge.js'

export type OpenCodeBridgeAutoStatus = 'idle' | 'checking' | 'ready' | 'missing' | 'error'

type OpenCodeBridgeAutoState = {
  status: OpenCodeBridgeAutoStatus
  /** 连接失败时的原始说明，供设置页展示 */
  detail: string | null
  transport: 'direct' | 'relay' | null
}

/** 自动检查 OpenCode Bridge 的共享状态（守护/探索共用；经典界面不参与自动切换）。 */
export const useOpenCodeBridgeAuto = create<OpenCodeBridgeAutoState>(() => ({
  status: 'idle',
  detail: null,
  transport: null,
}))

let running: Promise<void> | null = null

const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

/**
 * 自动检查 OpenCode Bridge：
 * 1. 通过 content-script 中继探测扩展是否在当前页面可用；
 * 2. 尝试连接并拉取模型目录（同时校验 Origin 白名单与扩展内配置）；
 * 3. 可用则把推理 provider 拨到 opencode-bridge，不可用则回退 DeepSeek API。
 * 只在非经典界面运行；设置页与 App 启动都会触发，同一时刻只跑一次。
 */
export const checkOpenCodeBridge = (): Promise<void> => {
  if (APP_MODE === 'legacy') {
    return Promise.resolve()
  }
  if (running) {
    return running
  }
  running = (async () => {
    useOpenCodeBridgeAuto.setState({ status: 'checking', detail: null, transport: null })
    let found = false
    try {
      found = await probeBridgeRelay(1000)
    } catch {
      found = false
    }
    if (!found) {
      useOpenCodeBridgeAuto.setState({ status: 'missing', detail: null, transport: null })
      if (useSettings.getState().apiProvider !== 'deepseek') {
        setApiProvider('deepseek')
      }
      return
    }
    try {
      const extensionId = useSettings.getState().bridgeExtensionId
      await listBridgeModels(extensionId)
      useOpenCodeBridgeAuto.setState({
        status: 'ready',
        detail: null,
        transport: getBridgeTransport(),
      })
      // 检测到后按设置里的启用偏好决定是否拨到 OpenCode Bridge；设置页可用同样的开关确认
      const target = useSettings.getState().openCodeBridgeEnabled
        ? 'opencode-bridge'
        : 'deepseek'
      if (useSettings.getState().apiProvider !== target) {
        setApiProvider(target)
      }
    } catch (error) {
      useOpenCodeBridgeAuto.setState({
        status: 'error',
        detail: describeError(error),
        transport: null,
      })
      // 扩展在但连接/配置失败时回退 DeepSeek，避免聊天请求直接失败
      if (useSettings.getState().apiProvider !== 'deepseek') {
        setApiProvider('deepseek')
      }
    }
  })().finally(() => {
    running = null
  })
  return running
}

/** 设置页开关：用户确认是否启用 OpenCode Bridge 推理服务，并立即切换 provider */
export const setOpenCodeBridgePreference = (enabled: boolean): void => {
  setOpenCodeBridgeEnabled(enabled)
  if (!enabled) {
    if (useSettings.getState().apiProvider !== 'deepseek') {
      setApiProvider('deepseek')
    }
    return
  }
  if (useOpenCodeBridgeAuto.getState().status === 'ready') {
    if (useSettings.getState().apiProvider !== 'opencode-bridge') {
      setApiProvider('opencode-bridge')
    }
  }
}
