// 回归闸门：点更新后应从设置弹窗切到「独立进度浮层」，四段步骤条随服务端 stage 推进；
// 更新成功服务端立刻重启、内存任务清空返回 idle，浮层必须收尾到完成态并探活刷新，
// 绝不能停在最后一次绘制的 75%。
import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8099'
const browserPath = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  chromium.executablePath(),
].find((p) => p && existsSync(p))

const browser = await chromium.launch({ executablePath: browserPath, headless: true })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
const page = await ctx.newPage()

const results = []
// 记录一条测试断言结果，并输出可定位失败的用例名称。
const check = (name, ok, extra = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? '｜' + extra : ''}`)
}

const runningJob = {
  id: 'test-job', state: 'running', current: '2.4.77', version: '2.4.78',
  stage: 'downloading', message: '正在下载更新包…', percent: 75,
  downloaded: 11300000, total: 12603552, startedAt: '2026-12-01T00:00:00Z',
}

let applyCalls = 0
let progressCalls = 0
let applyProgressBase = 0
let pingCalls = 0
let sawSeventyFive = false
let overlayText = ''
let ringLabelText = ''
let ringDashOffset = ''
let modalClosedAfterApply = false

try {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
  // apply：返回 running，标记一次。
  await page.route('**/api/update/apply', async (route) => {
    applyCalls += 1
    applyProgressBase = progressCalls
    await route.fulfill({ status: 202, contentType: 'application/json', body: JSON.stringify({ success: true, data: runningJob }) })
  })
  // progress：第 1 次是 showAppUpdate 的初始检查，必须给 idle 才能显示「更新」按钮；
  // apply 之后的前 2 次给 running 75%，再之后变 idle（服务已重启）。
  await page.route('**/api/update/progress', async (route) => {
    progressCalls += 1
    let job
    if (applyCalls === 0) job = { id: 'test-job', state: 'idle', current: '2.4.77' }
    else if (progressCalls - applyProgressBase <= 2) job = runningJob
    else job = { id: 'test-job', state: 'idle', current: '2.4.78' }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: job }) })
  })
  await page.route('**/api/update/check', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: {
      available: true, version: 'v2.4.78', current: '2.4.77', tag: 'update-v2.4.78-amd64',
      size: 12603552, digest: 'sha256:test', arch: 'amd64', canApply: true,
    } }) })
  })
  await page.route('**/api/update/status', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: {
      version: '2.4.77', build: 'test', enabled: true, autoRestart: true,
    } }) })
  })
  // 探活计数；abort 阻止真 reload，便于稳定断言浮层收尾文案。
  await page.route('**/api/ping', async (route) => {
    pingCalls += 1
    await route.abort()
  })

  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(400)
  // 首页 → 设置 → 本机与关于 → 程序更新 → 立即更新并重启
  await page.locator('#home-settings-btn').click()
  await page.waitForTimeout(200)
  await page.locator('[data-settings-act="about"]').click()
  await page.waitForTimeout(300)
  await page.locator('#about-app-update').click()
  await page.waitForTimeout(300)
  await page.locator('#update-apply-btn').click()
  await page.waitForTimeout(400)

  check('触发了更新请求', applyCalls === 1, `apply=${applyCalls}`)
  const overlayShown = await page.locator('#gb-update-overlay').isVisible().catch(() => false)
  check('独立进度浮层已出现', overlayShown)
  modalClosedAfterApply = await page.locator('#modal-container').isHidden().catch(() => false)
  check('更新后设置弹窗已关闭（浮层独立存在）', modalClosedAfterApply)
  const steps = await page.locator('#gb-update-overlay .gb-update-step').count()
  check('浮层含四段步骤条', steps === 4, `steps=${steps}`)
  const closeDuringRun = await page.locator('#gb-update-overlay-close').count()
  check('更新中无任何按钮（纯进度展示）', closeDuringRun === 0, `closeBtn=${closeDuringRun}`)

  // 持续采样：running 阶段抓 75%，idle 收尾后抓完成态。
  for (let i = 0; i < 20; i += 1) {
    await page.waitForTimeout(160)
    const visible = await page.locator('#gb-update-overlay').isVisible().catch(() => false)
    if (!visible) continue
    // 文字与环形读数必须在同一帧内取，否则中途切到完成态时圆弧已被移除，
    // 会出现「读到 75% 但 offset 为空」的假失败。
    const snap = await page.evaluate(() => {
      const root = document.getElementById('gb-update-overlay')
      const circle = document.getElementById('gb-update-overlay-ring-value')
      return {
        text: (root?.innerText || '').replace(/\s+/g, ' '),
        label: document.getElementById('gb-update-overlay-ring-label')?.textContent || '',
        offset: circle ? circle.getAttribute('stroke-dashoffset') : '',
      }
    })
    overlayText = snap.text
    if (/75%/.test(snap.text)) {
      sawSeventyFive = true
      // 环形读数与圆弧偏移来自同一帧，确认环形确实随百分比绘制。
      ringLabelText = snap.label
      ringDashOffset = snap.offset
    }
  }

  check('进度先显示到 75%（running 阶段）', sawSeventyFive)
  check('环形进度随百分比绘制', /75%/.test(ringLabelText) && Number(ringDashOffset) > 0, `label=${ringLabelText} offset=${ringDashOffset}`)
  check('读到 idle 后进入重启收尾（发起探活 ping）', pingCalls > 0, `ping=${pingCalls}`)
  check('浮层不再停在 75% 下载态', !/正在下载更新包/.test(overlayText))
  check('浮层显示更新已完成', /更新已完成|正在刷新|已安装/.test(overlayText), overlayText.slice(-60))
  const doneSteps = await page.locator('#gb-update-overlay .gb-update-step.is-done').count().catch(() => 0)
  check('步骤条推进到全部完成', doneSteps === 4, `done=${doneSteps}`)
  const closeAfterDone = await page.locator('#gb-update-overlay-close').count()
  check('完成态也无按钮', closeAfterDone === 0)

  await ctx.close()
} catch (err) {
  console.error('E2E 异常:', String(err).split('\n')[0])
  check('脚本执行无异常', false)
} finally {
  await browser.close()
}

const passed = results.filter((r) => r.ok).length
console.log(`\n结果 ${passed}/${results.length}`)
process.exit(passed === results.length ? 0 : 1)
