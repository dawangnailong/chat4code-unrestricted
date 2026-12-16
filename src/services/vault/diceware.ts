import wordlistSource from '../../assets/eff-large.txt'

/**
 * 内置 diceware 词表（EFF large，CC BY 3.0，Electronic Frontier Foundation）。
 * 原表 7776 词中有 4 个含连字符（drop-down / felt-tip / t-shirt / yo-yo），
 * 与 `-` 分隔符冲突，内置时剔除，剩 7772 词（约 12.92 bit/词）。
 */
export const DICEWARE_WORDS: readonly string[] = wordlistSource
  .split(/\r?\n/)
  .map((word) => word.trim())
  .filter(Boolean)

const WORDS_BY_SET = new Set(DICEWARE_WORDS)
const WORD_COUNT = DICEWARE_WORDS.length
const BITS_PER_WORD = Math.log2(WORD_COUNT)
const UINT32_RANGE = 0x1_0000_0000
const REJECTION_LIMIT = Math.floor(UINT32_RANGE / WORD_COUNT) * WORD_COUNT

export const DICEWARE_BITS_PER_WORD = BITS_PER_WORD

const randomIndex = (): number => {
  const buffer = new Uint32Array(1)
  let value = 0
  do {
    crypto.getRandomValues(buffer)
    value = buffer[0] ?? 0
  } while (value >= REJECTION_LIMIT)
  return value % WORD_COUNT
}

export const generateDiceware = (count = 6, separator = '-'): string =>
  Array.from({ length: count }, () => DICEWARE_WORDS[randomIndex()]).join(separator)

export const matchDicewarePrefix = (prefix: string, limit = 5): string[] => {
  if (!prefix) {
    return []
  }
  const lower = prefix.toLowerCase()
  const matches: string[] = []
  for (const word of DICEWARE_WORDS) {
    if (word.startsWith(lower)) {
      matches.push(word)
      if (matches.length >= limit) {
        break
      }
    }
  }
  return matches
}

export type PassphraseStrength = {
  kind: 'diceware' | 'custom' | 'weak'
  words: number
  bits: number
}

/** 粗略评估：全是词表里的词按词数算熵，否则按长度判断是否够 16 字符。 */
export const estimatePassphrase = (value: string): PassphraseStrength => {
  const tokens = value.split('-').filter(Boolean)
  if (tokens.length > 0 && tokens.every((token) => WORDS_BY_SET.has(token))) {
    const bits = tokens.length * BITS_PER_WORD
    return { kind: tokens.length >= 6 ? 'diceware' : 'weak', words: tokens.length, bits }
  }
  if (value.length >= 16) {
    return { kind: 'custom', words: 0, bits: 0 }
  }
  return { kind: 'weak', words: 0, bits: 0 }
}
