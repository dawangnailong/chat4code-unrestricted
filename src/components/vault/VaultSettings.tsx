import { useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { APP_MODE } from '../../services/mode.js'
import { lockExplorationVault, wipeExplorationVault } from '../../services/vault/session.js'
import styles from './VaultSettings.module.css'

/** 探索模式设置里的 Vault 区块：立即锁定与抹除探索数据。 */
export const VaultSettings = () => {
  const t = useTranslate()
  const [confirm, setConfirm] = useState(false)

  if (APP_MODE !== 'explore') {
    return null
  }

  return (
    <div className={styles.box}>
      <div className={styles.title}>{t('vaultSettingsTitle')}</div>
      <p className={styles.desc}>{t('vaultSettingsBody')}</p>
      <div className={styles.row}>
        <button
          type="button"
          className={styles.button}
          title={t('vaultLockDesc')}
          onClick={() => void lockExplorationVault()}
        >
          {t('vaultLock')}
        </button>
        {confirm ? (
          <span className={styles.confirm}>
            {t('vaultWipeConfirm')}
            <button
              type="button"
              className={styles.danger}
              onClick={() => void wipeExplorationVault()}
            >
              {t('vaultWipeConfirmButton')}
            </button>
            <button type="button" className={styles.button} onClick={() => setConfirm(false)}>
              {t('vaultCancel')}
            </button>
          </span>
        ) : (
          <button
            type="button"
            className={styles.dangerOutline}
            title={t('vaultWipeDesc')}
            onClick={() => setConfirm(true)}
          >
            {t('vaultWipe')}
          </button>
        )}
      </div>
    </div>
  )
}
