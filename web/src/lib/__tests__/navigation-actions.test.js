import { beforeEach, describe, expect, it, vi } from 'vitest'

const bootstrapMocks = vi.hoisted(() => ({
  showTemplates: vi.fn(),
  showSetup: vi.fn(),
  showHome: vi.fn(),
  loadEvents: vi.fn(),
  startSession: vi.fn(),
  endSession: vi.fn(),
}))

vi.mock('../../bootstrap.js', () => bootstrapMocks)

let api
let state
let modal
let actions

// 每次用例前重置模块注册表并重新导入，确保 bootstrap 假实现一定生效。
// 全量测试关闭了文件隔离（isolate: false），若别的测试文件先加载过真实的
// bootstrap.js / actions.js，静态导入会直接绑定真实实现，断言就会偶发失败。
// 写法与 draft-sync.test.js 保持一致。
beforeEach(async () => {
  vi.restoreAllMocks()
  vi.resetModules()
  Object.values(bootstrapMocks).forEach((mock) => mock.mockClear())
  api = (await import('../api.js')).api
  state = (await import('../../store.js')).state
  modal = (await import('../modal.js')).modal
  actions = await import('../actions.js')
  state.currentEvent = null
  state.currentPassword = null
  state.homeCategory = 'red'
  localStorage.setItem('giftbook_category', 'red')
})

// 创建可手动完成或拒绝的异步测试控制器。
function deferred() {
  let resolve
  const promise = new Promise((ok) => { resolve = ok })
  return { promise, resolve }
}

describe('打开账簿竞态', () => {
  it('快速点击两本账簿时，晚返回的旧请求不会覆盖新选择', async () => {
    const first = deferred()
    const second = deferred()
    vi.spyOn(api, 'getEvent').mockImplementation((id) => (
      id === 'first' ? first.promise : second.promise
    ))

    const openFirst = actions.openEvent('first')
    const openSecond = actions.openEvent('second')
    second.resolve({ success: true, data: { id: 'second', name: '第二本', hasPassword: false } })
    await openSecond

    first.resolve({ success: true, data: { id: 'first', name: '第一本', hasPassword: false } })
    await openFirst

    expect(state.currentEvent?.id).toBe('second')
    expect(bootstrapMocks.startSession).toHaveBeenCalledOnce()
  })
})

describe('首页分类切换', () => {
  it('切换分类时结束当前账簿会话，只改变浏览范围', async () => {
    state.currentEvent = { id: 'red-ledger', category: 'red' }
    state.currentPassword = 'secret'

    actions.switchCategory('custom')

    expect(modal.title).toBe('切换分类')
    expect(modal.body.html).toContain('不会把当前账簿带入新分类')
    const confirm = modal.actions.find((action) => action.text === '确定')
    expect(confirm).toBeTruthy()

    await confirm.handler()

    expect(bootstrapMocks.endSession).toHaveBeenCalledOnce()
    expect(state.homeCategory).toBe('custom')
    expect(localStorage.getItem('giftbook_category')).toBe('custom')
    expect(bootstrapMocks.loadEvents).toHaveBeenCalledOnce()
  })
})
