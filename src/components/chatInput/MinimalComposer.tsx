import { useEffect, useRef } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { EMPTY_DRAFT, setDraftText, useDrafts } from '../../services/chat/drafts.js'
import { sendMessage, stopReply, useChatStore } from '../../services/chat/store.js'
import styles from './MinimalComposer.module.css'

/**
 * 守护 / 探索模式的输入框：只有文本和发送/停止。
 * 模型、附件、语音、搜索、扰动等入口都在设置里，不占用聊天界面。
 */
export const MinimalComposer = ({ sessionId }: { sessionId: string | null }) => {
  const t = useTranslate()
  const draft = useDrafts((state) => state.drafts.get(sessionId) ?? EMPTY_DRAFT)
  const text = draft.text
  const ready = useChatStore((state) => state.ready)
  const streaming = useChatStore(
    (state) => sessionId !== null && Object.hasOwn(state.streaming, sessionId)
  )
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const element = textareaRef.current
    if (!element) {
      return
    }
    element.style.height = 'auto'
    element.style.height = `${Math.min(element.scrollHeight, 200)}px`
  }, [text])

  const submit = () => {
    if (streaming) {
      if (sessionId !== null) {
        stopReply(sessionId)
      }
      return
    }
    if (!ready || !text.trim()) {
      return
    }
    sendMessage(sessionId)
  }

  return (
    <div className={styles.composer}>
      <div className={styles.inner}>
        <textarea
          ref={textareaRef}
          className={styles.input}
          rows={1}
          value={text}
          placeholder={t('chatInputPlaceholderChat')}
          onChange={(event) => setDraftText(sessionId, event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              submit()
            }
          }}
        />
        <button
          type="button"
          className={styles.send}
          disabled={!streaming && (!ready || !text.trim())}
          onClick={submit}
        >
          {streaming ? t('chatInputStopButtonTooltip') : t('send')}
        </button>
      </div>
    </div>
  )
}
