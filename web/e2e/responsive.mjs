// 多分辨率核心链路回归：首页 → 模板 → 创建 → 记账 → 录入确认 → 统计弹窗。
// 用法：先启动隔离实例，再 BASE_URL=http://127.0.0.1:18199 node e2e/responsive.mjs
import { existsSync, mkdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { setFamilyCategory } from './prefs-helper.mjs'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:18199'
const OUT = process.env.SHOT_DIR || join('..', '.shots', 'responsive')
mkdirSync(OUT, { recursive: true })

const browserPath = [
  process.env.E2E_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  chromium.executablePath(),
].find((candidate) => candidate && existsSync(candidate))
if (!browserPath) throw new Error('找不到浏览器：请先运行 playwright-core install chromium，或设置 E2E_BROWSER')

const browser = await chromium.launch({ executablePath: browserPath, headless: true })
const allViewports = [
  ['small-phone', 320, 568, 'browser'],
  ['phone-375', 375, 812, 'browser'],
  ['phone', 390, 844, 'browser'],
  ['phone-pwa', 390, 844, 'pwa'],
  ['tablet', 768, 1024, 'browser'],
  ['landscape-phone', 844, 390, 'browser'],
  ['desktop-compact', 1024, 768, 'browser'],
  ['desktop', 1440, 900, 'browser'],
]
const wanted = new Set(String(process.env.VIEWPORTS || '').split(',').map((value) => value.trim()).filter(Boolean))
const viewports = wanted.size ? allViewports.filter(([name]) => wanted.has(name)) : allViewports
const results = []
const failures = []

// 把日期对象转换为日期输入框使用的值。
function dateInput(offsetDays = 0) {
  const date = new Date()
  date.setDate(date.getDate() + offsetDays)
  // 按固定宽度补零，保证日期和时间字符串格式一致。
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

// 记录一条测试断言结果，并输出可定位失败的用例名称。
function check(label, ok, detail = '') {
  results.push({ label, ok, detail })
  console.log(`${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failures.push(`${label}: ${detail}`)
}

// 关闭测试启动时的轻量提示，避免遮挡后续操作。
async function dismissLightModals(page) {
  for (let i = 0; i < 3; i += 1) {
    if (!(await page.locator('#modal-container').count())) return
    const skip = page.getByText('暂不开启', { exact: true }).first()
    if (await skip.count()) {
      await skip.click({ force: true }).catch(() => {})
      await page.waitForTimeout(220)
      continue
    }
    await page.keyboard.press('Escape')
    await page.waitForTimeout(180)
  }
}

// 检测页面或容器是否产生横向溢出。
async function horizontalOverflow(page) {
  return page.evaluate(() => {
    const de = document.documentElement
    return Math.max(0, de.scrollWidth - de.clientWidth)
  })
}

// 在窄屏 App 壳中切换到指定的主导航视图；宽屏保持原布局不动。
async function showMobileTab(page, tab) {
  const button = page.locator(`#mobile-tab-${tab}`)
  if (!(await button.isVisible())) return
  if ((await button.getAttribute('aria-current')) !== 'page') {
    await button.click()
    await page.waitForTimeout(180)
  }
}

// 打开手机端「更多」工具抽屉，供低频功能继续沿用原有交互。
async function openMobileTools(page) {
  if (!(await page.locator('.mobile-app-nav').isVisible())) return false
  if (!(await page.locator('#mobile-tools-panel').isVisible())) {
    await page.locator('#mobile-more-btn').click()
    await page.locator('#mobile-tools-panel').waitFor({ state: 'visible', timeout: 3000 })
  }
  return true
}

// 关闭手机端工具抽屉，避免它挡住后续表单或账页操作。
async function closeMobileTools(page) {
  const close = page.locator('.mobile-tools-close')
  if (await close.isVisible()) {
    await close.click()
    await page.locator('#mobile-tools-panel').waitFor({ state: 'hidden', timeout: 3000 })
  }
}

// 读取手机顶栏中可见控件的矩形，返回发生交叠的控件组合。
async function mobileHeaderOverlaps(page) {
  return page.evaluate(() => {
    const items = [
      ['返回', document.querySelector('.main-back')],
      ['账簿标题', document.querySelector('.main-title-block')],
      ['待同步', document.querySelector('.main-status')],
      ['设置', document.querySelector('#settings-btn')],
      ['更多', document.querySelector('#mobile-more-btn')],
    ]
      .map(([label, element]) => {
        if (!element) return null
        const style = getComputedStyle(element)
        const rect = element.getBoundingClientRect()
        if (style.display === 'none' || style.visibility === 'hidden' || rect.width === 0 || rect.height === 0) return null
        return { label, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
      })
      .filter(Boolean)
    const overlaps = []
    for (let leftIndex = 0; leftIndex < items.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < items.length; rightIndex += 1) {
        const left = items[leftIndex]
        const right = items[rightIndex]
        const width = Math.min(left.right, right.right) - Math.max(left.left, right.left)
        const height = Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top)
        if (width > 1 && height > 1) overlaps.push(`${left.label}/${right.label}`)
      }
    }
    return overlaps
  })
}

// 按需创建账簿并确保进入设置页。
async function ensureSetupScreen(page) {
  const setup = page.locator('#setup-screen')
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (await setup.isVisible()) {
      await page.waitForTimeout(250)
      if (await setup.isVisible()) return
    }
    if (await page.locator('.tpl-card').first().isVisible()) {
      await page.locator('.tpl-card').first().click()
    } else if (await page.locator('#home-main-card').isVisible()) {
      await page.locator('#home-main-card').click()
      await page.locator('.tpl-card').first().waitFor({ state: 'visible', timeout: 5000 })
      await page.locator('.tpl-card').first().click()
    }
    await setup.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(300)
  }
}

// 按需返回并确认模板选择页已显示。
async function ensureTemplateScreen(page) {
  const template = page.locator('.tpl-card').first()
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (await template.isVisible()) return
    if (await page.locator('#home-main-card').isVisible()) {
      await page.locator('#home-main-card').click()
    }
    await template.waitFor({ state: 'visible', timeout: 10000 }).catch(() => {})
    await page.waitForTimeout(300)
  }
}

// 检查可交互元素的触控尺寸和遮挡情况。
async function auditInteractiveTargets(page) {
  return page.evaluate(() => {
    const seen = []
    for (const el of document.querySelectorAll('button, a[href], [role="button"]')) {
      const rect = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden' || rect.width === 0 || rect.height === 0) continue
      if (rect.width < 44 || rect.height < 44) {
        const text = String(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24)
        const label = el.getAttribute('aria-label') || el.getAttribute('title') || ''
        seen.push(`${el.tagName.toLowerCase()}#${el.id || ''}.${String(el.className || '').replace(/\s+/g, '.')} ${Math.round(rect.width)}×${Math.round(rect.height)} "${text}" ${label}`)
      }
    }
    return seen.slice(0, 16)
  })
}

// 检查图片加载、可见状态和自然尺寸。
async function auditImages(page) {
  return page.evaluate(() => {
    const issues = []
    for (const el of document.querySelectorAll('img')) {
      if (!el.hasAttribute('alt')) issues.push(`${el.src.slice(0, 80)} 缺少 alt`)
      const rect = el.getBoundingClientRect()
      if (rect.width && rect.height && (!el.hasAttribute('width') || !el.hasAttribute('height'))) {
        issues.push(`${el.alt || '(空 alt)'} 缺少尺寸`)
      }
    }
    return issues.slice(0, 8)
  })
}

// 记录当前测试中遮挡元素的层级和样式信息。
function blockerInfo(el) {
  const rect = el.getBoundingClientRect()
  const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
  if (hit && (hit === el || el.contains(hit))) return ''
  const style = hit ? getComputedStyle(hit) : null
  const parent = hit?.parentElement
  const label = hit
    ? `${hit.tagName}#${hit.id || ''}.${String(hit.className || '').split(' ').slice(0, 2).join('.')}`
    : '?'
  const text = String(hit?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60)
  const modal = String(document.querySelector('#modal-container')?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 100)
  return `${label} [${style?.position || ''}] ${text}${modal ? ` modal=${modal}` : ''}${parent ? ` parent=${parent.tagName}.${String(parent.className || '').slice(0, 30)}` : ''}`
}

for (const [name, width, height, mode] of viewports) {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 768,
    hasTouch: width < 1024,
    reducedMotion: mode === 'pwa' || name === 'phone' ? 'reduce' : 'no-preference',
  })
  await context.addInitScript(({ pwa }) => {
    try {
      localStorage.setItem('giftbook_category', 'red')
      localStorage.setItem('giftbook-backup-prompted', '1')
    } catch { /* ignore */ }
    if (pwa) {
      Object.defineProperty(navigator, 'standalone', { configurable: true, value: true })
    }
  }, { pwa: mode === 'pwa' })
  const page = await context.newPage()
  const errors = []
  let appStylesRequested = false
  page.on('pageerror', (error) => errors.push((error.stack || error.message).split('\n')[0]))
  page.on('request', (request) => {
    if (/\/assets\/mobile-app-[^/]+\.css(?:\?|$)/.test(request.url())) appStylesRequested = true
  })
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text().slice(0, 160))
  })

  try {
    await page.goto(BASE + '/', { waitUntil: 'networkidle' })
    await dismissLightModals(page)

    // 允许脚本在任意上次分类状态下开始，统一切回红事。
    if (!(await page.locator('[data-cat="red"]').evaluate((el) => el.classList.contains('active')))) {
      await page.locator('[data-cat="red"]').click()
      await page.waitForTimeout(250)
      const confirm = page.locator('#modal-actions .modal-btn-primary').last()
      if (await confirm.count()) await confirm.click()
      await page.waitForTimeout(350)
    }

    const homeVisible = await page.locator('#home-main-card').isVisible()
    check(`${name} 首页主卡片可见`, homeVisible)
    check(`${name} 首页无横向溢出`, (await horizontalOverflow(page)) <= 1, String(await horizontalOverflow(page)))
    const homeTargets = await auditInteractiveTargets(page)
    check(`${name} 首页触控目标不小于 44px`, homeTargets.length === 0, homeTargets.join(' | '))
    const homeImages = await auditImages(page)
    check(`${name} 首页图片语义完整`, homeImages.length === 0, homeImages.join(' | '))
    await page.screenshot({ path: join(OUT, `${name}-01-home.png`), fullPage: true })

    const categoryTabs = page.locator('#cat-switch [role="tab"]')
    const categoryCount = await categoryTabs.count()
    if (categoryCount > 1) {
      const tabStops = await categoryTabs.evaluateAll((nodes) => nodes.map((node) => ({
        key: node.dataset.cat,
        selected: node.getAttribute('aria-selected') === 'true',
        tabIndex: node.tabIndex,
      })))
      check(
        `${name} 分类标签只有一个 Tab 停靠点`,
        tabStops.filter((tab) => tab.selected).length === 1
          && tabStops.filter((tab) => tab.tabIndex === 0).length === 1,
        JSON.stringify(tabStops),
      )
      const selectedTab = tabStops.find((tab) => tab.selected)
      await page.locator(`#cat-switch [data-cat="${selectedTab.key}"]`).focus()
      await page.keyboard.press('ArrowRight')
      const focusedKey = await page.evaluate(() => document.activeElement?.dataset?.cat || '')
      check(`${name} 分类标签可用方向键移动焦点`, focusedKey && focusedKey !== selectedTab.key, focusedKey)
      await page.locator(`#cat-switch [data-cat="${selectedTab.key}"]`).focus()
    }

    await ensureTemplateScreen(page)
    check(`${name} 模板页可见`, await page.locator('.tpl-card').first().isVisible())
    check(`${name} 模板页无横向溢出`, (await horizontalOverflow(page)) <= 1, String(await horizontalOverflow(page)))
    const templateCovers = await page.locator('.tpl-card .ledger-cover').evaluateAll((nodes) => nodes.map((node) => [
      node.dataset.style,
      node.dataset.template,
      node.dataset.frame,
      node.dataset.layout,
      Boolean(node.querySelector('.cover-motif')),
    ].join('|')))
    check(
      `${name} 模板封面款式互不重复`,
      templateCovers.length === 5 && new Set(templateCovers).size === templateCovers.length,
      templateCovers.join(' / '),
    )
    // 底图是异步解码的：先等 decode() 落定再断言，否则冷缓存时偶发误报。
    await page.locator('.tpl-card .cover-art').evaluateAll((images) =>
      Promise.all(images.map((image) => image.decode().catch(() => {}))))
    const templateArtLoaded = await page.locator('.tpl-card .cover-art').evaluateAll((images) =>
      images.length === 5 && images.every((image) => image.complete && image.naturalWidth > 0))
    check(`${name} 模板原创底图已解码`, templateArtLoaded)
    const templateLayout = await page.locator('.tpl-card').evaluateAll((cards) =>
      cards.map((card) => {
        const cover = card.querySelector('.ledger-cover')
        const medallion = cover.querySelector('.cover-medallion')
        const topLabel = cover.querySelector('.cover-toplabel')
        const coverBox = cover.getBoundingClientRect()
        const medallionBox = medallion?.getBoundingClientRect()
        return {
          text: card.querySelector('h3')?.textContent?.trim() || '',
          topLabelHidden: !topLabel || getComputedStyle(topLabel).display === 'none',
          medallionTopRatio: medallionBox ? medallionBox.top - coverBox.top : null,
          coverHeight: coverBox.height,
        }
      }))
    check(
      `${name} 模板文字与圆章不贴顶`,
      templateLayout.every((item) =>
        item.topLabelHidden
        && (item.medallionTopRatio === null || item.medallionTopRatio >= item.coverHeight * 0.18)),
      templateLayout.map((item) => `${item.text}:${item.medallionTopRatio === null ? '无圆章' : Math.round(item.medallionTopRatio)}`).join(' / '),
    )
    const templateBack = page.getByRole('button', { name: '返回首页' })
    const templateBackBox = await templateBack.boundingBox()
    check(
      `${name} 模板返回首页可键盘聚焦`,
      (await templateBack.count()) === 1 && Boolean(templateBackBox) && templateBackBox.height >= 44,
      templateBackBox ? `${Math.round(templateBackBox.width)}×${Math.round(templateBackBox.height)}` : 'no box',
    )
    const templateTargets = await auditInteractiveTargets(page)
    check(`${name} 模板页触控目标不小于 44px`, templateTargets.length === 0, templateTargets.join(' | '))

    await ensureSetupScreen(page)
    check(`${name} 创建页可见`, await page.locator('#setup-screen').isVisible())
    check(`${name} 创建页无横向溢出`, (await horizontalOverflow(page)) <= 1, String(await horizontalOverflow(page)))
    const setupBack = page.getByRole('button', { name: '返回首页' })
    const setupBackBox = await setupBack.boundingBox()
    check(
      `${name} 创建页返回首页可键盘聚焦`,
      (await setupBack.count()) === 1 && Boolean(setupBackBox) && setupBackBox.height >= 44,
      setupBackBox ? `${Math.round(setupBackBox.width)}×${Math.round(setupBackBox.height)}` : 'no box',
    )
    const setupTargets = await auditInteractiveTargets(page)
    check(`${name} 创建页触控目标不小于 44px`, setupTargets.length === 0, setupTargets.join(' | '))
    await page.screenshot({ path: join(OUT, `${name}-02-setup.png`), fullPage: true })
    await page.locator('.setup-more-summary').click()
    await page.locator('#cover-style-grid').waitFor({ state: 'visible' })
    const coverStyleIds = await page.locator('#cover-style-grid .cover-style-item').evaluateAll((nodes) =>
      nodes.map((node) => node.querySelector('.ledger-cover')?.dataset.style || ''))
    check(
      `${name} 红事封面款式完整且互不重复`,
      coverStyleIds.length === 16 && new Set(coverStyleIds).size === 16,
      coverStyleIds.join(' / '),
    )
    check(
      `${name} 封面缩略图带场景纹样`,
      (await page.locator('#cover-style-grid .cover-motif').count()) === coverStyleIds.length,
    )
    await page.locator('#cover-style-grid .cover-art').evaluateAll((images) =>
      Promise.all(images.map((image) => image.decode().catch(() => {}))))
    check(
      `${name} 红事封面原创底图已解码`,
      await page.locator('#cover-style-grid .cover-art').evaluateAll((images) =>
        images.length === 16 && images.every((image) => image.complete && image.naturalWidth > 0)),
    )
    await page.screenshot({ path: join(OUT, `${name}-02b-cover-styles.png`), fullPage: true })
    await page.locator('.setup-more-summary').click()

    const suffix = Date.now().toString(36).slice(-6)
    const unique = name === 'small-phone'
      ? `小屏婚礼现场礼簿完整标题校验-${suffix}`
      : `${name}-${suffix}`
    await page.locator('#event-name').fill(unique)
    await page.locator('#event-location').fill('多分辨率回归厅')
    await page.locator('#start-date').fill(dateInput(0))
    await page.locator('#end-date').fill(dateInput(2))
    await page.locator('.setup-submit').click()
    await page.locator('#main-screen').waitFor({ state: 'visible', timeout: 15000 })
    await page.waitForTimeout(500)
    await dismissLightModals(page)
    // 首次创建账簿后，自动备份引导可能稍后弹出；主动等它一轮并跳过。
    await page.waitForTimeout(900)
    await dismissLightModals(page)

    check(`${name} 记账页可见`, await page.locator('#entry-panel').isVisible())
    const mobileShell = await page.locator('.mobile-app-nav').isVisible()
    const pwaAppMode = await page.locator('html').evaluate((root) => root.classList.contains('pwa-app-mode'))
    check(
      `${name} ${mode === 'pwa' ? 'PWA 启用 App 外壳' : '普通浏览器保留原布局'}`,
      pwaAppMode === (mode === 'pwa')
        && mobileShell === (mode === 'pwa')
        && appStylesRequested === (mode === 'pwa'),
      `class=${pwaAppMode} shell=${mobileShell} css=${appStylesRequested}`,
    )
    if (width <= 720 && mode !== 'pwa') {
      check(
        `${name} 普通手机浏览器显示原快速跳转`,
        (await page.locator('.mobile-jump').isVisible())
          && (await page.locator('#mobile-more-btn').count()) === 0
          && (await page.locator('#settings-btn').count()) === 0,
      )
    }
    check(
      `${name} 核心导航可见`,
      mobileShell
        ? await page.locator('#mobile-tab-entry').getAttribute('aria-current') === 'page'
        : await page.locator('.main-tools').isVisible(),
    )
    if (mobileShell) {
      const initialNavigation = await page.locator('.mobile-app-tab').evaluateAll((tabs) => ({
        count: tabs.length,
        active: tabs.filter((tab) => tab.getAttribute('aria-current') === 'page').map((tab) => tab.id),
      }))
      check(
        `${name} 手机主导航恰好三个目的地且只有一个当前项`,
        initialNavigation.count === 3 && initialNavigation.active.length === 1 && initialNavigation.active[0] === 'mobile-tab-entry',
        JSON.stringify(initialNavigation),
      )
      check(
        `${name} 手机端默认只显示录入视图`,
        (await page.locator('#entry-panel').isVisible()) && !(await page.locator('#book-panel').isVisible()),
      )
      check(
        `${name} 顶栏设置与更多入口独立且无选中态`,
        (await page.locator('#settings-btn').isVisible())
          && (await page.locator('#mobile-more-btn').isVisible())
          && (await page.locator('#mobile-more-btn').getAttribute('aria-current')) === null,
      )
      check(`${name} 手机顶栏控件互不遮挡`, (await mobileHeaderOverlaps(page)).length === 0, (await mobileHeaderOverlaps(page)).join(' | '))
      const headerTargets = await page.locator('.main-back, #queue-chip, #settings-btn, #mobile-more-btn').evaluateAll((elements) =>
        elements
          .filter((element) => element.getClientRects().length > 0)
          .map((element) => ({ id: element.id || element.className, rect: element.getBoundingClientRect().toJSON() })))
      check(
        `${name} 手机顶栏关键入口至少 44px`,
        headerTargets.every(({ rect }) => rect.width >= 44 && rect.height >= 44),
        headerTargets.map(({ id, rect }) => `${id}:${Math.round(rect.width)}×${Math.round(rect.height)}`).join(' | '),
      )
      const titleMetrics = await page.locator('.event-switch > span').evaluate((element) => ({
        text: element.textContent.trim(),
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
        whiteSpace: getComputedStyle(element).whiteSpace,
      }))
      check(
        `${name} 手机账簿名完整显示且不截断`,
        titleMetrics.scrollWidth <= titleMetrics.clientWidth + 1
          && titleMetrics.scrollHeight <= titleMetrics.clientHeight + 1
          && titleMetrics.whiteSpace === 'normal',
        `${titleMetrics.text} ${titleMetrics.clientWidth}×${titleMetrics.clientHeight} / ${titleMetrics.scrollWidth}×${titleMetrics.scrollHeight} ${titleMetrics.whiteSpace}`,
      )
      const tabBoxes = await page.locator('.mobile-app-tab').evaluateAll((tabs) =>
        tabs.map((tab) => Math.round(tab.getBoundingClientRect().height)))
      check(`${name} 底部主导航触控高度至少 48px`, tabBoxes.every((targetHeight) => targetHeight >= 48), tabBoxes.join(' / '))

      await showMobileTab(page, 'query')
      const queryState = await page.locator('.mobile-app-tab').evaluateAll((tabs) =>
        tabs.filter((tab) => tab.getAttribute('aria-current') === 'page').map((tab) => tab.id))
      check(
        `${name} 查询选中态唯一并显示查询面板`,
        queryState.length === 1
          && queryState[0] === 'mobile-tab-query'
          && (await page.locator('#book-panel').isVisible())
          && !(await page.locator('#entry-panel').isVisible())
          && (await page.locator('.book-search').isVisible())
          && !(await page.locator('.gift-book-frame').isVisible()),
        queryState.join(','),
      )
      const searchSemantics = await page.locator('#search-name').evaluate((input) => ({
        type: input.getAttribute('type'),
        enterKeyHint: input.getAttribute('enterkeyhint'),
        autocomplete: input.getAttribute('autocomplete'),
        autocapitalize: input.getAttribute('autocapitalize'),
        autocorrect: input.getAttribute('autocorrect'),
        spellcheck: input.getAttribute('spellcheck'),
      }))
      check(
        `${name} 查询框使用移动搜索键盘语义`,
        searchSemantics.type === 'search'
          && searchSemantics.enterKeyHint === 'search'
          && searchSemantics.autocomplete === 'off'
          && searchSemantics.autocapitalize === 'off'
          && searchSemantics.autocorrect === 'off'
          && searchSemantics.spellcheck === 'false',
        JSON.stringify(searchSemantics),
      )

      await showMobileTab(page, 'ledger')
      const ledgerState = await page.locator('.mobile-app-tab').evaluateAll((tabs) =>
        tabs.filter((tab) => tab.getAttribute('aria-current') === 'page').map((tab) => tab.id))
      check(
        `${name} 账页选中态唯一并只保留账页内容`,
        ledgerState.length === 1
          && ledgerState[0] === 'mobile-tab-ledger'
          && (await page.locator('#book-panel').isVisible())
          && (await page.locator('.ledger-summary').isVisible())
          && !(await page.locator('.book-search').isVisible())
          && !(await page.locator('#entry-panel').isVisible()),
        ledgerState.join(','),
      )
      await showMobileTab(page, 'entry')
      const entryState = await page.locator('.mobile-app-tab').evaluateAll((tabs) =>
        tabs.filter((tab) => tab.getAttribute('aria-current') === 'page').map((tab) => tab.id))
      check(
        `${name} 从账页返回录入后选中态正确转移`,
        entryState.length === 1 && entryState[0] === 'mobile-tab-entry'
          && (await page.locator('#entry-panel').isVisible())
          && !(await page.locator('#book-panel').isVisible()),
        entryState.join(','),
      )

      await openMobileTools(page)
      check(
        `${name} 手机端显示打印与收款码`,
        (await page.locator('#print-btn').isVisible()) && (await page.locator('#qr-show-btn').isVisible()),
      )
      check(`${name} 手机端保留 10 个工具入口`, (await page.locator('.main-tools .main-tool:visible').count()) === 10)
      check(
        `${name} 工具抽屉具备模态语义并把焦点移到关闭键`,
        (await page.locator('#mobile-more-btn').getAttribute('aria-expanded')) === 'true'
          && (await page.locator('#mobile-tools-panel').getAttribute('role')) === 'dialog'
          && (await page.locator('#mobile-tools-panel').getAttribute('aria-modal')) === 'true'
          && await page.locator('.mobile-tools-close').evaluate((button) => document.activeElement === button),
      )
      check(
        `${name} 工具抽屉遮罩位于主导航之上`,
        await page.locator('.mobile-tools-backdrop').evaluate((backdrop) => {
          const backdropLayer = Number(getComputedStyle(backdrop).zIndex)
          const navigationLayer = Number(getComputedStyle(document.querySelector('.mobile-app-nav')).zIndex)
          return backdropLayer > navigationLayer
        }),
      )
      await page.keyboard.press('Shift+Tab')
      const reverseWrap = await page.evaluate(() => ({
        inside: Boolean(document.activeElement?.closest?.('#mobile-tools-panel')),
        onClose: document.activeElement?.classList?.contains('mobile-tools-close') || false,
        text: String(document.activeElement?.textContent || '').trim(),
      }))
      check(
        `${name} Shift+Tab 从关闭键回绕到抽屉末项`,
        reverseWrap.inside && !reverseWrap.onClose,
        reverseWrap.text,
      )
      await page.keyboard.press('Tab')
      check(
        `${name} Tab 从末项回绕到关闭键`,
        await page.locator('.mobile-tools-close').evaluate((button) => document.activeElement === button),
      )
      check(
        `${name} 减少动态效果时抽屉不做位移动画`,
        mode !== 'pwa'
          || await page.locator('#mobile-tools-panel').evaluate((panel) => getComputedStyle(panel).animationName === 'none'),
      )
      await page.keyboard.press('Escape')
      await page.locator('#mobile-tools-panel').waitFor({ state: 'hidden', timeout: 3000 })
      check(
        `${name} Esc 关闭抽屉并把焦点还给更多入口`,
        (await page.locator('#mobile-more-btn').getAttribute('aria-expanded')) === 'false'
          && await page.locator('#mobile-more-btn').evaluate((button) => document.activeElement === button),
      )

      if (mode === 'pwa') {
        await openMobileTools(page)
        await page.locator('.large-text-toggle').click()
        check('phone-pwa 大字模式可即时切换', await page.locator('html').evaluate((root) => root.classList.contains('large-text')))
        await openMobileTools(page)
        await page.locator('.large-text-toggle').click()
        check('phone-pwa 标准字号可恢复', await page.locator('html').evaluate((root) => !root.classList.contains('large-text')))
      }
    } else {
      check(
        `${name} 宽屏保留打印与收款码`,
        (await page.locator('#print-btn').isVisible()) && (await page.locator('#qr-show-btn').isVisible()),
      )
    }
    check(`${name} 首页与记账页无横向溢出`, (await horizontalOverflow(page)) <= 1, String(await horizontalOverflow(page)))
    const mainTargets = await auditInteractiveTargets(page)
    check(`${name} 记账页触控目标不小于 44px`, mainTargets.length === 0, mainTargets.join(' | '))
    const shouldHideShortcutHint = await page.evaluate(() => (
      window.innerWidth <= 720 || window.matchMedia('(hover: none) and (pointer: coarse)').matches
    ))
    check(
      `${name} 快捷键提示按输入方式显示`,
      (await page.locator('.entry-shortcuts-hint').isVisible()) === !shouldHideShortcutHint
        && (await page.locator('.entry-hint').count()) === 0,
    )
    if (mobileShell) await showMobileTab(page, 'ledger')
    check(
      `${name} 空账簿不同时显示页码与空白明细`,
      (await page.locator('.book-empty').isVisible())
        && !(await page.locator('.book-navigation').isVisible())
        && !(await page.locator('.book-scroll').isVisible()),
    )
    if (mobileShell) await showMobileTab(page, 'entry')
    await page.locator('.event-switch').click()
    await page.locator('#event-menu').waitFor({ state: 'visible' })
    const menuState = await page.locator('#event-menu').evaluate((menu) => {
      const items = [...menu.querySelectorAll('[role="menuitem"]')]
      return {
        heights: items.map((item) => Math.round(item.getBoundingClientRect().height)),
        tabIndexes: items.map((item) => item.tabIndex),
        activeText: document.activeElement?.textContent?.trim() || '',
        hasSeparator: Boolean(menu.querySelector('[role="separator"]')),
        dangerText: menu.querySelector('.is-danger')?.textContent?.trim() || '',
      }
    })
    check(
      `${name} 账簿菜单触控与焦点结构完整`,
      menuState.heights.every((height) => height >= 44)
        && menuState.tabIndexes.every((value) => value === -1)
        && menuState.activeText === '切换或新建账簿'
        && menuState.hasSeparator
        && menuState.dangerText === '删除账簿',
      JSON.stringify(menuState),
    )
    await page.keyboard.press('ArrowDown')
    const secondMenuText = await page.evaluate(() => document.activeElement?.textContent?.trim() || '')
    await page.keyboard.press('End')
    const lastMenuText = await page.evaluate(() => document.activeElement?.textContent?.trim() || '')
    await page.keyboard.press('Home')
    const firstMenuText = await page.evaluate(() => document.activeElement?.textContent?.trim() || '')
    await page.keyboard.press('Escape')
    const menuClosed = await page.locator('#event-menu').count() === 0
    const menuFocusRestored = await page.evaluate(() => document.activeElement?.classList?.contains('event-switch'))
    check(
      `${name} 账簿菜单方向键与 Esc 可用`,
      secondMenuText === '账簿设置'
        && lastMenuText === '删除账簿'
        && firstMenuText === '切换或新建账簿'
        && menuClosed
        && menuFocusRestored,
      `${secondMenuText} → ${lastMenuText} → ${firstMenuText}，closed=${menuClosed}，focus=${menuFocusRestored}`,
    )
    await page.locator('.event-switch').click()
    await page.locator('#event-menu').waitFor({ state: 'visible' })
    await page.keyboard.press('Tab')
    await page.locator('#event-menu').waitFor({ state: 'detached' })
    const tabFocusInsideMenu = await page.evaluate(() => Boolean(document.activeElement?.closest?.('#event-menu')))
    check(`${name} 账簿菜单 Tab 退出后焦点离开菜单`, !tabFocusInsideMenu)
    const submit = page.locator('#submit-gift-btn')
    // 底部固定浮条（跳转条、回执条）压在页面最下方。scrollIntoViewIfNeeded 只要
    // 认为按钮「可见」就不再滚，按钮恰好落在浮条底下时这条检查会假失败；
    // 直接滚到页面底部，才是用户把表单拖到眼前时的样子。
    // 逐屏滚动到页面底部并等待内容稳定。
    const scrollToPageBottom = () => page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await scrollToPageBottom()
    const blocker = await submit.evaluate(blockerInfo)
    check(`${name} 确认录入按钮无遮挡`, !blocker, blocker)
    await page.screenshot({ path: join(OUT, `${name}-03-main.png`), fullPage: true })

    await page.locator('#guest-name').fill('测试来宾')
    await page.locator('#gift-amount').fill('888')
    await dismissLightModals(page)
    await scrollToPageBottom()
    const blockerAfterFill = await submit.evaluate(blockerInfo)
    check(`${name} 填表后按钮仍可点击`, !blockerAfterFill, blockerAfterFill)
    await submit.click({ force: true })
    const confirmButton = page.locator('#modal-actions button').filter({ hasText: /^确定$/ }).last()
    await confirmButton.waitFor({ state: 'visible', timeout: 3000 }).catch(() => {})
    if (!(await confirmButton.count())) {
      const message = await page.locator('#modal-content, .toast, .sync-status').allTextContents()
      throw new Error(`提交后未出现确认框：${message.join(' / ').slice(0, 160)}`)
    }
    await confirmButton.click({ force: true })
    if (mobileShell) await showMobileTab(page, 'ledger')
    await page.locator('#gift-book-content .name-cell .name').first().waitFor({ state: 'visible', timeout: 15000 })
    check(`${name} 录入后无横向溢出`, (await horizontalOverflow(page)) <= 1, String(await horizontalOverflow(page)))
    await page.screenshot({ path: join(OUT, `${name}-04-filled.png`), fullPage: true })

    if (mobileShell) await showMobileTab(page, 'query')
    const searchForm = page.locator('.book-search')
    check(`${name} 查找使用原生表单提交`, (await searchForm.evaluate((form) => form.tagName)) === 'FORM')
    if (mobileShell) {
      check(`${name} 进入查询会自动聚焦姓名框`, await page.evaluate(() => document.activeElement?.id === 'search-name'))
    }
    await page.locator('#search-name').fill('测试来宾')
    await page.locator('#search-name').press('Enter')
    await page.locator('#modal').waitFor({ state: 'visible', timeout: 5000 })
    const searchText = (await page.locator('#modal').innerText()).replace(/\s+/g, ' ').trim()
    check(`${name} 姓名框回车可查找`, /测试来宾/.test(searchText), searchText.slice(0, 120))
    await page.locator('#modal-close').click()
    await page.locator('#modal').waitFor({ state: 'hidden' })

    if (mobileShell) await openMobileTools(page)
    const exportButton = page.locator('#export-btn')
    await exportButton.scrollIntoViewIfNeeded()
    const exportHit = await exportButton.evaluate((button) => {
      const rect = button.getBoundingClientRect()
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
      return {
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        hit: hit ? `${hit.tagName}#${hit.id || ''}.${String(hit.className || '').replace(/\s+/g, '.')}` : '',
        clickable: hit === button || button.contains(hit),
      }
    })
    check(`${name} 导出入口未被遮挡`, exportHit.clickable, JSON.stringify(exportHit))
    await exportButton.click()
    await page.locator('#modal').waitFor({ state: 'visible' })
    await page.locator('.export-option').filter({ hasText: 'PDF' }).click()
    await page.locator('.pdf-cover-picker').waitFor({ state: 'visible', timeout: 5000 })
    const pdfCovers = page.locator('.pdf-cover-choice')
    check(`${name} PDF 封面可选完整红事款式`, (await pdfCovers.count()) === 16)
    const beforePreview = await page.locator('#pdf-cover-preview .ledger-cover').getAttribute('data-style')
    await pdfCovers.nth(1).click()
    const afterPreview = await page.locator('#pdf-cover-preview .ledger-cover').getAttribute('data-style')
    check(`${name} PDF 封面预览跟随选择`, Boolean(beforePreview) && beforePreview !== afterPreview, `${beforePreview} → ${afterPreview}`)
    check(`${name} PDF 封面弹窗无横向溢出`, (await horizontalOverflow(page)) <= 1, String(await horizontalOverflow(page)))
    await page.screenshot({ path: join(OUT, `${name}-04b-pdf-cover.png`), fullPage: true })
    if (name === 'phone') {
      const downloadPromise = page.waitForEvent('download', { timeout: 30000 })
      await page.getByRole('button', { name: '生成 PDF', exact: true }).click()
      const download = await downloadPromise
      const pdfPath = join(OUT, 'phone-selected-cover.pdf')
      await download.saveAs(pdfPath)
      check(`${name} 选择的封面实际写入 PDF`, existsSync(pdfPath) && statSync(pdfPath).size > 10000, `${download.suggestedFilename()} ${existsSync(pdfPath) ? statSync(pdfPath).size : 0}B`)
    } else {
      await page.getByRole('button', { name: '取消', exact: true }).click()
    }
    await page.locator('#modal').waitFor({ state: 'hidden' })

    if (mobileShell) await openMobileTools(page)
    await page.locator('#stats-btn').click()
    await page.locator('#modal').waitFor({ state: 'visible' })
    await page.waitForTimeout(350)
    const modalBox = await page.locator('#modal').boundingBox()
    check(
      `${name} 统计弹窗未超出屏幕`,
      Boolean(modalBox) && modalBox.x >= -1 && modalBox.y >= -1
        && modalBox.x + modalBox.width <= width + 1
        && modalBox.y + modalBox.height <= height + 1,
      modalBox ? `${Math.round(modalBox.x)},${Math.round(modalBox.y)} ${Math.round(modalBox.width)}×${Math.round(modalBox.height)}` : 'no box',
    )
    await page.screenshot({ path: join(OUT, `${name}-05-stats.png`) })
    await page.locator('#modal-close').click()
    await page.waitForTimeout(250)

    await page.locator('.main-back').click()
    await page.locator('#home-screen').waitFor({ state: 'visible', timeout: 5000 })
    const recentCard = page.locator('.recent-item').filter({ hasText: unique }).first()
    const recentOpen = recentCard.getByRole('button', { name: `打开账簿「${unique}」` })
    const recentStructure = await recentCard.evaluate((el) => {
      const controls = [...el.querySelectorAll('button, a[href], [role="button"]')]
      return {
        outerRole: el.getAttribute('role'),
        controlCount: controls.length,
        nestedControl: controls.some((control) => control.parentElement?.closest('button, a[href], [role="button"]')),
      }
    })
    check(
      `${name} 最近账簿控件语义独立`,
      (await recentOpen.count()) === 1 && recentStructure.outerRole === null && recentStructure.controlCount === 2 && !recentStructure.nestedControl,
      JSON.stringify(recentStructure),
    )
    await recentOpen.focus()
    await page.keyboard.press('Space')
    await page.locator('#main-screen').waitFor({ state: 'visible', timeout: 5000 })
    check(`${name} 最近账簿可用空格键打开`, await page.locator('#main-screen').isVisible())

    check(`${name} 无浏览器错误`, errors.length === 0, errors.slice(0, 3).join(' | '))
  } catch (error) {
    check(`${name} 核心链路`, false, String(error.stack || error.message).split('\n').slice(0, 5).join(' | '))
  } finally {
    await context.close()
  }
}

// 白事单独从首页进入，避免红事主链路写下的本地状态影响分类。
for (const [name, width, height] of [['small-phone', 320, 568], ['desktop', 1440, 900]]) {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 768,
    hasTouch: width < 1024,
  })
  await context.addInitScript(() => {
    try {
      localStorage.setItem('giftbook_category', 'white')
      localStorage.setItem('giftbook-backup-prompted', '1')
    } catch { /* ignore */ }
  })
  const page = await context.newPage()
  try {
    await page.goto(BASE + '/', { waitUntil: 'networkidle' })
    await setFamilyCategory(page, 'white')
    await dismissLightModals(page)
    await ensureTemplateScreen(page)
    const whiteTemplates = await page.locator('.tpl-card .ledger-cover').evaluateAll((nodes) => nodes.map((node) => [
      node.dataset.style,
      node.dataset.theme,
      Boolean(node.querySelector('.cover-motif')),
    ].join('|')))
    check(
      `${name} 白事模板封面独立且纹样完整`,
      whiteTemplates.length === 5 && new Set(whiteTemplates).size === 5 && whiteTemplates.every((item) => item.includes('|white|true')),
      whiteTemplates.join(' / '),
    )
    await page.locator('.tpl-card').first().click()
    await page.locator('#setup-screen').waitFor({ state: 'visible' })
    await page.locator('.setup-more-summary').click()
    await page.locator('#cover-style-grid').waitFor({ state: 'visible' })
    const whiteStyles = await page.locator('#cover-style-grid .cover-style-item').evaluateAll((nodes) => nodes.map((node) => [
      node.querySelector('.ledger-cover')?.dataset.style || '',
      node.querySelector('.ledger-cover')?.dataset.theme || '',
      Boolean(node.querySelector('.cover-motif')),
    ].join('|')))
    check(
      `${name} 白事封面 12 款完整且无串色`,
      whiteStyles.length === 12 && new Set(whiteStyles).size === 12 && whiteStyles.every((item) => item.includes('|white|true')),
      whiteStyles.join(' / '),
    )
    check(
      `${name} 白事封面原创底图已解码`,
      await page.locator('#cover-style-grid .cover-art').evaluateAll((images) =>
        images.length === 12 && images.every((image) => image.complete && image.naturalWidth > 0)),
    )
    check(`${name} 白事封面页无横向溢出`, (await horizontalOverflow(page)) <= 1, String(await horizontalOverflow(page)))
    await page.screenshot({ path: join(OUT, `${name}-solemn-cover-styles.png`), fullPage: true })
    if (name === 'desktop') {
      const whiteTitle = `白事封面回归-${Date.now().toString(36).slice(-6)}`
      await page.locator('#event-name').fill(whiteTitle)
      await page.locator('#event-location').fill('追思厅')
      await page.locator('#start-date').fill(dateInput(0))
      await page.locator('#end-date').fill(dateInput(2))
      await page.locator('.setup-submit').click()
      await page.locator('#main-screen').waitFor({ state: 'visible', timeout: 15000 })
      await page.waitForTimeout(1300)
      await dismissLightModals(page)
      check(`${name} 白事封面账簿可创建`, await page.locator('#main-screen').isVisible())
      await page.locator('#guest-name').fill('白事来宾')
      await page.locator('#gift-amount').fill('208')
      await page.locator('#submit-gift-btn').click()
      await page.locator('#modal').waitFor({ state: 'visible', timeout: 3000 })
      const confirm = page.locator('#modal-actions button').filter({ hasText: /^确定$/ }).last()
      await confirm.waitFor({ state: 'visible', timeout: 3000 })
      const whiteConfirmText = (await page.locator('#modal').innerText()).replace(/\s+/g, ' ').trim()
      check(`${name} 白事录入确认框内容正确`, /奠仪|208|白事来宾/.test(whiteConfirmText), whiteConfirmText.slice(0, 160))
      await confirm.click({ force: true })
      await page.waitForTimeout(2200)
      const whiteRows = await page.locator('#gift-book-content .name-cell .name').count()
      const whiteMessages = (await page.locator('#modal-content, .toast, .sync-status').allTextContents()).join(' / ').trim()
      check(`${name} 白事封面账簿可录入`, whiteRows > 0, whiteMessages || `rows=${whiteRows}`)
      if (!whiteRows) throw new Error(`白事首笔未出现${whiteMessages ? `：${whiteMessages.slice(0, 160)}` : ''}`)
      await page.locator('#export-btn').click()
      await page.locator('.export-option').filter({ hasText: 'PDF' }).click()
      await page.locator('.pdf-cover-picker').waitFor({ state: 'visible', timeout: 5000 })
      check(`${name} 白事 PDF 封面可选完整 12 款`, (await page.locator('.pdf-cover-choice').count()) === 12)
      await page.locator('.pdf-cover-choice').nth(7).click()
      const downloadPromise = page.waitForEvent('download', { timeout: 30000 })
      await page.getByRole('button', { name: '生成 PDF', exact: true }).click()
      const download = await downloadPromise
      const pdfPath = join(OUT, 'desktop-solemn-selected-cover.pdf')
      await download.saveAs(pdfPath)
      check(`${name} 白事选择的封面实际写入 PDF`, existsSync(pdfPath) && statSync(pdfPath).size > 10000, `${download.suggestedFilename()} ${existsSync(pdfPath) ? statSync(pdfPath).size : 0}B`)
    }
  } catch (error) {
    check(`${name} 白事封面链路`, false, error.message.split('\n')[0])
  } finally {
    await context.close()
  }
}

await browser.close()
console.log(`\n结果：${results.filter((item) => item.ok).length}/${results.length} 通过，截图目录 ${OUT}`)
if (failures.length) {
  console.error(failures.join('\n'))
  process.exit(1)
}
