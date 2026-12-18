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
  ['small-phone-pwa', 320, 568, 'pwa'],
  ['compact-phone-pwa', 360, 640, 'pwa'],
  ['short-phone-pwa', 375, 600, 'pwa'],
  ['phone-375', 375, 812, 'browser'],
  ['phone', 390, 844, 'browser'],
  ['phone-pwa', 390, 844, 'pwa'],
  ['medium-height-phone-pwa', 390, 700, 'pwa'],
  ['tablet', 768, 1024, 'browser'],
  ['tablet-pwa', 768, 1024, 'pwa'],
  ['landscape-phone', 844, 390, 'browser'],
  ['landscape-phone-pwa', 844, 390, 'pwa'],
  ['desktop-compact', 1024, 768, 'browser'],
  ['desktop', 1440, 900, 'browser'],
]
const wanted = new Set(String(process.env.VIEWPORTS || '').split(',').map((value) => value.trim()).filter(Boolean))
const viewports = wanted.size ? allViewports.filter(([name]) => wanted.has(name)) : allViewports
const results = []
const failures = []
const ledgerLayouts = new Map()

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

// 检查页面根节点内任意两段可见文字是否发生几何重叠。
// 这类问题不会被容器边界断言发现，因此按真实文字矩形逐对比较。
async function visibleTextOverlaps(page, rootSelector) {
  return page.evaluate((selector) => {
    const root = document.querySelector(selector)
    if (!root) return [`缺少页面根节点：${selector}`]
    // 判断元素是否实际参与了可见布局，排除透明、零尺寸和隐藏节点。
    const visible = (element) => {
      const style = getComputedStyle(element)
      const rect = element.getBoundingClientRect()
      return style.display !== 'none'
        && style.visibility !== 'hidden'
        && Number(style.opacity) > 0
        && rect.width > 0
        && rect.height > 0
    }
    const nodes = [...root.querySelectorAll('h1,h2,h3,p,strong,small,b,i,em,span,button,a,label,output')]
      .filter((element) => {
        if (!visible(element) || element.closest('[aria-hidden="true"]')) return false
        return [...element.childNodes]
          .filter((node) => node.nodeType === Node.TEXT_NODE)
          .some((node) => node.textContent.trim())
      })
    // 固定提交栏和底部导航会覆盖尚未滚动到的正文；它们与正文本就属于不同层级，
    // 只有落在同一个固定容器里的文字才需要检查彼此是否相交。
    const fixedAncestor = (element) => {
      for (let node = element; node; node = node.parentElement) {
        if (getComputedStyle(node).position === 'fixed') return node
      }
      return null
    }
    const overlaps = []
    for (let firstIndex = 0; firstIndex < nodes.length; firstIndex += 1) {
      for (let secondIndex = firstIndex + 1; secondIndex < nodes.length; secondIndex += 1) {
        const first = nodes[firstIndex]
        const second = nodes[secondIndex]
        if (first.contains(second) || second.contains(first)) continue
        if (fixedAncestor(first) !== fixedAncestor(second)) continue
        const firstRect = first.getBoundingClientRect()
        const secondRect = second.getBoundingClientRect()
        const width = Math.min(firstRect.right, secondRect.right) - Math.max(firstRect.left, secondRect.left)
        const height = Math.min(firstRect.bottom, secondRect.bottom) - Math.max(firstRect.top, secondRect.top)
        if (width <= 2 || height <= 2) continue
        overlaps.push(
          `${first.textContent.trim().slice(0, 28)} × ${second.textContent.trim().slice(0, 28)}`
          + ` (${Math.round(width)}×${Math.round(height)})`,
        )
      }
    }
    return overlaps.slice(0, 16)
  }, rootSelector)
}

// 检查指定关键信息是否被裁切；单位、状态和家庭统计不能靠省略号隐藏含义。
async function clippedTextIn(page, selectors) {
  return page.evaluate((selectorList) => {
    const issues = []
    for (const selector of selectorList) {
      for (const element of document.querySelectorAll(selector)) {
        const style = getComputedStyle(element)
        if (style.display === 'none' || style.visibility === 'hidden') continue
        if (element.scrollWidth <= element.clientWidth + 1 && element.scrollHeight <= element.clientHeight + 1) continue
        issues.push(
          `${selector}: "${element.textContent.trim().slice(0, 36)}" `
          + `${element.clientWidth}×${element.clientHeight}/${element.scrollWidth}×${element.scrollHeight}`,
        )
      }
    }
    return issues.slice(0, 16)
  }, selectors)
}

// 检查关键文本是否出现“第二行只剩一个字”的孤字断行。
// 浏览器没有现成 API 可读取视觉行，因此按真实字符矩形分组，而不是猜测字符宽度。
async function singleCharacterLastLines(page, rootSelector, selectors) {
  return page.evaluate(({ rootSelector: rootQuery, selectors: selectorList }) => {
    const root = document.querySelector(rootQuery)
    if (!root) return [`缺少页面根节点：${rootQuery}`]
    const issues = []
    for (const element of root.querySelectorAll(selectorList.join(','))) {
      const style = getComputedStyle(element)
      const elementRect = element.getBoundingClientRect()
      if (style.display === 'none'
        || style.visibility === 'hidden'
        || Number(style.opacity) <= 0
        || style.whiteSpace === 'nowrap'
        || elementRect.width <= 0
        || elementRect.height <= 0
        || element.closest('[aria-hidden="true"]')) continue

      for (const node of element.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE || !node.textContent.trim()) continue
        const range = document.createRange()
        const characters = []
        for (let offset = 0; offset < node.data.length; offset += 1) {
          const character = node.data[offset]
          if (/\s/.test(character)) continue
          range.setStart(node, offset)
          range.setEnd(node, offset + 1)
          const rect = range.getBoundingClientRect()
          if (rect.width <= 0 || rect.height <= 0) continue
          characters.push({ character, top: rect.top, height: rect.height })
        }
        if (characters.length < 2) continue

        const tolerance = Math.max(2, Number.parseFloat(style.fontSize) * .55)
        const lines = []
        for (const character of characters) {
          let line = lines.find((item) => Math.abs(item.top - character.top) <= tolerance)
          if (!line) {
            line = { top: character.top, characters: [] }
            lines.push(line)
          }
          line.characters.push(character.character)
        }
        lines.sort((first, second) => first.top - second.top)
        const lastLine = lines.at(-1)
        if (lines.length < 2
          || lastLine.characters.length !== 1
          || !/[\p{L}\p{N}]/u.test(lastLine.characters[0])) continue
        issues.push(
          `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}`
          + ` "${node.textContent.trim().slice(0, 42)}" → ${lastLine.characters[0]}`,
        )
      }
    }
    return [...new Set(issues)].slice(0, 16)
  }, { rootSelector, selectors })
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
  const close = page.locator('.pwa-action-sheet-close, .mobile-tools-close')
  if (await close.isVisible()) {
    await close.click()
    await page.locator('#mobile-tools-panel').waitFor({ state: 'hidden', timeout: 3000 })
  }
}

// 读取手机顶栏中可见控件的矩形，返回发生交叠的控件组合。
async function mobileHeaderOverlaps(page) {
  return page.evaluate(() => {
    const items = [
      ['账簿', document.querySelector('.pwa-app-ledger-switch')],
      ['待同步', document.querySelector('.main-status')],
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
    await ensureFamilyAccess(page)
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
    await ensureFamilyAccess(page)
    if (await template.isVisible()) return
    if (await page.locator('#home-main-card').isVisible()) {
      await page.locator('#home-main-card').click()
    }
    await template.waitFor({ state: 'visible', timeout: 10000 }).catch(() => {})
    await page.waitForTimeout(300)
  }
}

// 全新隔离实例首次打开时先进入免访问码家庭，后续页面断言才作用于真实 App。
async function ensureFamilyAccess(page) {
  const gate = page.locator('.family-gate')
  if (!(await gate.isVisible().catch(() => false))) return
  const openFamily = gate.locator('.family-default-btn').first()
  if (!(await openFamily.count())) {
    throw new Error('隔离测试实例未提供免访问码家庭，无法继续跨页面回归')
  }
  await openFamily.click()
  await page.waitForTimeout(350)
  await gate.waitFor({ state: 'hidden', timeout: 10000 })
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

// 检查 PWA 可见文字的真实计算字号；家庭与设置页沿用浏览器
// 11.5px 元数据、12.5px 操作标题的字号令牌，输入控件保持 16px。
async function auditReadableText(page, rootSelector) {
  return page.evaluate((selector) => {
    const root = document.querySelector(selector)
    if (!root) return [`缺少页面根节点：${selector}`]
    const issues = new Map()
    const actionTitles = [
      '.pwa-root-action-list strong',
      '.pwa-family-menu-list strong',
      '.pwa-family-admin-section strong',
      '.pwa-settings-copy strong',
      '.pwa-management-card-grid strong',
      '.pwa-management-action-page strong',
      '.pwa-management-link-grid strong',
      '.pwa-management-stack strong',
      '.pwa-management-more strong',
    ].join(',')
    const statusText = [
      '.pwa-family-list-title i',
      '.pwa-family-list-title em',
      '.pwa-family-list-backup',
      '.pwa-family-detail-summary > i',
      '.pwa-management-state',
      '.pwa-management-id',
      '.pwa-tool-badge',
      '.pwa-home-ledger-number',
      '.pwa-home .recent-pending-badge',
      '.pwa-setup-field i',
      '.pwa-management-range-grid output',
      '.pwa-management-action-page > button > b',
    ].join(',')
    const browserScaleText = [
      '.pwa-family-page .pwa-root-heading p',
      '.pwa-family-page .pwa-family-overview-total span',
      '.pwa-family-page .pwa-family-overview-total small',
      '.pwa-family-page .pwa-family-overview-grid span',
      '.pwa-family-page .pwa-family-overview-grid small',
      '.pwa-family-page .pwa-family-list-section > header h2',
      '.pwa-family-page .pwa-family-list-section > header p',
      '.pwa-family-page .pwa-family-list-title strong',
      '.pwa-family-page .pwa-family-list-summary',
      '.pwa-family-page .pwa-family-admin-section .pwa-root-action-list strong',
      '.pwa-family-page .pwa-family-admin-section .pwa-root-action-list small',
      '.pwa-family-page .pwa-family-detail-summary small',
      '.pwa-family-page .pwa-family-menu-list strong',
      '.pwa-family-page .pwa-family-menu-list small',
      '.pwa-root-settings .pwa-root-heading p',
      '.pwa-root-settings .pwa-root-section h2',
      '.pwa-root-settings .pwa-root-action-list strong',
      '.pwa-root-settings .pwa-root-action-list small',
      '.pwa-root-settings .pwa-root-footnote',
    ].join(',')
    const secondaryText = [
      '.pwa-home-ledger-meta',
      '.pwa-home-ledger-note',
      '.pwa-home-view-all small',
    ].join(',')

    for (const element of root.querySelectorAll('*')) {
      const ownText = [...element.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent.trim())
        .join(' ')
        .trim()
      if (!ownText || element.closest('[aria-hidden="true"]')) continue
      const style = getComputedStyle(element)
      const rect = element.getBoundingClientRect()
      if (style.display === 'none' || style.visibility === 'hidden' || rect.width === 0 || rect.height === 0) continue

      const fontSize = Number.parseFloat(style.fontSize)
      let minimum = 14
      let role = '正文'
      if (element.matches('input, select, textarea')) {
        minimum = 16
        role = '输入'
      } else if (element.matches('.mobile-app-tab span, .pwa-home-nav button span')) {
        // 安装态底部导航采用系统式小标签，图标与 54px 触控行承担识别。
        minimum = 12
        role = '导航'
      } else if (element.matches('.pwa-action-sheet-grid button, .pwa-tool-label')) {
        minimum = 15
        role = '导航'
      } else if (element.matches(browserScaleText)) {
        minimum = 11.5
        role = '浏览器同阶'
      } else if (element.matches(actionTitles)) {
        minimum = 15
        role = '操作标题'
      } else if (element.matches(secondaryText)) {
        minimum = 12.5
        role = '次级信息'
      } else if (element.matches(statusText)) {
        minimum = 12
        role = '状态'
      }
      if (fontSize + .01 >= minimum) continue

      const className = String(element.className || '').trim().replace(/\s+/g, '.')
      const key = `${role}|${element.tagName}|${className}|${fontSize}`
      if (!issues.has(key)) {
        issues.set(key, {
          role,
          selector: `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}${className ? `.${className}` : ''}`,
          fontSize,
          minimum,
          text: ownText.replace(/\s+/g, ' ').slice(0, 32),
        })
      }
    }
    return [...issues.values()].slice(0, 24)
  }, rootSelector)
}

// 读取首页主卡的布局证据，用于比较普通浏览器与 PWA 在同一分辨率下的结构和尺寸。
async function collectHeroLayout(page) {
  return page.locator('#home-main-card').evaluate((card) => {
    const cardRect = card.getBoundingClientRect()
    const copy = card.querySelector('.choice-kicker')?.parentElement
    const copyRect = copy?.getBoundingClientRect()
    const go = card.querySelector('.choice-go')
    const goRect = go?.getBoundingClientRect()
    const title = card.querySelector('.choice-title')
    const desc = card.querySelector('.choice-desc')
    const art = card.querySelector('.hero-book-art')
    const style = getComputedStyle(card)
    const padding = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft']
      .map((property) => Math.round(Number.parseFloat(style[property]) * 10) / 10)
    return {
      card: {
        width: Math.round(cardRect.width * 10) / 10,
        height: Math.round(cardRect.height * 10) / 10,
      },
      padding,
      copyDirect: copy?.parentElement === card,
      goDirect: go?.parentElement === card,
      copyOffset: copyRect ? Math.round((copyRect.top - cardRect.top) * 10) / 10 : null,
      goAfterCopy: Boolean(copyRect && goRect && goRect.top >= copyRect.bottom - 1),
      titleDisplay: title ? getComputedStyle(title).display : '',
      titleFontSize: title ? getComputedStyle(title).fontSize : '',
      descDisplay: desc ? getComputedStyle(desc).display : '',
      artDisplay: art ? getComputedStyle(art).display : '',
      completeCopy: ['.choice-kicker', '.choice-title', '.choice-desc', '.choice-count', '.choice-go']
        .map((selector) => card.querySelector(selector))
        .every((element) => element && element.textContent.trim()),
    }
  })
}

// 记录当前测试中遮挡元素的层级和样式信息。
function blockerInfo(el) {
  const rect = el.getBoundingClientRect()
  const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
  if (hit && (hit === el || el.contains(hit))) return ''
  const box = `${Math.round(rect.left)},${Math.round(rect.top)} ${Math.round(rect.width)}×${Math.round(rect.height)}`
  if (!hit) return `no-hit ${box} viewport=${window.innerWidth}×${window.innerHeight} scrollY=${Math.round(window.scrollY)}`
  const style = hit ? getComputedStyle(hit) : null
  const parent = hit?.parentElement
  const label = hit
    ? `${hit.tagName}#${hit.id || ''}.${String(hit.className || '').split(' ').slice(0, 2).join('.')}`
    : '?'
  const text = String(hit?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60)
  const modal = String(document.querySelector('#modal-container')?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 100)
  return `${label} ${box} [${style?.position || ''}] ${text}${modal ? ` modal=${modal}` : ''}${parent ? ` parent=${parent.tagName}.${String(parent.className || '').slice(0, 30)}` : ''}`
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
      const nativeMatchMedia = window.matchMedia.bind(window)
      window.matchMedia = (query) => query === '(display-mode: minimal-ui)'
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
        : nativeMatchMedia(query)
    }
  }, { pwa: mode === 'pwa' })
  const page = await context.newPage()
  const errors = []
  let pwaShellStylesRequested = false
  page.on('pageerror', (error) => errors.push((error.stack || error.message).split('\n')[0]))
  page.on('request', (request) => {
    if (/\/assets\/pwa-shell-[^/]+\.css(?:\?|$)/.test(request.url())) pwaShellStylesRequested = true
  })
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    const text = message.text()
    // 全新实例会主动探测管理员/家庭接口，受保护的 401/403 是预期权限响应；
    // 仍保留其他 4xx/5xx、资源加载失败和所有脚本异常，避免把真实故障过滤掉。
    if (/Failed to load resource:.*\b(?:401|403)\b/.test(text)) return
    errors.push(text.slice(0, 160))
  })

  try {
    await page.goto(BASE + '/', { waitUntil: 'networkidle' })
    await ensureFamilyAccess(page)
    // 分类偏好保存在家庭服务端，上一轮白事回归会改变下一轮初始状态；
    // 每个分辨率开始前通过真实偏好接口重置为红事，避免跨用例污染。
    await setFamilyCategory(page, 'red')
    await ensureFamilyAccess(page)
    await dismissLightModals(page)

    await page.locator('#home-main-card').waitFor({ state: 'visible', timeout: 10000 })

    const homeVisible = await page.locator('#home-main-card').isVisible()
    check(`${name} 首页主卡片可见`, homeVisible)
    const obsoleteBrandTitle = await page.evaluate(() =>
      document.title.includes('电子礼簿') || document.body.innerText.includes('电子礼簿'))
    check(`${name} 首页不显示旧品牌标题`, !obsoleteBrandTitle)
    const dedicatedPwaHome = await page.locator('.pwa-home').count()
    const pwaLegacyChrome = await page.locator(
      '.pwa-home .home-hero, .pwa-home .home-side, .pwa-home .home-footer, .pwa-home .choice-grid',
    ).count()
    check(
      `${name} ${mode === 'pwa' ? 'PWA 使用独立家庭首页' : '普通浏览器不加载 PWA 首页'}`,
      dedicatedPwaHome === (mode === 'pwa' ? 1 : 0)
        && (await page.locator('.pwa-home-intro').isVisible()) === (mode === 'pwa')
        && pwaLegacyChrome === 0,
      `pwa-home=${dedicatedPwaHome}, legacy=${pwaLegacyChrome}`,
    )
    check(`${name} 首页无横向溢出`, (await horizontalOverflow(page)) <= 1, String(await horizontalOverflow(page)))
    const homeTargets = await auditInteractiveTargets(page)
    check(`${name} 首页触控目标不小于 44px`, homeTargets.length === 0, homeTargets.join(' | '))
    const homeImages = await auditImages(page)
    check(`${name} 首页图片语义完整`, homeImages.length === 0, homeImages.join(' | '))
    const heroLayout = await collectHeroLayout(page)
    if (mode === 'pwa') {
      check(
        `${name} PWA 主卡保留完整块级层级`,
        heroLayout.copyDirect
          && heroLayout.goDirect
          && heroLayout.completeCopy
          && heroLayout.titleDisplay === 'block'
          && heroLayout.descDisplay === 'block'
          && heroLayout.goAfterCopy,
        JSON.stringify(heroLayout),
      )
      check(
        `${name} PWA 主卡采用独立紧凑构图`,
        heroLayout.card.width <= width
          && heroLayout.card.height >= 96
          && heroLayout.card.height <= 210
          && heroLayout.copyOffset >= 8
          && Number.parseFloat(heroLayout.titleFontSize) >= 18
          && Number.parseFloat(heroLayout.titleFontSize) <= 24
          && heroLayout.artDisplay !== 'none',
        JSON.stringify(heroLayout),
      )
    }
    await page.screenshot({ path: join(OUT, `${name}-01-home.png`), fullPage: true })
    if (mode === 'pwa') {
      const homeChrome = await page.evaluate(() => {
        const titleLine = document.querySelector('.pwa-home-title-line')?.getBoundingClientRect()
        const help = document.querySelector('.pwa-home-help-inline')?.getBoundingClientRect()
        const activeCategory = document.querySelector('.pwa-home-categories .cat-btn.active')
        const activeNav = document.querySelector('.pwa-home-nav button.is-active')
        const activeNavIcon = activeNav?.querySelector('svg')
        return {
          helpAligned: Boolean(titleLine && help)
            && Math.abs(
              (help.top + help.height / 2) - (titleLine.top + titleLine.height / 2),
            ) <= 4,
          categoryBackground: activeCategory ? getComputedStyle(activeCategory).backgroundColor : '',
          categoryRadius: activeCategory ? Number.parseFloat(getComputedStyle(activeCategory).borderRadius) : 0,
          navIndicator: activeNav ? getComputedStyle(activeNav, '::before').display : '',
          navIconBackground: activeNavIcon ? getComputedStyle(activeNavIcon).backgroundColor : '',
        }
      })
      check(
        `${name} 首页标题工具对齐并使用原生分段与导航选中态`,
        homeChrome.helpAligned
          && homeChrome.categoryBackground !== 'rgba(0, 0, 0, 0)'
          && homeChrome.categoryRadius >= 8
          && homeChrome.navIndicator === 'none'
          && homeChrome.navIconBackground !== 'rgba(0, 0, 0, 0)',
        JSON.stringify(homeChrome),
      )
      const homeTextIssues = await auditReadableText(page, '.pwa-home')
      check(
        `${name} 首页文字达到可读字号`,
        homeTextIssues.length === 0,
        JSON.stringify(homeTextIssues),
      )
    }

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
    check(
      `${name} ${mode === 'pwa' ? 'PWA 模板使用步骤式 App 布局' : '普通浏览器保留原模板布局'}`,
      (await page.locator('#template-screen.pwa-template').count()) === (mode === 'pwa' ? 1 : 0)
        && (await page.locator('.pwa-flow-bar').isVisible()) === (mode === 'pwa'),
    )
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
    if (mode === 'pwa') {
      const templateTextIssues = await auditReadableText(page, '#template-screen')
      check(
        `${name} 模板页文字达到可读字号`,
        templateTextIssues.length === 0,
        JSON.stringify(templateTextIssues),
      )
    }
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
    check(
      `${name} ${mode === 'pwa' ? 'PWA 创建页使用移动端表单布局' : '普通浏览器保留原创建布局'}`,
      (await page.locator('#setup-screen.pwa-setup').count()) === (mode === 'pwa' ? 1 : 0)
        && (await page.locator('.pwa-setup .pwa-flow-intro').isVisible()) === (mode === 'pwa'),
    )
    if (mode === 'pwa') {
      const setupTextIssues = await auditReadableText(page, '#setup-screen')
      check(
        `${name} 创建页文字达到可读字号`,
        setupTextIssues.length === 0,
        JSON.stringify(setupTextIssues),
      )
    }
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
      : name.endsWith('-pwa')
        ? `喜宴现场礼簿完整校-${suffix}`
      : `${name}-${suffix}`
    await page.locator('#event-name').fill(unique)
    await page.locator('#event-location').fill('多分辨率回归厅')
    await page.locator('#event-note').fill('账簿备注完整显示校验')
    await page.locator('#start-date').fill(dateInput(0))
    await page.locator('#end-date').fill(dateInput(2))
    await page.locator('.setup-submit').click()
    await page.locator('#main-screen').waitFor({ state: 'visible', timeout: 15000 })
    await page.waitForTimeout(500)
    await dismissLightModals(page)
    // 首次创建账簿后，自动备份引导可能稍后弹出；主动等它一轮并跳过。
    await page.waitForTimeout(900)
    await dismissLightModals(page)

    check(
      `${name} 记账页可见`,
      await page.locator(mode === 'pwa' ? '#pwa-entry-page' : '#entry-panel').isVisible(),
    )
    const mainBrandTitle = await page.evaluate(() => document.body.innerText.includes('电子礼簿'))
    check(`${name} 记账页不显示旧品牌标题`, !mainBrandTitle)
    const mobileShell = await page.locator('.mobile-app-nav').isVisible()
    const pwaAppMode = await page.locator('html').evaluate((root) => root.classList.contains('pwa-app-mode'))
    check(
      `${name} ${mode === 'pwa' ? 'PWA 启用 App 外壳' : '普通浏览器保留原布局'}`,
      pwaAppMode === (mode === 'pwa')
        && mobileShell === (mode === 'pwa')
        && pwaShellStylesRequested === (mode === 'pwa'),
      `class=${pwaAppMode} shell=${mobileShell} pwaCss=${pwaShellStylesRequested}`,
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
        `${name} App 主导航恰好五个目的地且只有一个当前项`,
        initialNavigation.count === 5 && initialNavigation.active.length === 1 && initialNavigation.active[0] === 'mobile-tab-entry',
        JSON.stringify(initialNavigation),
      )
      check(
        `${name} 手机端默认只显示录入视图`,
        (await page.locator('#pwa-entry-page').isVisible())
          && !(await page.locator('#pwa-query-page').isVisible())
          && !(await page.locator('#pwa-ledger-page').isVisible()),
      )
      check(
        `${name} 录入页不使用滑动切换动画`,
        await page.locator('#pwa-entry-page').evaluate((element) => getComputedStyle(element).animationName === 'none'),
      )
      await showMobileTab(page, 'settings')
      const settingsState = await page.locator('.mobile-app-tab').evaluateAll((tabs) =>
        tabs.filter((tab) => tab.getAttribute('aria-current') === 'page').map((tab) => tab.id))
      check(
        `${name} 设置是独立目的地并显示分类管理页`,
        settingsState.length === 1
          && settingsState[0] === 'mobile-tab-settings'
          && (await page.locator('#pwa-settings-page').isVisible())
          && (await page.locator('.pwa-management-identity').isVisible())
          && (await page.locator('.pwa-management-card-grid > button').count()) === 5
          && (await page.locator('.pwa-management-quick').count()) === 0
          && !(await page.locator('#pwa-entry-page').isVisible())
          && !(await page.locator('#pwa-query-page').isVisible())
          && !(await page.locator('#pwa-ledger-page').isVisible()),
        settingsState.join(','),
      )
      const expectedSettings = ['账簿资料', '语音与反馈', '宾客入口', '现场与数据', '待同步中心']
      const settingsLabels = await page.locator('.pwa-management-card-grid strong').allTextContents()
      check(
        `${name} 管理总览保留完整分类入口`,
        settingsLabels.length === expectedSettings.length
          && expectedSettings.every((label, index) => settingsLabels[index] === label),
        settingsLabels.join(' / '),
      )
      const settingsCardHeights = await page.locator('.pwa-management-card-grid > button').evaluateAll((buttons) =>
        buttons.map((button) => Math.round(button.getBoundingClientRect().height)))
      check(
        `${name} 管理分类卡保持紧凑`,
        settingsCardHeights.every((height) => height >= 44 && height <= 84),
        settingsCardHeights.join(','),
      )
      await page.screenshot({ path: join(OUT, `${name}-02b-settings.png`), fullPage: true })
      if (mode === 'pwa') {
        // 手机设置页应以独立目的地占满一屏，不能再被隐藏的录入层撑出无意义滚动。
        if (width <= 390 && height > width) {
          const settingsFit = await page.evaluate(() => {
            const pageRoot = document.querySelector('#pwa-settings-page')?.getBoundingClientRect()
            const appContent = document.querySelector('.pwa-app-content')
            const appContentStyle = appContent ? getComputedStyle(appContent) : null
            const nav = document.querySelector('.mobile-app-nav')?.getBoundingClientRect()
            return {
              documentHeight: document.documentElement.scrollHeight,
              viewportHeight: window.innerHeight,
              settingsBottom: pageRoot?.bottom || 0,
              navTop: nav?.top || window.innerHeight,
              hiddenAppContent: appContentStyle?.display === 'none'
                && appContent.getBoundingClientRect().height === 0,
            }
          })
          check(
            `${name} 设置页单屏显示且无隐藏内容占位`,
            settingsFit.documentHeight <= settingsFit.viewportHeight + 1
              && settingsFit.settingsBottom <= settingsFit.navTop + 1
              && settingsFit.hiddenAppContent,
            JSON.stringify(settingsFit),
          )
        }
        const settingsTextIssues = await auditReadableText(page, '#pwa-settings-page')
        check(
          `${name} 账簿设置文字达到可读字号`,
          settingsTextIssues.length === 0,
          JSON.stringify(settingsTextIssues),
        )
        const settingsOverlaps = await visibleTextOverlaps(page, '#pwa-settings-page')
        check(
          `${name} 账簿设置文字无遮挡`,
          settingsOverlaps.length === 0,
          settingsOverlaps.join(' | '),
        )
      }
      if (name === 'phone-pwa') {
        await page.locator('#pwa-settings-voice').click()
        const voiceTarget = {
          detailVisible: await page.locator('.pwa-management-detail').isVisible(),
          modalVisible: await page.locator('#modal-container').isVisible().catch(() => false),
          title: await page.locator('#pwa-settings-title').innerText(),
        }
        check(
          'phone-pwa 语音设置进入独立页且不弹窗',
          voiceTarget.detailVisible && !voiceTarget.modalVisible && voiceTarget.title === '语音与反馈',
          JSON.stringify(voiceTarget),
        )
        const voiceCapabilities = await page.locator('.pwa-management-detail').evaluate((form) => ({
          voiceSelect: Boolean(form.querySelector('#pwa-management-voice')),
          preview: Boolean(form.querySelector('#pwa-preview-voice')),
          ranges: form.querySelectorAll('input[type="range"]').length,
          feedbackToggles: form.querySelectorAll('input[type="checkbox"]').length,
        }))
        check(
          'phone-pwa 语音与反馈页保留完整设置能力',
          voiceCapabilities.voiceSelect
            && voiceCapabilities.preview
            && voiceCapabilities.ranges === 2
            && voiceCapabilities.feedbackToggles === 3,
          JSON.stringify(voiceCapabilities),
        )
        const voiceTextIssues = await auditReadableText(page, '#pwa-settings-page')
        check(
          'phone-pwa 语音与反馈页文字达到可读字号',
          voiceTextIssues.length === 0,
          JSON.stringify(voiceTextIssues),
        )
        const voiceOverlaps = await visibleTextOverlaps(page, '#pwa-settings-page')
        check('phone-pwa 语音与反馈页文字无遮挡', voiceOverlaps.length === 0, voiceOverlaps.join(' | '))
        await page.screenshot({ path: join(OUT, 'phone-pwa-02c-voice-settings.png'), fullPage: true })
        await page.locator('.pwa-management-back').click()
        check(
          'phone-pwa 设置子页可返回分类总览',
          (await page.locator('.pwa-management-card-grid').isVisible())
            && (await page.locator('#pwa-settings-title').innerText()) === '设置',
        )
        await page.locator('#pwa-settings-ledger').click()
        const ledgerTextIssues = await auditReadableText(page, '#pwa-settings-page')
        check(
          'phone-pwa 账簿资料页文字达到可读字号',
          ledgerTextIssues.length === 0,
          JSON.stringify(ledgerTextIssues),
        )
        const ledgerSettingsOverlaps = await visibleTextOverlaps(page, '#pwa-settings-page')
        check('phone-pwa 账簿资料页文字无遮挡', ledgerSettingsOverlaps.length === 0, ledgerSettingsOverlaps.join(' | '))
        check(
          'phone-pwa 高级账簿参数保留全部低频功能入口',
          (await page.locator('#pwa-advanced-settings').isVisible())
            && (await page.locator('#pwa-advanced-settings').innerText()).includes('封面图')
            && (await page.locator('#pwa-advanced-settings').innerText()).includes('转移家庭'),
        )
        await page.locator('#pwa-advanced-settings').click()
        await page.locator('#modal-container').waitFor({ state: 'visible', timeout: 3000 })
        check(
          'phone-pwa 高级账簿参数可打开完整设置',
          (await page.locator('#modal-container').innerText()).includes('账簿设置'),
        )
        await page.keyboard.press('Escape')
        await page.locator('#modal-container').waitFor({ state: 'hidden', timeout: 3000 })
        await page.locator('.pwa-management-back').click()
        await page.locator('#pwa-settings-guests').click()
        const guestTextIssues = await auditReadableText(page, '#pwa-settings-page')
        check(
          'phone-pwa 宾客入口页文字达到可读字号',
          guestTextIssues.length === 0,
          JSON.stringify(guestTextIssues),
        )
        const guestOverlaps = await visibleTextOverlaps(page, '#pwa-settings-page')
        check('phone-pwa 宾客入口页文字无遮挡', guestOverlaps.length === 0, guestOverlaps.join(' | '))
        await page.locator('.pwa-management-back').click()
        await page.locator('#pwa-settings-data').click()
        const dataTextIssues = await auditReadableText(page, '#pwa-settings-page')
        check(
          'phone-pwa 现场与数据页文字达到可读字号',
          dataTextIssues.length === 0,
          JSON.stringify(dataTextIssues),
        )
        const dataOverlaps = await visibleTextOverlaps(page, '#pwa-settings-page')
        check('phone-pwa 现场与数据页文字无遮挡', dataOverlaps.length === 0, dataOverlaps.join(' | '))
        await page.locator('.pwa-management-back').click()
      }
      await showMobileTab(page, 'stats')
      check(
        `${name} 统计是独立目的地并显示汇总`,
        (await page.locator('#pwa-stats-page').isVisible())
          && (await page.locator('.pwa-stats-hero').isVisible())
          && (await page.locator('.pwa-stats-panel').count()) >= 3,
      )
      if (mode === 'pwa') {
        const statsTextIssues = await auditReadableText(page, '#pwa-stats-page')
        check(
          `${name} 统计文字达到可读字号`,
          statsTextIssues.length === 0,
          JSON.stringify(statsTextIssues),
        )
        const statsOverlaps = await visibleTextOverlaps(page, '#pwa-stats-page')
        check(
          `${name} 统计文字无遮挡`,
          statsOverlaps.length === 0,
          statsOverlaps.join(' | '),
        )
        const statsOrphans = await singleCharacterLastLines(page, '#pwa-stats-page', [
          '.pwa-screen-title h1',
          '.pwa-stats-hero > span',
          '.pwa-stats-hero > strong',
          '.pwa-stats-hero > div span',
          '.pwa-stats-kpis article > span',
          '.pwa-stats-kpis article > strong',
          '.pwa-stats-kpis article > small',
          '.pwa-stats-panel > header h2',
          '.pwa-stats-panel > header p',
          '.pwa-stats-panel > header span',
          '.pwa-stats-bar-row span',
          '.pwa-stats-bar-row b',
          '.pwa-stats-ledger-summary h2',
          '.pwa-stats-ledger-summary > p',
        ])
        check(
          `${name} 统计关键文案不留下末行孤字`,
          statsOrphans.length === 0,
          statsOrphans.join(' | '),
        )
      }
      await showMobileTab(page, 'entry')
      check(`${name} 手机顶栏控件互不遮挡`, (await mobileHeaderOverlaps(page)).length === 0, (await mobileHeaderOverlaps(page)).join(' | '))
      const headerTargets = await page.locator('.pwa-app-ledger-switch, #queue-chip, #mobile-more-btn').evaluateAll((elements) =>
        elements
          .filter((element) => element.getClientRects().length > 0)
          .map((element) => ({ id: element.id || element.className, rect: element.getBoundingClientRect().toJSON() })))
      check(
        `${name} 手机顶栏关键入口至少 44px`,
        headerTargets.every(({ rect }) => rect.width >= 44 && rect.height >= 44),
        headerTargets.map(({ id, rect }) => `${id}:${Math.round(rect.width)}×${Math.round(rect.height)}`).join(' | '),
      )
      const titleMetrics = await page.locator('.pwa-app-ledger-switch > span').evaluate((element) => ({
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
          && (await page.locator('#pwa-query-page').isVisible())
          && !(await page.locator('#pwa-entry-page').isVisible())
          && (await page.locator('.pwa-search-form').isVisible())
          && !(await page.locator('#pwa-ledger-page').isVisible()),
        queryState.join(','),
      )
      await page.screenshot({ path: join(OUT, `${name}-02c-query.png`), fullPage: true })
      if (mode === 'pwa') {
        const queryTextIssues = await auditReadableText(page, '#pwa-query-page')
        check(
          `${name} 查询文字达到可读字号`,
          queryTextIssues.length === 0,
          JSON.stringify(queryTextIssues),
        )
        const queryOverlaps = await visibleTextOverlaps(page, '#pwa-query-page')
        check(
          `${name} 查询文字与输入框无遮挡`,
          queryOverlaps.length === 0,
          queryOverlaps.join(' | '),
        )
        const queryOrphans = await singleCharacterLastLines(page, '#pwa-query-page', [
          '.pwa-screen-title h1',
          '.pwa-result-heading strong',
          '.pwa-result-heading span',
          '.pwa-record-main strong',
          '.pwa-record-meta',
          '.pwa-empty-state strong',
          '.pwa-empty-state span',
        ])
        check(
          `${name} 查询关键文案不留下末行孤字`,
          queryOrphans.length === 0,
          queryOrphans.join(' | '),
        )
      }
      const searchSemantics = await page.locator('#pwa-search-name').evaluate((input) => ({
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
          && (await page.locator('#pwa-ledger-page').isVisible())
          && (await page.locator('.pwa-ledger-summary').isVisible())
          && !(await page.locator('.pwa-search-form').isVisible())
          && !(await page.locator('#pwa-entry-page').isVisible()),
        ledgerState.join(','),
      )
      await page.screenshot({ path: join(OUT, `${name}-02d-ledger.png`), fullPage: true })
      if (mode === 'pwa') {
        const ledgerTextIssues = await auditReadableText(page, '#pwa-ledger-page')
        check(
          `${name} 账页文字达到可读字号`,
          ledgerTextIssues.length === 0,
          JSON.stringify(ledgerTextIssues),
        )
        const ledgerOverlaps = await visibleTextOverlaps(page, '#pwa-ledger-page')
        check(
          `${name} 账页文字无遮挡`,
          ledgerOverlaps.length === 0,
          ledgerOverlaps.join(' | '),
        )
        const ledgerOrphans = await singleCharacterLastLines(page, '#pwa-ledger-page', [
          '.pwa-screen-title h1',
          '.pwa-ledger-summary span',
          '.pwa-ledger-summary strong',
          '.pwa-ledger-summary small',
          '.pwa-page-number',
          '.pwa-page-number small',
          '.pwa-page-status',
          '.pwa-ledger-main strong',
          '.pwa-ledger-main b',
          '.pwa-ledger-meta',
          '.pwa-empty-state strong',
          '.pwa-empty-state span',
        ])
        check(
          `${name} 账页关键文案不留下末行孤字`,
          ledgerOrphans.length === 0,
          ledgerOrphans.join(' | '),
        )
      }
      await showMobileTab(page, 'entry')
      const entryState = await page.locator('.mobile-app-tab').evaluateAll((tabs) =>
        tabs.filter((tab) => tab.getAttribute('aria-current') === 'page').map((tab) => tab.id))
      check(
        `${name} 从账页返回录入后选中态正确转移`,
        entryState.length === 1 && entryState[0] === 'mobile-tab-entry'
          && (await page.locator('#pwa-entry-page').isVisible())
          && !(await page.locator('#pwa-query-page').isVisible())
          && !(await page.locator('#pwa-ledger-page').isVisible()),
        entryState.join(','),
      )

      await openMobileTools(page)
      await page.screenshot({ path: join(OUT, `${name}-02e-tools.png`), fullPage: true })
      if (mode === 'pwa') {
        const toolsTextIssues = await auditReadableText(page, '#mobile-tools-panel')
        check(
          `${name} 现场工具菜单文字达到可读字号`,
          toolsTextIssues.length === 0,
          JSON.stringify(toolsTextIssues),
        )
        const toolsOverlaps = await visibleTextOverlaps(page, '#mobile-tools-panel')
        check(
          `${name} 现场工具菜单文字无遮挡`,
          toolsOverlaps.length === 0,
          toolsOverlaps.join(' | '),
        )
      }
      check(
        `${name} 手机端显示打印与收款码`,
        (await page.locator('#print-btn').isVisible()) && (await page.locator('#qr-show-btn').isVisible()),
      )
      const expectedTools = ['收款码', '核对', '统计', '打印', '导出', '扫描礼簿', '来宾档案', '大字', '账簿设置', '锁定账簿']
      const toolLabels = await page.locator('.pwa-action-sheet-grid button:visible').allTextContents()
      check(
        `${name} App 动作面板完整保留 10 个现场工具`,
        toolLabels.length === expectedTools.length
          && expectedTools.every((label, index) => toolLabels[index].trim() === label),
        toolLabels.map((label) => label.trim()).join(' / '),
      )
      check(
        `${name} 工具抽屉具备模态语义并把焦点移到关闭键`,
        (await page.locator('#mobile-more-btn').getAttribute('aria-expanded')) === 'true'
          && (await page.locator('#mobile-tools-panel').getAttribute('role')) === 'dialog'
          && (await page.locator('#mobile-tools-panel').getAttribute('aria-modal')) === 'true'
          && await page.locator('.pwa-action-sheet-close').evaluate((button) => document.activeElement === button),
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
        onClose: document.activeElement?.classList?.contains('mobile-tools-close')
          || document.activeElement?.classList?.contains('pwa-action-sheet-close') || false,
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
        await page.locator('.pwa-action-sheet-close').evaluate((button) => document.activeElement === button),
      )
      check(
        `${name} 减少动态效果时抽屉不做位移动画`,
        mode !== 'pwa'
          || await page.locator('#mobile-tools-panel').evaluate((panel) =>
            getComputedStyle(panel).transitionDuration
              .split(',')
              .every((duration) => Number.parseFloat(duration) <= 0.001)),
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
      if (mode !== 'pwa' && width <= 900) {
        const browserToolsToggle = page.locator('.browser-tools-toggle')
        const secondaryTools = page.locator('.main-tools .main-tool-group.is-secondary')
        check(
          `${name} 普通浏览器默认收起次要账簿工具`,
          await browserToolsToggle.isVisible()
            && !(await secondaryTools.isVisible()),
        )
        await browserToolsToggle.click()
        check(
          `${name} 普通浏览器可展开扫描与账簿设置`,
          await secondaryTools.isVisible()
            && (await page.locator('#ocr-btn').isVisible())
            && (await page.locator('#settings-tool-btn').isVisible()),
        )
        await browserToolsToggle.click()
        check(`${name} 普通浏览器可再次收起次要工具`, !(await secondaryTools.isVisible()))
      }
      if (mode !== 'pwa' && width > 900) {
        check(
          `${name} 桌面浏览器直接展开全部账簿工具`,
          !(await page.locator('.browser-tools-toggle').isVisible())
            && await page.locator('.main-tools .main-tool-group.is-secondary').isVisible(),
        )
      }
    }
    check(`${name} 首页与记账页无横向溢出`, (await horizontalOverflow(page)) <= 1, String(await horizontalOverflow(page)))
    const mainTargets = await auditInteractiveTargets(page)
    check(`${name} 记账页触控目标不小于 44px`, mainTargets.length === 0, mainTargets.join(' | '))
    const shouldHideShortcutHint = await page.evaluate(() => (
      window.innerWidth <= 720 || window.matchMedia('(hover: none) and (pointer: coarse)').matches
    ))
    check(
      `${name} 快捷键提示按输入方式显示`,
      (mode === 'pwa'
        ? (await page.locator('.entry-shortcuts-hint').count()) === 0
        : (await page.locator('.entry-shortcuts-hint').isVisible()) === !shouldHideShortcutHint)
        && (await page.locator('.entry-hint').count()) === 0,
    )
    if (mobileShell) await showMobileTab(page, 'ledger')
    check(
      `${name} 空账簿不同时显示页码与空白明细`,
      mode === 'pwa'
        ? (await page.locator('#pwa-ledger-page .pwa-empty-state').isVisible())
          && !(await page.locator('.pwa-ledger-list').isVisible())
        : (await page.locator('.book-empty').isVisible())
          && !(await page.locator('.book-navigation').isVisible())
          && !(await page.locator('.book-scroll').isVisible()),
    )
    if (mobileShell) await showMobileTab(page, 'entry')
    const eventSwitch = page.locator('.event-switch, .pwa-app-ledger-switch').first()
    await eventSwitch.click()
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
    const menuFocusRestored = await page.evaluate(() =>
      document.activeElement?.classList?.contains('event-switch')
      || document.activeElement?.classList?.contains('pwa-app-ledger-switch'))
    check(
      `${name} 账簿菜单方向键与 Esc 可用`,
      secondMenuText === '账簿设置'
        && lastMenuText === '删除账簿'
        && firstMenuText === '切换或新建账簿'
        && menuClosed
        && menuFocusRestored,
      `${secondMenuText} → ${lastMenuText} → ${firstMenuText}，closed=${menuClosed}，focus=${menuFocusRestored}`,
    )
    await eventSwitch.click()
    await page.locator('#event-menu').waitFor({ state: 'visible' })
    await page.keyboard.press('Tab')
    await page.locator('#event-menu').waitFor({ state: 'detached' })
    const tabFocusInsideMenu = await page.evaluate(() => Boolean(document.activeElement?.closest?.('#event-menu')))
    check(`${name} 账簿菜单 Tab 退出后焦点离开菜单`, !tabFocusInsideMenu)
    const submit = page.locator(mode === 'pwa' ? '#pwa-submit-gift-btn' : '#submit-gift-btn')
    if (mode === 'pwa') {
      // 固定「确认录入」栏会盖住页面底部：首屏必须保证姓名、金额和常用金额都在栏上方，
      // 否则第一次想点金额会点在提交按钮上（320×568 实测重叠约 40px）。
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.waitForTimeout(60)
      const dockCover = await page.evaluate(() => {
        // 取元素上下边界，元素不存在时返回 null，便于区分「没有这段」和「被盖住」。
        const box = (selector) => {
          const el = document.querySelector(selector)
          if (!el) return null
          const rect = el.getBoundingClientRect()
          return { top: Math.round(rect.top), bottom: Math.round(rect.bottom) }
        }
        const dock = box('.pwa-entry-dock')
        const fields = {
          name: box('.pwa-name-field'),
          amount: box('.pwa-amount-field'),
          quick: box('.pwa-quick-amounts'),
        }
        const covered = Object.entries(fields)
          .filter(([, rect]) => rect && dock && rect.bottom > dock.top)
          .map(([key, rect]) => `${key}=${rect.top}-${rect.bottom} 越过 dock@${dock.top}`)
        return { covered, dock, fields }
      })
      check(
        `${name} 首屏姓名金额与常用金额不被提交栏遮挡`,
        dockCover.covered.length === 0,
        dockCover.covered.join(' | ') || JSON.stringify(dockCover),
      )
      // 空回执曾把浅色文字放在纸面浅底上，实测对比度只有 1.06:1，等于看不见。
      const receiptContrast = await page.evaluate(() => {
        const el = document.querySelector('.pwa-last-entry .last-entry-placeholder')
        if (!el || !el.offsetParent) return null
        // 解析 color(srgb ...) 与 rgba() 两种写法，统一换成 0-255 与 0-1 透明度。
        const parse = (value) => {
          const nums = (String(value).match(/[\d.]+/g) || []).map(Number)
          const isColorFn = String(value).trim().startsWith('color(')
          const [r, g, b, a = 1] = nums
          return isColorFn ? [r * 255, g * 255, b * 255, a] : [r || 0, g || 0, b || 0, a]
        }
        // sRGB 通道线性化，WCAG 相对亮度需要非线性到线性的转换。
        const channel = (value) => {
          const s = value / 255
          return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
        }
        // 按人眼敏感度加权得到相对亮度。
        const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
        const style = getComputedStyle(el)
        const fg = parse(style.color)
        let bg = parse(style.backgroundColor)
        if (!bg[3]) bg = parse(getComputedStyle(el.closest('.pwa-last-entry')).backgroundColor)
        const alpha = Number.isFinite(fg[3]) ? fg[3] : 1
        const blended = [0, 1, 2].map((index) => fg[index] * alpha + bg[index] * (1 - alpha))
        const l1 = luminance(blended)
        const l2 = luminance(bg)
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
        return { ratio: Number(ratio.toFixed(2)), color: style.color, background: style.backgroundColor }
      })
      check(
        `${name} 空回执文字对比度达标`,
        !receiptContrast || receiptContrast.ratio >= 4.5,
        receiptContrast ? `${receiptContrast.ratio}:1 ${receiptContrast.color} on ${receiptContrast.background}` : '短屏已隐藏空回执说明',
      )
    }

    // 普通浏览器现在优先展示录入区，提交按钮位于礼簿之前；先把真实控件滚进
    // 视口再检查固定快捷条是否遮挡，避免把“已经滚过按钮所在的文档位置”误报成遮挡。
    await submit.scrollIntoViewIfNeeded()
    await page.waitForTimeout(60)
    const blocker = await submit.evaluate(blockerInfo)
    check(`${name} 确认录入按钮无遮挡`, !blocker, blocker)
    await page.screenshot({ path: join(OUT, `${name}-03-main.png`), fullPage: true })

    await page.locator(mode === 'pwa' ? '#pwa-guest-name' : '#guest-name').fill('测试来宾')
    await page.locator(mode === 'pwa' ? '#pwa-gift-amount' : '#gift-amount').fill('888')
    if (mode === 'pwa') {
      await page.locator('.pwa-disclosure-row').click()
      await page.locator('.pwa-more-fields input[type="tel"]').fill('13800000000')
      await page.locator('.pwa-more-fields textarea').fill('最近一笔备注校验')
    } else {
      await page.locator('.entry-more-toggle').click()
      await page.locator('#phone').fill('13800000000')
      await page.locator('#remarks').fill('最近一笔备注校验')
    }
    await dismissLightModals(page)
    // 用 Playwright 的 trial click 做最终可交互性判断：它会像真实点击一样滚动到
    // 目标并核对命中元素，但不会提交。字段展开后滚动容器可能不是 window，
    // 单看 elementFromPoint 会把屏幕外坐标误报成遮挡。
    let blockerAfterFill = ''
    try {
      await submit.click({ trial: true, timeout: 3000 })
    } catch (error) {
      blockerAfterFill = String(error.message || error).split('\n')[0]
    }
    check(`${name} 填表后按钮仍可点击`, !blockerAfterFill, blockerAfterFill)
    await submit.click()
    const confirmButton = page.locator('#modal-actions button').filter({ hasText: /^确定$/ }).last()
    // 全量并发回归时偶发一次合成点击未触发表单提交；仅在确认框和遮罩都未出现时
    // 重试一次，避免把浏览器自动滚动竞态误判成业务失败。若已有弹窗则绝不重复点击。
    await confirmButton.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {})
    if (!(await confirmButton.count()) && !(await page.locator('#modal').isVisible())) {
      await submit.click()
      await confirmButton.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {})
    }
    if (!(await confirmButton.count())) {
      const message = await page.locator('#modal-content, .toast, .sync-status').allTextContents()
      const formState = await page.locator(mode === 'pwa' ? '#pwa-add-gift-form' : '#add-gift-form').evaluate((form) => ({
        valid: form.checkValidity(),
        name: form.querySelector('[id$="guest-name"]')?.value || '',
        amount: form.querySelector('[id$="gift-amount"]')?.value || '',
        modalVisible: Boolean(document.querySelector('#modal')),
      }))
      throw new Error(`提交后未出现确认框：${message.join(' / ').slice(0, 160)} ${JSON.stringify(formState)}`)
    }
    await confirmButton.click({ force: true })
    // 确认按钮会先关闭弹窗再异步保存；等退场完成再切换底栏，避免点在新旧图层交界处。
    await page.locator('#modal').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {})
    if (mobileShell) await showMobileTab(page, 'entry')
    // 宽屏浏览器（>900px）表单与礼簿并排，右侧礼簿顶部已显示本簿累计，
    // 浏览器版「最近一笔」卡片按设计隐藏；窄屏浏览器与所有安装态仍显示摘要。
    const desktopBrowser = mode === 'browser' && width > 900
    if (desktopBrowser) {
      const hiddenStyle = await page.locator('.entry-last-card').evaluate((el) => getComputedStyle(el).display).catch(() => 'missing')
      check(`${name} 电脑端不重复显示最近一笔卡片`, hiddenStyle === 'none', hiddenStyle)
      // 隐藏后改为在礼簿里确认这一笔已写入，避免只测到卡片被隐藏而漏掉真正的保存。
      await page.waitForFunction(
        () => [...document.querySelectorAll('#gift-book-content .name-cell .name')].some((el) => el.textContent?.includes('测试来宾')),
        null,
        { timeout: 10000 },
      )
      check(`${name} 录入记录出现在礼簿中`, true)
    } else {
      const recentReceipt = page.locator(mode === 'pwa' ? '.pwa-last-entry' : '.entry-last-card')
      await recentReceipt.waitFor({ state: 'visible', timeout: 5000 })
      // 确认框会在实际保存完成前先关闭；等待回执内容更新后再断言，
      // 避免把异步保存中的旧空状态误判为功能丢失。
      await page.waitForFunction(
        (selector) => document.querySelector(selector)?.textContent?.includes('测试来宾'),
        mode === 'pwa' ? '.pwa-last-entry' : '.entry-last-card',
        { timeout: 5000 },
      )
      const recentText = (await recentReceipt.innerText()).replace(/\s+/g, ' ')
      const recentBox = await recentReceipt.boundingBox()
      check(
        `${name} 录入页顶部显示最近姓名电话与备注`,
        /测试来宾/.test(recentText) && /13800000000/.test(recentText) && /最近一笔备注校验/.test(recentText),
        recentText.slice(0, 160),
      )
      check(
        `${name} 最近一笔保持紧凑摘要`,
        Boolean(recentBox) && recentBox.height <= 150,
        recentBox ? `${Math.round(recentBox.width)}×${Math.round(recentBox.height)}` : 'no box',
      )
    }
    if (mode === 'pwa') {
      const entryTextIssues = await auditReadableText(page, '#pwa-entry-page')
      check(
        `${name} 录入与最近一笔文字达到可读字号`,
        entryTextIssues.length === 0,
        JSON.stringify(entryTextIssues),
      )
      const entryOverlaps = await visibleTextOverlaps(page, '#pwa-entry-page')
      check(
        `${name} 录入与最近一笔文字无遮挡`,
        entryOverlaps.length === 0,
        entryOverlaps.join(' | '),
      )
      const entryOrphans = await singleCharacterLastLines(page, '#pwa-entry-page', [
        '.pwa-screen-title h1',
        '.pwa-last-entry-label',
        '.pwa-last-entry-total',
        '.pwa-last-entry-total small',
        '.pwa-last-entry-main strong',
        '.pwa-last-entry-main p',
        '.pwa-last-entry-note',
        '.pwa-form-section > label',
        '.pwa-amount-preview',
        '.pwa-disclosure-row strong',
        '.pwa-disclosure-row small',
        '.pwa-entry-dock button',
      ])
      check(
        `${name} 录入页关键文案不留下末行孤字`,
        entryOrphans.length === 0,
        entryOrphans.join(' | '),
      )
      const entrySurface = await page.locator('#pwa-add-gift-form').evaluate((form) => {
        const formStyle = getComputedStyle(form)
        const fields = ['name', 'amount'].map((kind) => form.querySelector(`.pwa-${kind}-field`))
        const sections = [...form.querySelectorAll(':scope > .pwa-form-section')].slice(0, 2)
        const quickAmounts = form.querySelector('.pwa-quick-amounts')
        const firstTop = sections[0]?.getBoundingClientRect().top || 0
        const secondTop = sections[1]?.getBoundingClientRect().top || 0
        const compactPortrait = window.innerWidth <= 699 && window.innerHeight > window.innerWidth
        return {
          formBorder: Number.parseFloat(formStyle.borderTopWidth),
          fieldBorders: fields.map((field) => field ? Number.parseFloat(getComputedStyle(field).borderTopWidth) : -1),
          sectionLayout: sections.length === 2 && (compactPortrait
            ? secondTop > firstTop + 1
            : Math.abs(firstTop - secondTop) <= 1),
          compactPortrait,
          nameSectionWidth: Math.round(sections[0]?.getBoundingClientRect().width || 0),
          formWidth: Math.round(form.getBoundingClientRect().width),
          nameFieldWidth: Math.round(fields[0]?.getBoundingClientRect().width || 0),
          amountFieldWidth: Math.round(fields[1]?.getBoundingClientRect().width || 0),
          quickColumns: quickAmounts
            ? getComputedStyle(quickAmounts).gridTemplateColumns.split(/\s+/).filter(Boolean).length
            : 0,
        }
      })
      check(
        `${name} 记账主表单使用连续纸面而非卡片套卡片`,
        entrySurface.formBorder >= 1
          && entrySurface.fieldBorders.every((border) => border === 0)
          && entrySurface.sectionLayout
          && (!entrySurface.compactPortrait
            || (entrySurface.nameSectionWidth >= entrySurface.formWidth - 2
              && entrySurface.quickColumns === 4)),
        JSON.stringify(entrySurface),
      )
      check(
        `${name} 姓名与金额输入框等宽`,
        entrySurface.nameFieldWidth > 0
          && Math.abs(entrySurface.nameFieldWidth - entrySurface.amountFieldWidth) <= 1,
        JSON.stringify({
          name: entrySurface.nameFieldWidth,
          amount: entrySurface.amountFieldWidth,
        }),
      )
    }
    if (mode === 'pwa' && name === 'phone-pwa') {
      // 补齐到两页，验证真实多页账簿的翻页、页码和本页记录切换，
      // 避免只测空簿时“下一页”按钮根本不存在。
      for (let index = 0; index < 12; index += 1) {
        await page.locator('#pwa-guest-name').fill(`翻页来宾${String(index + 1).padStart(2, '0')}`)
        await page.locator('#pwa-gift-amount').fill(String(100 + index))
        await submit.click()
        const nextConfirm = page.locator('#modal-actions button').filter({ hasText: /^确定$/ }).last()
        await nextConfirm.waitFor({ state: 'visible', timeout: 3000 })
        await nextConfirm.click({ force: true })
        await page.locator('#modal').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {})
        await page.waitForFunction(
          () => document.querySelector('#pwa-guest-name')?.value === '',
          null,
          { timeout: 5000 },
        )
      }
    }
    if (mobileShell) await showMobileTab(page, 'ledger')
    await page.locator(mode === 'pwa'
      ? '#pwa-ledger-page .pwa-ledger-row'
      : '#gift-book-content .name-cell .name').first().waitFor({ state: 'visible', timeout: 15000 })
    if (mode === 'pwa' && name === 'phone-pwa') {
      const pwaRows = page.locator('#pwa-ledger-page .pwa-ledger-row')
      // 新记录会自动跳到末页；先回到第一页，再验证“上一页/下一页”的双向切换。
      if ((await page.locator('.pwa-page-number').innerText()).includes('第 2 / 2 页')) {
        await page.getByRole('button', { name: '上一页', exact: true }).click()
        await page.waitForFunction(() => document.querySelector('.pwa-page-number')?.textContent?.includes('第 1 / 2 页'))
      }
      const firstPageFirstRow = (await pwaRows.first().innerText()).replace(/\s+/g, ' ').trim()
      const pageBefore = (await page.locator('.pwa-page-number').innerText()).replace(/\s+/g, ' ').trim()
      const nextPage = page.getByRole('button', { name: '下一页', exact: true })
      check(
        `${name} 多页账簿可从第一页翻到第二页`,
        !(await nextPage.isDisabled()) && (await pwaRows.count()) === 12,
        `${pageBefore} / rows=${await pwaRows.count()}`,
      )
      await nextPage.click()
      await page.waitForFunction(() => document.querySelector('.pwa-page-number')?.textContent?.includes('第 2 / 2 页'))
      const secondPageFirstRow = (await pwaRows.first().innerText()).replace(/\s+/g, ' ').trim()
      check(
        `${name} 翻页后显示第二页记录并给出页码`,
        (await pwaRows.count()) === 1
          && secondPageFirstRow !== firstPageFirstRow
          && /正在显示第 2 页/.test(await page.locator('.pwa-page-status').innerText()),
        `${firstPageFirstRow.slice(0, 24)} → ${secondPageFirstRow.slice(0, 24)}`,
      )
      await page.getByRole('button', { name: '上一页', exact: true }).click()
      await page.waitForFunction(() => document.querySelector('.pwa-page-number')?.textContent?.includes('第 1 / 2 页'))
    }
    check(`${name} 录入后无横向溢出`, (await horizontalOverflow(page)) <= 1, String(await horizontalOverflow(page)))
    await page.screenshot({ path: join(OUT, `${name}-04-filled.png`), fullPage: true })

    if (mobileShell) await showMobileTab(page, 'query')
    const searchForm = page.locator(mode === 'pwa' ? '.pwa-search-form' : '.book-search')
    check(`${name} 查找使用原生表单提交`, (await searchForm.evaluate((form) => form.tagName)) === 'FORM')
    if (mode === 'pwa') {
      const queryLayers = await page.locator('.mobile-view-query .book-search').evaluateAll((nodes) =>
        nodes.filter((node) => getComputedStyle(node).display !== 'none').length)
      check(`${name} 查询页不叠加旧搜索框`, queryLayers === 0)
      const searchGeometry = await page.evaluate(() => {
        // 判断内层矩形是否完整落在外层背景框内，容忍亚像素误差。
        const inside = (outer, inner) => {
          const a = outer.getBoundingClientRect()
          const b = inner.getBoundingClientRect()
          return b.left >= a.left - 1 && b.right <= a.right + 1
            && b.top >= a.top - 1 && b.bottom <= a.bottom + 1
        }
        const search = document.querySelector('.pwa-search-field')
        const amount = document.querySelector('.pwa-search-amount')
        const filter = document.querySelector('.pwa-filter-button')
        const a = search?.getBoundingClientRect()
        const b = amount?.getBoundingClientRect()
        const c = filter?.getBoundingClientRect()
        return {
          searchContained: Boolean(search?.querySelector('input') && inside(search, search.querySelector('input'))),
          amountContained: Boolean(amount?.querySelector('input') && inside(amount, amount.querySelector('input'))),
          searchAmountSeparated: Boolean(a && b
            && (b.top >= a.bottom - 1 || b.left >= a.right + 5)),
          amountFilterSeparated: Boolean(b && c && c.left >= b.right || c.top >= b.bottom - 1),
        }
      })
      check(
        `${name} 查询输入框与背景框不重叠`,
        searchGeometry.searchContained
          && searchGeometry.amountContained
          && searchGeometry.searchAmountSeparated
          && searchGeometry.amountFilterSeparated,
        JSON.stringify(searchGeometry),
      )
    }
    if (mobileShell) {
      check(
        `${name} 进入查询会自动聚焦姓名框`,
        await page.evaluate((expectedId) => document.activeElement?.id === expectedId,
          mode === 'pwa' ? 'pwa-search-name' : 'search-name'),
      )
    }
    const searchInput = page.locator(mode === 'pwa' ? '#pwa-search-name' : '#search-name')
    await searchInput.fill('测试来宾')
    await searchInput.press('Enter')
    if (mode === 'pwa') {
      await page.locator('#pwa-query-page .pwa-record-row').first().waitFor({ state: 'visible', timeout: 5000 })
    } else {
      await page.locator('#modal').waitFor({ state: 'visible', timeout: 5000 })
    }
    const searchText = (await page.locator(mode === 'pwa' ? '#pwa-query-page' : '#modal').innerText()).replace(/\s+/g, ' ').trim()
    check(`${name} 姓名框回车可查找`, /测试来宾/.test(searchText), searchText.slice(0, 120))
    if (mode !== 'pwa') {
      await page.locator('#modal-close').click()
      await page.locator('#modal').waitFor({ state: 'hidden' })
      // 筛选面板展开后「关系 / 收款方式」的文字必须和下拉同处一行，
      // 否则标签被挤成竖排两行、整个面板跟着撑高。
      const filterToggle = page.locator('.search-filter-toggle')
      if (await filterToggle.isVisible()) {
        if ((await filterToggle.getAttribute('aria-expanded')) !== 'true') await filterToggle.click()
        await page.locator('#search-filter-panel').waitFor({ state: 'visible', timeout: 3000 })
        // 展开动画 240ms 内高度还在过渡，等落定再量，避免把过渡中的高度当成最终值。
        await page.waitForTimeout(320)
        const filterGeometry = await page.locator('#search-filter-panel').evaluate((panel) => {
          const labels = [...panel.querySelectorAll('label')].filter((label) => label.querySelector('select'))
          const panels = labels.map((label) => {
            const text = label.firstChild
            const range = document.createRange()
            if (text?.nodeType === Node.TEXT_NODE) range.selectNodeContents(text)
            const textRect = text?.nodeType === Node.TEXT_NODE ? range.getBoundingClientRect() : null
            const lineHeight = Number.parseFloat(getComputedStyle(label).lineHeight) || 0
            return {
              text: label.textContent.trim(),
              lines: textRect && lineHeight ? Math.round(textRect.height / lineHeight) : 0,
              height: Math.round(label.getBoundingClientRect().height),
            }
          })
          return { panels, height: Math.round(panel.getBoundingClientRect().height) }
        })
        check(
          `${name} 筛选标签保持单行不撑高面板`,
          filterGeometry.panels.length > 0
            && filterGeometry.panels.every((item) => item.lines <= 1 && item.height <= 52),
          JSON.stringify(filterGeometry),
        )
        await filterToggle.click().catch(() => {})
      }
    }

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

    await page.locator('.main-back, .pwa-app-home').first().click()
    await page.locator('#home-screen').waitFor({ state: 'visible', timeout: 5000 })
    const recentCard = page.locator('.recent-item').filter({ hasText: unique }).first()
    const recentOpen = recentCard.getByRole('button', { name: `打开账簿「${unique}」` })
    if (mode === 'pwa') {
      const homeNavigation = page.locator('.pwa-home-nav button')
      if ((await homeNavigation.filter({ hasText: '首页' }).getAttribute('aria-current')) !== 'page') {
        await homeNavigation.filter({ hasText: '首页' }).click()
      }
      const homeCards = page.locator('.pwa-home-recent-list .pwa-home-ledger')
      const homeCardCount = await homeCards.count()
      const homeCountText = await page.locator('.pwa-home-recent-head > span').innerText()
      const availableLedgers = Number.parseInt(homeCountText, 10) || 0
      check(
        `${name} 首页只显示最近三本账簿`,
        homeCardCount >= 1 && homeCardCount <= 3 && homeCardCount === Math.min(3, availableLedgers),
        `cards=${homeCardCount}, available=${availableLedgers}`,
      )
      const homeHero = await page.locator('#home-main-card').evaluate((card) => {
        const style = getComputedStyle(card)
        const root = getComputedStyle(document.documentElement)
        const required = ['.choice-kicker', '.choice-title', '.choice-desc', '.choice-count', '.choice-go']
          .map((selector) => card.querySelector(selector))
        return {
          background: style.backgroundColor,
          accent: root.getPropertyValue('--accent').trim(),
          browserClass: card.classList.contains('choice-card'),
          completeCopy: required.every((element) => element && element.textContent.trim()),
        }
      })
      check(
        `${name} PWA 首页复用浏览器大红卡片`,
        homeHero.browserClass
          && homeHero.completeCopy
          && homeHero.background !== 'rgba(0, 0, 0, 0)',
        JSON.stringify(homeHero),
      )
      if (homeCardCount === 3) {
        const visibleHomeCards = await page.evaluate(() => {
          const navTop = document.querySelector('.pwa-home-nav')?.getBoundingClientRect().top || window.innerHeight
          const cards = [...document.querySelectorAll('.pwa-home-recent-list .pwa-home-ledger')].map((card) => {
            const rect = card.getBoundingClientRect()
            return { top: rect.top, bottom: rect.bottom, visible: rect.top >= 0 && rect.bottom <= Math.min(window.innerHeight, navTop) + 1 }
          })
          return { navTop, cards }
        })
        check(
          `${name} 三本最近账簿首屏完整可见`,
          visibleHomeCards.cards.length === 3 && visibleHomeCards.cards.every((item) => item.visible),
          JSON.stringify(visibleHomeCards),
        )
      }
      const homePageFit = await page.evaluate(() => {
        const nav = document.querySelector('.pwa-home-nav')?.getBoundingClientRect()
        const page = document.querySelector('.pwa-home-desk')?.getBoundingClientRect()
        return {
          pageOverflow: Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
          contentAtNav: Boolean(page && nav && page.bottom > nav.top + 1),
          deckTop: page?.top || 0,
          deckBottom: page?.bottom || 0,
          navTop: nav?.top || 0,
        }
      })
      check(
        `${name} 首页在一屏内完整显示`,
        homePageFit.pageOverflow === 0 && !homePageFit.contentAtNav,
        JSON.stringify(homePageFit),
      )
      const homeHeroFit = await page.locator('#home-main-card').evaluate((card) => {
        const rect = card.getBoundingClientRect()
        const selectors = ['.hero-book-art', '.choice-title', '.choice-desc', '.choice-go']
        const escaped = selectors.flatMap((selector) => {
          const element = card.querySelector(selector)
          if (!element) return [{ selector, reason: 'missing' }]
          const child = element.getBoundingClientRect()
          const outside = child.left < rect.left - 1
            || child.top < rect.top - 1
            || child.right > rect.right + 1
            || child.bottom > rect.bottom + 1
          return outside ? [{ selector, child: { top: child.top, right: child.right, bottom: child.bottom, left: child.left }, card: { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left } }] : []
        })
        return {
          escaped,
          scrollHeight: card.scrollHeight,
          clientHeight: card.clientHeight,
          radius: Number.parseFloat(getComputedStyle(card).borderRadius),
        }
      })
      check(
        `${name} 首页新建卡内容完整且圆角达标`,
        homeHeroFit.escaped.length === 0
          && homeHeroFit.scrollHeight <= homeHeroFit.clientHeight + 1
          && homeHeroFit.radius >= 16,
        JSON.stringify(homeHeroFit),
      )
      const homeCard = homeCards.first()
      const homeTitleGeometry = await homeCard.locator('.pwa-home-ledger-top strong').evaluate((element) => ({
        whiteSpace: getComputedStyle(element).whiteSpace,
        lineClamp: getComputedStyle(element).webkitLineClamp,
        clientWidth: element.clientWidth,
        clientHeight: element.clientHeight,
        scrollWidth: element.scrollWidth,
        scrollHeight: element.scrollHeight,
      }))
      check(
        `${name} 首页账簿标题、编号与备注完整显示`,
        (await homeCard.locator('.pwa-home-ledger-top strong').innerText()).trim() === unique
          && /^No\.\d+/.test((await homeCard.locator('.pwa-home-ledger-number').innerText()).trim())
          && (await homeCard.locator('.pwa-home-ledger-note').innerText()).includes('账簿备注完整显示校验')
          && homeTitleGeometry.whiteSpace === 'normal'
          && homeTitleGeometry.lineClamp === '2'
          && homeTitleGeometry.scrollWidth <= homeTitleGeometry.clientWidth + 1
          && homeTitleGeometry.scrollHeight <= homeTitleGeometry.clientHeight + 1,
        JSON.stringify(homeTitleGeometry),
      )
      const ledgerCardLayout = await homeCard.evaluate((card) => {
        const number = card.querySelector('.pwa-home-ledger-number')
        const amounts = [...card.querySelectorAll('.pwa-home-ledger-stats b')]
        const cardRect = card.getBoundingClientRect()
        const numberRect = number.getBoundingClientRect()
        const bodyRect = card.querySelector('.pwa-home-ledger-body')?.getBoundingClientRect()
        const statsRect = card.querySelector('.pwa-home-ledger-stats')?.getBoundingClientRect()
        const eyeRect = card.querySelector('.pwa-home-ledger-eye')?.getBoundingClientRect()
        const style = getComputedStyle(card)
        const title = card.querySelector('.pwa-home-ledger-top strong')
        const note = card.querySelector('.pwa-home-ledger-note')
        const statItems = [...card.querySelectorAll('.pwa-home-ledger-stats > span')]
        const statRects = statItems.map((item) => item.getBoundingClientRect())
        // 按真实矩形判断两个区域是否重叠，用来拦住眼睛按钮压住金额人数的回归。
        const intersects = (first, second) => Boolean(first && second)
          && Math.min(first.right, second.right) - Math.max(first.left, second.left) > 1
          && Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top) > 1
        return {
          numberAtTopRight: numberRect.top - cardRect.top <= 16
            && cardRect.right - numberRect.right <= 60
            && numberRect.left > cardRect.left + cardRect.width / 2,
          valuesFit: amounts.every((element) => element.scrollWidth <= element.clientWidth + 1),
          values: amounts.map((element) => element.textContent.trim()),
          statsSeparated: statRects.length === 2
            && (statRects[0].right <= statRects[1].left - 1
              || statRects[0].bottom <= statRects[1].top - 1),
          statsContained: statRects.length === 2
            && statRects.every((rect) => rect.left >= cardRect.left - 1 && rect.right <= cardRect.right + 1),
          cardHeight: cardRect.height,
          gridRows: style.gridTemplateRows,
          markDisplay: getComputedStyle(card.querySelector('.pwa-home-ledger-mark')).display,
          bodyHeight: bodyRect?.height || 0,
          statsHeight: statsRect?.height || 0,
          eyeHeight: eyeRect?.height || 0,
          eyeClear: Boolean(eyeRect)
            && !intersects(eyeRect, numberRect)
            && !intersects(eyeRect, statsRect)
            && !intersects(eyeRect, bodyRect)
            && amounts.every((element) => !intersects(eyeRect, element.getBoundingClientRect())),
          titleFontSize: title ? Number.parseFloat(getComputedStyle(title).fontSize) : 0,
          noteFontSize: note ? Number.parseFloat(getComputedStyle(note).fontSize) : 0,
          titleClamp: title ? getComputedStyle(title).webkitLineClamp : '',
        }
      })
      check(
        `${name} 账簿编号位于右上角且金额人数分离不截断`,
        ledgerCardLayout.numberAtTopRight
          && ledgerCardLayout.valuesFit
          && ledgerCardLayout.values.length === 2
          && ledgerCardLayout.statsSeparated
          && ledgerCardLayout.statsContained
          && ledgerCardLayout.eyeClear,
        JSON.stringify(ledgerCardLayout),
      )
      const ledgerCardSurface = await page.locator('.pwa-home-recent-list .pwa-home-ledger').evaluateAll((cards) => ({
        radii: cards.map((card) => Number.parseFloat(getComputedStyle(card).borderRadius)),
        gaps: cards.slice(1).map((card, index) => Math.round(card.getBoundingClientRect().top - cards[index].getBoundingClientRect().bottom)),
      }))
      check(
        `${name} 最近账簿使用独立圆润卡片`,
        ledgerCardSurface.radii.every((radius) => radius >= 16)
          && ledgerCardSurface.gaps.every((gap) => gap >= 3),
        JSON.stringify(ledgerCardSurface),
      )
      ledgerLayouts.set(name, ledgerCardLayout)
      check(
        `${name} 最近账簿字号与触控高度适合手机阅读`,
        width <= 350
          ? ledgerCardLayout.cardHeight >= 70
            && ledgerCardLayout.titleFontSize >= 12.5
            && ledgerCardLayout.noteFontSize >= 10.5
          : height <= 520 && width > height
            ? ledgerCardLayout.cardHeight >= 88
              && ledgerCardLayout.titleFontSize >= 14
              && ledgerCardLayout.noteFontSize >= 10.5
              && ledgerCardLayout.eyeHeight >= 44
          : height <= 740
            ? ledgerCardLayout.cardHeight >= 74
              && ledgerCardLayout.titleFontSize >= 14
              && ledgerCardLayout.noteFontSize >= 10.5
              && ledgerCardLayout.eyeHeight >= 44
          : ledgerCardLayout.cardHeight >= 84
            && ledgerCardLayout.titleFontSize >= 14
            && ledgerCardLayout.noteFontSize >= 10.5
            && ledgerCardLayout.eyeHeight >= 44,
        JSON.stringify({
          cardHeight: ledgerCardLayout.cardHeight,
          titleFontSize: ledgerCardLayout.titleFontSize,
          noteFontSize: ledgerCardLayout.noteFontSize,
          eyeHeight: ledgerCardLayout.eyeHeight,
        }),
      )
      const homeTextOverlaps = await visibleTextOverlaps(page, '.pwa-home')
      check(
        `${name} 首页可见文字无重叠`,
        homeTextOverlaps.length === 0,
        homeTextOverlaps.join(' | '),
      )
      const homeOrphans = await singleCharacterLastLines(page, '.pwa-home', [
        '#pwa-home-title',
        '.pwa-home-slogan',
        '.pwa-home-count-copy',
        '.pwa-home-family-inline b',
        '.pwa-home-create .choice-title',
        '.pwa-home-create .choice-desc',
        '.pwa-home-create .choice-go',
        '.pwa-home-ledger-top strong',
        '.pwa-home-ledger-meta span',
        '.pwa-home-ledger-note',
        '.pwa-home-ledger-stats small',
        '.pwa-home-ledger-stats b',
        '.pwa-home-view-all span',
        '.pwa-home-view-all small',
      ])
      check(
        `${name} 首页关键文案不留下末行孤字`,
        homeOrphans.length === 0,
        homeOrphans.join(' | '),
      )
      const homeEssentialClipping = await clippedTextIn(page, [
        '.pwa-home-ledger-top strong',
        '.pwa-home-ledger-stats b',
        '.pwa-home-create .book-seal',
      ])
      check(
        `${name} 首页标题、金额人数与封面印章无裁切`,
        homeEssentialClipping.length === 0,
        homeEssentialClipping.join(' | '),
      )
      const longAmountFit = await homeCard.evaluate((card) => {
        const value = card.querySelector('.pwa-home-ledger-stats b')
        if (!value) return { ok: false, reason: 'missing amount' }
        const previousText = value.textContent
        const previousLong = value.classList.contains('is-long')
        value.textContent = '¥12,345,678.90'
        value.classList.add('is-long')
        const result = {
          clientWidth: value.clientWidth,
          scrollWidth: value.scrollWidth,
          fontSize: getComputedStyle(value).fontSize,
        }
        value.textContent = previousText
        value.classList.toggle('is-long', previousLong)
        return { ok: result.scrollWidth <= result.clientWidth + 1, ...result }
      })
      check(
        `${name} 首页百万级金额完整显示`,
        longAmountFit.ok,
        JSON.stringify(longAmountFit),
      )
      await homeNavigation.filter({ hasText: '账簿' }).click()
      check(
        `${name} 全部账簿使用独立菜单`,
        (await page.locator('.pwa-home-recent-list .pwa-home-ledger').count()) >= 1
          && (await page.locator('#pwa-home-title').innerText()).trim() === '全部账簿',
      )
      await homeNavigation.filter({ hasText: '家庭' }).click()
      await page.locator('.pwa-family-overview').waitFor({ state: 'visible', timeout: 5000 })
      // 家庭总览是异步读取；共享 CI 上接口比标题就绪稍晚，等家庭卡完成渲染再断言。
      await page.waitForFunction(
        () => document.querySelectorAll('.pwa-family-list > button').length > 0,
        null,
        { timeout: 5000 },
      ).catch(() => {})
      const familyOverviewSnapshot = await page.evaluate(() => ({
        statCount: document.querySelectorAll('.pwa-family-overview-grid article').length,
        familyCount: document.querySelectorAll('.pwa-family-list > button').length,
        text: document.querySelector('.pwa-family-overview')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      }))
      check(
        `${name} 家庭菜单顶部显示统计并列出家庭`,
        familyOverviewSnapshot.statCount === 4
          && familyOverviewSnapshot.text.includes('全部家庭')
          && familyOverviewSnapshot.text.includes('待备份')
          && familyOverviewSnapshot.familyCount >= 1,
        JSON.stringify(familyOverviewSnapshot),
      )
      const familyActivitySnapshot = await page.evaluate(() => {
        const rows = [...document.querySelectorAll('.pwa-family-activity-list article')]
        const visibleRows = rows.filter((row) => row.getBoundingClientRect().height > 0)
        return {
          total: rows.length,
          visible: visibleRows.length,
          text: visibleRows.map((row) => row.textContent?.replace(/\s+/g, ' ').trim()).join(' / '),
          rowHeights: visibleRows.map((row) => Math.round(row.getBoundingClientRect().height)),
        }
      })
      check(
        `${name} 家庭页用最近活动补足下半屏`,
        (height <= 520 && width > height
          ? familyActivitySnapshot.visible === 0
          : familyActivitySnapshot.visible >= Math.min(
              height <= 660 ? 2 : width <= 350 ? 2 : 3,
              familyActivitySnapshot.total,
            )
            && familyActivitySnapshot.visible <= 4
            && familyActivitySnapshot.rowHeights.every((rowHeight) => rowHeight >= 64)),
        JSON.stringify(familyActivitySnapshot),
      )
      const familyTextIssues = await auditReadableText(page, '.pwa-family-page')
      check(
        `${name} 家庭页文字达到可读字号`,
        familyTextIssues.length === 0,
        JSON.stringify(familyTextIssues),
      )
      const familyTextOverlaps = await visibleTextOverlaps(page, '.pwa-family-page')
      check(
        `${name} 家庭页统计与列表文字无重叠`,
        familyTextOverlaps.length === 0,
        familyTextOverlaps.join(' | '),
      )
      const familyOrphans = await singleCharacterLastLines(page, '.pwa-family-page', [
        '#pwa-family-title',
        '.pwa-family-page .pwa-root-heading p',
        '.pwa-family-page .pwa-root-heading h1',
        '.pwa-family-page .pwa-family-list-title strong',
        '.pwa-family-page .pwa-family-list-backup',
        '.pwa-family-page .pwa-family-list-summary',
        '.pwa-family-page .pwa-root-action-list strong',
        '.pwa-family-page .pwa-root-action-list small',
        '.pwa-family-page .pwa-family-menu-list strong',
        '.pwa-family-page .pwa-family-menu-list small',
      ])
      check(
        `${name} 家庭页关键文案不留下末行孤字`,
        familyOrphans.length === 0,
        familyOrphans.join(' | '),
      )
      const familyEssentialClipping = await clippedTextIn(page, [
        '.pwa-family-overview-grid strong',
        '.pwa-family-overview-grid small',
        '.pwa-family-list-section > header p',
        '.pwa-family-assurance > header small',
        '.pwa-family-assurance > div > span em',
      ])
      check(
        `${name} 家庭页统计单位和管理状态无裁切`,
        familyEssentialClipping.length === 0,
        familyEssentialClipping.join(' | '),
      )
      const familyPageFit = await page.evaluate(() => {
        const root = document.querySelector('.pwa-family-page')
        const list = document.querySelector('.pwa-family-list')
        const listSection = document.querySelector('.pwa-family-list-section')
        const firstCard = list?.querySelector(':scope > button')
        const listStyle = list ? getComputedStyle(list) : null
        const overviewTotal = document.querySelector('.pwa-family-overview-total')
        const overviewCell = document.querySelector('.pwa-family-overview-grid article')
        const overviewLabel = document.querySelector('.pwa-family-overview-grid span')
        const overviewValue = document.querySelector('.pwa-family-overview-grid strong')
        const cardTitle = firstCard?.querySelector('.pwa-family-list-title strong')
        const cardSummary = firstCard?.querySelector('.pwa-family-list-summary')
        return {
          pageOverflow: Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
          rootOverflow: root ? Math.max(0, root.scrollHeight - root.clientHeight) : -1,
          columns: listStyle?.gridTemplateColumns || '',
          cardWidth: firstCard?.getBoundingClientRect().width || 0,
          cardHeight: firstCard?.getBoundingClientRect().height || 0,
          listWidth: list?.getBoundingClientRect().width || 0,
          listBottomGap: listSection && firstCard && list?.lastElementChild === firstCard
            ? Math.max(0, listSection.getBoundingClientRect().bottom - firstCard.getBoundingClientRect().bottom)
            : -1,
          overviewTotalHeight: overviewTotal?.getBoundingClientRect().height || 0,
          overviewCellHeight: overviewCell?.getBoundingClientRect().height || 0,
          overviewLabelFontSize: overviewLabel ? Number.parseFloat(getComputedStyle(overviewLabel).fontSize) : 0,
          overviewValueFontSize: overviewValue ? Number.parseFloat(getComputedStyle(overviewValue).fontSize) : 0,
          titleFontSize: cardTitle ? Number.parseFloat(getComputedStyle(cardTitle).fontSize) : 0,
          summaryFontSize: cardSummary ? Number.parseFloat(getComputedStyle(cardSummary).fontSize) : 0,
          summaryVisible: Boolean(cardSummary && cardSummary.getBoundingClientRect().height),
        }
      })
      check(
        `${name} 家庭页一屏显示且不纵向滚动`,
        familyPageFit.pageOverflow === 0 && familyPageFit.rootOverflow === 0,
        JSON.stringify(familyPageFit),
      )
      check(
        `${name} 家庭卡保持两行紧凑信息`,
        familyPageFit.cardHeight >= 64
          && familyPageFit.cardHeight <= 84
          && familyPageFit.listBottomGap <= 2
          && familyPageFit.cardHeight < (ledgerLayouts.get(name)?.cardHeight || 0)
          && familyPageFit.overviewTotalHeight >= (height <= 520 && width > height
            ? 108
            : width <= 360 ? 118 : 126)
          && familyPageFit.overviewTotalHeight <= (height <= 520 && width > height
            ? 126
            : width <= 360 ? 126 : 134)
          && familyPageFit.overviewCellHeight >= 46
          && familyPageFit.overviewLabelFontSize >= 11.5
          && familyPageFit.overviewValueFontSize >= 18
          && familyPageFit.titleFontSize >= 12.5
          && familyPageFit.summaryFontSize >= 11.5
          && familyPageFit.summaryVisible,
        JSON.stringify({
          cardHeight: familyPageFit.cardHeight,
          recentLedgerHeight: ledgerLayouts.get(name)?.cardHeight || 0,
          overviewTotalHeight: familyPageFit.overviewTotalHeight,
          overviewCellHeight: familyPageFit.overviewCellHeight,
          overviewLabelFontSize: familyPageFit.overviewLabelFontSize,
          overviewValueFontSize: familyPageFit.overviewValueFontSize,
          titleFontSize: familyPageFit.titleFontSize,
          summaryFontSize: familyPageFit.summaryFontSize,
          summaryVisible: familyPageFit.summaryVisible,
        }),
      )
      check(
        `${name} 家庭卡一行一张并铺满内容宽度`,
        !familyPageFit.columns.includes(' ')
          && familyPageFit.cardWidth >= familyPageFit.listWidth - 2,
        JSON.stringify(familyPageFit),
      )
      if (name === 'phone-pwa') {
        await page.screenshot({ path: join(OUT, 'phone-pwa-06-family-overview.png'), fullPage: true })
      }
      const familyManage = page.locator('#pwa-family-manage')
      if (await familyManage.isVisible()) {
        await familyManage.click()
        await page.locator('.pwa-family-admin-section').waitFor({ state: 'visible', timeout: 3000 })
        const familyAdminEntries = await page.locator('.pwa-family-admin-section strong').allTextContents()
        check(
          `${name} 家庭管理保留顶部统计和完整入口`,
          (await page.locator('.pwa-family-overview').isVisible())
            && (await page.locator('.pwa-family-overview-grid article').count()) === 4
            && ['多家庭管理', '管理员密码', '家庭总览', '家庭归档', '操作记录']
            .every((label) => familyAdminEntries.includes(label)),
          familyAdminEntries.join(' / '),
        )
        const familyAdminTextIssues = await auditReadableText(page, '.pwa-family-page')
        check(
          `${name} 家庭管理文字达到可读字号`,
          familyAdminTextIssues.length === 0,
          JSON.stringify(familyAdminTextIssues),
        )
        const familyAdminOverlaps = await visibleTextOverlaps(page, '.pwa-family-page')
        check(
          `${name} 家庭管理文字无遮挡`,
          familyAdminOverlaps.length === 0,
          familyAdminOverlaps.join(' | '),
        )
        if (name === 'phone-pwa') {
          await page.screenshot({ path: join(OUT, 'phone-pwa-06-family-admin.png'), fullPage: true })
        }
        await page.locator('#pwa-family-manage-back').click()
      }
      const familyCards = page.locator('.pwa-family-list > button')
      const currentFamilyCard = familyCards.filter({ has: page.locator('.pwa-family-list-title i') }).first()
      if (await currentFamilyCard.count()) await currentFamilyCard.click()
      else await familyCards.first().click()
      const familyActions = await page.locator('.pwa-family-menu-list > button strong').allTextContents()
      check(
        `${name} 家庭菜单只在卡片内显示权限内操作`,
        familyActions.length >= 3
          && familyActions.length <= 5
          && familyActions.includes('回收站')
          && familyActions.includes('访问码')
          && familyActions.includes('资料设置')
          && familyActions.includes('家庭成员权限')
          && !(await page.locator('#modal-container').isVisible().catch(() => false)),
        familyActions.join(' / '),
      )
      const familyDetailTextIssues = await auditReadableText(page, '.pwa-family-page')
      check(
        `${name} 家庭资料菜单文字达到可读字号`,
        familyDetailTextIssues.length === 0,
        JSON.stringify(familyDetailTextIssues),
      )
      const familyDetailOverlaps = await visibleTextOverlaps(page, '.pwa-family-page')
      check(
        `${name} 家庭资料菜单文字无遮挡`,
        familyDetailOverlaps.length === 0,
        familyDetailOverlaps.join(' | '),
      )
      if (name === 'phone-pwa') {
        await page.screenshot({ path: join(OUT, 'phone-pwa-06-family-detail.png'), fullPage: true })
      }
      await homeNavigation.filter({ hasText: '设置' }).click()
      const homeSettingsText = await page.locator('.pwa-root-settings').innerText()
      const baseSettingsEntries = [
        '首页分类', '本机与程序', '备份健康', '家庭备份', '家庭成员权限',
      ]
      const adminSettingsEntries = ['公开访问域名', '管理员与家庭', '整站备份与恢复']
      const rootSettingsButtons = await page.locator('.pwa-root-settings .pwa-root-action-list button').count()
      check(
        `${name} 设置保留应用、访问管理与备份`,
        (await page.locator('.pwa-root-settings').isVisible())
          && !(await page.locator('.pwa-family-page').isVisible())
          && (await page.locator('.pwa-root-settings').innerText()).includes('数据与备份')
          && (await page.locator('.pwa-root-settings').innerText()).includes('访问与管理')
          && baseSettingsEntries.every((label) => homeSettingsText.includes(label))
          && (rootSettingsButtons === 5
            || (rootSettingsButtons === 8 && adminSettingsEntries.every((label) => homeSettingsText.includes(label)))),
        `${rootSettingsButtons} 项；缺：${[...baseSettingsEntries, ...adminSettingsEntries]
          .filter((label) => !homeSettingsText.includes(label)).join(' / ')}`,
      )
      const rootSettingsTextIssues = await auditReadableText(page, '.pwa-root-settings')
      check(
        `${name} 全局设置文字达到可读字号`,
        rootSettingsTextIssues.length === 0,
        JSON.stringify(rootSettingsTextIssues),
      )
      const rootSettingsOverlaps = await visibleTextOverlaps(page, '.pwa-root-settings')
      check(
        `${name} 全局设置文字无遮挡`,
        rootSettingsOverlaps.length === 0,
        rootSettingsOverlaps.join(' | '),
      )
      const rootSettingsOrphans = await singleCharacterLastLines(page, '.pwa-root-settings', [
        '#pwa-root-settings-title',
        '.pwa-root-settings .pwa-root-heading p',
        '.pwa-root-settings .pwa-root-section > header h2',
        '.pwa-root-settings .pwa-root-section > header p',
        '.pwa-root-settings .pwa-root-action-list strong',
        '.pwa-root-settings .pwa-root-action-list small',
        '.pwa-root-settings .pwa-settings-context small',
        '.pwa-root-settings .pwa-settings-context strong',
      ])
      check(
        `${name} 设置关键文案不留下末行孤字`,
        rootSettingsOrphans.length === 0,
        rootSettingsOrphans.join(' | '),
      )
      const settingsFit = await page.evaluate(() => ({
        pageOverflow: Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
        buttons: document.querySelectorAll('.pwa-root-settings .pwa-root-action-list button').length,
      }))
      check(
        `${name} 全局设置一屏显示`,
        settingsFit.pageOverflow === 0 && settingsFit.buttons === rootSettingsButtons,
        JSON.stringify(settingsFit),
      )
      if (rootSettingsButtons === 7) {
        await page.locator('#pwa-settings-admin-entry').click()
        const adminPanel = page.locator('#pwa-settings-admin')
        await adminPanel.waitFor({ state: 'visible' })
        const adminEntries = [
          '管理员密码', '多家庭管理', '家庭总览', '家庭归档',
          '家庭回收站', '当前家庭设置', '操作记录',
        ]
        const adminText = (await adminPanel.innerText()).replace(/\s+/g, ' ')
        check(
          `${name} 设置内管理员功能完整`,
          adminEntries.every((label) => adminText.includes(label))
            && (await page.locator('#pwa-settings-admin .pwa-settings-admin-list > button').count()) >= adminEntries.length,
          adminText.slice(0, 260),
        )
        const adminTextIssues = await auditReadableText(page, '#pwa-settings-admin')
        const adminOverlaps = await visibleTextOverlaps(page, '#pwa-settings-admin')
        check(
          `${name} 管理员功能页可读且无遮挡`,
          adminTextIssues.length === 0 && adminOverlaps.length === 0,
          JSON.stringify({ textIssues: adminTextIssues, overlaps: adminOverlaps }),
        )
        const adminOrphans = await singleCharacterLastLines(page, '#pwa-settings-admin', [
          '.pwa-settings-admin-list strong',
          '.pwa-settings-admin-list small',
        ])
        check(
          `${name} 管理员功能不留下末行孤字`,
          adminOrphans.length === 0,
          adminOrphans.join(' | '),
        )
        await page.locator('#pwa-settings-admin-back').click()
        check(
          `${name} 管理员功能页可返回设置`,
          await page.locator('#pwa-root-settings-title').isVisible(),
        )
      }
      if (name === 'phone-pwa') {
        await page.screenshot({ path: join(OUT, 'phone-pwa-06-root-settings.png'), fullPage: true })
      }
      if (width <= 699 && height > width) {
        const settingsRows = await page.evaluate(() => {
          const list = document.querySelector('.pwa-root-settings .pwa-root-action-list')
          const rows = [...document.querySelectorAll('.pwa-root-settings .pwa-root-action-list button')]
          const title = rows[0]?.querySelector('strong')
          const copy = rows[0]?.querySelector('small')
          const listRect = list?.getBoundingClientRect()
          const textClipped = rows.some((row) => [...row.querySelectorAll('strong, small')]
            .some((text) => text.scrollHeight > text.clientHeight + 1 || text.scrollWidth > text.clientWidth + 1))
          return {
            display: list ? getComputedStyle(list).display : '',
            listWidth: listRect?.width || 0,
            rowHeights: rows.map((row) => Math.round(row.getBoundingClientRect().height)),
            rowWidths: rows.map((row) => Math.round(row.getBoundingClientRect().width)),
            titleFontSize: title ? Number.parseFloat(getComputedStyle(title).fontSize) : 0,
            copyFontSize: copy ? Number.parseFloat(getComputedStyle(copy).fontSize) : 0,
            textClipped,
          }
        })
        check(
          `${name} 设置使用可读的 App 分类磁贴`,
          settingsRows.display === 'grid'
            && settingsRows.rowHeights.length >= 6
            && settingsRows.rowHeights.every((rowHeight) => rowHeight >= 56)
            && settingsRows.rowWidths.filter((rowWidth) => rowWidth < settingsRows.listWidth).length >= 4
            && settingsRows.rowWidths.some((rowWidth) => rowWidth >= settingsRows.listWidth - 2)
            && settingsRows.titleFontSize >= 14
            && settingsRows.copyFontSize >= 14
            && !settingsRows.textClipped,
          JSON.stringify(settingsRows),
        )
      }
      await homeNavigation.filter({ hasText: '首页' }).click()
    }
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
    check(`${name} 核心链路`, false, String(error.stack || error.message).replace(/\s*\n\s*/g, ' | '))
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
    await ensureFamilyAccess(page)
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
      await page.locator('#submit-gift-btn').scrollIntoViewIfNeeded()
      await page.locator('#submit-gift-btn').click()
      await page.locator('#modal').waitFor({ state: 'visible', timeout: 3000 })
      const confirm = page.locator('#modal-actions button').filter({ hasText: /^确定$/ }).last()
      await confirm.waitFor({ state: 'visible', timeout: 3000 })
      const whiteConfirmText = (await page.locator('#modal').innerText()).replace(/\s+/g, ' ').trim()
      check(`${name} 白事录入确认框内容正确`, /奠仪|208|白事来宾/.test(whiteConfirmText), whiteConfirmText.slice(0, 160))
      await confirm.click({ force: true })
      // 固定等待在慢机或已有账簿较多时会偶发超时：轮询首行出现，超时后再取态参与断言。
      await page
        .waitForFunction(
          () => document.querySelectorAll('#gift-book-content .name-cell .name').length > 0,
          null,
          { timeout: 8000 },
        )
        .catch(() => {})
      await page.waitForTimeout(300)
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
