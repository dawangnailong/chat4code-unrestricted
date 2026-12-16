/*
 * chat4code MCP relay — runs in an extension-origin iframe (web_accessible_resource)
 * injected by content.js into marked app pages. It discovers modelscope-workspace-bridge
 * automatically (management API, with Firefox fixed-id / cached fallbacks), pings it,
 * and forwards JSON-RPC messages from the page. No background worker is used.
 */
;(() => {
  'use strict'

  const CHANNEL = 'chat4code:msc'
  const api = globalThis.browser ?? globalThis.chrome
  const isPromiseApi = typeof globalThis.browser !== 'undefined'
  const FALLBACK_SERVER_IDS = ['wmc-workspace-bridge@local']
  const CACHE_KEY = 'chat4code:workspace:server-id'
  // Chrome MV3 的 service worker 冷启动可能超过 1 秒，留足握手时间
  const PING_TIMEOUT_MS = 4000
  const REQUEST_TIMEOUT_MS = 600_000

  let cachedServerId = null
  let discovering = null

  const isAllowedOrigin = (origin) => {
    if (origin === 'https://dawangnailong.github.io') {
      return true
    }
    try {
      const url = new URL(origin)
      return (
        url.protocol === 'http:' &&
        (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
      )
    } catch {
      return false
    }
  }

  const respond = (payload, origin) => {
    try {
      window.parent.postMessage(payload, origin || '*')
    } catch {
      // Parent disappeared; nothing to do.
    }
  }

  const sendToExtension = (id, message, timeoutMs) =>
    new Promise((resolve, reject) => {
      let settled = false
      const finish = (error, value) => {
        if (settled) {
          return
        }
        settled = true
        window.clearTimeout(timer)
        if (error) {
          reject(error)
        } else {
          resolve(value)
        }
      }
      const timer = window.setTimeout(
        () => finish(new Error('MCP 扩展未响应')),
        timeoutMs
      )
      try {
        if (isPromiseApi) {
          Promise.resolve(api.runtime.sendMessage(id, message)).then(
            (value) => finish(null, value),
            (error) => finish(error instanceof Error ? error : new Error(String(error)))
          )
        } else {
          api.runtime.sendMessage(id, message, (response) => {
            const error = api.runtime.lastError
            if (error) {
              finish(new Error(error.message))
            } else {
              finish(null, response)
            }
          })
        }
      } catch (error) {
        finish(error instanceof Error ? error : new Error(String(error)))
      }
    })

  const listManagedExtensions = () =>
    new Promise((resolve) => {
      if (!api.management || typeof api.management.getAll !== 'function') {
        resolve([])
        return
      }
      try {
        if (isPromiseApi) {
          Promise.resolve(api.management.getAll()).then(
            (list) => resolve(Array.isArray(list) ? list : []),
            () => resolve([])
          )
          return
        }
        const maybePromise = api.management.getAll((list) => {
          resolve(Array.isArray(list) ? list : [])
        })
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then(
            (list) => resolve(Array.isArray(list) ? list : []),
            () => resolve([])
          )
        }
      } catch {
        resolve([])
      }
    })

  const collectCandidates = async () => {
    const candidates = []
    const seen = new Set()
    const add = (id) => {
      if (
        typeof id === 'string' &&
        id.trim() &&
        id !== api.runtime.id &&
        !seen.has(id)
      ) {
        seen.add(id)
        candidates.push(id)
      }
    }

    const managed = await listManagedExtensions()
    for (const entry of managed) {
      if (!entry || entry.enabled === false) {
        continue
      }
      const name = typeof entry.name === 'string' ? entry.name : ''
      if (/workspace\s*bridge/i.test(name) || /modelscope-workspace-bridge/i.test(name)) {
        add(entry.id)
      }
    }
    try {
      add(window.localStorage.getItem(CACHE_KEY))
    } catch {
      // localStorage unavailable.
    }
    for (const id of FALLBACK_SERVER_IDS) {
      add(id)
    }
    return candidates
  }

  const pingServer = async (id) => {
    try {
      const response = await sendToExtension(
        id,
        {
          jsonrpc: '2.0',
          id: `relay_ping_${Date.now()}`,
          method: 'ping',
          params: {},
        },
        PING_TIMEOUT_MS
      )
      return Boolean(
        response &&
          typeof response === 'object' &&
          !response.error &&
          response.result !== undefined
      )
    } catch {
      return false
    }
  }

  const ensureServer = () => {
    if (cachedServerId) {
      return Promise.resolve(cachedServerId)
    }
    if (discovering) {
      return discovering
    }
    discovering = (async () => {
      const candidates = await collectCandidates()
      for (const id of candidates) {
        if (await pingServer(id)) {
          cachedServerId = id
          return id
        }
      }
      return null
    })()
    discovering.then(
      () => {
        discovering = null
      },
      () => {
        discovering = null
      }
    )
    return discovering
  }

  const handleHello = async (origin) => {
    const serverId = await ensureServer()
    respond(
      {
        channel: CHANNEL,
        type: 'ready',
        version: 1,
        origin: location.origin,
        capabilities: serverId
          ? { mcp: true }
          : { mcp: false, reason: 'bridge-missing' },
      },
      origin
    )
  }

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
    const serverId = await ensureServer()
    if (!serverId) {
      fail('BRIDGE_MISSING', '未发现已启用的 WMC Workspace Bridge 扩展')
      return
    }
    try {
      const response = await sendToExtension(serverId, message, REQUEST_TIMEOUT_MS)
      respond(
        { channel: CHANNEL, type: 'response', id, ok: true, result: response },
        origin
      )
    } catch (error) {
      cachedServerId = null
      fail(
        'MCP_UNAVAILABLE',
        error instanceof Error ? error.message : String(error)
      )
    }
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || !isAllowedOrigin(event.origin)) {
      return
    }
    const data = event.data
    if (!data || data.channel !== CHANNEL) {
      return
    }
    if (data.type === 'hello') {
      void handleHello(event.origin)
      return
    }
    if (data.type === 'request') {
      void handleRequest(data, event.origin)
      return
    }
    if (data.type === 'bye') {
      cachedServerId = null
    }
  })
})()
