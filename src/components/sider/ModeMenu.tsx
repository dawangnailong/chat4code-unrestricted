import { useTranslate } from '../../i18n/index.js'
import { APP_MODE } from '../../services/mode.js'
import { lockExplorationVault } from '../../services/vault/session.js'
import {
  IconBrowseOutline16,
  IconChevronDownOutline14,
  IconLockOutline16,
  IconPanelLeftOutline16,
  IconThinkOutline16,
} from '../base/icons.js'
import { Menu, type MenuOption } from '../base/Menu.js'
import styles from './Sider.module.css'

const switchMode = (mode: 'guard' | 'explore') => {
  if (APP_MODE === mode) {
    return
  }
  const url = new URL(location.href)
  url.search = ''
  url.searchParams.set('mode', mode)
  window.location.href = url.href
}

/** 侧栏顶部的模式入口：查看当前模式、切换守护/探索、锁定探索 Vault、回到模式选择页。 */
export const ModeMenu = () => {
  const t = useTranslate()
  const current =
    APP_MODE === 'explore'
      ? t('modeExploreTitle')
      : APP_MODE === 'guard'
        ? t('modeGuardTitle')
        : t('modeLegacy')

  const options: MenuOption[] = [
    {
      key: 'guard',
      label: t('modeSwitchGuard'),
      icon: <IconThinkOutline16 />,
      onSelect: () => switchMode('guard'),
    },
    {
      key: 'explore',
      label: t('modeSwitchExplore'),
      icon: <IconBrowseOutline16 />,
      onSelect: () => switchMode('explore'),
    },
  ]
  if (APP_MODE === 'explore') {
    options.push({
      key: 'lock',
      label: t('vaultLock'),
      icon: <IconLockOutline16 />,
      onSelect: () => {
        void lockExplorationVault()
      },
    })
  }
  options.push({
    key: 'modes',
    label: t('vaultBackToModes'),
    icon: <IconPanelLeftOutline16 />,
    onSelect: () => {
      window.location.href = location.pathname
    },
  })

  return (
    <Menu options={options}>
      {({ open, toggle }) => (
        <button
          type="button"
          className={styles.modePill}
          title={t('modeMenuLabel')}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={toggle}
        >
          {current}
          <IconChevronDownOutline14 />
        </button>
      )}
    </Menu>
  )
}
