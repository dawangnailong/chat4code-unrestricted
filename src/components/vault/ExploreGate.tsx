import { useEffect, useRef, useState, type ComponentType } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { clearAuxMemory, flushAuxStorage, loadAuxStorage } from '../../services/vault/auxStorage.js'
import { estimatePassphrase, generateDiceware } from '../../services/vault/diceware.js'
import { flushExploreSettings, hydrateExploreSettings } from '../../services/vault/exploreSettings.js'
import { lockExplorationVault, wipeExplorationVault } from '../../services/vault/session.js'
import {
  hasVault,
  lockVault,
  setupVault,
  unlockVault,
  VaultError,
} from '../../services/vault/store.js'
import { DicewareInput } from './DicewareInput.js'
import styles from './vault.module.css'

const AUTO_LOCK_MS = 15 * 60 * 1000

type GateStatus = 'setup' | 'locked' | 'unlocked'

/**
 * 探索模式入口：没有 Vault 时先创建强密码，有 Vault 时先解锁。
 * 解锁后先解密设置和辅助存储，再动态加载 App，避免聊天模块在解锁前读取状态。
 */
export const ExploreGate = () => {
  const t = useTranslate()
  const [status, setStatus] = useState<GateStatus>(() => (hasVault() ? 'locked' : 'setup'))
  const [password, setPassword] = useState(() => (hasVault() ? '' : generateDiceware(6)))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmWipe, setConfirmWipe] = useState(false)
  const [AppComponent, setAppComponent] = useState<ComponentType | null>(null)
  const lastActivity = useRef(Date.now())
  const locking = useRef(false)

  useEffect(() => {
    if (status !== 'unlocked' || !AppComponent) {
      return undefined
    }
    lastActivity.current = Date.now()
    const onActivity = () => {
      lastActivity.current = Date.now()
    }
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'wheel', 'touchstart']
    for (const name of events) {
      window.addEventListener(name, onActivity, { passive: true })
    }
    const timer = window.setInterval(() => {
      if (locking.current) {
        return
      }
      if (Date.now() - lastActivity.current >= AUTO_LOCK_MS) {
        locking.current = true
        void lockExplorationVault()
      }
    }, 30_000)
    const onPageHide = () => {
      void flushExploreSettings()
      void flushAuxStorage()
      lockVault()
      clearAuxMemory()
    }
    window.addEventListener('pagehide', onPageHide)
    return () => {
      for (const name of events) {
        window.removeEventListener(name, onActivity)
      }
      window.clearInterval(timer)
      window.removeEventListener('pagehide', onPageHide)
    }
  }, [status, AppComponent])

  const enter = async () => {
    if (busy || !password) {
      return
    }
    if (status === 'setup' && estimatePassphrase(password).kind === 'weak') {
      setError(t('vaultStrengthWeak'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      if (status === 'setup') {
        await setupVault(password)
      } else {
        await unlockVault(password)
      }
      await loadAuxStorage()
      await hydrateExploreSettings()
      const { App } = await import('../../app/App.js')
      setAppComponent(() => App)
      setPassword('')
      setStatus('unlocked')
    } catch (caught) {
      if (caught instanceof VaultError && caught.code === 'WRONG_PASSWORD') {
        setError(t('vaultWrongPassword'))
      } else {
        setError(
          t(status === 'setup' ? 'vaultSetupFailed' : 'vaultUnlockFailed', {
            message: caught instanceof Error ? caught.message : String(caught),
          })
        )
      }
    } finally {
      setBusy(false)
    }
  }

  const wipe = async () => {
    setBusy(true)
    try {
      await wipeExplorationVault()
    } finally {
      setBusy(false)
    }
  }

  if (status === 'unlocked' && AppComponent) {
    return <AppComponent />
  }

  const strength = estimatePassphrase(password)
  const weak = status === 'setup' && strength.kind === 'weak'

  return (
    <div className={styles.page}>
      <div className={styles.shell}>
        <a className={styles.backLink} href="./">
          <span aria-hidden="true">←</span>
          {t('vaultBackToModes')}
        </a>
        <form
          className={styles.card}
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault()
            void enter()
          }}
        >
        <h1 className={styles.title}>
          {t(status === 'setup' ? 'vaultSetupTitle' : 'vaultUnlockTitle')}
        </h1>
        <p className={styles.body}>
          {t(status === 'setup' ? 'vaultSetupBody' : 'vaultUnlockBody')}
        </p>

        <label className={styles.label} htmlFor="vault-password">
          {t('vaultPasswordLabel')}
        </label>
        <DicewareInput
          id="vault-password"
          value={password}
          onChange={(next) => {
            setPassword(next)
            setError(null)
          }}
          disabled={busy}
          autoFocus
          placeholder={t('vaultPasswordPlaceholder')}
        />

        {status === 'setup' ? (
          <>
            <div className={styles.strengthRow}>
              <span className={styles.strength} data-kind={strength.kind}>
                {strength.kind === 'diceware'
                  ? t('vaultStrengthDiceware', {
                      count: strength.words,
                      bits: strength.bits.toFixed(1),
                    })
                  : strength.kind === 'custom'
                    ? t('vaultStrengthCustom')
                    : t('vaultStrengthWeak')}
              </span>
              <button
                type="button"
                className={styles.link}
                disabled={busy}
                onClick={() => {
                  setPassword(generateDiceware(6))
                  setError(null)
                }}
              >
                {t('vaultRegenerate')}
              </button>
            </div>
            <p className={styles.hint}>{t('vaultDicewareHint')}</p>
            <p className={styles.hint}>{t('vaultRecommendation')}</p>
            <p className={styles.hint}>{t('vaultNoRecovery')}</p>
          </>
        ) : null}

        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          className={styles.primary}
          disabled={busy || !password.trim() || weak}
        >
          {busy
            ? t('vaultWorking')
            : t(status === 'setup' ? 'vaultCreate' : 'vaultUnlock')}
        </button>

        {status === 'locked' ? (
          confirmWipe ? (
            <div className={styles.confirmRow}>
              <span>{t('vaultWipeConfirm')}</span>
              <button
                type="button"
                className={styles.danger}
                disabled={busy}
                onClick={() => void wipe()}
              >
                {t('vaultWipeConfirmButton')}
              </button>
              <button
                type="button"
                className={styles.secondary}
                disabled={busy}
                onClick={() => setConfirmWipe(false)}
              >
                {t('vaultCancel')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={styles.link}
              disabled={busy}
              onClick={() => setConfirmWipe(true)}
            >
              {t('vaultWipeLink')}
            </button>
          )
        ) : null}
        </form>
      </div>
    </div>
  )
}
