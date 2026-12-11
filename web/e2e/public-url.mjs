// 公开访问地址端到端回归：管理员保存域名后，宾客码和来访码共用同一公网根地址。
import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { setFamilyCategory } from './prefs-helper.mjs'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:18199'
const PUBLIC_ORIGIN = 'https://giftbook.example.com'
const browserPath = [
  process.env.E2E_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  chromium.executablePath(),
].find((candidate) => candidate && existsSync(candidate))
if (!browserPath) throw new Error('找不到浏览器：请设置 E2E_BROWSER')

const browser = await chromium.launch({ executablePath: browserPath, headless: true })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
await context.addInitScript(() => {
  localStorage.setItem('giftbook-backup-prompted', '1')
})
const page = await context.newPage()
const failures = []
const browserErrors = []
let eventId = ''
page.on('pageerror', (error) => browserErrors.push((error.stack || error.message).split('\n')[0]))

// 记录一条测试断言结果，并输出可定位失败的用例名称。
function check(label, ok, detail = '') {
  console.log(`${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failures.push(`${label}: ${detail}`)
}

// 在浏览器同源环境中调用测试接口，保留 Cookie 与 Origin 语义。
async function api(path, method = 'GET', body = null) {
  return page.evaluate(async ({ path, method, body }) => {
    const response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    })
    return { status: response.status, data: await response.json().catch(() => ({})) }
  }, { path, method, body })
}

// 把今天的日期按天偏移后格式化为日期输入框使用的值，避免写死日期随时间过期。
function dateInput(offsetDays = 0) {
  const value = new Date()
  value.setDate(value.getDate() + offsetDays)
  // 按固定宽度补零，保证日期字符串格式一致。
  const pad = (number) => String(number).padStart(2, '0')
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`
}

// 关闭首次使用时的备份提示，避免遮挡账簿操作。
async function dismissLightModals() {
  for (let index = 0; index < 4; index += 1) {
    const skip = page.getByText('暂不开启', { exact: true }).first()
    if (await skip.count()) {
      await skip.click({ force: true }).catch(() => {})
      await page.waitForTimeout(180)
      continue
    }
    if (!(await page.locator('#modal').isVisible().catch(() => false))) return
    await page.keyboard.press('Escape')
    await page.waitForTimeout(150)
  }
}

// 从账簿首页进入设置中的指定公开登记面板。
async function openRegistrationPanel(buttonSelector, panelSelector) {
  if (await page.locator('.mobile-app-nav').isVisible()) {
    await page.locator('#mobile-tab-settings').click()
    await page.locator(buttonSelector === '#edit-guest-btn' ? '#pwa-guest-entry' : '#pwa-visit-entry').click()
  } else {
    const browseTools = page.locator('.browser-tools-toggle:visible')
    if (!(await page.locator('#settings-tool-btn').isVisible()) && await browseTools.count()) {
      await browseTools.click()
    }
    await page.locator('#settings-tool-btn').click()
    await page.locator('#modal').waitFor({ state: 'visible' })
    await page.locator(buttonSelector).click()
  }
  await page.locator(panelSelector).waitFor({ state: 'visible', timeout: 5000 })
}

try {
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  await dismissLightModals()
  await setFamilyCategory(page, 'red')

  const created = await api('/api/events', 'POST', {
    name: `公开地址回归-${Date.now().toString(36)}`,
    passwordHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    template: '婚宴',
    category: 'red',
    startDateTime: `${dateInput(0)}T08:00`,
    endDateTime: `${dateInput(2)}T23:59`,
  })
  eventId = created.data?.data?.id || created.data?.id || ''
  if (!eventId) throw new Error(`创建回归账簿失败：${JSON.stringify(created.data)}`)

  await page.reload({ waitUntil: 'networkidle' })
  console.log('… 打开刚创建的账簿')
  const row = page.locator('.recent-item').filter({ hasText: '公开地址回归-' }).first()
  await row.locator('.recent-open').click()
  await page.locator('#main-screen').waitFor({ state: 'visible', timeout: 10000 })
  await dismissLightModals()

  console.log('… 开启来访登记')
  const visitState = await api(`/api/events/${eventId}/visit`, 'POST', { enabled: true })
  if (!visitState.data?.success) throw new Error(`开启来访登记失败：${JSON.stringify(visitState.data)}`)

  console.log('… 打开宾客登记设置')
  await openRegistrationPanel('#edit-guest-btn', '#gb-guest-panel')
  console.log('… 打开公开地址设置')
  await page.locator('[data-guest-public-url]').click()
  await page.locator('#gb-public-url-input').waitFor({ state: 'visible' })
  check('自动检测的内网地址显示外网风险提示', await page.locator('[data-public-url-private]').isVisible())

  console.log('… 非法输入应被拦截')
  await page.locator('#gb-public-url-input').fill('https://giftbook.example.com/subpath')
  await page.locator('#modal-actions .modal-btn-primary').click()
  await page.waitForFunction(() => (document.getElementById('gb-public-url-error')?.textContent || '').includes('根地址'), null, { timeout: 3000 }).catch(() => {})
  check('带子路径的非法地址被拒绝且弹窗保留', (await page.locator('#gb-public-url-error').innerText().catch(() => '')).includes('根地址') && await page.locator('#gb-public-url-input').isVisible())

  await page.locator('#gb-public-url-input').fill('giftbook.example.com')
  console.log('… 保存公开地址')
  await page.locator('#modal-actions .modal-btn-primary').click()
  await page.locator('#gb-guest-panel').waitFor({ state: 'visible', timeout: 5000 })
  const guestLink = await page.locator('#gb-guest-link-input').inputValue()
  check('宾客链接使用保存的公网 HTTPS 域名', guestLink.startsWith(`${PUBLIC_ORIGIN}/?gift=`), guestLink)
  check('宾客面板显示地址来源', (await page.locator('#gb-guest-panel').innerText()).includes('网页保存的域名'))
  check('宾客二维码入口仍可使用', await page.locator('[data-guest-share]').isVisible())

  console.log('… 验证二维码海报与 SEO 地址采用公网域名')
  await page.locator('[data-guest-share]').click()
  await page.locator('#gb-guest-qr-poster').waitFor({ state: 'visible', timeout: 15000 })
  check('宾客二维码海报可渲染', (await page.locator('#gb-guest-qr-poster').getAttribute('src')).startsWith('data:image'))
  await page.keyboard.press('Escape')
  const robotsText = await page.evaluate(async () => (await fetch('/robots.txt')).text())
  check('SEO robots.txt 使用公网域名', robotsText.includes(PUBLIC_ORIGIN), robotsText.split('\n').find((line) => line.includes('Sitemap')) || '')

  await page.keyboard.press('Escape')
  await openRegistrationPanel('#edit-visit-btn', '#gb-visit-panel')
  const visitLink = await page.locator('#gb-visit-link-input').inputValue()
  check('来访链接与宾客链接共用同一域名', visitLink.startsWith(`${PUBLIC_ORIGIN}/?visit=`), visitLink)
  check('来访面板显示地址来源', (await page.locator('#gb-visit-panel').innerText()).includes('网页保存的域名'))
  check('来访二维码入口仍可使用', await page.locator('[data-visit-share]').isVisible())

  const saved = await api('/api/site/public-url')
  check(
    '公开地址持久化且来源正确',
    saved.data?.data?.effectiveUrl === PUBLIC_ORIGIN
      && saved.data?.data?.source === 'saved'
      && saved.data?.data?.admin === true,
    JSON.stringify(saved.data?.data),
  )
  check('公开地址回归无浏览器错误', browserErrors.length === 0, browserErrors.slice(0, 3).join(' | '))
} catch (error) {
  check('公开地址端到端链路', false, (error.stack || error.message).split('\n').slice(0, 3).join(' | '))
} finally {
  await api('/api/site/public-url', 'PUT', { url: '' }).catch(() => {})
  if (eventId) await api(`/api/events/${eventId}`, 'DELETE').catch(() => {})
  await context.close()
  await browser.close()
}

if (failures.length) {
  console.error(failures.join('\n'))
  process.exit(1)
}
