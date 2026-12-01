import { describe, expect, it } from 'vitest'
import { stageToStep, UPDATE_STEPS } from '../update-overlay.js'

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
