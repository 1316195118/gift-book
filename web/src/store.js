// 全局应用状态：字典顺序与旧版单文件里的状态变量一一对应，便于对照移植。
import { reactive } from 'vue'
import {
  NO_PASSWORD_HASH, NO_PASSWORD_KEY, LedgerCrypto, hashPassword, ledgerKeyFor,
} from './lib/crypto.js'
import { getEnabledCategories, getHomeCategory, isLargeText, saveLargeText } from './lib/prefs.js'
import { readCache } from './lib/offline.js'

const initialEnabledCategories = getEnabledCategories()
const initialHomeCategory = getHomeCategory()

export const state = reactive({
  // 数据
  currentEvent: null,
  currentPassword: null,
  gifts: [],
  giftsLoaded: false,
  currentPage: 1,
  cachedEvents: {},
  eventsLoaded: false,
  eventsLoading: false,
  // 账簿列表读取失败时的内联提示；不再用阻塞弹窗打断首页。
  eventsError: '',
  ledgerKeys: new Map(),
  // 只存在当前标签页内存里：用于本次会话内已解锁账簿的跨簿档案汇总。
  ledgerPasswords: new Map(),

  // 界面
  route: 'home', // home | template | setup | main
  homeCategory: initialEnabledCategories.includes(initialHomeCategory) ? initialHomeCategory : initialEnabledCategories[0],
  enabledCategories: initialEnabledCategories,
  largeText: isLargeText(),
  locked: false,
  offlineMode: false,
  syncMessage: '',
  syncIsError: false,
  ledgerLoadStage: '',
  ledgerLoadProgress: null,
  queueCount: 0,
  netHealth: { level: 'bad', text: '检测中' },
  version: '',
  build: '',
  ocrAvailable: true,

  // 认证
  authEnabled: false,
  authSetupRequired: false,
  authChecked: false,
  // 多家庭部署：管理员密码为必需项，界面据此锁定开关。
  multiFamily: false,
  authGate: false,
  // 管理员门有两种用途：login（已设密码时登录）与 setup（首次设置管理员密码）。
  authGateMode: 'login',
  family: null,
  familyGate: false,

  // 弹窗
  guestToken: '',
  visitToken: '',
  modal: { open: false, title: '', size: 'default', theme: '', content: null, actions: [] },
})

export const st = state

export const CATEGORY_LABEL = { red: '红事', white: '白事', custom: '自定义' }

const ROUTE_DEPTH = { home: 0, template: 1, setup: 2, main: 3 }
let themeTimer = null

// 切换当前页面路由，并为入场动画标记前进或返回方向。
export function setRoute(route) {
  const from = state.route
  const deeper = (ROUTE_DEPTH[route] ?? 0) >= (ROUTE_DEPTH[from] ?? 0)
  // 供 CSS 选择入场方向：往里走从右进、返回从左回、进账簿是翻页。
  document.documentElement.dataset.viewDirection = route === 'main' ? 'book' : (deeper ? 'forward' : 'back')
  state.route = route
}

// 规范化并切换家庭首页分类。
export function setHomeCategoryState(cat) {
  state.homeCategory = cat === 'white' || cat === 'custom' ? cat : 'red'
}

// 手机浏览器的状态栏/地址栏跟随当前主题的主色：白事不该顶一条大红边。
const THEME_CHROME = { 'theme-festive': '#ab2b21', 'theme-solemn': '#33475a', 'theme-custom': '#7d4036' }

// 把移动浏览器地址栏主题色同步为当前主题主色。
function syncThemeColor(theme) {
  const meta = document.querySelector('meta[name="theme-color"]')
  if (!meta) return
  const accent = getComputedStyle(document.body).getPropertyValue('--accent').trim()
  meta.setAttribute('content', accent || THEME_CHROME[theme] || '#ab2b21')
}

// 应用页面主题、场合标记和切换过渡，并同步浏览器主题色。
export function setBodyTheme(themeName) {
  const theme = ['theme-solemn', 'theme-custom'].includes(themeName) ? themeName : 'theme-festive'
  const changed = !document.body.classList.contains(theme)
  document.body.classList.toggle('theme-solemn', theme === 'theme-solemn')
  document.body.classList.toggle('theme-festive', theme === 'theme-festive')
  document.body.classList.toggle('theme-custom', theme === 'theme-custom')
  document.body.dataset.theme = theme.replace('theme-', '')
  document.body.dataset.occasion = theme === 'theme-solemn' ? 'white' : theme === 'theme-custom' ? 'custom' : 'red'
  syncThemeColor(theme)
  if (changed) {
    document.documentElement.classList.add('theme-shifting')
    clearTimeout(themeTimer)
    themeTimer = setTimeout(() => document.documentElement.classList.remove('theme-shifting'), 460)
  }
}

// 应用大字模式并持久化用户偏好。
export function applyLargeText(on) {
  state.largeText = on
  saveLargeText(on)
}

// 在当前标签页内存中记住账簿密钥和临时密码。
export function rememberLedgerKey(eventId, password) {
  if (!eventId || !password) return
  state.ledgerKeys.set(String(eventId), ledgerKeyFor(password))
  state.ledgerPasswords.set(String(eventId), password)
}

// 返回指定账簿已解锁的请求密钥。
export function ledgerKeyForEvent(eventId) {
  return state.ledgerKeys.get(String(eventId)) || ''
}

// 判断当前会话是否已持有指定账簿的内存解密密钥。
export const hasLedgerKey = (eventId) => Boolean(state.ledgerKeys.get(String(eventId)))

// 返回当前标签页内保存的账簿临时密码。
export const ledgerPasswordForEvent = (eventId) => state.ledgerPasswords.get(String(eventId)) || ''

// 会话恢复：每个标签页独立密钥，10 分钟内刷新可回到原账簿。
// 获取或生成当前标签页专属的会话加密密钥。
const sessionKey = () => {
  try {
    let secret = sessionStorage.getItem('giftbook_session_secret')
    if (!secret) {
      const bytes = new Uint8Array(32)
      crypto.getRandomValues(bytes)
      secret = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
      sessionStorage.setItem('giftbook_session_secret', secret)
    }
    return secret
  } catch {
    return NO_PASSWORD_KEY
  }
}

// 把账簿、家庭和加密后的临时密码写入会话存储。
export function storeSession(event, password) {
  try {
    const encryptedPassword = LedgerCrypto.encrypt(password, sessionKey())
    sessionStorage.setItem(
      'activeEventSession',
      JSON.stringify({ event, encryptedPassword, familyId: state.family?.id || '', savedAt: Date.now() }),
    )
  } catch (err) {
    console.error('会话存储失败', err)
  }
}

// 刷新会话最后活动时间，避免有效会话过早过期。
export function touchSession() {
  try {
    const raw = sessionStorage.getItem('activeEventSession')
    if (!raw) return
    const data = JSON.parse(raw)
    data.savedAt = Date.now()
    sessionStorage.setItem('activeEventSession', JSON.stringify(data))
  } catch {
    /* 忽略 */
  }
}

// 用最新账簿设置更新会话内当前账簿和目标账簿摘要。
export function updateSessionEvent(event) {
  try {
    const raw = sessionStorage.getItem('activeEventSession')
    const data = raw ? JSON.parse(raw) : null
    if (data && data.event && data.event.id === event.id) {
      data.event = { ...data.event, kdf: event.kdf, qrcode: event.qrcode }
      sessionStorage.setItem('activeEventSession', JSON.stringify(data))
    }
  } catch {
    /* 忽略 */
  }
}

// 清除本机保存的最近家庭和账簿会话。
export function clearSession() {
  try {
    sessionStorage.removeItem('activeEventSession')
  } catch {
    /* 忽略 */
  }
}

// 读取本机保存的最近家庭与账簿会话，非法数据返回 null。
export function readSession() {
  try {
    const raw = sessionStorage.getItem('activeEventSession')
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

// 使用当前标签页会话密钥解密恢复的账簿密码。
export function decryptSessionPassword(encryptedPassword) {
  return LedgerCrypto.decrypt(encryptedPassword, sessionKey())
}

export { hashPassword, NO_PASSWORD_KEY, NO_PASSWORD_HASH, LedgerCrypto, readCache }
