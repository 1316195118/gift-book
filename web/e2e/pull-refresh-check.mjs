// 下拉刷新误触检查：逐一制造真实手势，看是否真的触发刷新。
// 用法：BASE_URL=http://127.0.0.1:18213 node e2e/pull-refresh-check.mjs
import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:18213'
const browserPath = [
  process.env.E2E_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  chromium.executablePath(),
].find((p) => p && existsSync(p))
const browser = await chromium.launch({ executablePath: browserPath, headless: true })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
const page = await ctx.newPage()
const cdp = await ctx.newCDPSession(page)

// 派发指定坐标的单点触摸事件。
const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', {
  type,
  touchPoints: points.map(([x, y], i) => ({ x, y, id: i })),
})

// 读取下拉刷新指示器的状态和位移。
const readIndicator = () => page.evaluate(() => {
  const el = document.querySelector('.gb-pull-indicator')
  if (!el) return null
  return {
    h: Math.round(el.getBoundingClientRect().height),
    loading: el.classList.contains('is-loading'),
    text: el.querySelector('.gb-pull-text')?.textContent || '',
  }
})

// 重置下拉刷新指示器并清理测试状态。
const resetIndicator = () => page.evaluate(() => {
  const el = document.querySelector('.gb-pull-indicator')
  if (!el) return
  el.classList.remove('is-visible', 'is-loading', 'is-ready')
  el.style.setProperty('--pull', '0px')
  const text = el.querySelector('.gb-pull-text')
  if (text) text.textContent = '下拉刷新'
})

// 按等距采样轨迹模拟下拉触摸拖动。
async function drag({ x = 195, from, to, steps = 12, hold = 16, points = 1 }) {
  // 在起止坐标之间生成等距触摸采样点。
  const pts = (y) => Array.from({ length: points }, (_, i) => [x + i * 40, y])
  await touch('touchStart', pts(from))
  for (let i = 1; i <= steps; i += 1) {
    await touch('touchMove', pts(from + ((to - from) * i) / steps))
    await page.waitForTimeout(hold)
  }
  const during = await readIndicator()
  await touch('touchEnd', [])
  await page.waitForTimeout(180)
  const after = await readIndicator()
  return { during, after }
}

// 等待页面完成一次位于指定路径的刷新，超时则失败。
const refreshed = (out) => Boolean(
  out.during?.loading || ['已更新', '刷新失败', '正在刷新…'].includes(out.after?.text || ''),
)

const results = []
// 记录一条测试断言结果，并输出可定位失败的用例名称。
const check = async (name, expectRefresh, fn) => {
  await resetIndicator()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(400)
  const out = await fn()
  const got = refreshed(out)
  const ok = got === expectRefresh
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}｜期望${expectRefresh ? '刷新' : '不刷新'}，实际${got ? '刷新' : '不刷新'} ${JSON.stringify(out)}`)
}

// 把日期对象转换为日期输入框使用的值。
const dateInput = (d = 0) => {
  const t = new Date(); t.setDate(t.getDate() + d)
  // 把月份或日期补足两位，保持 input[type=date] 的格式。
  const p = (v) => String(v).padStart(2, '0')
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`
}

// 循环关闭自动备份引导；优先点“暂不开启”，否则按 Esc。
const dismiss = async () => {
  for (let i = 0; i < 8; i += 1) {
    await page.waitForTimeout(220)
    if (!(await page.locator('#modal-container').count())) continue
    const skip = page.getByText('暂不开启', { exact: true }).first()
    if (await skip.count()) await skip.click({ force: true }).catch(() => {})
    else await page.keyboard.press('Escape')
  }
}

try {
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  await dismiss()

  // 先建一本账簿，让首页有「最近账簿」，也方便回到主屏测基线
  await page.locator('#home-create-btn').click()
  await page.locator('#setup-screen').waitFor({ state: 'visible' })
  await page.locator('#event-name').fill('下拉检查')
  await page.locator('#start-date').fill(dateInput(0))
  await page.locator('#end-date').fill(dateInput(2))

  // 1) 建账表单页：下拉不该刷新（表单填到一半不能被刷掉）
  await check('建账表单页下拉 220px', false, () => drag({ from: 240, to: 460 }))

  // 2) 输入框内下拉（选文字 / 移光标）：不该刷新
  await page.locator('#event-name').click()
  await page.waitForTimeout(150)
  await check('输入框内下拉 220px', false, () => drag({ x: 150, from: 180, to: 400 }))
  await page.locator('#setup-screen').click({ position: { x: 10, y: 120 } }).catch(() => {})

  // 3) 账簿主屏顶部下拉：应当刷新（基线）
  await page.locator('.setup-submit').click()
  await page.waitForTimeout(1800)
  await dismiss()
  if (await page.locator('#main-screen').count()) {
    await page.evaluate(() => window.scrollTo(0, 0))
    // 主屏中间是表单，起手点要避开输入框：从上往下找一个「干净」的位置。
    const safeY = await page.evaluate(() => {
      for (let y = 180; y < 700; y += 12) {
        const el = document.elementFromPoint(195, y)
        if (el && !el.closest('input, textarea, select, [contenteditable="true"]')) return y
      }
      return 0
    })
    console.log('主屏起手点 y =', safeY)
    await check('账簿主屏顶部下拉 220px（基线）', true, () => drag({ from: safeY, to: safeY + 220 }))
    await page.locator('.main-back').click()
    await page.waitForTimeout(800)
    await dismiss()
  } else {
    console.log('SKIP 主屏下拉：没进入账簿')
  }

  // 4) 首页顶部正常下拉：应当刷新（基线）
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  await check('首页顶部下拉 220px（基线）', true, () => drag({ from: 240, to: 460 }))

  // 5) 设置弹窗打开时下拉：不该刷新
  await page.locator('#home-settings-btn').click()
  await page.waitForTimeout(600)
  if (await page.locator('#modal-container').count()) {
    await check('设置弹窗内下拉 220px', false, () => drag({ from: 300, to: 520 }))
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
  } else {
    console.log('SKIP 设置弹窗内下拉：弹窗没打开')
  }

  // 6) 拖到一半弹窗打开：这次手势不该继续算下拉刷新
  await check('拖到一半弹窗打开', false, async () => {
    await touch('touchStart', [[195, 320]])
    for (let i = 1; i <= 5; i += 1) { await touch('touchMove', [[195, 320 + i * 18]]); await page.waitForTimeout(16) }
    await page.evaluate(() => document.querySelector('#home-settings-btn')?.click())
    await page.waitForTimeout(120)
    for (let i = 6; i <= 12; i += 1) { await touch('touchMove', [[195, 320 + i * 18]]); await page.waitForTimeout(16) }
    const during = await readIndicator()
    await touch('touchEnd', [])
    await page.waitForTimeout(200)
    const after = await readIndicator()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
    return { during, after }
  })

  // 7) 起手先上推再反拉（同一次手势）：不该刷新
  await check('先上推再反拉（同一手势）', false, async () => {
    await touch('touchStart', [[195, 420]])
    for (let i = 1; i <= 6; i += 1) { await touch('touchMove', [[195, 420 - i * 12]]); await page.waitForTimeout(16) }
    for (let i = 1; i <= 12; i += 1) { await touch('touchMove', [[195, 348 + i * 22]]); await page.waitForTimeout(16) }
    const during = await readIndicator()
    await touch('touchEnd', [])
    await page.waitForTimeout(180)
    return { during, after: await readIndicator() }
  })

  // 8) 最近账簿横滑：不该刷新
  if (await page.locator('#recent-events .recent-item').count()) {
    await check('最近账簿横滑 200px', false, async () => {
      const box = await page.locator('#recent-events .recent-item').first().boundingBox()
      const y = Math.round(box.y + box.height / 2)
      await touch('touchStart', [[320, y + 20]])
      for (let i = 1; i <= 12; i += 1) { await touch('touchMove', [[320 - i * 16, y + 20 + i * 3]]); await page.waitForTimeout(16) }
      const during = await readIndicator()
      await touch('touchEnd', [])
      await page.waitForTimeout(180)
      return { during, after: await readIndicator() }
    })
  }

  // 9) 双指下拉：不该刷新
  await check('双指下拉 220px', false, () => drag({ from: 240, to: 460, points: 2 }))

  // 10) 弹窗内上滑：内容要照常滚动，手势不能被抢
  await page.locator('#home-settings-btn').click()
  await page.waitForTimeout(600)
  if (await page.locator('#modal-content').count()) {
    const before = await page.evaluate(() => document.querySelector('#modal-content')?.scrollTop ?? -1)
    await touch('touchStart', [[195, 600]])
    for (let i = 1; i <= 10; i += 1) { await touch('touchMove', [[195, 600 - i * 22]]); await page.waitForTimeout(16) }
    await touch('touchEnd', [])
    await page.waitForTimeout(250)
    const after = await page.evaluate(() => document.querySelector('#modal-content')?.scrollTop ?? -1)
    const ok = after > before
    results.push({ name: '弹窗内上滑仍可滚动', ok })
    console.log(`${ok ? 'PASS' : 'FAIL'} 弹窗内上滑仍可滚动｜scrollTop ${before} → ${after}`)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
  } else {
    console.log('SKIP 弹窗内上滑：没有可滚动弹窗')
  }

  // 11) 短距离下拉 50px：指示器可以跟手，但松手不该刷新
  await check('短距离下拉 50px', false, () => drag({ from: 240, to: 290 }))

} finally {
  const failed = results.filter((r) => !r.ok)
  console.log(`\n结果：${results.length - failed.length}/${results.length} 通过`)
  if (failed.length) console.log('未通过：', failed.map((f) => f.name).join('、'))
  await browser.close()
}
