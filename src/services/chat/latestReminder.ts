import { getRegionName, provinces, specialPlaceName, type UserLocation } from '../location.js'
import { APP_MODE } from '../mode.js'
import type { Locale } from '../settings.js'
import { formatDate } from '../../utils/format.js'
import { translate } from '../../i18n/index.js'

const locationName = (location: UserLocation | null, locale: Locale): string => {
  if (!location) {
    return ''
  }
  if (location.custom) {
    return location.custom
  }
  if (location.place) {
    return specialPlaceName(location.place, locale)
  }
  if (location.region === 'CN' && locale === 'zh-CN') {
    const province = provinces.find((item) => item.code === location.province)
    const city = province?.cities.find((item) => item.code === location.city)
    return city?.name ?? province?.name ?? getRegionName('CN', locale)
  }
  return getRegionName(location.region, locale)
}

/** 没有手动位置时用系统时区给出粗粒度位置（城市名），供守护/探索默认开启的位置信息使用 */
const systemLocationName = (): string => {
  if (typeof Intl === 'undefined') {
    return ''
  }
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (!zone) {
      return ''
    }
    const city = zone.split('/').pop()?.replaceAll('_', ' ')
    return city || zone
  } catch {
    return ''
  }
}

/** 模型约定的五项信息；日期与星期使用浏览器本地时区，避免 UTC 日期跨日。 */
export const createLatestReminder = (
  {
    locale,
    location,
    locationEnabled = true,
  }: { locale: Locale; location: UserLocation | null; locationEnabled?: boolean },
  now = new Date()
): string => {
  const place = locationEnabled
    ? location
      ? locationName(location, locale)
      : APP_MODE === 'legacy'
        ? ''
        : systemLocationName()
    : ''
  return [
    formatDate(now),
    new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(now),
    place,
    'Web',
    translate('latestReminderLanguage'),
  ].join(',')
}
