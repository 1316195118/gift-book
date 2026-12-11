// API 客户端：统一错误分类，供离线队列判断“该重试还是该丢弃”。
// 约定：所有方法返回解析后的响应体 { success, data?, message?, code?, warning?, duplicate? }；
// 失败抛 ApiError（携带 code/status/data），调用方按 code 决定重试或丢弃。
// 敏感字段（口令、账簿钥匙）只通过调用方注入的解析器附加到请求头，不落日志。
import { clientId } from './client-id.js'
import { activityLabelFor, beginActivity, endActivity } from './activity.js'

// 保存收到 401 时打开管理员登录门的回调。
let authGateHandler = () => {}
// 保存需要选择家庭或输入访问码时打开家庭门的回调。
let familyGateHandler = () => {}
// 按请求路径和请求体解析当前账簿密钥，敏感值只进入请求头。
let ledgerKeyForRequest = () => ''

// 注册管理员认证失败时打开登录门的回调。
export function setAuthGateHandler(fn) {
  authGateHandler = fn
}

// 注册家庭会话失效时打开家庭门的回调。
export function setFamilyGateHandler(fn) {
  familyGateHandler = fn
}

// 注册按账簿读取内存密钥的解析器，供受保护请求使用。
export function setLedgerKeyResolver(fn) {
  ledgerKeyForRequest = fn
}

export class ApiError extends Error {
  // 创建带业务错误码、HTTP 状态和可选响应数据的错误对象。
  constructor(message, { code = 'REJECT', status = 0, data = null } = {}) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    // 少数错误要靠 data 继续走流程（例如重码登录要列出候选家庭）。
    this.data = data
  }
}

const REQUEST_TIMEOUT = 15000
const RETRY_DELAY = 400
const inFlightGets = new Map()

// 只把「连接层面失败」视作可重试；超时（AbortError）不重试，避免用户干等 30s。
// 判断错误是否属于可重试的网络中断或超时。
function isNetworkFailure(error) {
  return Boolean(error && (
    error instanceof TypeError ||
    /Failed to fetch|NetworkError|Load failed/i.test(String(error.message || ''))
  ))
}

// 在固定超时内执行 fetch，并在请求结束后清理计时器。
async function fetchWithTimeout(url, init) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

// 发起经过统一鉴权、超时与错误处理的 API 请求。
export function apiRequest(url, method = 'GET', data = null, options = {}) {
  method = String(method || 'GET').toUpperCase()
  const ledgerKey = options.ledgerKey ?? ledgerKeyForRequest(url, data)
  // 启动、SSE、网络恢复和多个面板可能同时请求同一份只读数据。
  // 共用在途 Promise，避免重复读盘与重复传输；不同账簿密钥不会互相复用。
  if (method !== 'GET' || options.dedupe === false) {
    return performApiRequest(url, method, data, options, ledgerKey)
  }
  const requestKey = `${url}\u0000${ledgerKey}`
  const running = inFlightGets.get(requestKey)
  if (running) return running
  const request = performApiRequest(url, method, data, { ...options, ledgerKey }, ledgerKey)
    .finally(() => {
      if (inFlightGets.get(requestKey) === request) inFlightGets.delete(requestKey)
    })
  inFlightGets.set(requestKey, request)
  return request
}

// 统一处理鉴权、超时、幂等重试、错误分类和活动状态，并返回响应体。
async function performApiRequest(url, method, data, options, ledgerKey) {
  const activityId = beginActivity(activityLabelFor(url, method))
  let activityFailed = false
  try {
    const headers = { 'Content-Type': 'application/json', 'X-Client-Id': clientId(), ...(options.headers || {}) }
    if (ledgerKey) headers['X-Ledger-Key'] = ledgerKey

    const init = {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers,
      body: data ? JSON.stringify(data) : undefined,
    }

    let response
    try {
      response = await fetchWithTimeout(url, init)
    } catch (error) {
      // 只重试幂等的 GET；写入类请求重试可能造成重复记账。
      if (method === 'GET' && options.retry !== false && isNetworkFailure(error)) {
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY))
        response = await fetchWithTimeout(url, init)
      } else {
        throw error
      }
    }

    let result = null
    try {
      result = await response.json()
    } catch {
      if (response.status === 401 && !options.skipAuthRedirect) {
        authGateHandler()
        throw new ApiError('未登录或登录已过期', { code: 'UNAUTHORIZED', status: 401 })
      }
      throw new ApiError(
        response.ok ? '响应格式异常' : `服务暂时不可用（${response.status}）`,
        { code: 'NETWORK', status: response.status },
      )
    }

    if (response.status === 401 && !options.skipAuthRedirect) {
      if (result?.code === 'family_required') {
        familyGateHandler()
        throw new ApiError(result.message || '请选择家庭并输入访问码', { code: 'FAMILY_REQUIRED', status: 401 })
      }
      authGateHandler()
      throw new ApiError('未登录或登录已过期', { code: 'UNAUTHORIZED', status: 401 })
    }

    if (!result.success) {
      const transient = !response.ok && (response.status >= 500 || response.status === 408 || response.status === 429)
      let code = transient ? 'NETWORK' : response.ok ? null : 'REJECT'
      if (result.code === 'ledger_key') code = 'LEDGER_KEY'
      if (result.code === 'ledger_locked') code = 'LEDGER_LOCKED'
      if (result.code === 'archived') code = 'ARCHIVED'
      if (result.code === 'admin_password_required') code = 'ADMIN_PASSWORD_REQUIRED'
      if (result.code === 'family_code') code = 'FAMILY_CODE'
      if (result.code === 'family_ambiguous') code = 'FAMILY_AMBIGUOUS'
      if (result.code === 'family_code_taken') code = 'FAMILY_CODE_TAKEN'
      if (result.code === 'admin_required') code = 'ADMIN_REQUIRED'
      if (result.code === 'family_readonly') code = 'FAMILY_READONLY'
      if (result.code === 'family_admin_required') code = 'FAMILY_ADMIN_REQUIRED'
      if (result.code === 'member_code') code = 'MEMBER_CODE'
      throw new ApiError(result.message || '请求失败', { code: code || 'REJECT', status: response.status, data: result.data ?? null })
    }
    return result
  } catch (error) {
    if (error instanceof ApiError) {
      activityFailed = error.code === 'NETWORK' || error.status >= 500
      throw error
    }
    const message = String(error?.message || '')
    const timedOut = error?.name === 'AbortError'
    if (timedOut || error instanceof TypeError || /Failed to fetch|NetworkError|Load failed|network/i.test(message)) {
      activityFailed = true
      throw new ApiError(timedOut ? '请求超时，请检查网络后重试' : '网络连接失败', { code: 'NETWORK' })
    }
    activityFailed = true
    throw new ApiError(message || '请求失败', { code: 'NETWORK' })
  } finally {
    endActivity(activityId, { failed: activityFailed })
  }
}

export const api = {
  // 探测服务是否在线，供网络状态与探针脚本使用。
  ping: () => apiRequest('/api/ping'),

  // 读取当前构建号和发布版本。
  build: () => apiRequest('/api/build'),

  // 读取服务端已启用的可选能力，例如 OCR。
  capabilities: () => apiRequest('/api/capabilities'),

  // 读取宾客码、来访码与 SEO 共用的当前公开访问地址及来源。
  sitePublicURL: () => apiRequest('/api/site/public-url'),

  // 保存或清除站点级公开根地址；空字符串表示回退环境变量或自动检测。
  saveSitePublicURL: (url) => apiRequest('/api/site/public-url', 'PUT', { url }),

  // 读取管理员登录状态；网络失败时按免登录状态降级。
  authState: async () => {
    const activityId = beginActivity('正在检查访问状态')
    try {
      const response = await fetchWithTimeout('/api/auth', { credentials: 'same-origin', cache: 'no-store' })
      return await response.json()
    } catch {
      return { enabled: false, authenticated: true }
    } finally {
      endActivity(activityId)
    }
  },

  // 使用管理员密码登录，登录失败时不跳转全局登录页。
  login: (password) => apiRequest('/api/auth', 'POST', { password }, { skipAuthRedirect: true }),

  // 首次设置、修改或关闭管理员密码。
  updateAuth: (payload) => apiRequest('/api/auth', 'PUT', payload),

  // 退出管理员会话并让服务端轮换会话密钥。
  logout: () => apiRequest('/api/auth', 'DELETE'),

  // 用一次性成员配对码登录家庭设备。
  familyMemberLogin: (payload) => apiRequest('/api/family/member-login', 'POST', payload, { skipAuthRedirect: true }),

  // 列出当前家庭管理员可维护的成员授权。
  familyMembers: () => apiRequest('/api/family/members'),

  // 创建成员授权；响应中的 pairingCode 只在这一次返回。
  createFamilyMember: (payload) => apiRequest('/api/family/members', 'POST', payload),

  // 撤销指定成员设备，下一次请求立即生效。
  deleteFamilyMember: (memberId) => apiRequest(`/api/family/members/${encodeURIComponent(memberId)}`, 'DELETE'),

  // 读取账簿列表。
  listEvents: () => apiRequest('/api/events'),

  // 读取指定账簿详情。
  getEvent: (id) => apiRequest(`/api/events/${encodeURIComponent(id)}`),

  // 创建新账簿并返回服务端记录。
  createEvent: (payload) => apiRequest('/api/events', 'POST', payload),

  // 保存指定账簿的设置。
  updateEvent: (id, payload) => apiRequest(`/api/events/${encodeURIComponent(id)}`, 'PUT', payload),

  // 删除指定账簿及其关联数据。
  deleteEvent: (id) => apiRequest(`/api/events/${encodeURIComponent(id)}`, 'DELETE'),

  // 把账簿迁移到指定家庭。
  moveEvent: (id, familyId) => apiRequest(`/api/events/${encodeURIComponent(id)}/move`, 'POST', { familyId }),

  // 校验账簿密钥能否解锁指定账簿。
  verifyEvent: (id, ledgerKey) =>
    apiRequest(`/api/events/${encodeURIComponent(id)}/verify`, 'POST', { action: 'verify' }, { ledgerKey }),

  // 读取指定账簿的礼金记录。
  listGifts: (eventId, ledgerKey) => apiRequest(`/api/gifts?eventId=${encodeURIComponent(eventId)}`, 'GET', null, ledgerKey !== undefined ? { ledgerKey } : {}),

  // 分页读取大型账簿，返回 items、page、pageSize、total 与 hasMore。
  listGiftPage: (eventId, page = 1, pageSize = 500, ledgerKey) =>
    apiRequest(
      `/api/gifts?eventId=${encodeURIComponent(eventId)}&page=${encodeURIComponent(page)}&pageSize=${encodeURIComponent(pageSize)}`,
      'GET',
      null,
      ledgerKey !== undefined ? { ledgerKey } : {},
    ),

  /** 新建礼金：payload = { eventId, encryptedContent, requestId, clientAt?, nameHash? }；返回体可能带 warning（近邻重复提醒）。 */
  createGift: (payload) => apiRequest('/api/gifts', 'POST', payload),
  // 读取尚未成功同步的加密礼金草稿。
  listPendingDrafts: () => apiRequest('/api/pending-drafts'),
  // 保存待同步草稿，供断网或刷新后恢复。
  savePendingDrafts: (drafts) => apiRequest('/api/pending-drafts', 'POST', { drafts }),
  // 按请求 ID 删除已经落库或明确放弃的草稿。
  deletePendingDrafts: (qids) => apiRequest('/api/pending-drafts', 'DELETE', { qids }),

  // 保存指定礼金记录的修改。
  updateGift: (eventId, giftId, payload) =>
    apiRequest(`/api/gifts/${encodeURIComponent(giftId)}?eventId=${encodeURIComponent(eventId)}`, 'PUT', {
      ...payload,
      eventId,
    }),

  // 删除指定礼金记录。
  deleteGift: (eventId, giftId) =>
    apiRequest(`/api/gifts/${encodeURIComponent(giftId)}?eventId=${encodeURIComponent(eventId)}`, 'DELETE'),

  // 读取交账复核密文快照。
  listHandovers: (eventId) => apiRequest(`/api/events/${encodeURIComponent(eventId)}/handovers`),

  // 保存只含密文的交账复核快照。
  saveHandover: (eventId, encryptedContent) =>
    apiRequest(`/api/events/${encodeURIComponent(eventId)}/handovers`, 'POST', { encryptedContent }),

  // 读取整站备份概况。
  backupInfo: () => apiRequest('/api/backup/info'),

  // 读取整站自动备份配置。
  autobackupGet: () => apiRequest('/api/autobackup'),

  // 保存整站自动备份的开关、周期和保留数量。
  autobackupSave: (payload) => apiRequest('/api/autobackup', 'PUT', payload),

  // 立即执行一次整站自动备份。
  autobackupRun: () => apiRequest('/api/autobackup/run', 'POST', {}),

  // 从指定自动备份恢复整站数据。
  autobackupRestore: (name) => apiRequest(`/api/autobackup/restore/${encodeURIComponent(name)}`, 'POST', {}),

  // 删除指定的整站自动备份文件。
  autobackupDelete: (name) => apiRequest(`/api/autobackup/file/${encodeURIComponent(name)}`, 'DELETE'),

  // 读取当前家庭会话及其公开信息。
  familyMe: () => apiRequest('/api/family/me'),

  // 由家庭成员修改本家庭名称、访问码或开放状态。
  familySelfUpdate: (payload) => apiRequest('/api/family/self', 'PUT', payload),

  // 列出当前家庭可以恢复的自动备份。
  familyAutoBackups: () => apiRequest('/api/family/auto-backups'),

  // 家庭还原要重新验证一次访问码：服务端读 X-Family-Code，管理员登录时可留空。
  familyAutoBackupRestore: (name, accessCode = '') =>
    apiRequest(`/api/family/auto-backups/restore/${encodeURIComponent(name)}`, 'POST', {},
      accessCode ? { headers: { 'X-Family-Code': accessCode } } : {}),

  // 读取管理员可见的家庭汇总。
  familyOverview: () => apiRequest('/api/families'),

  // 读取各家庭最近的账簿活动。
  familyActivity: () => apiRequest('/api/families/activity'),

  // 开启或关闭宾客登记，并可轮换公开令牌。
  guestToggle: (id, enabled, { regenerate = false } = {}) =>
    apiRequest(`/api/events/${encodeURIComponent(id)}/guest`, 'POST', { enabled, regenerate: Boolean(regenerate) }),
  // 列出来自宾客登记、等待主家确认的记录。
  guestPending: (id) => apiRequest(`/api/events/${encodeURIComponent(id)}/guest/pending`),
  // 忽略一条尚未确认的宾客登记。
  guestDismiss: (id, entry) => apiRequest(`/api/events/${encodeURIComponent(id)}/guest/pending/${encodeURIComponent(entry)}`, 'DELETE'),
  // 读取宾客登记页的公开信息。
  guestInfo: (token) => apiRequest(`/api/guest/${encodeURIComponent(token)}`),
  // 提交宾客登记，并等待家庭确认。
  guestSubmit: (token, body) => apiRequest(`/api/guest/${encodeURIComponent(token)}/gifts`, 'POST', body),

  // 开启或关闭来访登记，并可轮换公开令牌。
  visitToggle: (id, enabled, { regenerate = false } = {}) =>
    apiRequest(`/api/events/${encodeURIComponent(id)}/visit`, 'POST', { enabled, regenerate: Boolean(regenerate) }),
  // 读取指定账簿的来访登记列表。
  visitList: (id) => apiRequest(`/api/events/${encodeURIComponent(id)}/visit`),
  // 删除指定账簿中的一条来访登记。
  visitDelete: (id, visitID) => apiRequest(`/api/events/${encodeURIComponent(id)}/visit/${encodeURIComponent(visitID)}`, 'DELETE'),
  // 读取来访登记页的公开信息。
  visitInfo: (token) => apiRequest(`/api/visit/${encodeURIComponent(token)}`),
  // 提交一条来访登记。
  visitSubmit: (token, body) => apiRequest(`/api/visit/${encodeURIComponent(token)}`, 'POST', body),

  // 列出站点管理员可恢复的家庭归档。
  listFamilyArchives: () => apiRequest('/api/family/archives'),

  // 从指定家庭归档恢复家庭数据。
  restoreFamilyArchive: (name) => apiRequest(`/api/family/archives/restore/${encodeURIComponent(name)}`, 'POST', {}),

  // 让指定家庭的所有已登录设备重新验证。
  logoutAllDevices: (id) => apiRequest(`/api/families/${encodeURIComponent(id)}/logout-all`, 'POST', {}),

  // 读取最近的管理员操作审计记录。
  auditLog: (limit = 400) => apiRequest(`/api/audit?limit=${encodeURIComponent(limit)}`),

  // 使用家庭访问码登录家庭会话。
  familyLogin: (payload) => apiRequest('/api/family/login', 'POST', payload, { skipAuthRedirect: true }),
  // 读取当前家庭保存在服务端的偏好设置。
  familyPreferences: () => apiRequest('/api/family/preferences'),
  // 保存当前家庭的分类、声音和显示偏好。
  saveFamilyPreferences: (prefs) => apiRequest('/api/family/preferences', 'PUT', { preferences: prefs }),

  // 清除当前家庭会话 Cookie。
  familyLogout: () => apiRequest('/api/family/logout', 'POST', {}),

  // 读取管理员可见的完整家庭列表。
  listFamilies: () => apiRequest('/api/families'),

  // 创建家庭并初始化访问控制。
  createFamily: (payload) => apiRequest('/api/families', 'POST', payload),

  // 保存家庭管理设置。
  updateFamily: (id, payload) => apiRequest(`/api/families/${encodeURIComponent(id)}`, 'PUT', payload),

  // 读取家庭门可展示的免访问码家庭。
  openFamilies: () => apiRequest('/api/families/open'),

  // 删除家庭用管理员密码二次验证：401 是密码错误，不是登录过期，别弹管理员登录。
  deleteFamily: (id, payload) => apiRequest(`/api/families/${encodeURIComponent(id)}`, 'DELETE', payload, { skipAuthRedirect: true }),

  // 列出当前家庭可恢复的账簿快照。
  listTrash: () => apiRequest('/api/trash'),

  // 列出仅站点管理员可见的服务器快照。
  listSnapshots: () => apiRequest('/api/trash/snapshots'),

  // 删除指定的服务器快照。
  deleteSnapshot: (name) => apiRequest(`/api/trash/snapshots/${encodeURIComponent(name)}`, 'DELETE'),

  // 恢复指定账簿快照。
  restoreTrash: (name) => apiRequest(`/api/trash/restore/${encodeURIComponent(name)}`, 'POST', {}),
}
