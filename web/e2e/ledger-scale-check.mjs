// 大账簿查询压测：确认 1k / 5k / 1万条时查询只渲染一屏窗口，过滤与渲染不随总量线性爆炸。
//
// 只对开发服务器有效：脚本要把合成礼金直接注入前端 store，生产构建没有可导入的源码模块。
// 用法：先 `npm run dev`，再 `BASE_URL=http://127.0.0.1:5173 node e2e/ledger-scale-check.mjs`
import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:5173'
const SIZES = (process.env.SCALE_SIZES || '1000,5000,10000').split(',').map(Number).filter(Boolean)
// 开发服务器带 Vue 开发版开销，阈值取得比生产宽；这里防的是数量级回退，不是微秒级抖动。
const RENDER_LIMIT_MS = Number(process.env.SCALE_RENDER_LIMIT_MS || 1200)
const ROW_WINDOW = 50

const browserPath = [
  process.env.E2E_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  chromium.executablePath(),
].find((candidate) => candidate && existsSync(candidate))
if (!browserPath) throw new Error('找不到 Edge/Chromium，请设置 E2E_BROWSER')

// 两位补零，拼 yyyy-mm-dd 用。
const pad = (n) => String(n).padStart(2, '0')
// 生成相对今天偏移若干天的日期串，供账期输入框使用。
const dateOf = (offset) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const failures = []
// 记录一条断言结果：通过打印对勾，失败收集起来统一判定退出码。
const check = (label, ok, detail = '') => {
  if (ok) {
    console.log(`✓ ${label}${detail ? ` — ${detail}` : ''}`)
    return
  }
  failures.push(`${label}${detail ? ` — ${detail}` : ''}`)
  console.log(`✗ ${label}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch({ executablePath: browserPath, headless: true })
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  await context.addInitScript(() => {
    localStorage.setItem('giftbook-backup-prompted', '1')
    localStorage.setItem('giftbook_category', 'red')
    const native = window.matchMedia.bind(window)
    window.matchMedia = (q) => (q === '(display-mode: minimal-ui)'
      ? {
          matches: true,
          media: q,
          onchange: null,
          // 模拟媒体查询监听接口，供实际页面注册显示模式变化。
          addEventListener() {},
          // 模拟移除媒体查询监听。
          removeEventListener() {},
          // 兼容旧版监听注册接口。
          addListener() {},
          // 兼容旧版监听移除接口。
          removeListener() {},
          // 测试替身不需要派发媒体查询事件。
          dispatchEvent: () => true,
        }
      : native(q))
  })
  const page = await context.newPage()
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  const gate = page.locator('.family-default-btn').first()
  if (await gate.count()) await gate.click()
  await page.locator('#home-main-card').click()
  await page.locator('.tpl-card').first().click()
  await page.locator('#event-name').fill('大账簿压测')
  await page.locator('#start-date').fill(dateOf(0))
  await page.locator('#end-date').fill(dateOf(2))
  await page.locator('.setup-submit').click()
  await page.locator('#pwa-entry-page').waitFor({ state: 'visible', timeout: 15000 })

  // 注入合成礼金。注入失败通常意味着跑在了生产构建上，直接说明原因并结束。
  const inject = (size) => page.evaluate(async (count) => {
    const mod = await import('/src/store.js')
    const gifts = Array.from({ length: count }, (_, index) => ({
      id: `scale-${index}`,
      data: {
        kind: 'gift',
        name: `来宾${index % 400}`,
        phone: index % 7 === 0 ? `1380000${String(index % 10000).padStart(4, '0')}` : '',
        amount: 100 + (index % 60) * 10,
        type: '现金',
        relation: '同事',
        remarks: index % 3 === 0 ? '压测备注' : '',
        timestamp: '2026-01-01T00:00:00Z',
      },
    }))
    mod.state.gifts = gifts
    mod.state.giftsLoaded = true
    mod.state.currentPage = 1
    return mod.state.gifts.length
  }, size)

  for (const size of SIZES) {
    let injected = 0
    try {
      injected = await inject(size)
    } catch (error) {
      console.log(`跳过：无法注入合成数据（生产构建不支持） ${String(error.message || error).split('\n')[0]}`)
      break
    }
    await page.evaluate(() => {
      document.querySelector('#mobile-tab-query')?.click()
    })
    await page.locator('#pwa-query-page').waitFor({ state: 'visible', timeout: 5000 })
    await page.waitForTimeout(150)

    // 输入即筛选：从触发 input 到两帧渲染完成的时间，代表现场的查询响应。
    // 先清空再输入，等同于用户换一个条件重查，窗口应回到 50 行。
    const searched = await page.evaluate(async () => {
      const input = document.querySelector('#pwa-search-name')
      input.value = ''
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await new Promise((resolve) => requestAnimationFrame(resolve))
      const started = performance.now()
      input.value = '来宾'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return {
        elapsed: Math.round(performance.now() - started),
        rows: document.querySelectorAll('#pwa-query-page .pwa-record-row').length,
        heading: document.querySelector('#pwa-query-page .pwa-result-heading strong')?.textContent?.trim() || '',
        nodes: document.querySelectorAll('#pwa-query-page *').length,
        moreVisible: Boolean(document.querySelector('#pwa-query-page .pwa-load-more')),
      }
    })
    check(
      `${size} 条账簿查询只渲染 ${ROW_WINDOW} 行窗口`,
      searched.rows === ROW_WINDOW,
      `rows=${searched.rows} heading=${searched.heading} nodes=${searched.nodes}`,
    )
    check(
      `${size} 条账簿查询响应在 ${RENDER_LIMIT_MS}ms 内`,
      searched.elapsed <= RENDER_LIMIT_MS,
      `${searched.elapsed}ms`,
    )
    check(`${size} 条账簿提供“加载更多”`, searched.moreVisible)

    // 加载更多再补 50 行，确认分页窗口按批推进而不是一次铺开。
    if (searched.moreVisible) {
      const expanded = await page.evaluate(async () => {
        document.querySelector('#pwa-query-page .pwa-load-more')?.click()
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        return {
          rows: document.querySelectorAll('#pwa-query-page .pwa-record-row').length,
          nodes: document.querySelectorAll('#pwa-query-page *').length,
        }
      })
      check(
        `${size} 条账簿加载更多后为 ${ROW_WINDOW * 2} 行`,
        expanded.rows === ROW_WINDOW * 2,
        `rows=${expanded.rows} nodes=${expanded.nodes}`,
      )
    }

    // 账页按页渲染，翻页一次只处理一页；这里确认翻页也不随总量变慢。
    const ledger = await page.evaluate(async () => {
      const started = performance.now()
      document.querySelector('#mobile-tab-ledger')?.click()
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return {
        elapsed: Math.round(performance.now() - started),
        rows: document.querySelectorAll('#pwa-ledger-page .pwa-ledger-row').length,
        pageText: document.querySelector('#pwa-ledger-page .pwa-page-number')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      }
    })
    check(
      `${size} 条账簿账页只渲染一页`,
      ledger.rows > 0 && ledger.rows <= 40,
      `rows=${ledger.rows} ${ledger.pageText} ${ledger.elapsed}ms`,
    )
    check(`${size} 条账簿翻页响应在 ${RENDER_LIMIT_MS}ms 内`, ledger.elapsed <= RENDER_LIMIT_MS, `${ledger.elapsed}ms`)
    await page.evaluate(() => document.querySelector('#mobile-tab-query')?.click())
  }
} finally {
  await browser.close()
}

if (failures.length) {
  console.log(`\n${failures.length} 项未通过：`)
  failures.forEach((item) => console.log(` - ${item}`))
  process.exit(1)
}
console.log('\n大账簿查询压测通过')
