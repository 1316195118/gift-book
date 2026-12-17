import { beforeEach, describe, expect, it, vi } from 'vitest'

// 搭建结簿归档下的礼金更新环境：返回可断言的 state 与 api 假实现。
async function harness() {
  const { state, NO_PASSWORD_KEY, LedgerCrypto } = await import('../../store.js')
  const { api, ApiError } = await import('../api.js')
  const actions = await import('../ledger-actions.js')
  state.currentPassword = NO_PASSWORD_KEY
  state.currentEvent = {
    id: 'red-archived',
    name: '结簿红事',
    category: 'red',
    archived: true,
    totalAmount: 100,
    hasPassword: false,
    startDateTime: '2026-01-01T00:00:00Z',
    endDateTime: '2027-01-01T00:00:00Z',
  }
  state.family = { id: 'fam', role: 'admin', canEdit: true }
  state.locked = false
  const cipher = LedgerCrypto.encrypt(JSON.stringify({ name: '甲', amount: 100, timestamp: '2026-01-02T00:00:00Z' }), NO_PASSWORD_KEY)
  state.gifts = [{
    id: 'g1',
    encryptedContent: cipher,
    data: {
      name: '甲',
      amount: 100,
      type: '现金',
      relation: '',
      remarks: '',
      timestamp: '2026-01-02T00:00:00Z',
      operator: '甲',
    },
  }]
  return { state, api, ApiError, actions }
}

beforeEach(() => {
  vi.restoreAllMocks()
  vi.resetModules()
  localStorage.clear()
  sessionStorage.clear()
  document.body.innerHTML = ''
})

describe('结簿归档后仍可登记回礼', () => {
  it('红事账簿带 returnOnly 的回礼写入放行，并在请求体带标记', async () => {
    const { api, actions } = await harness()
    const updateGift = vi.spyOn(api, 'updateGift').mockResolvedValue({ success: true, data: {} })

    const done = await actions.updateWithHistory(0, { returnRecords: [{ amount: 50, note: '', timestamp: '2026-02-01T00:00:00Z' }], returned: true, returnAmount: 50, returnedAt: '2026-02-01T00:00:00Z' }, '登记第 1 次回礼', { silent: true, returnOnly: true })

    expect(done).toBe(true)
    expect(updateGift).toHaveBeenCalledOnce()
    const body = updateGift.mock.calls[0][2]
    expect(body.returnOnly).toBe(true)
    expect(typeof body.ifMatch).toBe('string')
  })

  it('结簿后的普通纠错仍按只读拦截', async () => {
    const { api, actions } = await harness()
    const updateGift = vi.spyOn(api, 'updateGift').mockResolvedValue({ success: true, data: {} })

    const done = await actions.updateWithHistory(0, { name: '乙' }, '更正姓名', { silent: true })

    expect(done).toBe(false)
    expect(updateGift).not.toHaveBeenCalled()
  })

  it('白事账簿即使带 returnOnly 也仍按只读拦截', async () => {
    const { state, api, actions } = await harness()
    state.currentEvent = { ...state.currentEvent, category: 'white', theme: 'theme-solemn' }
    const updateGift = vi.spyOn(api, 'updateGift').mockResolvedValue({ success: true, data: {} })

    const done = await actions.updateWithHistory(0, { returnRecords: [] }, '撤销回礼', { silent: true, returnOnly: true })

    expect(done).toBe(false)
    expect(updateGift).not.toHaveBeenCalled()
  })

  it('结簿后的详情仍给出回礼入口，只读提示说明回礼可用', async () => {
    const { actions } = await harness()
    const { modal, closeModal } = await import('../modal.js')

    actions.openGiftDetails(0)

    const html = modal.body?.html || ''
    expect(modal.title).toContain('甲')
    expect(html).toContain('data-edit="return"')
    expect(html).toContain('仍可登记或撤销回礼')
    closeModal(true)
  })
})
