// PWA 安装引导：Android/Chrome 可真正一键安装（beforeinstallprompt + prompt），
// iOS Safari 不开放该 API，只能引导用户走「分享 → 添加到主屏幕」。
// 状态持久化在本机：忽略后不再打扰，已在独立模式则完全不提示。

const DISMISSED_KEY = 'giftbook_install_dismissed.v1'

// 安装卖点与按钮文案集中定义，避免横幅/设置入口各自写一套。
export const INSTALL_COPY = {
  bannerTitle: '装到桌面，打开更快',
  bannerAndroid: '一键添加，离线也能打开',
  bannerIOS: '点分享 → 添加到主屏幕',
  settingsTitle: '添加到桌面',
  settingsStandalone: '已在桌面模式运行',
  settingsIOS: '用分享菜单添加到主屏幕',
  settingsDefault: '一键安装到桌面',
}

let deferredPrompt = null
let listenersReady = false

export function isStandalone() {
  if (typeof window === 'undefined') return false
  return window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true ||
    document.referrer.includes('android-app://')
}

export function isIOS() {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  return /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function isDismissed() {
  try { return localStorage.getItem(DISMISSED_KEY) === '1' } catch { return false }
}

export function dismiss() {
  try { localStorage.setItem(DISMISSED_KEY, '1') } catch { /* 隐私模式忽略 */ }
}

export function resetDismissed() {
  try { localStorage.removeItem(DISMISSED_KEY) } catch { /* 忽略 */ }
}

// 是否值得提示安装。iOS 靠 UA 判断；其他平台等 beforeinstallprompt 事件。
export function canPrompt() {
  if (isStandalone() || isDismissed()) return false
  return Boolean(deferredPrompt) || isIOS()
}

function onChange(callback) {
  if (typeof callback === 'function') callback()
}

// 在应用启动时调用一次，捕获浏览器推迟的安装事件。
export function initInstallPrompt(onChangeCallback) {
  if (listenersReady || typeof window === 'undefined') return
  listenersReady = true
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt = event
    onChange(onChangeCallback)
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    dismiss()
    onChange(onChangeCallback)
  })
}

// 真正的一键安装（仅 Android/Chrome 等支持 beforeinstallprompt 的浏览器）。
// 返回 'accepted' | 'dismissed' | 'unavailable'。
export async function promptInstall() {
  if (!deferredPrompt) return 'unavailable'
  const prompt = deferredPrompt
  deferredPrompt = null
  try {
    await prompt.prompt()
    const choice = await prompt.userChoice
    if (choice?.outcome === 'accepted') {
      dismiss()
      return 'accepted'
    }
    return 'dismissed'
  } catch {
    return 'unavailable'
  }
}

// 从「设置 → 本机与关于」主动触发：能一键就一键，iOS 才弹三步引导。
export async function requestInstall() {
  if (typeof window === 'undefined') return
  if (isIOS()) {
    window.dispatchEvent(new Event('gb-install-guide'))
    return
  }
  if (deferredPrompt) {
    await promptInstall()
  } else {
    // 浏览器还没派发事件（或不满足 PWA 条件），给出通用说明。
    window.dispatchEvent(new Event('gb-install-guide'))
  }
}
