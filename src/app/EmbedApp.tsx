import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslate } from '../i18n/index.js'
import { createWorkspaceMcpClient, isEmbedded } from '../services/connectors/workspaceBridge.js'
import type {
  McpInitializeResult,
  McpTool,
  McpToolResult,
  WorkspaceMcpClient,
} from '../services/connectors/types.js'
import styles from './EmbedApp.module.css'

type Phase = 'idle' | 'connecting' | 'ready' | 'error'

const sampleArgs = (name: string): string => {
  switch (name) {
    case 'execute_terminal_command':
      return JSON.stringify({ command: 'pwd' }, null, 2)
    case 'read_file':
      return JSON.stringify({ file_path: 'README.md' }, null, 2)
    case 'search_file':
    case 'search_text':
    case 'search_regex':
      return JSON.stringify({ q: 'README' }, null, 2)
    default:
      return '{}'
  }
}

const formatResult = (result: McpToolResult): string => {
  const blocks = result.content ?? []
  const lines = blocks.map((block) => {
    if (typeof block.text === 'string') {
      return block.text
    }
    try {
      return JSON.stringify(block)
    } catch {
      return `[${block.type}]`
    }
  })
  return lines.join('\n')
}

/**
 * Web IDE MCP 连接测试页（由扩展工作区页的 iframe 承载）。
 *
 * 通过扩展页桥接调用 modelscope-workspace-bridge，验证 initialize / tools/list /
 * tools/call；后续聊天里的 agent 工具循环复用同一个 WorkspaceMcpClient。
 */
export const EmbedApp = () => {
  const t = useTranslate()
  const embedded = isEmbedded()
  const clientRef = useRef<WorkspaceMcpClient | null>(null)
  const [phase, setPhase] = useState<Phase>(embedded ? 'connecting' : 'idle')
  const [info, setInfo] = useState<McpInitializeResult | null>(null)
  const [tools, setTools] = useState<McpTool[]>([])
  const [toolName, setToolName] = useState('')
  const [argsText, setArgsText] = useState('{}')
  const [result, setResult] = useState<McpToolResult | null>(null)
  const [resultText, setResultText] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const connect = useCallback(async () => {
    setPhase('connecting')
    setMessage(null)
    setResult(null)
    setResultText('')
    try {
      const client = clientRef.current ?? createWorkspaceMcpClient()
      clientRef.current = client
      const init = await client.connect()
      const list = await client.listTools()
      setInfo(init)
      setTools(list)
      const preferred =
        list.find((tool) => tool.name === 'execute_terminal_command') ?? list[0]
      if (preferred) {
        setToolName(preferred.name)
        setArgsText(sampleArgs(preferred.name))
      }
      setPhase('ready')
    } catch (error) {
      setPhase('error')
      setMessage(error instanceof Error ? error.message : String(error))
    }
  }, [])

  useEffect(() => {
    if (!embedded) {
      return undefined
    }
    void connect()
    return () => {
      clientRef.current?.disconnect()
      clientRef.current = null
    }
  }, [connect, embedded])

  const selectTool = (name: string) => {
    setToolName(name)
    setArgsText(sampleArgs(name))
    setResult(null)
    setResultText('')
    setMessage(null)
  }

  const call = async () => {
    const client = clientRef.current
    if (!client || !toolName) {
      return
    }
    let args: Record<string, unknown>
    try {
      const parsed: unknown = argsText.trim() ? JSON.parse(argsText) : {}
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setMessage(t('embedArgsObject'))
        return
      }
      args = parsed as Record<string, unknown>
    } catch (error) {
      setMessage(
        t('embedInvalidJson', {
          message: error instanceof Error ? error.message : String(error),
        })
      )
      return
    }

    setBusy(true)
    setMessage(null)
    setResult(null)
    setResultText('')
    try {
      const next = await client.callTool(toolName, args)
      setResult(next)
      setResultText(formatResult(next))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  if (!embedded) {
    return (
      <div className={styles.page}>
        <div className={styles.card}>
          <h1 className={styles.title}>{t('embedTitle')}</h1>
          <p className={styles.hint}>{t('embedNotEmbedded')}</p>
        </div>
      </div>
    )
  }

  if (phase === 'connecting' || phase === 'idle') {
    return (
      <div className={styles.page}>
        <div className={styles.card}>
          <h1 className={styles.title}>{t('embedTitle')}</h1>
          <p className={styles.hint}>{t('embedConnecting')}</p>
        </div>
      </div>
    )
  }

  if (phase === 'error') {
    return (
      <div className={styles.page}>
        <div className={styles.card}>
          <h1 className={styles.title}>{t('embedTitle')}</h1>
          <p className={styles.error}>{t('embedError', { message: message ?? '' })}</p>
          <button className={styles.secondary} type="button" onClick={() => void connect()}>
            {t('embedRetry')}
          </button>
        </div>
      </div>
    )
  }

  const serverName = info?.serverInfo?.name ?? 'MCP'
  const serverVersion = info?.serverInfo?.version ?? ''
  const protocol = info?.protocolVersion ?? ''

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>{t('embedTitle')}</h1>
        <span className={styles.dot} data-state="ok" />
      </header>

      <p className={styles.meta}>
        {t('embedConnected')} ·{' '}
        {t('embedServerInfo', { name: serverName, version: serverVersion, protocol })}
      </p>

      <label className={styles.label} htmlFor="msc-tool">
        {t('embedTool')}
      </label>
      <select
        id="msc-tool"
        className={styles.select}
        value={toolName}
        disabled={busy || tools.length === 0}
        onChange={(event) => selectTool(event.target.value)}
      >
        {tools.length === 0 ? <option value="">{t('embedNoTools')}</option> : null}
        {tools.map((tool) => (
          <option key={tool.name} value={tool.name}>
            {tool.name}
          </option>
        ))}
      </select>
      {tools.find((tool) => tool.name === toolName)?.description ? (
        <p className={styles.meta}>{tools.find((tool) => tool.name === toolName)?.description}</p>
      ) : null}

      <label className={styles.label} htmlFor="msc-args">
        {t('embedArgs')}
      </label>
      <textarea
        id="msc-args"
        className={styles.code}
        value={argsText}
        spellCheck={false}
        disabled={busy}
        onChange={(event) => setArgsText(event.target.value)}
      />

      <div className={styles.actions}>
        <button
          className={styles.primary}
          type="button"
          disabled={busy || !toolName}
          onClick={() => void call()}
        >
          {busy ? t('embedCalling') : t('embedCall')}
        </button>
      </div>

      {message ? <p className={styles.error}>{message}</p> : null}

      <label className={styles.label}>{t('embedResult')}</label>
      <pre className={styles.output} data-error={result?.isError === true ? 'true' : 'false'}>
        {resultText || (result ? t('embedNoOutput') : '')}
      </pre>

      <p className={styles.meta}>{t('embedHint')}</p>
    </div>
  )
}
