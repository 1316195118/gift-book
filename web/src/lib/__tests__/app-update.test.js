import { describe, expect, it } from 'vitest'
import { progressOutcome, updateSizeLabel, updateVersionLabel, updateVersionMarkup } from '../app-update.js'

describe('程序更新展示格式', () => {
  it('版本号带不带 v 都只显示一个 v', () => {
    expect(updateVersionLabel('v2.4.43')).toBe('2.4.43')
    expect(updateVersionLabel('2.4.43')).toBe('2.4.43')
    expect(updateVersionLabel('  V2.4.44 ')).toBe('2.4.44')
  })

  it('下载大小按 KB / MB 展示', () => {
    expect(updateSizeLabel(512)).toBe('512 B')
    expect(updateSizeLabel(1536)).toBe('2 KB')
    expect(updateSizeLabel(8.4 * 1024 * 1024)).toBe('8.4 MB')
  })

  it('检查中、已是最新和检查失败时都持续显示当前版本', () => {
    expect(updateVersionMarkup({ current: '2.4.42', checking: true })).toContain('v2.4.42')
    expect(updateVersionMarkup({ current: '2.4.42', available: false })).toContain('当前版本')
    expect(updateVersionMarkup({ current: '2.4.41', error: '网络不可达' })).toContain('v2.4.41')
  })

  it('发现更新时同时显示当前版本和最新版本', () => {
    const html = updateVersionMarkup({ current: '2.4.42', version: 'v2.4.43', available: true })
    expect(html).toContain('v2.4.42')
    expect(html).toContain('可更新至 v2.4.43')
  })
})

describe('更新进度收尾判定', () => {
  it('running 继续轮询绘制，不提前收尾', () => {
    expect(progressOutcome({ state: 'running', stage: 'downloading', percent: 75 }, true)).toBe('running')
  })

  it('更新进行过之后的 idle 视为重启完成，不能再停在最后的进度上', () => {
    // 这正是「进度卡在 75%、实际已更新」的根因场景：新进程任务已清空返回 idle。
    expect(progressOutcome({ state: 'idle' }, true)).toBe('restarted')
  })

  it('重启窗口读不到进度也按重启完成处理', () => {
    expect(progressOutcome(null, true)).toBe('restarted')
  })

  it('明确终态 succeeded / failed 按服务端结论渲染', () => {
    expect(progressOutcome({ state: 'succeeded' }, true)).toBe('settled')
    expect(progressOutcome({ state: 'failed' }, true)).toBe('settled')
  })

  it('尚未开始更新的 idle 是空态，不该触发刷新', () => {
    expect(progressOutcome({ state: 'idle' }, false)).toBe('noop')
    expect(progressOutcome(null, false)).toBe('noop')
  })
})
