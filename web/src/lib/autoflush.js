// 联网后自动补传暂存记录：网络恢复 / 页面重新可见 / 定时探测都会触发。
import { readQueue, queueFor } from './offline.js'
import { netState, computeHealth } from './network.js'

let flushing = false

// 在网络可用时依次补传离线队列。
export async function flushQueueIfOnline() {
  if (flushing) return
  // 先把服务端草稿合并回本机队列：浏览器数据被清过时，服务器那份才是唯一线索。
  try {
    const draftSync = await import('./draft-sync.js')
    await draftSync.restoreDraftsFromServer()
  } catch {
    /* 恢复失败不阻塞补传，下次可见性变化会再试 */
  }
  if (!readQueue().length) return
  if (netState.health.level === 'bad') return
  let mod
  try {
    mod = await import('./ledger-actions.js')
  } catch {
    // 旧页面引用已删除的 chunk：静默退出，下次回到前台会再试。
    return
  }
  flushing = true
  try {
    await mod.flushQueue(false)
  } finally {
    flushing = false
  }
}

// 启动离线队列自动补传。
export function startAutoFlush() {
  setInterval(() => {
    if (document.hidden) return
    if (computeHealth().level !== 'bad') flushQueueIfOnline()
  }, 15000)
  window.addEventListener('online', () => setTimeout(flushQueueIfOnline, 600))
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && readQueue().length) flushQueueIfOnline()
  })
}

// 读取当前账单待补传记录数量。
export function pendingCount(eventId) {
  return eventId ? queueFor(eventId).length : readQueue().length
}
