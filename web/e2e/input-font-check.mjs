// 移动端输入框字号检查：所有可输入控件的 computed font-size 不得小于 16px。
// 低于 16px 时 iOS Safari 会在聚焦瞬间自动放大页面，表现为整页跳动、键盘遮挡。
// 用法：BASE_URL=http://127.0.0.1:18199 node e2e/input-font-check.mjs
import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:18199'
const MIN_FONT = 16
const violations = []
const seen = new Set()
let totalChecked = 0

const browserPath = [
  process.env.E2E_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  chromium.executablePath(),
].find((candidate) => candidate && existsSync(candidate))
if (!browserPath) throw new Error('找不到 Edge/Chromium，请设置 E2E_BROWSER')

const browser = await chromium.launch({ executablePath: browserPath, headless: true })
// 用最常见的窄屏手机视口，确保命中移动端媒体查询。
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
await context.addInitScript(() => {
  localStorage.setItem('giftbook-backup-prompted', '1')
})
const page = await context.newPage()

// 关闭可能遮挡操作的引导弹窗。
async function dismissModals() {
  for (let round = 0; round < 6; round += 1) {
    await page.waitForTimeout(round === 0 ? 300 : 180)
    if (!(await page.locator('#modal').count())) return
    const skip = page.getByText('暂不开启', { exact: true }).first()
    if (await skip.count()) await skip.click({ force: true }).catch(() => {})
    else await page.keyboard.press('Escape')
  }
}

// 关闭当前弹窗：优先点 ghost 按钮，退化为 Esc。
async function closeModal() {
  const ghost = page.locator('#modal-actions .modal-btn-ghost').first()
  if (await ghost.count()) {
    await ghost.click({ force: true }).catch(() => {})
  } else {
    await page.keyboard.press('Escape').catch(() => {})
  }
  await page.waitForTimeout(260)
}

// 收集当前 DOM 里所有输入控件的 computed 字号（含隐藏面板里已渲染的控件）。
// 单选、复选、滑块等不接收文字输入的控件没有字号概念，不计入检查。
async function collectInputs() {
  return page.evaluate(() => {
    const SKIP_TYPES = new Set(['hidden', 'radio', 'checkbox', 'range', 'submit', 'button', 'reset', 'color', 'image'])
    const nodes = [...document.querySelectorAll('input, textarea, select, [contenteditable="true"]')]
    return nodes
      .filter((el) => !SKIP_TYPES.has(el.type || ''))
      .filter((el) => !el.closest('#print-view'))
      .map((el) => {
        const cs = getComputedStyle(el)
        const rect = el.getBoundingClientRect()
        return {
          tag: el.tagName.toLowerCase(),
          type: el.type || '',
          id: el.id || '',
          cls: String(el.className || '').split(/\s+/).filter(Boolean).slice(0, 2).join('.'),
          size: Math.round(parseFloat(cs.fontSize) * 100) / 100,
          visible: cs.display !== 'none' && cs.visibility !== 'hidden' && rect.width > 0 && rect.height > 0,
          hint: (el.getAttribute('aria-label') || el.placeholder || el.name || '').slice(0, 20),
        }
      })
  })
}

// 审计当前界面，低于 16px 的控件按「界面 + 选择器」去重后记录。
async function audit(label) {
  const items = await collectInputs()
  totalChecked += items.length
  for (const item of items) {
    if (item.size >= MIN_FONT) continue
    const sig = `${item.tag}|${item.type}|${item.id || item.cls}`
    const key = `${label}|${sig}`
    if (seen.has(key)) continue
    seen.add(key)
    violations.push({ label, ...item })
    const selector = item.id ? `#${item.id}` : item.cls || item.tag
    console.log(`✗ ${label}｜${item.tag}${item.type ? `[${item.type}]` : ''} ${selector} = ${item.size}px`)
  }
}

// 建账（接口直建，避免依赖表单交互细节）。
async function createEvent(name) {
  const res = await page.evaluate(async (eventName) => {
    const response = await fetch('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: eventName,
        passwordHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        template: '婚宴',
        category: 'red',
      }),
    })
    return { status: response.status, data: await response.json().catch(() => ({})) }
  }, name)
  return res.data?.data?.id || res.data?.id || ''
}

try {
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  await dismissModals()
  await audit('首页')

  // 封面选择页与建账页
  await page.locator('#home-main-card').click()
  await page.waitForTimeout(700)
  await audit('封面选择')
  await page.locator('#template-grid .tpl-grid > *, #template-grid [role="button"], #template-grid button').first().click()
  await page.locator('#setup-screen').waitFor({ state: 'visible', timeout: 10000 })
  await audit('建账页')

  // 建账进主屏，覆盖记账表单
  const stamp = Date.now().toString(36).slice(-5)
  await page.locator('#event-name').fill(`字号审计-${stamp}`)
  const start = new Date()
  const end = new Date()
  end.setDate(end.getDate() + 2)
  // 按固定宽度补零，保证日期字符串格式一致。
  const pad = (n) => String(n).padStart(2, '0')
  // 把日期对象格式化为日期输入框使用的值。
  const dateOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  await page.locator('#start-date').fill(dateOf(start))
  await page.locator('#end-date').fill(dateOf(end))
  await page.locator('.setup-submit').click()
  await page.waitForTimeout(1600)
  await dismissModals()
  await audit('记账主屏')

  // 搜索面板
  if (await page.locator('#search-top-btn').count()) {
    await page.locator('#search-top-btn').click().catch(() => {})
    await page.waitForTimeout(500)
    await audit('搜索面板')
    await page.keyboard.press('Escape').catch(() => {})
    await page.waitForTimeout(300)
  }

  // 回到首页：设置入口在首页，主屏的设置按钮打开的是账簿设置。
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  for (let round = 0; round < 3; round += 1) {
    if (await page.locator('#home-screen').count()) break
    const back = page.locator('.main-back').first()
    if (await back.count()) await back.click({ force: true }).catch(() => {})
    await page.waitForTimeout(500)
  }
  await dismissModals()

  // 设置里的全部子面板
  const settingsButton = page.locator('#home-settings-btn, #settings-btn').first()
  await settingsButton.click()
  await page.locator('#gb-home-settings').waitFor({ state: 'visible', timeout: 8000 })
  await audit('设置')
  const acts = await page.locator('[data-settings-act]').evaluateAll((els) => els.map((el) => el.dataset.settingsAct))
  await closeModal()
  for (const act of acts) {
    if (act === 'logout') continue
    await settingsButton.click()
    await page.locator('#gb-home-settings').waitFor({ state: 'visible', timeout: 8000 })
    await page.locator(`[data-settings-act="${act}"]`).click()
    await page.waitForTimeout(700)
    await audit(`面板:${act}`)
    await closeModal()
  }

  // 宾客登记页与来访登记页
  const eventId = await page.evaluate(() => document.querySelector('.recent-item.is-active')?.dataset.id || '')
  const id = eventId || (await createEvent(`字号游客-${stamp}`))
  if (id) {
    const token = await page.evaluate(async (eventID) => {
      const response = await fetch(`/api/events/${eventID}/guest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: true }),
      })
      return (await response.json().catch(() => ({})))?.data?.token || ''
    }, id)
    if (token) {
      await page.goto(`${BASE}/?gift=${encodeURIComponent(token)}`, { waitUntil: 'networkidle' })
      await page.locator('.gb-guest-form').waitFor({ state: 'visible', timeout: 10000 })
      await audit('宾客登记页')
    }
    const visitToken = await page.evaluate(async (eventID) => {
      const response = await fetch(`/api/events/${eventID}/visit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: true }),
      })
      return (await response.json().catch(() => ({})))?.data?.token || ''
    }, id)
    if (visitToken) {
      await page.goto(`${BASE}/?visit=${encodeURIComponent(visitToken)}`, { waitUntil: 'networkidle' })
      await page.waitForTimeout(900)
      await audit('来访登记页')
    }
  }
} finally {
  await browser.close()
}

console.log(`\n视口 390×844，阈值 ${MIN_FONT}px：累计采样 ${totalChecked} 个控件，违规 ${violations.length} 个`)
if (violations.length) {
  console.log(JSON.stringify(violations, null, 2))
  process.exit(1)
}
console.log('全部输入控件字号达标')
