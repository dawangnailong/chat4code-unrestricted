import { useId, useRef, useState } from 'react'
import { matchDicewarePrefix } from '../../services/vault/diceware.js'
import styles from './vault.module.css'

/**
 * 密码输入框：按当前 `-` 之后正在输入的词匹配内置词表，在下方显示候选。
 * 点击候选或按 Tab 补全该词并自动追加 `-`；回车始终提交表单，方便直接输入自定义密码。
 */
export const DicewareInput = ({
  id,
  value,
  onChange,
  disabled = false,
  autoFocus = false,
  placeholder,
}: {
  id?: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  autoFocus?: boolean
  placeholder?: string
}) => {
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)
  const [interacted, setInteracted] = useState(false)
  const [composing, setComposing] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)

  const parts = value.split('-')
  const token = parts[parts.length - 1] ?? ''
  const suggestions =
    !focused || !interacted || dismissed || composing || !token
      ? []
      : matchDicewarePrefix(token, 5)
  const open = suggestions.length > 0

  const accept = (word: string) => {
    const nextParts = value.split('-')
    nextParts[nextParts.length - 1] = word
    onChange(`${nextParts.join('-')}-`)
    setDismissed(false)
    setActiveIndex(0)
    requestAnimationFrame(() => {
      const input = inputRef.current
      if (input) {
        input.focus()
        const end = input.value.length
        input.setSelectionRange(end, end)
      }
    })
  }

  return (
    <div className={styles.field}>
      <input
        id={id}
        ref={inputRef}
        className={styles.input}
        type="text"
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        autoFocus={autoFocus}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${activeIndex}` : undefined}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={() => setComposing(false)}
        onChange={(event) => {
          setInteracted(true)
          setDismissed(false)
          setActiveIndex(0)
          onChange(event.target.value)
        }}
        onKeyDown={(event) => {
          if (composing || !open) {
            return
          }
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            setActiveIndex((index) => (index + 1) % suggestions.length)
            return
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault()
            setActiveIndex((index) => (index - 1 + suggestions.length) % suggestions.length)
            return
          }
          if (event.key === 'Escape') {
            event.preventDefault()
            setDismissed(true)
            return
          }
          // 回车始终留给表单提交，避免把自定义密码的末尾前缀改成候选词。
          if (event.key === 'Tab') {
            event.preventDefault()
            accept(suggestions[activeIndex] ?? suggestions[0])
          }
        }}
      />
      {open ? (
        <ul id={listId} className={styles.suggestions} role="listbox">
          {suggestions.map((word, index) => (
            <li
              key={word}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              className={index === activeIndex ? styles.suggestionActive : styles.suggestion}
              onMouseDown={(event) => {
                event.preventDefault()
                accept(word)
              }}
              onMouseEnter={() => setActiveIndex(index)}
            >
              {word}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
