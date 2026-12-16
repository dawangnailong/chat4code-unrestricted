/*
 * chat4code content script — runs in isolated world on marked app pages.
 * It only injects a hidden extension-origin relay iframe when the page carries
 * <meta name="chat4code-app">. The page itself stays on its normal domain, so
 * application data remains in that origin's storage. All extension API calls
 * happen inside the relay extension page (web_accessible_resource).
 */
;(() => {
  'use strict'

  const MARKER_SELECTOR = 'meta[name="chat4code-app"]'
  const RELAY_ID = 'chat4code-relay-frame'
  const RELAY_PATH = 'src/relay.html'
  const api = globalThis.browser ?? globalThis.chrome

  if (!api || !api.runtime || typeof api.runtime.getURL !== 'function') {
    return
  }

  let injected = false
  let observer = null

  const injectRelay = () => {
    if (injected || document.getElementById(RELAY_ID)) {
      injected = true
      disconnect()
      return
    }
    const root = document.documentElement || document.head
    if (!root) {
      return
    }
    injected = true
    disconnect()
    const frame = document.createElement('iframe')
    frame.id = RELAY_ID
    frame.hidden = true
    frame.tabIndex = -1
    frame.setAttribute('aria-hidden', 'true')
    frame.style.display = 'none'
    frame.src = api.runtime.getURL(RELAY_PATH)
    root.appendChild(frame)
  }

  const checkMarker = () => {
    if (injected) {
      return true
    }
    if (!document.querySelector(MARKER_SELECTOR)) {
      return false
    }
    injectRelay()
    return true
  }

  const disconnect = () => {
    if (observer) {
      observer.disconnect()
      observer = null
    }
  }

  if (checkMarker()) {
    return
  }

  observer = new MutationObserver(() => {
    checkMarker()
  })
  const startObserver = () => {
    if (!injected && !observer) {
      observer = new MutationObserver(checkMarker)
    }
    if (observer && document.documentElement) {
      observer.observe(document.documentElement, { childList: true, subtree: true })
    }
  }

  if (document.documentElement) {
    startObserver()
  } else {
    document.addEventListener('readystatechange', startObserver, { once: true })
  }
  document.addEventListener('DOMContentLoaded', checkMarker, { once: true })
  window.addEventListener('load', checkMarker, { once: true })
})()
