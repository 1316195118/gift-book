import { beforeEach, describe, expect, it, vi } from 'vitest'

// 载入一套隔离的启动模块，并返回需要断言的状态、接口和弹窗对象。
async function harness() {
  const { state } = await import('../../store.js')
  const { api, ApiError } = await import('../api.js')
  const bootstrap = await import('../../bootstrap.js')
  const { modal } = await import('../modal.js')
  return { state, api, ApiError, bootstrap, modal }
}

// 断言账簿列表读取过程中没有弹出阻塞窗口。
function expectNoBlockingModal(modal, state) {
  expect(modal.open).toBe(false)
  expect(state.eventsLoading).toBe(false)
  expect(state.eventsLoaded).toBe(true)
}

beforeEach(() => {
  vi.restoreAllMocks()
  vi.resetModules()
  localStorage.clear()
  sessionStorage.clear()
})

describe('账簿列表加载失败的处理', () => {
  it('服务器出错时写入首页内联提示，不再弹出阻塞弹窗', async () => {
    const { state, api, ApiError, bootstrap, modal } = await harness()
    state.eventsError = ''
    vi.spyOn(api, 'listEvents').mockRejectedValue(new ApiError('server error', { code: 'REJECT', status: 500 }))

    const result = await bootstrap.loadEvents()

    expect(result).toEqual({})
    expect(state.eventsError).toBe('账簿列表暂时没读到，请稍后重试。')
    expectNoBlockingModal(modal, state)
  })

  it('重新加载成功后清除错误提示并写回账簿列表', async () => {
    const { state, api, ApiError, bootstrap } = await harness()
    const listEvents = vi.spyOn(api, 'listEvents')
      .mockRejectedValueOnce(new ApiError('server error', { code: 'REJECT', status: 500 }))
      .mockResolvedValueOnce({ success: true, data: { e1: { id: 'e1', name: '婚宴' } } })

    await bootstrap.loadEvents()
    expect(state.eventsError).not.toBe('')

    await bootstrap.loadEvents()
    expect(state.eventsError).toBe('')
    expect(state.cachedEvents).toEqual({ e1: { id: 'e1', name: '婚宴' } })
    expect(listEvents).toHaveBeenCalledTimes(2)
  })

  it('服务器要求选择家庭时打开家庭门，不弹错误框', async () => {
    const { state, api, ApiError, bootstrap, modal } = await harness()
    state.familyGate = false
    state.eventsError = ''
    vi.spyOn(api, 'listEvents').mockRejectedValue(new ApiError('请选择家庭并输入访问码', { code: 'FAMILY_REQUIRED', status: 401 }))

    const result = await bootstrap.loadEvents()

    expect(result).toEqual({})
    expect(state.familyGate).toBe(true)
    expect(state.eventsError).toBe('')
    expectNoBlockingModal(modal, state)
  })

  it('未登录时保持静默，不写错误提示', async () => {
    const { state, api, ApiError, bootstrap, modal } = await harness()
    state.eventsError = ''
    vi.spyOn(api, 'listEvents').mockRejectedValue(new ApiError('未登录或登录已过期', { code: 'UNAUTHORIZED', status: 401 }))

    await bootstrap.loadEvents()

    expect(state.eventsError).toBe('')
    expectNoBlockingModal(modal, state)
  })

  it('断网但本机有缓存时继续显示缓存并标记离线', async () => {
    const { state, api, ApiError, bootstrap, modal } = await harness()
    localStorage.setItem('giftbook_offline_cache.v2:default', JSON.stringify({
      events: { e1: { id: 'e1', name: '寿宴' } },
      ledgers: {},
    }))
    vi.spyOn(api, 'listEvents').mockRejectedValue(new ApiError('网络连接失败', { code: 'NETWORK' }))

    const result = await bootstrap.loadEvents()

    expect(result).toEqual({ e1: { id: 'e1', name: '寿宴' } })
    expect(state.offlineMode).toBe(true)
    expect(state.eventsError).toBe('')
    expectNoBlockingModal(modal, state)
  })
})
