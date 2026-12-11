// 主链路冒烟：建账 → 录入 → 同名重复确认 → 服务端近邻提醒 → 占位删除/撤销 → 统计/导出。
// 用法：先启动本地服务（默认 http://127.0.0.1:18199），再 `node e2e/smoke.mjs`；BASE_URL 可覆盖。
import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { setFamilyCategory } from './prefs-helper.mjs'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:18199'
// 本机优先用系统 Edge，CI 用 playwright-core 下载的 Chromium。
const browserPath = [
  process.env.E2E_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  chromium.executablePath(),
].find((candidate) => candidate && existsSync(candidate))
if (!browserPath) throw new Error('找不到浏览器：请先 npx playwright-core install chromium，或设置 E2E_BROWSER')
const browser = await chromium.launch({ executablePath: browserPath, headless: true })
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage()
const errors = []
page.on('pageerror', (e) => errors.push((e.stack || e.message).split('\n')[0]))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 120)) })
// 记录一个 E2E 检查步骤并断言其成功。
const step = async (name, fn) => {
  await fn()
  console.log('ok:', name)
}
// 建账后的「自动备份」引导是异步弹出的（要等首屏数据到位才会问），
// 固定等一次常常正好错过它，随后它盖在表单上把点击吃掉。
// 这里改成轮询：等到弹窗出现再关，连续两轮没有弹窗才算清干净。
// 轮询关闭延迟出现的自动备份引导，并连续静默两轮后返回。
const dismiss = async () => {
  let quiet = 0
  for (let round = 0; round < 10; round += 1) {
    await page.waitForTimeout(round === 0 ? 400 : 220)
    if (!(await page.locator('#modal-container').count())) {
      quiet += 1
      if (quiet >= 2) return
      continue
    }
    quiet = 0
    const s = page.getByText('暂不开启', { exact: true }).first()
    if (await s.count()) { await s.click({ force: true }).catch(() => {}); continue }
    await page.keyboard.press('Escape')
  }
}

// PWA 手机端打开「更多」抽屉；普通手机浏览器继续使用常驻工具栏。
const openMobileTools = async () => {
  if (!(await page.locator('#mobile-more-btn').count())) return
  if (!(await page.locator('#mobile-tools-panel').isVisible())) {
    await page.locator('#mobile-more-btn').click()
    await page.locator('#mobile-tools-panel').waitFor({ state: 'visible', timeout: 3000 })
  }
}

// PWA 切到账页；普通浏览器用原有的「礼簿」快速跳转定位同一区域。
const showMobileLedger = async () => {
  // 录入后焦点可能仍停在姓名框；普通浏览器的快捷条会按设计暂时隐藏，先收起软键盘再操作。
  await page.evaluate(() => document.activeElement?.blur())
  if (await page.locator('#mobile-tab-ledger').count()) {
    await page.locator('#mobile-tab-ledger').click()
  } else {
    await page.locator('.mobile-jump').getByRole('button', { name: '礼簿', exact: true }).click()
  }
  await page.waitForTimeout(180)
}

// 把日期对象转换为日期输入框使用的值。
const dateInput = (offsetDays = 0) => {
  const date = new Date()
  date.setDate(date.getDate() + offsetDays)
  // 按固定宽度补零，保证日期和时间字符串格式一致。
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

try {
  await step('打开首页', async () => {
    await page.goto(BASE + '/', { waitUntil: 'networkidle' })
    await dismiss()
    // 首页分类是家庭级偏好，会被上一次跑的脚本留下（比如白事回归把家里设成白事）。
    // 白事在账期外禁止录入，后面所有步骤都会连锁失败，所以这里先钉死红事。
    await setFamilyCategory(page, 'red')
    await dismiss()
  })
  await step('创建账簿', async () => {
    await page.locator('#home-create-btn').click()
    await page.locator('#setup-screen').waitFor({ state: 'visible' })
    await page.locator('#event-name').fill('E2E 冒烟')
    // 用相对日期：写死某一天的话，过期后会自动变成「账期外补录」，覆盖不到正常录入。
    await page.locator('#start-date').fill(dateInput(0))
    await page.locator('#end-date').fill(dateInput(2))
    await page.locator('.setup-submit').click(); await page.waitForTimeout(1600); await dismiss()
  })
  await step('表单默认折叠（手机视口）', async () => {
    if (await page.locator('.entry-more-fields').isVisible()) throw new Error('手机视口应默认收起更多选项')
  })
  // 填写姓名和金额提交一笔礼金，并关闭重复确认提示。
  const add = async (name, amount) => {
    await page.locator('#guest-name').fill(name)
    await page.locator('#gift-amount').fill(String(amount))
    // 首屏下方按钮可能只露出边缘；先像真实用户一样滚到操作区再点击。
    await page.locator('#submit-gift-btn').scrollIntoViewIfNeeded()
    await page.locator('#submit-gift-btn').click()
    // 确认框会受首屏预取和动画帧影响，固定等待 300ms 在慢机器上会错过按钮。
    await page.locator('#modal-container').waitFor({ state: 'visible', timeout: 5000 })
    await page.getByRole('button', { name: '确定', exact: true }).last().click()
    await page.locator('#modal-container').waitFor({ state: 'hidden', timeout: 5000 })
    await page.waitForTimeout(900)
  }
  await step('第一笔录入', async () => { await add('测试客', 300) })
  await step('同名同额触发重复确认', async () => {
    await page.locator('#guest-name').fill('测试客')
    await page.locator('#gift-amount').fill('300')
    await page.locator('#submit-gift-btn').scrollIntoViewIfNeeded()
    await page.locator('#submit-gift-btn').click()
    await page.locator('#modal-container').waitFor({ state: 'visible', timeout: 5000 })
    if (!(await page.getByText('重复信息确认').count())) throw new Error('未出现重复确认')
    await page.getByRole('button', { name: '确定', exact: true }).last().click()
    await page.locator('#modal-container').waitFor({ state: 'hidden', timeout: 5000 })
    await page.waitForTimeout(900)
  })
  await step('服务端近邻提醒', async () => {
    if (!(await page.getByText('可能重复录入').count())) throw new Error('未出现近邻提醒')
  })
  await step('占位删除可撤销', async () => {
    // PWA 与普通浏览器使用不同 App 外壳，但都走同一套占位、删除和撤销行为。
    const usingPwa = await page.locator('#pwa-entry-page').isVisible().catch(() => false)
    const blankButton = usingPwa ? page.locator('.pwa-skip-entry') : page.locator('#submit-blank-btn')
    await blankButton.click()
    await page.getByText('跳过并占位', { exact: true }).first().click(); await page.waitForTimeout(900)
    await showMobileLedger()
    const blankRow = usingPwa
      ? page.locator('.pwa-ledger-row.is-blank').first()
      : page.locator('#gift-book-content .name-cell').filter({ hasText: '跳过' }).first()
    await blankRow.click(); await page.waitForTimeout(700)
    await page.getByText('删除这一行', { exact: true }).first().click(); await page.waitForTimeout(700)
    await page.getByRole('button', { name: '删除', exact: true }).last().click(); await page.waitForTimeout(900)
    if (!(await page.getByText('撤销', { exact: true }).first().count())) throw new Error('无撤销按钮')
    await page.getByText('撤销', { exact: true }).first().click(); await page.waitForTimeout(900)
    const restored = usingPwa
      ? page.locator('.pwa-ledger-row.is-blank').first()
      : page.locator('#gift-book-content .name-cell').filter({ hasText: '跳过' }).first()
    if (!(await restored.count())) throw new Error('撤销后未恢复')
  })
  await step('统计弹窗', async () => {
    await openMobileTools()
    await page.locator('#stats-btn:visible').click(); await page.waitForTimeout(500)
    await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  })
  await step('导出弹窗', async () => {
    await openMobileTools()
    await page.locator('#export-btn:visible').click(); await page.waitForTimeout(500)
    await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  })
} catch (error) {
  console.error('FAIL:', error.message)
  errors.push('STEPFAIL ' + error.message.split('\n')[0])
} finally {
  console.log('errors:', errors.length ? errors.join('\n') : 'none')
  await browser.close()
  if (errors.length) process.exit(1)
}
