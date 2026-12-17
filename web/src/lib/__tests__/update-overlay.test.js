import { describe, expect, it } from 'vitest'
import { progressRingMarkup, stageToStep, UPDATE_STEPS } from '../update-overlay.js'

describe('更新进度四段步骤条', () => {
  it('步骤条固定为检查/下载/校验/安装四段', () => {
    expect(UPDATE_STEPS.map((s) => s.key)).toEqual(['checking', 'downloading', 'verifying', 'installing'])
    expect(UPDATE_STEPS.map((s) => s.label)).toEqual(['检查版本', '下载安装包', '安全校验', '安装并重启'])
  })

  it('提交请求阶段落在第 1 段（检查版本）', () => {
    expect(stageToStep({ state: 'running', stage: 'checking' })).toBe(0)
    expect(stageToStep({ state: 'running', stage: '' })).toBe(0)
  })

  it('preparing 与 downloading 落在第 2 段（下载安装包）', () => {
    expect(stageToStep({ state: 'running', stage: 'preparing' })).toBe(1)
    expect(stageToStep({ state: 'running', stage: 'downloading', percent: 75 })).toBe(1)
  })

  it('installing 与 complete 推进到最后一段', () => {
    expect(stageToStep({ state: 'running', stage: 'installing' })).toBe(2)
    expect(stageToStep({ state: 'running', stage: 'complete' })).toBe(4)
  })

  it('成功或失败都收尾到全部完成', () => {
    expect(stageToStep({ state: 'succeeded' })).toBe(4)
    expect(stageToStep({ state: 'failed' })).toBe(4)
  })

  it('无任务时为检查版本起点', () => {
    expect(stageToStep(null)).toBe(0)
  })
})

describe('更新进度环形', () => {
  it('百分比映射为圆弧偏移，中心显示同一读数', () => {
    const html = progressRingMarkup(75, 'running')
    expect(html).toContain('更新进度 75%')
    expect(html).toContain('>75%<')
    // 周长 2πr；75% 时应剩余约 1/4 周长的偏移。
    const offsetMatch = html.match(/stroke-dashoffset="([\d.]+)"/)
    expect(offsetMatch).not.toBeNull()
    const circumference = 2 * Math.PI * 16
    expect(Number(offsetMatch[1])).toBeCloseTo(circumference * 0.25, 1)
  })

  it('百分比被夹在 0–100 之间', () => {
    expect(progressRingMarkup(-20)).toContain('更新进度 0%')
    expect(progressRingMarkup(180)).toContain('更新进度 100%')
  })

  it('完成态不画进度弧，中心改为对勾', () => {
    const done = progressRingMarkup(100, 'succeeded')
    expect(done).not.toContain('gb-update-ring-value')
    expect(done).toContain('>✓<')
    expect(done).toContain('is-settled')
    const failed = progressRingMarkup(50, 'failed')
    expect(failed).toContain('>!<')
  })
})

describe('更新失败态关闭出口', () => {
  it('整卡重绘为失败态后，关闭按钮仍能关掉浮层并回调一次', async () => {
    const { openUpdateOverlay, finishUpdateOverlay, isUpdateOverlayOpen } = await import('../update-overlay.js')
    document.body.innerHTML = ''
    let closed = 0
    openUpdateOverlay({ state: 'running', stage: 'downloading', version: '9.9.9', current: '1.0.0', percent: 40 }, () => { closed += 1 })
    expect(isUpdateOverlayOpen()).toBe(true)
    finishUpdateOverlay({ state: 'failed', stage: 'checking', version: '9.9.9', error: '仅站点管理员可以更新程序' })
    const btn = document.getElementById('gb-update-overlay-close')
    expect(btn).not.toBeNull()
    btn.click()
    expect(isUpdateOverlayOpen()).toBe(false)
    expect(document.getElementById('gb-update-overlay')?.innerHTML).toBe('')
    expect(closed).toBe(1)
    document.body.innerHTML = ''
  })

  it('运行态不渲染关闭按钮，重绘后也不会凭空多出关闭出口', async () => {
    const { openUpdateOverlay, paintUpdateOverlay, finishUpdateOverlay } = await import('../update-overlay.js')
    document.body.innerHTML = ''
    openUpdateOverlay({ state: 'running', stage: 'downloading', version: '9.9.9', percent: 10 })
    expect(document.getElementById('gb-update-overlay-close')).toBeNull()
    paintUpdateOverlay({ state: 'running', stage: 'downloading', version: '9.9.9', percent: 60 })
    expect(document.getElementById('gb-update-overlay-close')).toBeNull()
    finishUpdateOverlay({ state: 'succeeded', stage: 'complete', version: '9.9.9', percent: 100 })
    expect(document.getElementById('gb-update-overlay-close')).toBeNull()
    document.body.innerHTML = ''
  })
})
