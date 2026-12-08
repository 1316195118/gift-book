import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  APP_DISPLAY_MODES,
  getAppDisplayMode,
  isExplicitAppLaunch,
  isStandalone,
} from './install.js'

// 为测试构造一个只命中指定 display-mode 的 matchMedia。
function mockDisplayMode(mode) {
  vi.stubGlobal('matchMedia', vi.fn((query) => ({
    matches: query === `(display-mode: ${mode})`,
    media: query,
  })))
}

describe('PWA 独立模式识别', () => {
  beforeEach(() => {
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: false })
    Object.defineProperty(document, 'referrer', { configurable: true, value: '' })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: false })
    Object.defineProperty(document, 'referrer', { configurable: true, value: '' })
  })

  it('普通浏览器标签页不启用 App 壳', () => {
    mockDisplayMode('browser')
    expect(getAppDisplayMode()).toBe('browser')
    expect(isStandalone()).toBe(false)
  })

  it.each(APP_DISPLAY_MODES)('识别 %s 安装窗口', (mode) => {
    mockDisplayMode(mode)
    expect(getAppDisplayMode()).toBe(mode)
    expect(isStandalone()).toBe(true)
  })

  it('识别 iOS 主屏幕独立窗口', () => {
    mockDisplayMode('browser')
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: true })
    expect(getAppDisplayMode()).toBe('standalone')
  })

  it('识别清单启动参数作为 iOS 兜底', () => {
    mockDisplayMode('browser')
    expect(isExplicitAppLaunch('https://gift.example/?app=pwa')).toBe(true)
    expect(isExplicitAppLaunch('https://gift.example/?app=pwa&from=home')).toBe(true)
    expect(isExplicitAppLaunch('https://gift.example/?app=browser')).toBe(false)
  })

  it('识别 Android App 引用来源', () => {
    mockDisplayMode('browser')
    Object.defineProperty(document, 'referrer', {
      configurable: true,
      value: 'android-app://com.android.chrome/',
    })
    expect(getAppDisplayMode()).toBe('standalone')
  })
})
