// 待补传礼金的服务端副本同步。
// 浏览器 localStorage 队列只是临时草稿；同一份密文会同步写到服务端
// data/pending-drafts.json，清掉浏览器数据后可重新拉回，避免唯一副本丢失。
// 内容始终是 encryptedContent 密文，服务端按家庭隔离。

import { api } from './api.js'
import { readQueue, writeQueue } from './offline.js'
import { state as st } from '../store.js'

let pushing = false
let restoreTask = null

// 读取或规范化当前家庭标识。
function familyId() {
  return st.family?.id || ''
}

// 把待补传记录转换为服务端草稿格式。
function draftOf(entry) {
  return {
    qid: entry.qid,
    eventId: entry.eventId,
    encryptedContent: entry.encryptedContent,
    requestId: entry.requestId || '',
    clientAt: entry.clientAt || '',
    nameHash: entry.nameHash || '',
  }
}

// 入队时立即同步（失败不影响本机录入，网络恢复后会再同步一次）。
// 将一条本地待同步草稿写入服务端。
export function syncDraftToServer(entry) {
  if (!familyId() || !entry?.qid) return
  api.savePendingDrafts([draftOf(entry)]).catch(() => { /* 离线时留待下次同步 */ })
}

// 补传成功后删除服务端副本。
// 从服务端删除一条已同步或放弃的草稿。
export function removeDraftFromServer(qid) {
  if (!familyId() || !qid) return
  api.deletePendingDrafts([qid]).catch(() => { /* 下次会重试 */ })
}

// 启动时把服务端草稿与本地队列合并：按 qid 去重，服务端内容优先（它是权威副本）。
// 返回恢复的条数。
// 从服务端恢复本机刷新前尚未落库的草稿。
export function restoreDraftsFromServer() {
  if (restoreTask) return restoreTask
  if (!familyId()) return Promise.resolve(0)
  restoreTask = (async () => {
    try {
      const result = await api.listPendingDrafts()
      const remote = result?.data || {}
      const local = readQueue()
      const byQid = new Map()
      local.forEach((item) => byQid.set(item.qid, item))
      let restored = 0
      Object.entries(remote).forEach(([qid, draft]) => {
        if (!byQid.has(qid)) restored += 1
        byQid.set(qid, {
          qid,
          eventId: draft.eventId,
          encryptedContent: draft.encryptedContent,
          requestId: draft.requestId || '',
          clientAt: draft.clientAt || '',
          nameHash: draft.nameHash || '',
          queuedAt: byQid.get(qid)?.queuedAt || new Date().toISOString(),
          status: byQid.get(qid)?.status || 'pending',
          retryCount: byQid.get(qid)?.retryCount || 0,
          lastError: byQid.get(qid)?.lastError || '',
          lastAttemptAt: byQid.get(qid)?.lastAttemptAt || '',
          nextRetryAt: byQid.get(qid)?.nextRetryAt || '',
        })
      })
      if (restored > 0) {
        writeQueue([...byQid.values()])
        st.queueCount = readQueue().length
      }
      return restored
    } catch {
      return 0
    }
  })()
  return restoreTask
}

// 自动补传前先等恢复完成，避免「刚恢复的草稿」还没进队列就被判为空。
// 等待启动阶段的服务端草稿恢复完成。
export function waitDraftRestore() {
  return restoreTask || Promise.resolve(0)
}

// 网络恢复/下拉刷新时，把本地队列全量补同步到服务端（覆盖草稿端点的间歇失败）。
// 把当前全部可同步草稿批量写入服务端。
export async function syncAllDrafts() {
  if (!familyId() || pushing) return
  const list = readQueue()
  if (!list.length) return
  pushing = true
  try {
    await api.savePendingDrafts(list.map(draftOf))
  } catch {
    /* 下次再试 */
  } finally {
    pushing = false
  }
}

// 只在这里挂一次事件：入队/出队由 offline.js 广播，避免三处录入入口各自接线。
let started = false
// 监听草稿队列变化与网络恢复，并启动服务端草稿补偿同步。
export function initDraftSync() {
  if (started) return
  started = true
  window.addEventListener('gb-queue-changed', (e) => {
    const { action, item, qid } = e.detail || {}
    if (action === 'add' && item) syncDraftToServer(item)
    if (action === 'remove' && qid) removeDraftFromServer(qid)
  })
  window.addEventListener('online', () => { syncAllDrafts() })
  restoreDraftsFromServer()
}
