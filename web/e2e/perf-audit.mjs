// 本地生产构建的首屏性能快照。使用独立浏览器上下文，避免 Service Worker 命中旧缓存。
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setFamilyCategory } from './prefs-helper.mjs'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:18199'
const OUT = process.env.PERF_OUT || join('..', '.shots', 'perf')
mkdirSync(OUT, { recursive: true })

// 首屏真实冷启动流量上限（KB，gzip 后）。超过说明有资源又变回全量加载。
const COLD_TRANSFER_LIMIT_KB = Number(process.env.PERF_TRANSFER_LIMIT_KB || 900)

const browserPath = [
  process.env.E2E_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  chromium.executablePath(),
].find((candidate) => candidate && existsSync(candidate))
if (!browserPath) throw new Error('找不到 Edge/Chromium，请设置 E2E_BROWSER')

const report = []

for (const profile of [
  { name: 'mobile-375', width: 375, height: 812, mobile: true },
  { name: 'desktop-1440', width: 1440, height: 900, mobile: false },
]) {
  const browser = await chromium.launch({ executablePath: browserPath, headless: true })
  const context = await browser.newContext({
    viewport: { width: profile.width, height: profile.height },
    isMobile: profile.mobile,
    hasTouch: profile.mobile,
  })
  await context.addInitScript(() => {
    try {
      localStorage.setItem('giftbook-backup-prompted', '1')
    } catch { /* ignore */ }
    window.__gbPerf = { lcp: 0, cls: 0 }
    new PerformanceObserver((list) => {
      const entries = list.getEntries()
      window.__gbPerf.lcp = entries.at(-1)?.startTime || window.__gbPerf.lcp
    }).observe({ type: 'largest-contentful-paint', buffered: true })
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) window.__gbPerf.cls += entry.value
      }
    }).observe({ type: 'layout-shift', buffered: true })
  })
  const page = await context.newPage()
  await page.bringToFront()
  // 关掉 HTTP 缓存，并用 CDP 的 encodedDataLength 统计真实传输字节：
  // 资源来自内存/磁盘缓存时 transferSize 是 0，只看 Resource Timing 会把首屏算成几 KB。
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  const cold = new Map()
  cdp.on('Network.responseReceived', (event) => {
    cold.set(event.requestId, { url: event.response.url, type: event.type, encoded: 0 })
  })
  cdp.on('Network.loadingFinished', (event) => {
    const entry = cold.get(event.requestId)
    if (entry) entry.encoded = event.encodedDataLength
  })
  await page.goto(BASE + '/', { waitUntil: 'load' })
  await setFamilyCategory(page, 'red')
  await page.locator('#home-main-card').waitFor({ state: 'visible' })
  await page.waitForTimeout(1200)
  // 无头浏览器在完全不可见的上下文里可能延迟生成 Paint Timing；截图会强制合成首帧。
  await page.screenshot({ path: join(OUT, `${profile.name}.png`) })
  const metrics = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0]
    const paints = Object.fromEntries(performance.getEntriesByType('paint').map((entry) => [entry.name, entry.startTime]))
    const resources = performance.getEntriesByType('resource')
    const largest = resources
      .map((entry) => ({ name: entry.name.split('/').pop(), decoded: entry.decodedBodySize, transfer: entry.transferSize }))
      .sort((a, b) => b.decoded - a.decoded)
      .slice(0, 6)
    return {
      domContentLoaded: nav?.domContentLoadedEventEnd || 0,
      load: nav?.loadEventEnd || 0,
      fcp: paints['first-contentful-paint'] || 0,
      lcp: window.__gbPerf?.lcp || 0,
      cls: window.__gbPerf?.cls || 0,
      resources: resources.length,
      transfer: resources.reduce((sum, entry) => sum + (entry.transferSize || 0), 0),
      decoded: resources.reduce((sum, entry) => sum + (entry.decodedBodySize || 0), 0),
      largest,
    }
  })
  // CDP 口径的冷启动字节：按类型分组，顺便看样式与脚本各占多少。
  const byType = {}
  let coldBytes = 0
  let coldDecodedBytes = 0
  for (const entry of cold.values()) {
    if (!entry.encoded) continue
    coldBytes += entry.encoded
    byType[entry.type] = (byType[entry.type] || 0) + entry.encoded
  }
  metrics.coldTransfer = coldBytes
  metrics.coldDecoded = coldDecodedBytes
  metrics.byType = Object.fromEntries(Object.entries(byType).map(([key, value]) => [key, Math.round(value / 1024)]))
  metrics.resourceCount = [...cold.values()].filter((entry) => entry.encoded).length

  const started = Date.now()
  await page.locator('#home-main-card').click()
  await page.locator('.tpl-card').first().waitFor({ state: 'visible', timeout: 10000 })
  metrics.templateTransition = Date.now() - started
  report.push({ profile: profile.name, ...metrics })
  console.log(profile.name, {
    fcp: Math.round(metrics.fcp),
    lcp: Math.round(metrics.lcp),
    dcl: Math.round(metrics.domContentLoaded),
    load: Math.round(metrics.load),
    cls: Number(metrics.cls.toFixed(3)),
    templateTransition: metrics.templateTransition,
    transferKB: Math.round(metrics.transfer / 1024),
    coldTransferKB: Math.round(metrics.coldTransfer / 1024),
    byTypeKB: metrics.byType,
  })
  await context.close()
  await browser.close()
}

writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2))
const failed = report.some((item) =>
  item.lcp > 2500
  || item.domContentLoaded > 2500
  || item.load > 4500
  || item.cls > 0.1
  || item.templateTransition > 2000
  || item.coldTransfer / 1024 > COLD_TRANSFER_LIMIT_KB)
console.log(`性能报告：${join(OUT, 'report.json')}（冷启动上限 ${COLD_TRANSFER_LIMIT_KB}KB）`)
if (failed) process.exit(1)
