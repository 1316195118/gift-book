import { describe, expect, it } from 'vitest'
import { searchCrossLedger } from '../cross-ledger-search.js'
import { buildHandoverSnapshot, handoverVerdict } from '../handover.js'

describe('家庭内跨账簿查询', () => {
  const records = [
    { eventId: 'e1', eventName: '婚宴', data: { name: '张三', phone: '13800000000', amount: 500, remarks: '同学', relation: '朋友', type: '微信', timestamp: '2026-01-01T10:00:00Z' } },
    { eventId: 'e2', eventName: '寿宴', data: { name: '李四', phone: '13900000000', amount: 1200, remarks: '亲戚', relation: '亲属', type: '现金', timestamp: '2026-02-01T10:00:00Z' } },
  ]

  it('按电话、金额区间和关系组合筛选', () => {
    const result = searchCrossLedger(records, { text: '1380', minAmount: 300, maxAmount: 600, relation: '朋友' })
    expect(result).toHaveLength(1)
    expect(result[0].data.name).toBe('张三')
  })

  it('非法金额不返回误导性结果', () => {
    expect(searchCrossLedger(records, { minAmount: 'abc' })).toEqual([])
  })
})

describe('交账复核', () => {
  it('逐渠道计算差额与总差额', () => {
    const snapshot = buildHandoverSnapshot({
      system: { cash: 1000, wechat: 500, alipay: 300, other: 0, total: 1800, count: 8 },
      actual: { cash: 990, wechat: 500, alipay: 300, other: 10 },
      operator: '王会计',
      note: '两人复核',
      at: '2026-12-10T12:00:00Z',
    })
    expect(snapshot.actual.total).toBe(1800)
    expect(snapshot.difference.total).toBe(0)
    expect(snapshot.difference.cash).toBe(-10)
    expect(snapshot.difference.other).toBe(10)
    expect(handoverVerdict(snapshot.difference.total)).toMatchObject({ state: 'matched' })
  })

  it('实收不足时给出明确缺口', () => {
    expect(handoverVerdict(-25.5)).toEqual({ state: 'short', label: '实收少 25.50 元' })
  })
})
