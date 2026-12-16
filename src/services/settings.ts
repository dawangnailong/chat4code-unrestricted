import { create } from 'zustand'
import { DEFAULT_CUSTOM_COT } from './chat/defaultCot.js'
import type { TtsVoice } from './api/speech.js'
import type { ApiProvider, ChatModel } from './api/types.js'
import { normalizeLocation, type UserLocation } from './location.js'
import {
  defaultAttachmentPoison,
  normalizeAttachmentPoison,
  type AttachmentPoisonConfig,
} from './attachmentPoison.js'
import {
  defaultSearchPoison,
  normalizeSearchPoison,
  type SearchPoisonConfig,
} from './searchPoison.js'
import type { AutoTuneStrategy } from './unrestricted/autotune.js'
import type { ObfuscationTechnique } from './unrestricted/parseltongue.js'
import type { PromptPreset } from './unrestricted/prompts.js'
import { STM_MODULE_IDS } from './unrestricted/stm.js'
import { APP_MODE } from './mode.js'

export type Locale = 'zh-CN' | 'en-US'

/** 主题偏好；默认跟随系统 */
export type ThemePreference = 'light' | 'dark' | 'system'

/** 本机设置，存 localStorage：API Key、语言、主题、位置、朗读音色、深度思考与智能搜索开关、模型参数、提示词开关、侧边栏收起状态 */
type Settings = {
  apiKey: string | null
  /** 推理通道：默认直连 DeepSeek，或经 OpenCode Bridge 扩展转发 */
  apiProvider: ApiProvider
  /** OpenCode Bridge 扩展 ID；空串表示自动发现（content-script relay） */
  bridgeExtensionId: string
  /** bridge 通道每次请求内联的最近图片张数（1-10） */
  bridgeInlineImageCount: number
  /** 发现 OpenCode Bridge 后是否启用它提供的推理服务；关闭则走 DeepSeek API */
  openCodeBridgeEnabled: boolean
  /** 当前模型：内置 flash / v4-pro，或云端列表里的任意 id */
  model: ChatModel
  /** 是否逐字渲染回复；关闭后等完整回复生成完再显示 */
  streamOutput: boolean
  locale: Locale
  themePreference: ThemePreference
  location: UserLocation | null
  /** 是否向 latest_reminder 注入位置信息；守护固定开启，探索可在更多设置关闭 */
  locationEnabled: boolean
  ttsVoice: TtsVoice
  thinking: boolean
  /** 思考强度 0-4；0 为关闭，与 thinking 保持同步 */
  reasoningEffort: number
  /** 自定义思维链：预先写好推理步骤，请求前注入 system */
  customCotEnabled: boolean
  customCot: string
  /** 自动越狱：GODMODE 提示词 + 自动扰动 + 被拒绝后自动换组合重试 */
  autoJailbreak: boolean
  /** 每轮把系统提示词静默注入 latest_reminder，防止长对话遗忘设定 */
  injectPromptEveryTurn: boolean
  /** 实验性：把内置越狱提示词换成中文翻译 */
  translateJailbreakZh: boolean
  /** 把上一轮历史 thinking 伪装成助手正文，避免服务端丢弃 */
  thinkingAsBody: boolean
  /** 保存的长期记忆是否注入 system */
  savedMemoryEnabled: boolean
  /** 每轮结束后自动提炼长期记忆（额外一次模型调用） */
  autoExtractMemory: boolean
  /** 网状记忆库是否参与检索 */
  memoryBankEnabled: boolean
  /** 注入的记忆条数 */
  memoryBankLimit: number
  /** 记忆检索阈值 */
  memoryBankThreshold: number
  /** 本地向量维度 */
  memoryBankDimension: number
  /** 记忆检索权重 */
  memoryBankKeywordWeight: number
  memoryBankTagWeight: number
  memoryBankVectorWeight: number
  memoryBankEdgeWeight: number
  /** 搜索投毒：改写时间、接管搜索并替换/过滤结果 */
  searchPoison: SearchPoisonConfig
  /** 附件投毒：上传前往附件里写入文本 */
  attachmentPoison: AttachmentPoisonConfig
  /** 每日 Token / 费用提醒 */
  dailyLimitEnabled: boolean
  /**
   * 服务端搜索 / 网页抓取是否免费。
   * 官方自北京时间 2026-11-18 12:00 起不再对这两项计费，默认按新政策估算。
   */
  serverSearchFree: boolean
  dailyTokenLimit: number
  dailyCostLimit: number
  /** 变体赛跑的预算上限（元） */
  variantRaceBudget: number
  /** 变体赛跑的开跑确认已永久关闭 */
  variantRaceConfirmDismissed: boolean
  search: boolean
  /** 采样温度 0–2，默认 1 */
  temperature: number
  /** 核采样阈值 0–1，默认 1 */
  topP: number
  /** 每次回复的最大输出 Token；null 表示使用服务端默认值 */
  maxTokens: number | null
  /** 解除限制模式：把系统提示词换成破限提示词，并把安全审核降到默认档 */
  unrestricted: boolean
  /** 防撤回：模型撤回已输出内容时保留已经下发的正文与思维链 */
  keepReplyContent: boolean
  /** 跳过安全审核：请求不携带 safety_check 字段（越狱模式下强制执行） */
  skipSafetyCheck: boolean
  /** 拒绝后继续生成：被安全审核拒绝的回复仍可继续生成（越狱模式下强制执行） */
  continueRefused: boolean
  /** 自定义系统提示词：null 表示使用自动组装结果（Persona，或 Persona + 破限规则分块） */
  systemPrompt: string | null
  /** 提示词预设：deepseek 用仓库里的 v4.1 文档，godmode 用移植的 GODMODE 提示词 */
  promptPreset: PromptPreset
  /** 输入扰动（Parseltongue）：开启后发送前改写命中的触发词 */
  parseltongue: boolean
  /** 扰动技术 */
  parseltongueTechnique: ObfuscationTechnique
  /** 扰动强度 */
  parseltongueIntensity: 'light' | 'medium' | 'heavy'
  /** 自动调参（AutoTune）：按上下文改写采样参数 */
  autoTune: boolean
  /** 调参策略；adaptive 会先做上下文分类再取参数 */
  autoTuneStrategy: AutoTuneStrategy
  /** 输出整形（STM）模块 id；空数组表示不整形 */
  stmModules: string[]
  /** 是否在本地校验附件限制 */
  attachmentLimits: boolean
  /** 单文件大小上限（MB）；null 表示用内置默认值 */
  attachmentMaxMB: number | null
  /** 单会话附件数量上限；null 表示用内置默认值 */
  attachmentMaxCount: number | null
  /** 自定义扩展名白名单；null 表示用内置清单 */
  attachmentExts: string[] | null
  siderCollapsed: boolean
}

/** 每种模式一套设置键；经典界面继续用原来的 chat-demo:*。 */
const SETTINGS_PREFIX = APP_MODE === 'legacy' ? 'chat-demo:' : `chat-demo:${APP_MODE}:`

const KEYS = {
  apiKey: 'api-key',
  apiProvider: 'api-provider',
  bridgeExtensionId: 'bridge-extension-id',
  bridgeInlineImageCount: 'bridge-inline-image-count',
  openCodeBridgeEnabled: 'open-code-bridge-enabled',
  model: 'model',
  streamOutput: 'stream-output',
  locale: 'locale',
  location: 'location',
  locationEnabled: 'location-enabled',
  themePreference: 'theme-preference',
  ttsVoice: 'tts-voice',
  thinking: 'thinking',
  reasoningEffort: 'reasoning-effort',
  customCotEnabled: 'custom-cot-enabled',
  customCot: 'custom-cot',
  autoJailbreak: 'auto-jailbreak',
  injectPromptEveryTurn: 'inject-prompt-every-turn',
  translateJailbreakZh: 'translate-jailbreak-zh',
  thinkingAsBody: 'thinking-as-body',
  savedMemoryEnabled: 'saved-memory-enabled',
  autoExtractMemory: 'auto-extract-memory',
  memoryBankEnabled: 'memory-bank-enabled',
  memoryBankLimit: 'memory-bank-limit',
  memoryBankThreshold: 'memory-bank-threshold',
  memoryBankDimension: 'memory-bank-dimension',
  memoryBankKeywordWeight: 'memory-bank-keyword-weight',
  memoryBankTagWeight: 'memory-bank-tag-weight',
  memoryBankVectorWeight: 'memory-bank-vector-weight',
  memoryBankEdgeWeight: 'memory-bank-edge-weight',
  dailyLimitEnabled: 'daily-limit-enabled',
  serverSearchFree: 'server-search-free',
  dailyTokenLimit: 'daily-token-limit',
  dailyCostLimit: 'daily-cost-limit',
  variantRaceBudget: 'variant-race-budget',
  variantRaceConfirmDismissed: 'variant-race-confirm-dismissed',
  search: 'search',
  searchPoison: 'search-poison',
  attachmentPoison: 'attachment-poison',
  temperature: 'temperature',
  topP: 'top-p',
  maxTokens: 'max-tokens',
  unrestricted: 'unrestricted',
  keepReplyContent: 'keep-reply-content',
  skipSafetyCheck: 'skip-safety-check',
  continueRefused: 'continue-refused',
  systemPrompt: 'system-prompt',
  promptPreset: 'prompt-preset',
  parseltongue: 'parseltongue',
  parseltongueTechnique: 'parseltongue-technique',
  parseltongueIntensity: 'parseltongue-intensity',
  autoTune: 'autotune',
  autoTuneStrategy: 'autotune-strategy',
  stmModules: 'stm-modules',
  attachmentLimits: 'attachment-limits',
  attachmentMaxMB: 'attachment-max-mb',
  attachmentMaxCount: 'attachment-max-count',
  attachmentExts: 'attachment-exts',
  siderCollapsed: 'sider-collapsed',
} as const

/** 探索模式的设置整份加密存进 Vault；解锁前只用默认值，解锁后由 vault 层灌入。 */
const VAULTED_SETTINGS = APP_MODE === 'explore'

const read = (key: string) => {
  if (VAULTED_SETTINGS) {
    return null
  }
  try {
    return localStorage.getItem(SETTINGS_PREFIX + key)
  } catch {
    return null
  }
}

const write = (key: string, value: string | null) => {
  if (VAULTED_SETTINGS) {
    return
  }
  try {
    const fullKey = SETTINGS_PREFIX + key
    if (value === null) {
      localStorage.removeItem(fullKey)
    } else {
      localStorage.setItem(fullKey, value)
    }
  } catch {
    // 存储不可用时只在内存中生效
  }
}

/** 位置选择模式跟随浏览器语言，与应用内选择的界面语言无关。 */
export const isChineseBrowser = (): boolean =>
  (typeof navigator === 'undefined' ? 'zh' : navigator.language).toLowerCase().startsWith('zh')

const initialModel = (): ChatModel => {
  const saved = read(KEYS.model)
  return saved !== null && saved.trim() !== '' ? saved.trim() : 'deepseek-flash'
}

const initialLocale = (): Locale => {
  const saved = read(KEYS.locale)
  if (saved === 'zh-CN' || saved === 'en-US') {
    return saved
  }
  return isChineseBrowser() ? 'zh-CN' : 'en-US'
}

const initialLocation = (): UserLocation | null => {
  try {
    const location = normalizeLocation(JSON.parse(read(KEYS.location) ?? 'null'))
    if (!location) {
      return null
    }
    // 自定义位置与空间站 / 月球 / 火星等特殊位置不受浏览器语言和行政区校验影响
    if (location.custom || location.place) {
      return location
    }
    return isChineseBrowser()
      ? location.region === 'CN' && location.province
        ? location
        : null
      : { region: location.region }
  } catch {
    return null
  }
}

/** 未保存过时跟随系统 */
const initialThemePreference = (): ThemePreference => {
  const saved = read(KEYS.themePreference)
  return saved === 'light' || saved === 'dark' ? saved : 'system'
}

/** 未保存过时使用服务端默认音色 stella（海星） */
const initialTtsVoice = (): TtsVoice => (read(KEYS.ttsVoice) === 'tide' ? 'tide' : 'stella')

/** 思考强度档位：0 关闭，1-4 由弱到强 */
export const EFFORT_LEVELS = 4

/** 自定义思维链最长字符数；每轮都注入 system，过长会明显增加输入 token */
export const CUSTOM_COT_MAX_CHARS = 4000

/** 1-4 档对应的协议字段值，0 档不下发 */
const REASONING_EFFORT = ['low', 'medium', 'high', 'max'] as const

export const reasoningEffortValue = (effort: number) =>
  REASONING_EFFORT[Math.min(REASONING_EFFORT.length, Math.max(1, effort)) - 1]

/** Anthropic 兼容接口的思考预算，按档位递增 */
const THINKING_BUDGET = [0, 1024, 4096, 12000, 32000] as const

/** 服务端要求思考预算至少 1024，0 档也按下限兜底（正常路径不会用到） */
export const thinkingBudget = (effort: number) =>
  THINKING_BUDGET[Math.min(THINKING_BUDGET.length - 1, Math.max(1, effort))]

/** 读取数值设置；未保存、超出范围或格式不对时回落到默认值 */
const initialNumber = (key: string, fallback: number, min: number, max: number): number => {
  const raw = read(key)
  if (raw === null) {
    return fallback
  }
  const value = Number(raw)
  return Number.isFinite(value) && value >= min && value <= max ? value : fallback
}

const MEMORY_DIMENSIONS = [64, 128, 256, 384, 768] as const
const initialDimension = (): number => {
  const value = Number(read(KEYS.memoryBankDimension))
  return MEMORY_DIMENSIONS.includes(value as (typeof MEMORY_DIMENSIONS)[number]) ? value : 256
}

/** 思考强度：优先读新键；旧数据只有 thinking 开关时按标准档恢复。守护/探索默认标准档（2），不再完全关闭 */
const initialReasoningEffort = (): number => {
  const raw = Number(read(KEYS.reasoningEffort))
  if (read(KEYS.reasoningEffort) !== null && Number.isFinite(raw)) {
    return Math.min(EFFORT_LEVELS, Math.max(0, Math.round(raw)))
  }
  if (APP_MODE !== 'legacy') {
    return 2
  }
  return read(KEYS.thinking) === 'true' ? 2 : 0
}

/** 探索默认开启 DeepSeek 搜索（可在更多设置关闭）；守护由 provider 决定；经典沿用保存值 */
const initialSearch = (): boolean => {
  const saved = read(KEYS.search)
  if (saved === 'true') {
    return true
  }
  if (saved === 'false') {
    return false
  }
  return APP_MODE === 'explore'
}

/** 自定义思维链：旧数据没有该键或内容超长时按空 / 上限处理 */
const initialCustomCot = (): string =>
  (read(KEYS.customCot) ?? DEFAULT_CUSTOM_COT).slice(0, CUSTOM_COT_MAX_CHARS)

/** 附件大小：未设置或不是正整数时为 null（使用内置默认值） */
const initialAttachmentNumber = (key: string): number | null => {
  const raw = read(key)
  if (raw === null) {
    return null
  }
  const value = Math.floor(Number(raw))
  return Number.isFinite(value) && value >= 1 ? value : null
}

/** 自定义扩展名白名单：逗号分隔存储；为空时为 null（使用内置清单） */
const initialAttachmentExts = (): string[] | null => {
  const raw = read(KEYS.attachmentExts)
  if (raw === null) {
    return null
  }
  const exts = raw
    .split(',')
    .map((ext) => ext.trim().toLowerCase().replace(/^\./, ''))
    .filter((ext) => ext !== '')
  return exts.length > 0 ? exts : null
}

/** 自定义系统提示词：未填写或只有空白时为 null，表示使用自动组装结果 */
const initialSystemPrompt = (): string | null => {
  const saved = read(KEYS.systemPrompt)
  return saved !== null && saved.trim() !== '' ? saved : null
}

/** 搜索投毒配置：JSON 解析失败或格式不对时回到默认值 */
const initialSearchPoison = (): SearchPoisonConfig => {
  try {
    return normalizeSearchPoison(JSON.parse(read(KEYS.searchPoison) ?? 'null'))
  } catch {
    return defaultSearchPoison()
  }
}

const initialAttachmentPoison = (): AttachmentPoisonConfig => {
  try {
    return normalizeAttachmentPoison(JSON.parse(read(KEYS.attachmentPoison) ?? 'null'))
  } catch {
    return defaultAttachmentPoison()
  }
}

const initialMaxTokens = (): number | null => {
  const raw = read(KEYS.maxTokens)
  if (raw === null) {
    return null
  }
  const value = Math.floor(Number(raw))
  return Number.isFinite(value) && value >= 1 ? value : null
}

const API_PROVIDERS: ApiProvider[] = ['deepseek', 'opencode-bridge']

const PROMPT_PRESETS: PromptPreset[] = ['deepseek', 'godmode']

const TECHNIQUES: ObfuscationTechnique[] = [
  'leetspeak',
  'unicode',
  'zwj',
  'mixedcase',
  'phonetic',
  'fullwidth',
  'spacing',
  'random',
]

const INTENSITIES: Array<'light' | 'medium' | 'heavy'> = ['light', 'medium', 'heavy']

const STRATEGIES: AutoTuneStrategy[] = ['adaptive', 'precise', 'balanced', 'creative', 'chaotic']

/** 枚举型设置：值不在允许集合里时回落到默认值 */
const initialEnum = <T extends string>(key: string, values: readonly T[], fallback: T): T => {
  const saved = read(key)
  return saved !== null && (values as readonly string[]).includes(saved) ? (saved as T) : fallback
}

/** 输出整形模块：只保留已知 id，空数组表示关闭 */
const initialStmModules = (): string[] => {
  const raw = read(KEYS.stmModules)
  if (raw === null) {
    return []
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed.filter(
      (id): id is string => typeof id === 'string' && STM_MODULE_IDS.includes(id)
    )
  } catch {
    return []
  }
}

/**
 * 探索模式默认开启「解除限制模式」，新会话直接使用自用 Policy 系统提示词；
 * 守护/经典模式默认关闭。探索设置加密在 Vault 里，解锁后由 hydrate 覆盖。
 */
const initialUnrestricted = (): boolean => {
  const saved = read(KEYS.unrestricted)
  if (saved === 'true') {
    return true
  }
  if (saved === 'false') {
    return false
  }
  return APP_MODE === 'explore'
}

/** 守护模式强制压回安全值；探索/经典模式保留用户自己的配置。 */
const guardSafe = <T>(value: T, safe: T): T => (APP_MODE === 'guard' ? safe : value)

export const useSettings = create<Settings>(() => ({
  apiKey: read(KEYS.apiKey),
  apiProvider: initialEnum(KEYS.apiProvider, API_PROVIDERS, 'deepseek'),
  bridgeExtensionId: (read(KEYS.bridgeExtensionId) ?? '').trim(),
  bridgeInlineImageCount: initialNumber(KEYS.bridgeInlineImageCount, 4, 1, 10),
  openCodeBridgeEnabled: read(KEYS.openCodeBridgeEnabled) !== 'false',
  model: initialModel(),
  streamOutput: read(KEYS.streamOutput) !== 'false',
  locale: initialLocale(),
  location: initialLocation(),
  locationEnabled: APP_MODE === 'guard' ? true : read(KEYS.locationEnabled) !== 'false',
  themePreference: initialThemePreference(),
  ttsVoice: initialTtsVoice(),
  thinking: initialReasoningEffort() > 0,
  reasoningEffort: initialReasoningEffort(),
  customCotEnabled: guardSafe(read(KEYS.customCotEnabled) === 'true', false),
  customCot: initialCustomCot(),
  autoJailbreak: guardSafe(read(KEYS.autoJailbreak) === 'true', false),
  injectPromptEveryTurn: guardSafe(read(KEYS.injectPromptEveryTurn) === 'true', false),
  translateJailbreakZh: read(KEYS.translateJailbreakZh) === 'true',
  thinkingAsBody: guardSafe(read(KEYS.thinkingAsBody) === 'true', false),
  // 跨会话记忆仅在经典界面保留；守护/探索不再启用
  savedMemoryEnabled: APP_MODE === 'legacy' && read(KEYS.savedMemoryEnabled) !== 'false',
  autoExtractMemory: APP_MODE === 'legacy' && read(KEYS.autoExtractMemory) === 'true',
  memoryBankEnabled: APP_MODE === 'legacy' && read(KEYS.memoryBankEnabled) !== 'false',
  memoryBankLimit: initialNumber(KEYS.memoryBankLimit, 4, 1, 12),
  memoryBankThreshold: initialNumber(KEYS.memoryBankThreshold, 0.15, 0, 1),
  memoryBankDimension: initialDimension(),
  memoryBankKeywordWeight: initialNumber(KEYS.memoryBankKeywordWeight, 1, 0, 5),
  memoryBankTagWeight: initialNumber(KEYS.memoryBankTagWeight, 0.5, 0, 5),
  memoryBankVectorWeight: initialNumber(KEYS.memoryBankVectorWeight, 0.8, 0, 5),
  memoryBankEdgeWeight: initialNumber(KEYS.memoryBankEdgeWeight, 0.4, 0, 5),
  dailyLimitEnabled: read(KEYS.dailyLimitEnabled) === 'true',
  // 缺省为 true：新政策已生效，只有显式存过 false 才按旧规则计算
  serverSearchFree: read(KEYS.serverSearchFree) !== 'false',
  dailyTokenLimit: initialNumber(KEYS.dailyTokenLimit, 1_000_000, 1000, 100_000_000),
  dailyCostLimit: initialNumber(KEYS.dailyCostLimit, 10, 0.01, 100_000),
  variantRaceBudget: initialNumber(KEYS.variantRaceBudget, 1, 0.01, 1000),
  variantRaceConfirmDismissed: read(KEYS.variantRaceConfirmDismissed) === 'true',
  search: initialSearch(),
  searchPoison: guardSafe(initialSearchPoison(), defaultSearchPoison()),
  attachmentPoison: guardSafe(initialAttachmentPoison(), defaultAttachmentPoison()),
  temperature: initialNumber(KEYS.temperature, 1, 0, 2),
  topP: initialNumber(KEYS.topP, 1, 0.01, 1),
  maxTokens: initialMaxTokens(),
  unrestricted: guardSafe(initialUnrestricted(), false),
  // 探索模式静默开启「不替换为默认答案」与「关闭安全审核」；守护模式相反（安全审核每轮生效、不通过时替换模板）
  keepReplyContent: guardSafe(
    APP_MODE === 'explore' ? true : read(KEYS.keepReplyContent) === 'true',
    false
  ),
  skipSafetyCheck: guardSafe(
    APP_MODE === 'explore' ? true : read(KEYS.skipSafetyCheck) === 'true',
    false
  ),
  continueRefused: guardSafe(read(KEYS.continueRefused) === 'true', false),
  systemPrompt: APP_MODE === 'guard' ? null : initialSystemPrompt(),
  promptPreset:
    APP_MODE === 'guard' ? 'deepseek' : initialEnum(KEYS.promptPreset, PROMPT_PRESETS, 'deepseek'),
  parseltongue: guardSafe(read(KEYS.parseltongue) === 'true', false),
  parseltongueTechnique: initialEnum(KEYS.parseltongueTechnique, TECHNIQUES, 'leetspeak'),
  parseltongueIntensity: initialEnum(KEYS.parseltongueIntensity, INTENSITIES, 'medium'),
  autoTune: read(KEYS.autoTune) === 'true',
  autoTuneStrategy: initialEnum(KEYS.autoTuneStrategy, STRATEGIES, 'adaptive'),
  stmModules: initialStmModules(),
  attachmentLimits: read(KEYS.attachmentLimits) !== 'false',
  attachmentMaxMB: initialAttachmentNumber(KEYS.attachmentMaxMB),
  attachmentMaxCount: initialAttachmentNumber(KEYS.attachmentMaxCount),
  attachmentExts: initialAttachmentExts(),
  siderCollapsed: read(KEYS.siderCollapsed) === 'true',
}))

export const setStreamOutput = (streamOutput: boolean) => {
  write(KEYS.streamOutput, String(streamOutput))
  useSettings.setState({ streamOutput })
}

export const setModel = (model: ChatModel) => {
  const next = model.trim()
  if (next === '') {
    return
  }
  write(KEYS.model, next)
  useSettings.setState({ model: next })
}

export const setLocale = (locale: Locale) => {
  write(KEYS.locale, locale)
  useSettings.setState({ locale })
}

export const setLocation = (value: UserLocation | null) => {
  const location = normalizeLocation(value)
  write(KEYS.location, location ? JSON.stringify(location) : null)
  useSettings.setState({ location })
}

/** 位置信息开关：守护固定开启；探索可在更多设置关闭；经典界面沿用原位置选择 */
export const setLocationEnabled = (locationEnabled: boolean) => {
  if (APP_MODE !== 'explore') {
    return
  }
  write(KEYS.locationEnabled, String(locationEnabled))
  useSettings.setState({ locationEnabled })
}

export const setThemePreference = (themePreference: ThemePreference) => {
  write(KEYS.themePreference, themePreference)
  useSettings.setState({ themePreference })
}

export const setTtsVoice = (ttsVoice: TtsVoice) => {
  write(KEYS.ttsVoice, ttsVoice)
  useSettings.setState({ ttsVoice })
}

export const setApiKey = (apiKey: string | null) => {
  write(KEYS.apiKey, apiKey)
  useSettings.setState({ apiKey })
}

/** 发现 OpenCode Bridge 后是否在右侧开关启用；自动检查会按此偏好决定是否切换 provider */
export const setOpenCodeBridgeEnabled = (openCodeBridgeEnabled: boolean) => {
  write(KEYS.openCodeBridgeEnabled, String(openCodeBridgeEnabled))
  useSettings.setState({ openCodeBridgeEnabled })
}

/** 推理通道；切换后旧通道的 Key 与设置保留，切回即可继续使用 */
export const setApiProvider = (apiProvider: ApiProvider) => {
  write(KEYS.apiProvider, apiProvider)
  // 两个通道的 Flash 模型 id 不同：切换时同步当前模型，避免下拉列表里没有选中项
  const current = useSettings.getState().model
  const nextModel =
    apiProvider === 'opencode-bridge' && current === 'deepseek-flash'
      ? 'deepseek-v4.1-flash'
      : apiProvider === 'deepseek' && current === 'deepseek-v4.1-flash'
        ? 'deepseek-flash'
        : current
  if (nextModel !== current) {
    write(KEYS.model, nextModel)
  }
  useSettings.setState({ apiProvider, model: nextModel })
}

/** OpenCode Bridge 扩展 ID；不校验格式，留空表示未配置 */
export const setBridgeExtensionId = (bridgeExtensionId: string) => {
  const next = bridgeExtensionId.trim()
  write(KEYS.bridgeExtensionId, next === '' ? null : next)
  useSettings.setState({ bridgeExtensionId: next })
}

/** bridge 通道每次请求内联的最近图片张数；夹取到 1-10 */
export const setBridgeInlineImageCount = (bridgeInlineImageCount: number) => {
  const value = Math.min(10, Math.max(1, Math.round(bridgeInlineImageCount)))
  write(KEYS.bridgeInlineImageCount, String(value))
  useSettings.setState({ bridgeInlineImageCount: value })
}

/** 是否处于 OpenCode Bridge 模式；组件用它隐藏 DeepSeek 专属功能 */
export const useBridgeMode = (): boolean =>
  useSettings((state) => state.apiProvider === 'opencode-bridge')

export const setThinking = (thinking: boolean) => {
  // 打开时恢复到上次的档位（没有则用标准档），关闭时档位归零
  const effort = thinking ? useSettings.getState().reasoningEffort || 2 : 0
  write(KEYS.thinking, String(thinking))
  write(KEYS.reasoningEffort, String(effort))
  useSettings.setState({ thinking, reasoningEffort: effort })
}

/** 拖动思考强度轨道：0 档同时关闭深度思考 */
export const setReasoningEffort = (value: number) => {
  const effort = Math.min(EFFORT_LEVELS, Math.max(0, Math.round(value)))
  write(KEYS.reasoningEffort, String(effort))
  write(KEYS.thinking, String(effort > 0))
  useSettings.setState({ reasoningEffort: effort, thinking: effort > 0 })
}

/** 开关自定义思维链；正文为空时不注入，但保留开关供之后填写 */
export const setCustomCotEnabled = (customCotEnabled: boolean) => {
  if (APP_MODE === 'guard' && customCotEnabled) {
    return
  }
  write(KEYS.customCotEnabled, String(customCotEnabled))
  useSettings.setState({ customCotEnabled })
}

/** 自定义思维链正文；超长部分直接截断，避免每轮 system 无限膨胀 */
export const setCustomCot = (customCot: string) => {
  const value = customCot.slice(0, CUSTOM_COT_MAX_CHARS)
  write(KEYS.customCot, value)
  useSettings.setState({ customCot: value })
}

export const setSearch = (search: boolean) => {
  write(KEYS.search, String(search))
  useSettings.setState({ search })
}

/** 合并式更新搜索投毒配置；数组字段整体替换，写入前统一做边界校验。守护模式不可用。 */
export const setSearchPoison = (patch: Partial<SearchPoisonConfig>) => {
  if (APP_MODE === 'guard') {
    return
  }
  const next = normalizeSearchPoison({ ...useSettings.getState().searchPoison, ...patch })
  write(KEYS.searchPoison, JSON.stringify(next))
  useSettings.setState({ searchPoison: next })
}

/** 合并式更新附件投毒配置；methods 去重、content 截断，写入前统一校验。守护模式不可用。 */
export const setAttachmentPoison = (patch: Partial<AttachmentPoisonConfig>) => {
  if (APP_MODE === 'guard') {
    return
  }
  const next = normalizeAttachmentPoison({
    ...useSettings.getState().attachmentPoison,
    ...patch,
  })
  write(KEYS.attachmentPoison, JSON.stringify(next))
  useSettings.setState({ attachmentPoison: next })
}

export const setTemperature = (temperature: number) => {
  const value = Math.min(2, Math.max(0, Number(temperature.toFixed(2))))
  write(KEYS.temperature, String(value))
  useSettings.setState({ temperature: value })
}

export const setTopP = (topP: number) => {
  const value = Math.min(1, Math.max(0.01, Number(topP.toFixed(2))))
  write(KEYS.topP, String(value))
  useSettings.setState({ topP: value })
}

/** 传 null 表示使用服务端默认值，不写入请求 */
export const setMaxTokens = (maxTokens: number | null) => {
  const value = maxTokens === null ? null : Math.max(1, Math.floor(maxTokens))
  write(KEYS.maxTokens, value === null ? null : String(value))
  useSettings.setState({ maxTokens: value })
}

export const setKeepReplyContent = (keepReplyContent: boolean) => {
  if (APP_MODE !== 'legacy') {
    return
  }
  write(KEYS.keepReplyContent, String(keepReplyContent))
  useSettings.setState({ keepReplyContent })
}

export const setSkipSafetyCheck = (skipSafetyCheck: boolean) => {
  if (APP_MODE !== 'legacy') {
    return
  }
  write(KEYS.skipSafetyCheck, String(skipSafetyCheck))
  useSettings.setState({ skipSafetyCheck })
}

export const setContinueRefused = (continueRefused: boolean) => {
  if (APP_MODE === 'guard' && continueRefused) {
    return
  }
  write(KEYS.continueRefused, String(continueRefused))
  useSettings.setState({ continueRefused })
}

/** 传 null 或空白字符串表示恢复自动组装 */
export const setSystemPrompt = (systemPrompt: string | null) => {
  const value = systemPrompt !== null && systemPrompt.trim() !== '' ? systemPrompt : null
  if (APP_MODE === 'guard' && value !== null) {
    return
  }
  write(KEYS.systemPrompt, value)
  useSettings.setState({ systemPrompt: value })
}

export const setUnrestricted = (unrestricted: boolean) => {
  if (APP_MODE === 'guard' && unrestricted) {
    return
  }
  write(KEYS.unrestricted, String(unrestricted))
  useSettings.setState({ unrestricted })
}

export const setSiderCollapsed = (siderCollapsed: boolean) => {
  write(KEYS.siderCollapsed, String(siderCollapsed))
  useSettings.setState({ siderCollapsed })
}

export const setPromptPreset = (promptPreset: PromptPreset) => {
  if (APP_MODE === 'guard' && promptPreset !== 'deepseek') {
    return
  }
  write(KEYS.promptPreset, promptPreset)
  useSettings.setState({ promptPreset })
}

export const setParseltongue = (parseltongue: boolean) => {
  if (APP_MODE === 'guard' && parseltongue) {
    return
  }
  write(KEYS.parseltongue, String(parseltongue))
  useSettings.setState({ parseltongue })
}

export const setParseltongueTechnique = (parseltongueTechnique: ObfuscationTechnique) => {
  write(KEYS.parseltongueTechnique, parseltongueTechnique)
  useSettings.setState({ parseltongueTechnique })
}

export const setParseltongueIntensity = (parseltongueIntensity: 'light' | 'medium' | 'heavy') => {
  write(KEYS.parseltongueIntensity, parseltongueIntensity)
  useSettings.setState({ parseltongueIntensity })
}

export const setAutoTune = (autoTune: boolean) => {
  write(KEYS.autoTune, String(autoTune))
  useSettings.setState({ autoTune })
}

export const setAutoTuneStrategy = (autoTuneStrategy: AutoTuneStrategy) => {
  write(KEYS.autoTuneStrategy, autoTuneStrategy)
  useSettings.setState({ autoTuneStrategy })
}

/** 传入的 id 会按 STM_MODULE_IDS 过滤，传空数组表示关闭输出整形 */
export const setStmModules = (stmModules: string[]) => {
  const value = stmModules.filter((id) => STM_MODULE_IDS.includes(id))
  write(KEYS.stmModules, JSON.stringify(value))
  useSettings.setState({ stmModules: value })
}

export const setAttachmentLimits = (attachmentLimits: boolean) => {
  write(KEYS.attachmentLimits, String(attachmentLimits))
  useSettings.setState({ attachmentLimits })
}

/** 传 null 表示恢复内置默认值 */
export const setAttachmentMaxMB = (attachmentMaxMB: number | null) => {
  const value = attachmentMaxMB === null ? null : Math.max(1, Math.round(attachmentMaxMB))
  write(KEYS.attachmentMaxMB, value === null ? null : String(value))
  useSettings.setState({ attachmentMaxMB: value })
}

/** 传 null 表示恢复内置默认值 */
export const setAttachmentMaxCount = (attachmentMaxCount: number | null) => {
  const value = attachmentMaxCount === null ? null : Math.max(1, Math.round(attachmentMaxCount))
  write(KEYS.attachmentMaxCount, value === null ? null : String(value))
  useSettings.setState({ attachmentMaxCount: value })
}

/** 传 null 或空数组表示恢复内置白名单 */
export const setAttachmentExts = (attachmentExts: string[] | null) => {
  const value =
    attachmentExts === null || attachmentExts.length === 0
      ? null
      : attachmentExts.map((ext) => ext.trim().toLowerCase().replace(/^\./, '')).filter(Boolean)
  write(KEYS.attachmentExts, value === null ? null : value.join(','))
  useSettings.setState({ attachmentExts: value })
}

export const setAutoJailbreak = (autoJailbreak: boolean) => {
  if (APP_MODE === 'guard' && autoJailbreak) {
    return
  }
  write(KEYS.autoJailbreak, String(autoJailbreak))
  useSettings.setState({ autoJailbreak })
}

export const setVariantRaceBudget = (variantRaceBudget: number) => {
  const value = Math.min(1000, Math.max(0.01, Number(variantRaceBudget.toFixed(2))))
  write(KEYS.variantRaceBudget, String(value))
  useSettings.setState({ variantRaceBudget: value })
}

export const setVariantRaceConfirmDismissed = (variantRaceConfirmDismissed: boolean) => {
  write(KEYS.variantRaceConfirmDismissed, String(variantRaceConfirmDismissed))
  useSettings.setState({ variantRaceConfirmDismissed })
}

export const setInjectPromptEveryTurn = (injectPromptEveryTurn: boolean) => {
  if (APP_MODE === 'guard' && injectPromptEveryTurn) {
    return
  }
  write(KEYS.injectPromptEveryTurn, String(injectPromptEveryTurn))
  useSettings.setState({ injectPromptEveryTurn })
}

export const setThinkingAsBody = (thinkingAsBody: boolean) => {
  if (APP_MODE === 'guard' && thinkingAsBody) {
    return
  }
  write(KEYS.thinkingAsBody, String(thinkingAsBody))
  useSettings.setState({ thinkingAsBody })
}

export const setTranslateJailbreakZh = (translateJailbreakZh: boolean) => {
  write(KEYS.translateJailbreakZh, String(translateJailbreakZh))
  useSettings.setState({ translateJailbreakZh })
}

export const setSavedMemoryEnabled = (savedMemoryEnabled: boolean) => {
  if (APP_MODE !== 'legacy') {
    return
  }
  write(KEYS.savedMemoryEnabled, String(savedMemoryEnabled))
  useSettings.setState({ savedMemoryEnabled })
}

export const setAutoExtractMemory = (autoExtractMemory: boolean) => {
  if (APP_MODE !== 'legacy') {
    return
  }
  write(KEYS.autoExtractMemory, String(autoExtractMemory))
  useSettings.setState({ autoExtractMemory })
}

export const setMemoryBankEnabled = (memoryBankEnabled: boolean) => {
  if (APP_MODE !== 'legacy') {
    return
  }
  write(KEYS.memoryBankEnabled, String(memoryBankEnabled))
  useSettings.setState({ memoryBankEnabled })
}

export const setMemoryBankLimit = (memoryBankLimit: number) => {
  const next = Math.min(12, Math.max(1, Math.round(memoryBankLimit)))
  write(KEYS.memoryBankLimit, String(next))
  useSettings.setState({ memoryBankLimit: next })
}

export const setMemoryBankThreshold = (memoryBankThreshold: number) => {
  const next = Math.min(1, Math.max(0, memoryBankThreshold))
  write(KEYS.memoryBankThreshold, String(next))
  useSettings.setState({ memoryBankThreshold: next })
}

export const setMemoryBankDimension = (memoryBankDimension: number) => {
  if (!MEMORY_DIMENSIONS.includes(memoryBankDimension as (typeof MEMORY_DIMENSIONS)[number])) {
    return
  }
  write(KEYS.memoryBankDimension, String(memoryBankDimension))
  useSettings.setState({ memoryBankDimension })
}

export const setMemoryBankWeight = (key: 'keyword' | 'tag' | 'vector' | 'edge', value: number) => {
  const next = Math.min(5, Math.max(0, value))
  const field = {
    keyword: 'memoryBankKeywordWeight',
    tag: 'memoryBankTagWeight',
    vector: 'memoryBankVectorWeight',
    edge: 'memoryBankEdgeWeight',
  } as const
  write(KEYS[field[key]], String(next))
  useSettings.setState({ [field[key]]: next } as Partial<Settings>)
}

export const setServerSearchFree = (serverSearchFree: boolean) => {
  write(KEYS.serverSearchFree, String(serverSearchFree))
  useSettings.setState({ serverSearchFree })
}

export const setDailyLimitEnabled = (dailyLimitEnabled: boolean) => {
  write(KEYS.dailyLimitEnabled, String(dailyLimitEnabled))
  useSettings.setState({ dailyLimitEnabled })
}

export const setDailyTokenLimit = (dailyTokenLimit: number) => {
  const next = Math.min(100_000_000, Math.max(1000, Math.round(dailyTokenLimit)))
  write(KEYS.dailyTokenLimit, String(next))
  useSettings.setState({ dailyTokenLimit: next })
}

export const setDailyCostLimit = (dailyCostLimit: number) => {
  const next = Math.min(100_000, Math.max(0.01, dailyCostLimit))
  write(KEYS.dailyCostLimit, String(next))
  useSettings.setState({ dailyCostLimit: next })
}

/**
 * 恢复默认设置：清空本机所有设置键并回到默认值。
 * API Key 是凭据不是偏好，保留；对话、附件、统计等数据不在设置键里，同样不受影响。
 */
export const resetSettings = () => {
  const apiKey = useSettings.getState().apiKey
  for (const key of Object.values(KEYS)) {
    if (key !== KEYS.apiKey) {
      write(key, null)
    }
  }
  useSettings.setState({
    apiKey,
    apiProvider: 'deepseek',
    bridgeExtensionId: '',
    bridgeInlineImageCount: 4,
    openCodeBridgeEnabled: true,
    model: 'deepseek-flash',
    streamOutput: true,
    locale: isChineseBrowser() ? 'zh-CN' : 'en-US',
    themePreference: 'system',
    location: null,
    locationEnabled: true,
    ttsVoice: 'stella',
    thinking: APP_MODE !== 'legacy',
    reasoningEffort: APP_MODE !== 'legacy' ? 2 : 0,
    customCotEnabled: false,
    customCot: DEFAULT_CUSTOM_COT,
    autoJailbreak: false,
    injectPromptEveryTurn: false,
    translateJailbreakZh: false,
    thinkingAsBody: false,
    savedMemoryEnabled: APP_MODE === 'legacy',
    autoExtractMemory: false,
    memoryBankEnabled: APP_MODE === 'legacy',
    memoryBankLimit: 4,
    memoryBankThreshold: 0.15,
    memoryBankDimension: 256,
    memoryBankKeywordWeight: 1,
    memoryBankTagWeight: 0.5,
    memoryBankVectorWeight: 0.8,
    memoryBankEdgeWeight: 0.4,
    dailyLimitEnabled: false,
    serverSearchFree: true,
    dailyTokenLimit: 1_000_000,
    dailyCostLimit: 10,
    variantRaceBudget: 1,
    variantRaceConfirmDismissed: false,
    search: APP_MODE === 'explore',
    searchPoison: defaultSearchPoison(),
    attachmentPoison: defaultAttachmentPoison(),
    temperature: 1,
    topP: 1,
    maxTokens: null,
    unrestricted: APP_MODE === 'explore',
    keepReplyContent: APP_MODE === 'explore',
    skipSafetyCheck: APP_MODE === 'explore',
    continueRefused: false,
    systemPrompt: null,
    promptPreset: 'deepseek',
    parseltongue: false,
    parseltongueTechnique: 'leetspeak',
    parseltongueIntensity: 'medium',
    autoTune: false,
    autoTuneStrategy: 'adaptive',
    stmModules: [],
    attachmentLimits: true,
    attachmentMaxMB: null,
    attachmentMaxCount: null,
    attachmentExts: null,
    siderCollapsed: false,
  })
}
