// 离线缓存与待补传队列：只保存密文与公开参数，不保存姓名、金额等明文。
// 缓存与队列按家庭分键，换家庭后不会读到上一家的数据。
const CACHE_BASE = 'giftbook_offline_cache.v2'
const QUEUE_BASE = 'giftbook_offline_queue.v2'
const LEGACY_CACHE = 'giftbook_offline_cache.v1'
const LEGACY_QUEUE = 'giftbook_offline_queue.v1'
const MIGRATED_FLAG = 'giftbook_offline_family_migrated'
const CACHE_MAX_GIFTS = 800

let activeFamily = ''
// 返回当前家庭的本地缓存后缀，未登录时使用 default。
const familySuffix = () => activeFamily || 'default'
// 生成当前家庭的账簿缓存键。
const cacheKey = () => `${CACHE_BASE}:${familySuffix()}`
// 生成当前家庭的待补传队列键。
const queueKey = () => `${QUEUE_BASE}:${familySuffix()}`

// 由启动流程在拿到当前家庭后调用；只影响此后读写哪个家庭的缓存。
// 切换本地缓存所属家庭，并重置单次迁移状态。
export function setCacheFamily(familyId) {
  const next = familyId || ''
  if (next === activeFamily) return
  activeFamily = next
  migrateLegacy()
}

// 单家庭升级到多家庭时，旧缓存没有 familyId，归入默认家庭；只迁移一次。
// 把单家庭时代的旧缓存迁移到 default 家庭，且只执行一次。
function migrateLegacy() {
  const suffix = familySuffix()
  if (suffix !== 'default' && suffix !== 'fam_default') return
  try {
    if (localStorage.getItem(MIGRATED_FLAG)) return
    if (!localStorage.getItem(cacheKey()) && localStorage.getItem(LEGACY_CACHE)) {
      localStorage.setItem(cacheKey(), localStorage.getItem(LEGACY_CACHE))
    }
    if (!localStorage.getItem(queueKey()) && localStorage.getItem(LEGACY_QUEUE)) {
      localStorage.setItem(queueKey(), localStorage.getItem(LEGACY_QUEUE))
    }
    localStorage.removeItem(LEGACY_CACHE)
    localStorage.removeItem(LEGACY_QUEUE)
    localStorage.setItem(MIGRATED_FLAG, '1')
  } catch {
    /* 隐私模式下忽略 */
  }
}

// 读取当前家庭的离线账簿缓存，损坏时返回空结构。
export function readCache() {
  try {
    const raw = localStorage.getItem(cacheKey())
    const data = raw ? JSON.parse(raw) : null
    return data && typeof data === 'object' ? data : { events: {}, ledgers: {} }
  } catch {
    return { events: {}, ledgers: {} }
  }
}

// 备份恢复后清掉本机缓存的账簿数据，避免离线打开时看到恢复前的旧记录。
// 清除指定账簿的离线缓存。
export function clearLedgerCache() {
  const cache = readCache()
  writeCache({ ...cache, ledgers: {} })
}

// 整站还原会改动所有家庭：把各家庭的礼金缓存都清掉，避免离线读到旧数据。
// 清除当前家庭的全部离线账簿缓存。
export function clearAllLedgerCaches() {
  try {
    const keys = []
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i)
      if (key && key.startsWith('giftbook_offline_cache.')) keys.push(key)
    }
    keys.forEach((key) => {
      try {
        const data = JSON.parse(localStorage.getItem(key) || 'null')
        if (data && typeof data === 'object') {
          data.ledgers = {}
          localStorage.setItem(key, JSON.stringify(data))
        }
      } catch {
        /* 忽略单个损坏的缓存 */
      }
    })
  } catch {
    /* 隐私模式忽略 */
  }
}

// 安全写入当前家庭离线缓存，配额不足时返回失败。
export function writeCache(data) {
  try {
    localStorage.setItem(cacheKey(), JSON.stringify(data))
    return true
  } catch {
    try {
      localStorage.setItem(cacheKey(), JSON.stringify({ events: data.events, ledgers: {} }))
    } catch {
      /* 隐私模式忽略 */
    }
    return false
  }
}

const EVENT_CACHE_FIELDS = [
  'id', 'name', 'displayId', 'theme', 'category', 'createdAt', 'startDateTime', 'endDateTime',
  'totalAmount', 'giftCount', 'hasPassword', 'template', 'coverStyle', 'location', 'kdf',
]

// 缓存当前家庭可离线访问的账簿摘要列表。
export function cacheEventList(allEvents) {
  const data = readCache()
  data.events = {}
  Object.values(allEvents || {}).forEach((ev) => {
    if (!ev || !ev.id) return
    const slim = {}
    EVENT_CACHE_FIELDS.forEach((k) => {
      if (ev[k] !== undefined) slim[k] = ev[k]
    })
    data.events[ev.id] = slim
  })
  Object.keys(data.ledgers || {}).forEach((id) => {
    if (!data.events[id]) delete data.ledgers[id]
  })
  writeCache(data)
}

// 缓存指定账簿的密文礼金列表。
export function cacheLedgerGifts(eventId, list) {
  const data = readCache()
  data.ledgers = data.ledgers || {}
  const entry = data.ledgers[eventId] || {}
  entry.savedAt = Date.now()
  entry.gifts = list.slice(0, CACHE_MAX_GIFTS).map((g) => ({
    id: g.id,
    encryptedContent: g.encryptedContent,
    createdAt: g.createdAt,
    updatedAt: g.updatedAt,
  }))
  entry.truncated = list.length > CACHE_MAX_GIFTS
  data.ledgers[eventId] = entry
  writeCache(data)
}

// 缓存离线解锁所需的账簿密码校验值。
export function cacheLedgerVerifier(eventId, verifier) {
  if (!verifier) return
  const data = readCache()
  data.ledgers = data.ledgers || {}
  data.ledgers[eventId] = data.ledgers[eventId] || {}
  data.ledgers[eventId].verifier = verifier
  writeCache(data)
}

// 读取指定账簿缓存的密码校验值。
export function readLedgerVerifier(eventId) {
  return readCache().ledgers?.[eventId]?.verifier || null
}

// 读取指定账簿的离线缓存。
export function readCachedLedger(eventId) {
  return readCache().ledgers?.[eventId] || null
}

// ---- 待补传队列 ----

// 读取当前家庭的待补传礼金队列，损坏时返回空数组。
export function readQueue() {
  try {
    const raw = localStorage.getItem(queueKey())
    if (!raw) return []
    const list = JSON.parse(raw)
    if (!Array.isArray(list)) return []
    const clean = []
    list.forEach((item, index) => {
      if (!item || !item.eventId || typeof item.encryptedContent !== 'string' || !item.encryptedContent) return
      const entry = {
        qid: item.qid ? String(item.qid) : `legacy-${index}-${item.queuedAt || ''}`,
        eventId: String(item.eventId),
        encryptedContent: item.encryptedContent,
        queuedAt: item.queuedAt || new Date().toISOString(),
        status: ['pending', 'retrying', 'blocked'].includes(item.status) ? item.status : 'pending',
        retryCount: Math.max(0, Number(item.retryCount) || 0),
      }
      if (item.requestId) entry.requestId = String(item.requestId)
      // clientAt/nameHash 参与服务端近邻去重，补传时必须一起带回，否则重复提醒失效。
      if (item.clientAt) entry.clientAt = String(item.clientAt)
      if (item.nameHash) entry.nameHash = String(item.nameHash)
      if (item.lastError) entry.lastError = String(item.lastError).slice(0, 240)
      if (item.lastAttemptAt) entry.lastAttemptAt = String(item.lastAttemptAt)
      if (item.nextRetryAt) entry.nextRetryAt = String(item.nextRetryAt)
      clean.push(entry)
    })
    const encoded = JSON.stringify(clean)
    if (encoded !== raw) {
      try {
        if (clean.length) localStorage.setItem(queueKey(), encoded)
        else localStorage.removeItem(queueKey())
      } catch {
        /* 忽略 */
      }
    }
    return clean
  } catch {
    return []
  }
}

// 安全写入当前家庭待补传队列。
export function writeQueue(list) {
  try {
    if (list.length) localStorage.setItem(queueKey(), JSON.stringify(list))
    else localStorage.removeItem(queueKey())
    return true
  } catch {
    return false
  }
}

// 筛选指定账簿的待补传记录。
export function queueFor(eventId) {
  return readQueue().filter((item) => String(item.eventId) === String(eventId))
}

// 队列变化用事件广播：入队/出队可能发生在录入卡片、批量导入、OCR 三处，
// 由需要服务端副本的模块（draft-sync）自己订阅，避免每个入口都改一遍。
// 广播待补传队列变化，让草稿同步模块刷新服务端副本。
function emitQueueChange(action, detail) {
  try {
    window.dispatchEvent(new CustomEvent('gb-queue-changed', { detail: { action, ...detail } }))
  } catch {
    /* 非浏览器环境忽略 */
  }
}

// 把一条服务端未接收的加密礼金加入本机队列。
export function enqueueGift(record) {
  const list = readQueue()
  const item = {
    qid: `q${Date.now()}${Math.random().toString(36).slice(2, 6)}`,
    eventId: String(record.eventId),
    encryptedContent: record.encryptedContent,
    queuedAt: new Date().toISOString(),
    status: 'pending',
    retryCount: 0,
  }
  if (record.requestId) item.requestId = String(record.requestId)
  if (record.clientAt) item.clientAt = String(record.clientAt)
  if (record.nameHash) item.nameHash = String(record.nameHash)
  list.push(item)
  writeQueue(list)
  emitQueueChange('add', { item })
  return item
}

// 按请求 ID 从待补传队列移除记录并广播变化。
export function removeQueued(qid) {
  writeQueue(readQueue().filter((item) => item.qid !== qid))
  emitQueueChange('remove', { qid })
}

// 更新单条队列项的状态；只改写本地重试元数据，不触碰密文。
export function updateQueued(qid, patch) {
  const list = readQueue()
  const index = list.findIndex((item) => item.qid === qid)
  if (index < 0) return null
  const next = { ...list[index], ...patch, qid: list[index].qid }
  list[index] = next
  writeQueue(list)
  emitQueueChange('update', { item: next })
  return next
}

// 记录一次补传失败，并给出指数退避时间；鉴权或只读错误标记为需要处理。
export function markQueueFailure(qid, error, blocked = false) {
  const current = readQueue().find((item) => item.qid === qid)
  if (!current) return null
  const retries = Math.max(0, Number(current.retryCount) || 0) + 1
  const delay = Math.min(5 * 60 * 1000, 5 * 1000 * (2 ** Math.min(6, retries - 1)))
  return updateQueued(qid, {
    status: blocked ? 'blocked' : 'retrying',
    retryCount: retries,
    lastAttemptAt: new Date().toISOString(),
    nextRetryAt: new Date(Date.now() + delay).toISOString(),
    lastError: String(error?.message || error || '补传失败').slice(0, 240),
  })
}
