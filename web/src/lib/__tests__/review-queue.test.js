import { beforeEach, describe, expect, it } from 'vitest'
import { buildReviewQueue, clearReviewed, filterReviewed, markReviewed } from '../review-queue.js'

// 构造满足测试约束的礼金记录。
const gift = (id, data) => ({ id, data: { kind: 'gift', type: '现金', ...data } })

describe('review queue', () => {
  beforeEach(() => localStorage.clear())

  it('marks same-name same-amount records and large amounts', () => {
    const queue = buildReviewQueue([
      gift('1', { name: '张三', amount: 6000, timestamp: '2026-01-01T00:00:00Z' }),
      gift('2', { name: '张三', amount: 6000, timestamp: '2026-01-02T00:00:00Z' }),
      gift('3', { name: '李四', amount: 100, timestamp: '2026-01-03T00:00:00Z' }),
    ])
    expect(queue).toHaveLength(2)
    expect(queue[0].issues.map((item) => item.code)).toContain('same_amount')
    expect(queue[0].issues.map((item) => item.code)).toContain('large_amount')
    expect(queue[0].issues.map((item) => item.code)).toContain('no_note')
  })

  it('detects low-confidence OCR even under the amount threshold', () => {
    const queue = buildReviewQueue([
      gift('1', {
        name: '王五',
        amount: 100,
        timestamp: '2026-01-01T00:00:00Z',
        source: 'paper-ocr',
        ocrConfidence: 0.61,
        ocrWarnings: ['姓名与金额距离较远'],
      }),
    ])
    expect(queue[0].issues.map((item) => item.code)).toEqual(['ocr_low'])
  })

  it('flags non-round amounts and amounts at or below ten yuan', () => {
    const queue = buildReviewQueue([
      gift('1', { name: '张三', amount: 208, timestamp: '2026-01-01T00:00:00Z' }),
      gift('2', { name: '周八', amount: 208.5, timestamp: '2026-01-01T00:00:00Z' }),
      gift('3', { name: '李四', amount: 10, timestamp: '2026-01-01T00:00:00Z' }),
      gift('4', { name: '王五', amount: 1, timestamp: '2026-01-01T00:00:00Z' }),
      gift('5', { name: '赵六', amount: 200, timestamp: '2026-01-01T00:00:00Z' }),
      gift('6', { name: '陈七', amount: 500, timestamp: '2026-01-01T00:00:00Z' }),
    ])

    expect(queue.map((item) => [item.amount, item.issues.map((issue) => issue.code)])).toEqual([
      [208, ['non_round_amount']],
      [208.5, ['non_round_amount']],
      [10, ['small_amount']],
      [1, ['small_amount']],
    ])
  })

  it('separates same-name records when their remarks differ', () => {
    const queue = buildReviewQueue([
      gift('1', { name: '张三', amount: 200, remarks: '同事', timestamp: '2026-01-01T00:00:00Z' }),
      gift('2', { name: '张三', amount: 200, remarks: '', timestamp: '2026-01-01T00:00:00Z' }),
      gift('3', { name: '张三', amount: 300, remarks: '邻居', timestamp: '2026-01-01T00:00:00Z' }),
    ])

    expect(queue).toEqual([])
  })

  it('uses a non-plaintext signature that changes with record version', () => {
    const first = buildReviewQueue([gift('id-secret', { name: '张三', amount: 5000, timestamp: '2026-01-01T00:00:00Z' })])[0]
    const second = buildReviewQueue([{ ...gift('id-secret', { name: '张三', amount: 5000, timestamp: '2026-01-01T00:00:00Z' }), updatedAt: '2026-02-01T00:00:00Z' }])[0]
    expect(first.signature).not.toContain('张三')
    expect(first.signature).not.toBe(second.signature)
  })

  it('filters reviewed versions and ignores blanks', () => {
    const queue = buildReviewQueue([
      gift('1', { name: '张三', amount: 5000, timestamp: '2026-01-01T00:00:00Z' }),
      gift('2', { name: '', amount: 9999, kind: 'blank' }),
    ])
    expect(queue).toHaveLength(1)
    markReviewed('event-1', queue[0].signature)
    expect(filterReviewed(queue, 'event-1')).toEqual([])
    clearReviewed('event-1')
    expect(filterReviewed(queue, 'event-1')).toHaveLength(1)
  })

  // 同身份改成先聚合再判断，但结论必须和逐条扫描时完全一致。
  it('separates same-amount duplicates from same-name different amounts', () => {
    const queue = buildReviewQueue([
      gift('1', { name: '张三', amount: 200, remarks: '同事', timestamp: '2026-01-01T00:00:00Z' }),
      gift('2', { name: '张三', amount: 200, remarks: '同事', timestamp: '2026-01-02T00:00:00Z' }),
      gift('3', { name: '李四', amount: 300, remarks: '邻居', timestamp: '2026-01-02T00:00:00Z' }),
      gift('4', { name: '李四', amount: 500, remarks: '邻居', timestamp: '2026-01-03T00:00:00Z' }),
    ])
    const codes = queue.map((item) => [item.name, item.amount, item.issues.map((issue) => issue.code)])
    expect(codes).toEqual([
      ['张三', 200, ['same_amount']],
      ['张三', 200, ['same_amount']],
      ['李四', 300, ['same_name']],
      ['李四', 500, ['same_name']],
    ])
  })

  it('keeps a large same-name ledger fast', () => {
    const gifts = Array.from({ length: 20000 }, (_, index) => gift(`g${index}`, {
      name: '张三',
      amount: 200 + index,
      timestamp: '2026-01-01T00:00:00Z',
    }))
    const started = performance.now()
    const queue = buildReviewQueue(gifts)
    const elapsed = performance.now() - started
    expect(queue).toHaveLength(20000)
    // 逐条重扫同组在这里约 4 亿次比较，正常机器也要数秒。
    expect(elapsed).toBeLessThan(1500)
  })
})
