import { clearAuxMemory, flushAuxStorage } from './auxStorage.js'
import { flushExploreSettings } from './exploreSettings.js'
import { lockVault, wipeVault } from './store.js'

/** 立即锁定：尽量把未落盘的加密设置写回，再清掉内存密钥并回到解锁页。 */
export const lockExplorationVault = async (): Promise<void> => {
  try {
    await flushExploreSettings()
    await flushAuxStorage()
  } catch {
    // 写入失败也要锁定。
  }
  lockVault()
  clearAuxMemory()
  window.location.reload()
}

/** 抹除探索数据：删除 Vault 元数据、存储键和数据库，再回到初始页。 */
export const wipeExplorationVault = async (): Promise<void> => {
  clearAuxMemory()
  await wipeVault()
  window.location.reload()
}
