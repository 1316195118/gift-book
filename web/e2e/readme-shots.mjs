// 重拍 README 的 6 张界面预览图（home-red / home-white / setup / ledger / stats / mobile）。
// 用法：先在干净数据目录启动实例，再 `BASE_URL=http://127.0.0.1:18199 SHOT_DIR=../docs/images node e2e/readme-shots.mjs`。
import { existsSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:18199'
const OUT = resolve(process.env.SHOT_DIR || '../docs/images')
mkdirSync(OUT, { recursive: true })

const browserPath = [
  process.env.E2E_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  chromium.executablePath(),
].find((candidate) => candidate && existsSync(candidate))
if (!browserPath) throw new Error('找不到浏览器')
const browser = await chromium.launch({ executablePath: browserPath, headless: true })

// 生成 yyyy-mm-dd 日期串，偏移量为天数，供账期输入框直接取值。
const dateInput = (offset) => {
  const d = new Date(Date.now() + offset * 86400000)
  // 两位补零，保证 date 输入框认得的格式。
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// 页面初始化脚本：固定分类与引导状态，PWA 模式下伪装独立窗口显示模式。
const initScript = ({ pwa }) => {
  try {
    localStorage.setItem('giftbook_category', 'red')
    localStorage.setItem('giftbook-backup-prompted', '1')
  } catch { /* ignore */ }
  if (pwa) {
    const nativeMatchMedia = window.matchMedia.bind(window)
    window.matchMedia = (query) => (query === '(display-mode: minimal-ui)'
      ? {
          matches: true,
          media: query,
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
          dispatchEvent() { return true },
        }
      : nativeMatchMedia(query))
  }
}

// 自动备份引导会延迟弹出并吃掉点击，轮询清干净。
const dismiss = async (page) => {
  let quiet = 0
  for (let round = 0; round < 10; round += 1) {
    await page.waitForTimeout(round === 0 ? 400 : 220)
    if (!(await page.locator('#modal-container').count())) {
      quiet += 1
      if (quiet >= 2) return
      continue
    }
    quiet = 0
    const skip = page.getByText('暂不开启', { exact: true }).first()
    if (await skip.count()) { await skip.click({ force: true }).catch(() => {}); continue }
    await page.keyboard.press('Escape')
  }
}

// 录入一笔：填表 → 确认弹窗 → 等首行出现。
const addGift = async (page, { name, amount }) => {
  const before = await page.locator('#gift-book-content .name-cell .name').count()
  await page.locator('#guest-name').fill(name)
  await page.locator('#gift-amount').fill(String(amount))
  await page.locator('#submit-gift-btn').scrollIntoViewIfNeeded().catch(() => {})
  await page.locator('#submit-gift-btn').click({ force: true })
  const confirm = page.locator('#modal-actions button').filter({ hasText: /^确定$/ }).last()
  await confirm.waitFor({ state: 'visible', timeout: 5000 })
  await confirm.click({ force: true })
  await page
    .waitForFunction(
      (n) => document.querySelectorAll('#gift-book-content .name-cell .name').length > n,
      before,
      { timeout: 8000 },
    )
    .catch(() => {})
  await page.waitForTimeout(350)
}

// 桌面端：首页 → 建簿 → 录入 → 账页 → 统计。
const desktop = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  reducedMotion: 'reduce',
})
await desktop.addInitScript(initScript, { pwa: false })
const page = await desktop.newPage()
await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
await page.locator('#home-main-card').waitFor({ state: 'visible', timeout: 15000 })
await dismiss(page)
await page.waitForTimeout(600)
await page.screenshot({ path: join(OUT, 'home-red.png') })
console.log('ok: home-red')

// 切换分类会弹确认框（分类只改浏览范围，不带走当前账簿），必须点确认。
const switchCategory = async (page, key) => {
  await page.locator(`#cat-switch [data-cat="${key}"]`).click()
  const ok = page.locator('#modal-actions button').filter({ hasText: /^确定$/ }).last()
  await ok.waitFor({ state: 'visible', timeout: 8000 })
  await ok.click({ force: true })
  await page.waitForTimeout(1200)
  await dismiss(page)
  await page.waitForTimeout(500)
}

await switchCategory(page, 'white')
await page.screenshot({ path: join(OUT, 'home-white.png') })
console.log('ok: home-white')

await switchCategory(page, 'red')
await page.locator('#home-main-card').click()
await page.locator('.tpl-card').first().waitFor({ state: 'visible', timeout: 10000 })
await page.locator('.tpl-card').first().click()
await page.locator('#setup-screen').waitFor({ state: 'visible', timeout: 10000 })
await page.waitForTimeout(600)
const title = `林家嫁女·圆满礼簿`
await page.locator('#event-name').fill(title)
await page.locator('#event-location').fill('锦江饭店·三楼宴会厅')
await page.locator('#start-date').fill(dateInput(0))
await page.locator('#end-date').fill(dateInput(1))
await page.waitForTimeout(400)
await page.screenshot({ path: join(OUT, 'setup.png') })
console.log('ok: setup')

await page.locator('.setup-submit').click()
await page.locator('#main-screen').waitFor({ state: 'visible', timeout: 20000 })
await page.waitForTimeout(800)
await dismiss(page)
await page.waitForTimeout(700)
await dismiss(page)

const guests = [
  ['王建国', 1200],
  ['李淑芬', 888],
  ['陈志远', 600],
  ['赵晓梅', 1000],
  ['周文斌', 2000],
  ['孙丽华', 520],
]
for (const [name, amount] of guests) {
  await addGift(page, { name, amount })
}
await page.evaluate(() => window.scrollTo(0, 0))
await page.waitForTimeout(700)
await page.screenshot({ path: join(OUT, 'ledger.png') })
console.log('ok: ledger')

await page.locator('#stats-btn:visible').click()
// 统计弹窗本身就是一个 modal，这里不能按 Esc，否则会把它一起关掉。
await page.locator('.stats-body').waitFor({ state: 'visible', timeout: 8000 })
await page.waitForTimeout(1400)
await page.screenshot({ path: join(OUT, 'stats.png') })
console.log('ok: stats')

// 收尾：关掉统计弹窗并清空录入框，否则未提交的草稿会同步到手机端，
// 让手机截图的「本簿」合计比账页多出一笔。
await page.keyboard.press('Escape')
await page.waitForTimeout(400)
await page.locator('#guest-name').fill('')
await page.locator('#gift-amount').fill('')
await page.waitForTimeout(1000)

// 手机端：沿用同一账簿，PWA 录入页。
const mobile = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  reducedMotion: 'reduce',
})
await mobile.addInitScript(initScript, { pwa: true })
const mpage = await mobile.newPage()
await mpage.goto(`${BASE}/`, { waitUntil: 'networkidle' })
await dismiss(mpage)
const recent = mpage.locator('.recent-item').filter({ hasText: title }).first()
await recent.getByRole('button', { name: `打开账簿「${title}」` }).click()
await mpage.locator('#main-screen').waitFor({ state: 'visible', timeout: 15000 })
await mpage.waitForTimeout(1000)
await dismiss(mpage)
await mpage.waitForTimeout(1200)
await mpage.screenshot({ path: join(OUT, 'mobile.png') })
console.log('ok: mobile')

await browser.close()
console.log('截图目录：', OUT)
