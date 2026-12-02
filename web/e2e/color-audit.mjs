// 色调统一审计：把每个页面在红事/白事/自定义三套主题下各走一遍，
// 1) 截图存档供人工比对；2) 逐元素取计算样式，与 tokens.css 的当前主题色板比对，
//    找出「不在色板里」的硬编码色（比如白事页里冒出的 hardcoded 红）。
// 用法：先启动本地服务（默认 http://127.0.0.1:18199），再 `node e2e/color-audit.mjs`。
// 输出：控制台报告 + 截图目录（GIFTBOOK_SHOT_DIR，默认系统临时目录）。
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:18199'
const SHOT_DIR = process.env.GIFTBOOK_SHOT_DIR || join(tmpdir(), 'gbcolor-shots')
mkdirSync(SHOT_DIR, { recursive: true })

// ---- 从 tokens.css 解析三套主题的色板 ----
const tokensCss = await readFile(resolve(import.meta.dirname, '../src/styles/tokens.css'), 'utf8')

// 解析主题 CSS 中的选择器与声明块。
function parseThemeBlocks(css) {
  const blocks = []
  const re = /([^{}]+)\{([^{}]*)\}/g
  let m
  while ((m = re.exec(css))) blocks.push({ selector: m[1], body: m[2] })
  return blocks
}

// 从 CSS 声明块提取自定义颜色变量。
function colorsFromBlock(body) {
  const out = []
  for (const line of body.split(';')) {
    const mm = line.match(/--([a-z0-9-]+)\s*:\s*(.+)/)
    if (!mm) continue
    const value = mm[2].trim()
    if (/^(#|rgb\(|hsl\()/i.test(value)) out.push([mm[1], value])
  }
  return out
}

const blocks = parseThemeBlocks(tokensCss)
const themePalettes = {}
for (const [theme, marker] of [
  ['festive', 'theme-festive'],
  ['solemn', 'theme-solemn'],
  ['custom', 'theme-custom'],
]) {
  // 主色板块（:root 与 body.theme-* 合写的那块）+ 单独的 body.theme-* 块都要收。
  const picked = new Map()
  for (const b of blocks) {
    const isMain = b.selector.includes(':root') && b.selector.includes(marker)
    const isOwn = b.selector.trim().startsWith(`body.${marker}`) || b.selector.includes(`#print-view.${marker}`)
    if (isMain || isOwn) for (const [k, v] of colorsFromBlock(b.body)) if (!picked.has(k)) picked.set(k, v)
  }
  themePalettes[theme] = picked
}

// ---- 颜色工具：解析 → sRGB → Lab → ΔE ----
// 把 HEX、RGB 或 RGBA 文本解析为数值颜色。
function parseColor(str) {
  const s = str.trim()
  let m
  if ((m = s.match(/^#([0-9a-f]{6})$/i))) {
    const n = parseInt(m[1], 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1]
  }
  if ((m = s.match(/^#([0-9a-f]{3})$/i))) {
    return [parseInt(m[1][0] + m[1][0], 16), parseInt(m[1][1] + m[1][1], 16), parseInt(m[1][2] + m[1][2], 16), 1]
  }
  if ((m = s.match(/^rgba?\(([^)]+)\)$/i))) {
    const parts = m[1].split(/[,\s/]+/).filter(Boolean).map(Number)
    if (parts.length >= 3) return [parts[0], parts[1], parts[2], parts[3] === undefined ? 1 : parts[3]]
  }
  return null
}

// 把 sRGB 颜色转换为 CIELAB 色彩空间。
function toLab([r, g, b]) {
  // 对单个 sRGB 通道执行线性化。
  const f = (c) => {
    c /= 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const [R, G, B] = [f(r), f(g), f(b)]
  const X = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047
  const Y = R * 0.2126 + G * 0.7152 + B * 0.0722
  const Z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883
  // 对 CIELAB 归一化坐标执行伽马映射。
  const g2 = (t) => (t > 0.008856 ? t ** (1 / 3) : 7.787 * t + 16 / 116)
  const [x, y, z] = [g2(X), g2(Y), g2(Z)]
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

// 用欧氏距离计算两种颜色的 Lab 色差。
const deltaE = (a, b) => {
  const A = toLab(a)
  const B = toLab(b)
  return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2])
}

// 把 RGB 数组格式化为两位十六进制颜色文本。
function hexOf(rgb) {
  const [r, g, b] = rgb
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')
}

// ---- 页面集合 ----
const browserPath = [
  process.env.E2E_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  chromium.executablePath(),
].find((candidate) => candidate && existsSync(candidate))
if (!browserPath) throw new Error('找不到浏览器')

const browser = await chromium.launch({ executablePath: browserPath, headless: true })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
const page = await context.newPage()

// 把日期对象转换为日期输入框使用的值。
const dateInput = (offsetDays = 0) => {
  const date = new Date()
  date.setDate(date.getDate() + offsetDays)
  // 按固定宽度补零，保证日期和时间字符串格式一致。
  const pad = (v) => String(v).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

// 循环关闭测试启动时出现的模态提示。
const dismissModals = async () => {
  for (let round = 0; round < 10; round += 1) {
    await page.waitForTimeout(round === 0 ? 350 : 200)
    if (!(await page.locator('#modal-container').count())) continue
    const btn = page.getByText('暂不开启', { exact: true }).first()
    if (await btn.count()) { await btn.click({ force: true }).catch(() => {}) } else await page.keyboard.press('Escape')
  }
}

// 在页面里跑的审计：收集可见元素的三类颜色，与色板比对。
// 收集页面可见元素的实际颜色并排除封面和打印视图。
async function auditColors() {
  return page.evaluate(() => {
    const SKIP_ROOTS = ['.ledger-cover', '#print-view', '.cover-thumb-canvas']
    // 判断元素是否位于颜色审计的忽略区域。
    const inSkip = (el) => SKIP_ROOTS.some((sel) => el.closest(sel))
    const tags = new Set(['SVG', 'PATH', 'CIRCLE', 'RECT', 'LINE', 'G', 'USE', 'DEFS'])
    const seen = new Map()
    // 合并同类颜色样本，并记录元素路径供审计报告定位。
    const push = (kind, el, value) => {
      if (!value || value === 'none' || value === 'transparent') return
      if (!value.includes('rgb')) return
      if (value.includes('/ 0)') || /,\s*0\)$/.test(value)) return // 全透明
      const key = kind + '|' + value
      const rec = seen.get(key)
      if (rec) {
        rec.n += 1
        if (rec.samples.length < 3 && !rec.samples.includes(el.className?.baseVal ?? el.className)) {
          rec.samples.push(String(el.className?.baseVal ?? (el.className || el.tagName)).slice(0, 60))
        }
        return
      }
      seen.set(key, { kind, value, n: 1, samples: [String(el.className?.baseVal ?? (el.className || el.tagName)).slice(0, 60)] })
    }
    for (const el of document.querySelectorAll('body *')) {
      if (tags.has(el.tagName)) continue
      if (inSkip(el)) continue
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') continue
      const rect = el.getBoundingClientRect()
      if (rect.width < 2 || rect.height < 2) continue
      push('text', el, cs.color)
      push('bg', el, cs.backgroundColor)
      for (const side of ['Top', 'Right', 'Bottom', 'Left']) push('border', el, cs[`border${side}Color`])
    }
    return [...seen.values()]
  })
}

// 按最近主题色和色差阈值分类颜色样本。
function classify(records, palette) {
  const report = []
  for (const rec of records) {
    const rgba = parseColor(rec.value)
    if (!rgba || rgba[3] < 0.98) continue
    let best = { name: '-', de: Infinity }
    for (const [name, value] of palette) {
      const c = parseColor(value)
      if (!c) continue
      const de = deltaE(rgba.slice(0, 3), c.slice(0, 3))
      if (de < best.de) best = { name, de }
    }
    report.push({ kind: rec.kind, hex: hexOf(rgba), n: rec.n, nearest: best.name, de: Math.round(best.de * 10) / 10, samples: rec.samples })
  }
  report.sort((a, b) => b.de - a.de)
  return report
}

const summary = []
// 截取当前页面并输出颜色审计结果。
const auditPageNow = async (label, theme) => {
  await page.waitForTimeout(450) // 等入场动画与懒加载
  const shot = join(SHOT_DIR, `${label}.png`)
  await page.screenshot({ path: shot, fullPage: false })
  const records = await auditColors()
  const palette = themePalettes[theme] || themePalettes.festive
  const report = classify(records, palette)
  const off = report.filter((r) => r.de >= 6)
  summary.push({ label, theme, total: report.length, off: off.length })
  console.log(`\n== ${label}（${theme}）== 截图 ${shot}`)
  console.log(`   色值种类 ${report.length}，偏离色板 ≥6ΔE 的 ${off.length} 个`)
  for (const r of off.slice(0, 14)) {
    console.log(`   [${r.kind}] ${r.hex} ×${r.n} → 最近令牌 ${r.nearest}（ΔE ${r.de}）@ ${r.samples.join(' / ')}`)
  }
}

// 通过家庭偏好 API 切换测试分类。
const setCategory = async (cat) => {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
  const status = await page.evaluate(async (c) => {
    const resp = await fetch('/api/family/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        preferences: {
          enabledCategories: ['red', 'white', 'custom'],
          homeCategory: c,
          largeText: false,
          motion: 'system',
          sound: false,
          voiceRate: 1,
          voiceVolume: 1,
          print: { fontSize: 'normal', margin: 'normal', appendix: true },
        },
      }),
    })
    return resp.status
  }, cat)
  if (status >= 300) throw new Error(`设置家庭分类失败：HTTP ${status}`)
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  // 上轮可能停在账簿主屏并被自动恢复：退回首页再审计。
  for (let i = 0; i < 3; i += 1) {
    if (await page.locator('#home-screen').count()) break
    const back = page.locator('.main-back').first()
    if (await back.count()) await back.click({ force: true }).catch(() => {})
    await page.waitForTimeout(600)
  }
  await dismissModals()
  await page.waitForTimeout(300)
  const theme = await page.evaluate(() => ({
    dataset: document.body.dataset.theme,
    stored: localStorage.getItem('giftbook_category') || '?',
  }))
  if (theme.dataset === 'solemn' && cat !== 'white') throw new Error(`分类 ${cat} 未生效：主题仍是 solemn（${theme.stored}）`)
  return theme
}

try {
  for (const [cat, cn] of [['red', '红事'], ['white', '白事'], ['custom', '自定义']]) {
    await setCategory(cat)
    const theme = await page.evaluate(() => document.body.dataset.theme || 'festive')
    await auditPageNow(`home-${cat}`, theme)
    // 封面选择页：全部封面款式都在这一屏
    await page.locator('#home-main-card').click()
    await page.waitForTimeout(700)
    await auditPageNow(`template-${cat}`, theme)
    // 建账页：从封面选择页点第一个模板卡进入
    await page.locator('#template-grid .tpl-grid > *, #template-grid [role="button"], #template-grid button').first().click()
    await page.locator('#setup-screen').waitFor({ state: 'visible' })
    await auditPageNow(`setup-${cat}`, theme)
    // 建账进主屏
    await page.locator('#event-name').fill(`审计·${cn}`)
    await page.locator('#start-date').fill(dateInput(0))
    await page.locator('#end-date').fill(dateInput(2))
    await page.locator('.setup-submit').click()
    await page.waitForTimeout(1700)
    await dismissModals()
    await auditPageNow(`main-${cat}`, theme)
  }
  // 公开条款/隐私页：跟着浏览器里留存的家庭分类走，主题要现场读。
  await page.goto(BASE + '/terms', { waitUntil: 'networkidle' })
  await auditPageNow('policy-terms', await page.evaluate(() => document.body.dataset.theme || 'festive'))
  await page.goto(BASE + '/privacy', { waitUntil: 'networkidle' })
  await auditPageNow('policy-privacy', await page.evaluate(() => document.body.dataset.theme || 'festive'))

  console.log('\n===== 汇总 =====')
  for (const s of summary) console.log(`${s.label.padEnd(18)} ${s.theme.padEnd(8)} 色值 ${String(s.total).padStart(3)}  偏离 ${s.off}`)
} finally {
  await browser.close()
}
