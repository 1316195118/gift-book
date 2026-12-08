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

// Web App Manifest 允许安装后的窗口使用多种显示模式。
// 只检查 standalone 会漏掉 Chrome / Edge 的 minimal-ui、fullscreen 和桌面窗口覆盖模式，
// 结果是安装在桌面上的 App 仍落到普通浏览器页面。顺序只用于记录命中的模式。
export const APP_DISPLAY_MODES = Object.freeze([
  'standalone',
  'minimal-ui',
  'fullscreen',
  'window-controls-overlay',
])

// Manifest 的 start_url 带上此参数，作为 iOS 未暴露 display-mode 时的启动兜底。
export const PWA_LAUNCH_PARAM = 'app'
export const PWA_LAUNCH_VALUE = 'pwa'

// 判断当前地址是否由主屏幕清单显式启动；普通站点链接不会带这个参数。
export function isExplicitAppLaunch(url = typeof window === 'undefined' ? '' : window.location.href) {
  if (!url) return false
  try {
    const launchUrl = new URL(url, 'http://localhost')
    return launchUrl.searchParams.get(PWA_LAUNCH_PARAM) === PWA_LAUNCH_VALUE
  } catch {
    return false
  }
}

// 返回当前命中的 App 显示模式；普通标签页返回 browser。
// 每个 matchMedia 单独容错：某些旧 WebView 会拒绝未知的 display-mode 查询。
export function getAppDisplayMode() {
  if (typeof window === 'undefined') return 'browser'
  // iOS 的 navigator.standalone 最稳定，优先检查可避开部分 Safari 版本
  // 对 display-mode 媒体查询返回 false 的兼容问题。
  if (window.navigator?.standalone === true) return 'standalone'
  if (isExplicitAppLaunch()) return 'standalone'
  for (const mode of APP_DISPLAY_MODES) {
    try {
      if (window.matchMedia?.(`(display-mode: ${mode})`)?.matches) return mode
    } catch {
      // 未知媒体查询不影响继续检查其他安装模式。
    }
  }
  if (typeof document !== 'undefined' && document.referrer?.includes('android-app://')) {
    return 'standalone'
  }
  return 'browser'
}

// 判断页面是否已以主屏幕 App 模式打开，涵盖 iOS、Android 和桌面 PWA。
export function isStandalone() {
  return getAppDisplayMode() !== 'browser'
}

// 判断 App 专属样式是否已经加载成功；普通浏览器不会命中。
export function isPwaAppMode() {
  return typeof document !== 'undefined' &&
    document.documentElement.classList.contains('pwa-app-mode')
}

// 判断当前设备是否运行 iOS、iPadOS 或桌面模式下的 iPadOS。
export function isIOS() {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  return /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

// 判断用户是否已在本机关闭安装提示。
export function isDismissed() {
  try { return localStorage.getItem(DISMISSED_KEY) === '1' } catch { return false }
}

// 记录用户已关闭安装提示，后续不再自动询问。
export function dismiss() {
  try { localStorage.setItem(DISMISSED_KEY, '1') } catch { /* 隐私模式忽略 */ }
}

// 清除安装提示的关闭记录。
export function resetDismissed() {
  try { localStorage.removeItem(DISMISSED_KEY) } catch { /* 忽略 */ }
}

// 是否值得提示安装。iOS 靠 UA 判断；其他平台等 beforeinstallprompt 事件。
// 判断浏览器是否提供可立即调用的安装提示。
export function canPrompt() {
  if (isStandalone() || isDismissed()) return false
  return Boolean(deferredPrompt) || isIOS()
}

// 在安装状态变化时调用外部刷新回调。
function onChange(callback) {
  if (typeof callback === 'function') callback()
}

// 在应用启动时调用一次，捕获浏览器推迟的安装事件。
// 初始化 PWA 安装提示。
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
// 调用浏览器保存的安装事件并处理用户选择。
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
// 根据平台选择原生安装提示或手动安装说明。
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
