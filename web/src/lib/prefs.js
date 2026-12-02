// 设备级偏好（语音、大字、打印、锁定），全部存本地，不涉及账簿数据。
// 通知界面本地偏好已更新。
function markPrefsChanged() {
  // 用事件解耦，避免 prefs ↔ 同步模块的循环依赖。
  try { window.dispatchEvent(new CustomEvent('gb-prefs-changed')) } catch { /* SSR/测试 */ }
}

const VOICE_OPTIONS_KEY = 'giftbook_voice_options.v1'
const LARGE_TEXT_KEY = 'giftbook_large_text.v1'
const PRINT_OPTIONS_KEY = 'giftbook_print_options.v1'
const CATEGORY_KEY = 'giftbook_category'
const ENABLED_CATEGORIES_KEY = 'giftbook_enabled_categories.v1'
export const CATEGORY_KEYS = ['red', 'white', 'custom']

// 读取首页上次选择的红事/白事/自定义分类。
export const getHomeCategory = () => {
  try {
    const value = localStorage.getItem(CATEGORY_KEY)
    return value === 'white' || value === 'custom' ? value : 'red'
  } catch {
    return 'red'
  }
}

// 保存首页分类选择。
export const setHomeCategory = (cat) => {
  try {
    localStorage.setItem(CATEGORY_KEY, cat === 'white' || cat === 'custom' ? cat : 'red')
    markPrefsChanged()
  } catch {
    /* 隐私模式或禁用存储时只影响本机偏好，不阻断进入 */
  }
}

// 规范化并去重启用的家庭分类。
function normalizeEnabledCategories(value) {
  if (!Array.isArray(value)) return [...CATEGORY_KEYS]
  const picked = CATEGORY_KEYS.filter((cat) => value.includes(cat))
  // 首页至少要有一个可进入的分类，避免全部关闭后没有创建入口。
  return picked.length ? picked : [...CATEGORY_KEYS]
}

// 读取本机启用的家庭分类，并保证至少保留红事。
export function getEnabledCategories() {
  try {
    const parsed = JSON.parse(localStorage.getItem(ENABLED_CATEGORIES_KEY) || 'null')
    return normalizeEnabledCategories(parsed)
  } catch {
    return [...CATEGORY_KEYS]
  }
}

// 保存并同步本机启用的家庭分类。
export function saveEnabledCategories(categories) {
  const next = normalizeEnabledCategories(categories)
  try {
    localStorage.setItem(ENABLED_CATEGORIES_KEY, JSON.stringify(next))
    markPrefsChanged()
  } catch {
    /* 隐私模式或禁用存储时只在本次页面内生效 */
  }
  return next
}

// 读取并修正语音播报的开关、音量和语速。
export function getVoiceOptions() {
  try {
    const raw = localStorage.getItem(VOICE_OPTIONS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      const rate = Number(parsed.rate)
      const volume = Number(parsed.volume)
      return {
        rate: Number.isFinite(rate) ? Math.min(2, Math.max(0.5, rate)) : 1,
        volume: Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 1,
      }
    }
  } catch {
    /* 忽略 */
  }
  return { rate: 1, volume: 1 }
}

// 保存语音开关、音量和语速。
export function saveVoiceOptions(options) {
  try {
    localStorage.setItem(VOICE_OPTIONS_KEY, JSON.stringify(options))
    markPrefsChanged()
  } catch {
    /* 忽略 */
  }
}

// 判断用户是否启用了大字号显示。
export const isLargeText = () => {
  try {
    return localStorage.getItem(LARGE_TEXT_KEY) === '1'
  } catch {
    return false
  }
}

// 保存大字号显示偏好并更新根页面样式。
export function saveLargeText(on) {
  try {
    localStorage.setItem(LARGE_TEXT_KEY, on ? '1' : '0')
    markPrefsChanged()
  } catch {
    /* 忽略 */
  }
  document.documentElement.classList.toggle('large-text', on)
}

// 读取打印字号、页边距和附录偏好，非法值回落到默认。
export function getPrintOptions() {
  try {
    const raw = localStorage.getItem(PRINT_OPTIONS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      return {
        fontSize: parsed.fontSize === 'large' || parsed.fontSize === 'xlarge' ? parsed.fontSize : 'normal',
        margin: parsed.margin === 'narrow' || parsed.margin === 'wide' ? parsed.margin : 'normal',
        appendix: parsed.appendix !== false,
      }
    }
  } catch {
    /* 忽略 */
  }
  return { fontSize: 'normal', margin: 'normal', appendix: true }
}

// 保存打印字号、边距和附录设置。
export function savePrintOptions(options) {
  try {
    localStorage.setItem(PRINT_OPTIONS_KEY, JSON.stringify(options))
    markPrefsChanged()
  } catch {
    /* 忽略 */
  }
}

// 把打印字号档位换算为相对缩放比例。
export function printOptionsScale() {
  const o = getPrintOptions()
  return o.fontSize === 'large' ? 1.12 : o.fontSize === 'xlarge' ? 1.24 : 1
}

// 把打印页边距档位换算为横向和纵向尺寸。
export function printOptionsMargins() {
  const o = getPrintOptions()
  if (o.margin === 'narrow') return { x: '9mm', y: '7mm' }
  if (o.margin === 'wide') return { x: '20mm', y: '16mm' }
  return { x: '15mm', y: '12mm' }
}

// 生成注入打印视图的字号和页边距 CSS 变量。
export function printOptionsCss() {
  const scale = printOptionsScale()
  const m = printOptionsMargins()
  return `#print-view { --print-font-scale: ${scale}; --print-margin-x: ${m.x}; --print-margin-y: ${m.y}; }`
}

// 把当前打印偏好写入指定视图的 CSS 变量。
export function applyPrintOptionsToView(view) {
  if (!view) return
  const scale = printOptionsScale()
  const m = printOptionsMargins()
  view.style.setProperty('--print-font-scale', String(scale))
  view.style.setProperty('--print-margin-x', m.x)
  view.style.setProperty('--print-margin-y', m.y)
}

// 生成指定账簿在本机保存锁定状态的键。
export const lockStorageKey = (eventId) => `giftbook_lock_${eventId || ''}`

// 读取指定账簿是否在本机保持锁定。
export const readLocked = (eventId) => {
  try {
    return localStorage.getItem(lockStorageKey(eventId)) === '1'
  } catch {
    return false
  }
}

// 保存指定账簿的锁定状态。
export const writeLocked = (eventId, locked) => {
  try {
    localStorage.setItem(lockStorageKey(eventId), locked ? '1' : '0')
  } catch {
    /* 隐私模式忽略 */
  }
}

// 生成指定账簿保存二维码浮层位置的键。
export const qrStorageKey = (eventId) => `giftbook_qr_${eventId || ''}`

/* ---- 动效与音效档位：feedback.js / sound.js 共用，避免两处逻辑漂移 ---- */
const MOTION_KEY = 'giftbook_motion'
const SOUND_KEY = 'giftbook_sound'

// 读取当前动效偏好。
export function motionPreference() {
  try {
    const value = localStorage.getItem(MOTION_KEY)
    return value === 'full' || value === 'reduce' ? value : 'system'
  } catch {
    return 'system'
  }
}

// 保存动效偏好并立即应用。
export function setMotionPreference(value) {
  const next = value === 'full' || value === 'reduce' ? value : 'system'
  try { localStorage.setItem(MOTION_KEY, next) } catch { /* 忽略 */ }
  markPrefsChanged()
  applyMotionClass()
  return next
}

// 切换并持久化动效偏好。
export function toggleMotionPreference() {
  return setMotionPreference(motionPreference() === 'full' ? 'system' : 'full')
}

// 读取系统减少动效偏好。
export function prefersReducedMotion() {
  const pref = motionPreference()
  if (pref === 'full') return false
  if (pref === 'reduce') return true
  return typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

// 根据系统偏好把全站动效切换为完整或精简模式。
export function applyMotionClass() {
  document.documentElement.classList.toggle('motion-full', motionPreference() === 'full')
}

/** 提示音默认关闭，只有用户显式开启才写 'on'。 */
// 读取界面音效开关状态。
export function soundEnabled() {
  try {
    return localStorage.getItem(SOUND_KEY) === 'on'
  } catch {
    return false
  }
}

// 保存界面提示音开关。
export function setSoundEnabled(on) {
  try { localStorage.setItem(SOUND_KEY, on ? 'on' : 'off') } catch { /* 忽略 */ }
  markPrefsChanged()
}
