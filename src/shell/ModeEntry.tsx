import { useTranslate } from '../i18n/index.js'
import styles from './shell.module.css'

/** 产品入口：只选守护或探索，不在这里堆功能。 */
export const ModeEntry = () => {
  const t = useTranslate()
  return (
    <div className={styles.entry}>
      <div className={styles.entryInner}>
        <h1 className={styles.entryTitle}>chat4code</h1>
        <p className={styles.entrySubtitle}>{t('modeEntrySubtitle')}</p>
        <div className={styles.cards}>
          <a className={styles.card} href="?mode=guard">
            <span className={styles.cardTitle}>{t('modeGuardTitle')}</span>
            <span className={styles.cardBody}>{t('modeGuardDesc')}</span>
          </a>
          <a className={styles.card} href="?mode=explore">
            <span className={styles.cardTitle}>{t('modeExploreTitle')}</span>
            <span className={styles.cardBody}>{t('modeExploreDesc')}</span>
          </a>
        </div>
        <a className={styles.legacy} href="?legacy=1">
          {t('modeLegacy')}
        </a>
      </div>
    </div>
  )
}
