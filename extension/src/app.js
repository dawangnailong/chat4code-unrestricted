/*
 * chat4code Workspace MCP — extension page bridge.
 *
 * This page is the only extension surface that talks to the web IDE MCP server
 * (modelscope-workspace-bridge). It hosts the chat4code page in an iframe and
 * forwards JSON-RPC messages from the page to the MCP server extension using
 * extension-to-extension messaging. There is no background worker.
 */

;(() => {
  'use strict'

  const api = globalThis.browser ?? globalThis.chrome
  const isPromiseApi = typeof globalThis.browser !== 'undefined'
  const CHANNEL = 'chat4code:msc'
  const SERVER_KEY = 'chat4code:workspace:server-id'
  const APP_KEY = 'chat4code:workspace:app-url'
  const DEFAULT_APP_URL = 'https://dawangnailong.github.io/chat4code-unrestricted/?mode=guard'
  const DEFAULT_SERVER_ID = isPromiseApi ? 'wmc-workspace-bridge@local' : ''

  const setup = document.getElementById('setup')
  const setupForm = document.getElementById('setup-form')
  const setupError = document.getElementById('setup-error')
  const setupClose = document.getElementById('setup-close')
  const serverIdInput = document.getElementById('serverId')
  const appUrlInput = document.getElementById('appUrl')
  const chromeBar = document.getElementById('chrome')
  const statusElement = document.getElementById('status')
  const versionElement = document.getElementById('version')
  const settingsToggle = document.getElementById('settings-toggle')
  const iframe = document.getElementById('app')
  try {
    versionElement.textContent = `v${api.runtime.getManifest().version}`
  } catch {
    versionElement.textContent = ''
  }

  const config = {
    serverId: '',
    appUrl: DEFAULT_APP_URL,
  }

  let helloSeen = false
  let appLoadTimer = 0

  const setStatus = (text, ok = null) => {
    statusElement.textContent = text
    if (ok === null) {
      statusElement.removeAttribute('data-ok')
    } else {
      statusElement.dataset.ok = String(ok)
    }
  }

  const normalizeAppUrl = (value) => {
    try {
      const raw = typeof value === 'string' && value.trim() ? value.trim() : DEFAULT_APP_URL
      const url = new URL(raw)
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return DEFAULT_APP_URL
      }
      // 旧版会强制补 ?embed=1（MCP 测试页）；正式版直接承载聊天应用，去掉该参数。
      url.searchParams.delete('embed')
      return url.href
    } catch {
      return DEFAULT_APP_URL
    }
  }

  const originOf = (url) => {
    try {
      return new URL(url).origin
    } catch {
      return ''
    }
  }

  const loadConfig = () => {
    let serverId = DEFAULT_SERVER_ID
    let appUrl = DEFAULT_APP_URL
    try {
      const storedId = localStorage.getItem(SERVER_KEY)
      if (typeof storedId === 'string') {
        serverId = storedId.trim()
      }
      const storedUrl = localStorage.getItem(APP_KEY)
      if (typeof storedUrl === 'string' && storedUrl.trim()) {
        appUrl = storedUrl
      }
    } catch {
      // localStorage unavailable: fall back to defaults.
    }
    config.serverId = serverId
    config.appUrl = normalizeAppUrl(appUrl)
  }

  const saveConfig = () => {
    try {
      localStorage.setItem(SERVER_KEY, config.serverId)
      localStorage.setItem(APP_KEY, config.appUrl)
    } catch {
      // Configuration stays in memory for this page.
    }
  }

  const fillForm = () => {
    serverIdInput.value = config.serverId
    appUrlInput.value = config.appUrl
  }

  const showSetup = (visible) => {
    setup.hidden = !visible
    if (visible) {
      fillForm()
      setupError.textContent = ''
      // 未配置 MCP 扩展 ID 时也允许取消，聊天应用本体仍会加载
      setupClose.hidden = false
    }
  }

  const showChrome = () => {
    chromeBar.hidden = false
    iframe.hidden = false
  }

  const loadApp = () => {
    const target = config.appUrl
    if (iframe.dataset.url === target) {
      showChrome()
      return
    }
    iframe.dataset.url = target
    helloSeen = false
    window.clearTimeout(appLoadTimer)
    setStatus('正在加载应用…')
    iframe.src = target
    showChrome()
    appLoadTimer = window.setTimeout(() => {
      if (!helloSeen) {
        setStatus('应用未响应；检查应用地址', false)
      }
    }, 10_000)
  }

  const applyConfig = () => {
    // 无论是否配置 MCP 扩展 ID 都先承载正式聊天应用；沙盒连接不可用时只影响工具能力
    loadApp()
    if (!config.serverId) {
      setStatus('未配置 MCP 扩展 ID；点击右上角“设置”配置', null)
    }
    showSetup(false)
  }

  const sendToServer = (message) =>
    new Promise((resolve, reject) => {
      const serverId = config.serverId
      if (!serverId) {
        reject(new Error('MCP 扩展 ID 未配置'))
        return
      }
      try {
        if (isPromiseApi) {
          Promise.resolve(api.runtime.sendMessage(serverId, message)).then(resolve, reject)
        } else {
          api.runtime.sendMessage(serverId, message, (response) => {
            const error = api.runtime.lastError
            if (error) {
              reject(new Error(error.message))
            } else {
              resolve(response)
            }
          })
        }
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    })

  const respond = (payload, origin) => {
    iframe.contentWindow?.postMessage(payload, origin || '*')
  }

  /** 应用发来 hello 时先 ping 一次 workspace-bridge MCP server，确认扩展可达再声明 mcp 能力。 */
  const verifyServer = () =>
    new Promise((resolve) => {
      let done = false
      const finish = (result) => {
        if (done) {
          return
        }
        done = true
        window.clearTimeout(timer)
        resolve(result)
      }
      const timer = window.setTimeout(
        () => finish({ ok: false, error: 'MCP 扩展未响应' }),
        1200
      )
      sendToServer({
        jsonrpc: '2.0',
        id: `hello_${Date.now()}`,
        method: 'ping',
        params: {},
      }).then(
        (response) => {
          if (response && response.result && !response.error) {
            finish({ ok: true })
          } else {
            finish({
              ok: false,
              error: (response && response.error && response.error.message) || 'MCP 握手失败',
            })
          }
        },
        (error) => finish({ ok: false, error: error instanceof Error ? error.message : String(error) })
      )
    })

  const handleRequest = async (data, origin) => {
    const id = data.id
    const fail = (code, message) => {
      respond(
        { channel: CHANNEL, type: 'response', id, ok: false, error: { code, message } },
        origin
      )
    }

    if (data.method !== 'mcp') {
      fail('UNKNOWN_METHOD', `Unknown bridge method: ${String(data.method)}`)
      return
    }
    const message = data.params?.message
    if (!message || typeof message !== 'object') {
      fail('INVALID_MESSAGE', 'Expected a JSON-RPC message object or array.')
      return
    }

    try {
      const response = await sendToServer(message)
      setStatus('沙盒已连接（MCP 就绪）', true)
      respond({ channel: CHANNEL, type: 'response', id, ok: true, result: response }, origin)
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error)
      setStatus(`MCP 不可用：${text}`, false)
      fail('MCP_UNAVAILABLE', text)
    }
  }

  window.addEventListener('message', (event) => {
    if (!event.source || event.source !== iframe.contentWindow) {
      return
    }
    const data = event.data
    if (!data || data.channel !== CHANNEL) {
      return
    }
    if (event.origin !== originOf(iframe.dataset.url || config.appUrl)) {
      return
    }

    if (data.type === 'hello') {
      helloSeen = true
      window.clearTimeout(appLoadTimer)
      setStatus('正在检查沙盒连接…')
      const origin = event.origin
      void verifyServer().then((result) => {
        respond(
          {
            channel: CHANNEL,
            type: 'ready',
            version: 1,
            origin: location.origin,
            capabilities: { mcp: result.ok },
          },
          origin
        )
        setStatus(
          result.ok ? '沙盒已连接（MCP 就绪）' : `MCP 不可用：${result.error}`,
          result.ok
        )
      })
      return
    }

    if (data.type === 'request') {
      void handleRequest(data, event.origin)
      return
    }

    if (data.type === 'bye') {
      helloSeen = false
      setStatus('应用已断开')
    }
  })

  iframe.addEventListener('load', () => {
    if (!helloSeen) {
      setStatus('应用已加载，等待连接…')
    }
  })

  setupForm.addEventListener('submit', (event) => {
    event.preventDefault()
    const serverId = serverIdInput.value.trim()
    if (!serverId) {
      setupError.textContent = '请填写 MCP 扩展 ID。'
      return
    }
    config.serverId = serverId
    config.appUrl = normalizeAppUrl(appUrlInput.value)
    saveConfig()
    setupError.textContent = ''
    showSetup(false)
    // 首次配置或修改后重新加载应用，让页面重新握手验证新扩展 ID
    iframe.dataset.url = ''
    loadApp()
  })

  setupClose.addEventListener('click', () => {
    showSetup(false)
  })

  settingsToggle.addEventListener('click', () => {
    showSetup(true)
  })

  loadConfig()
  applyConfig()
})()
