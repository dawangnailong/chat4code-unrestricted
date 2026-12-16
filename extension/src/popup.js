/*
 * Extension popup: opens the normal web app (not an extension-origin page) so the
 * app continues to use its own domain storage. The content script on that page
 * injects the relay automatically.
 */
;(() => {
  'use strict'

  const api = globalThis.browser ?? globalThis.chrome
  const DEFAULT_APP_URL =
    'https://dawangnailong.github.io/chat4code-unrestricted/?mode=guard'
  const APP_KEY = 'chat4code:workspace:app-url'

  const openLink = document.getElementById('openApp')
  const input = document.getElementById('appUrl')
  const saveButton = document.getElementById('saveAppUrl')
  const versionElement = document.getElementById('extVersion')

  try {
    if (versionElement && api?.runtime?.getManifest) {
      versionElement.textContent = `v${api.runtime.getManifest().version}`
    }
  } catch {
    // Keep static version label.
  }

  const normalize = (value) => {
    try {
      const raw = typeof value === 'string' && value.trim() ? value.trim() : DEFAULT_APP_URL
      const url = new URL(raw)
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return DEFAULT_APP_URL
      }
      // Drop the legacy ?embed=1 MCP test-page flag.
      url.searchParams.delete('embed')
      return url.href
    } catch {
      return DEFAULT_APP_URL
    }
  }

  const refresh = () => {
    let stored = ''
    try {
      stored = window.localStorage.getItem(APP_KEY) || ''
    } catch {
      stored = ''
    }
    const appUrl = normalize(stored)
    openLink.href = appUrl
    input.value = appUrl
  }

  saveButton.addEventListener('click', () => {
    const appUrl = normalize(input.value)
    try {
      window.localStorage.setItem(APP_KEY, appUrl)
    } catch {
      // The link still updates for this popup session.
    }
    input.value = appUrl
    openLink.href = appUrl
  })

  refresh()
})()
