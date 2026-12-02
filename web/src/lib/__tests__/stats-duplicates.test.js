import { describe, it, expect } from 'vitest'
import { duplicateGroups } from '../stats.js'

// duplicateGroups 是统计面板「同名核对」的数据来源：纯函数，不碰 DOM。
// 这里只测聚合规则，界面部分交给 e2e。
// 构造满足测试约束的礼金记录。
const gift = (name, amount, remarks = '', extra = {}) => ({
  data: { name, amount, remarks, type: '现金', ...extra },
})

describe('duplicateGroups', () => {
  it('空列表返回空数组', () => {
    expect(duplicateGroups([])).toEqual([])
  })

  it('占位行与空姓名不参与分组', () => {
    const gifts = [
      gift('', 100),
      { data: { name: '张三', amount: 100, kind: 'blank', skippedAt: '2026-12-01T00:00:00Z' } },
      gift('李四', 200),
    ]
    expect(duplicateGroups(gifts)).toEqual([])
  })

  it('同名同备注才归为一组，并按出现次数降序', () => {
    const gifts = [
      gift('张三', 100),
      gift('张三', 200),
      gift('张三', 300),
      gift('李四', 100),
      gift('李四', 100),
      gift('王五', 500),
    ]
    const groups = duplicateGroups(gifts)
    expect(groups).toHaveLength(2)
    expect(groups[0]).toMatchObject({ name: '张三', hasRemarks: false })
    expect(groups[0].list).toHaveLength(3)
    expect(groups[1]).toMatchObject({ name: '李四' })
    expect(groups[1].list).toHaveLength(2)
  })

  it('同名但一笔有备注、一笔没备注时分开核对', () => {
    const gifts = [gift('张三', 100), gift('张三', 200, '代李四')]
    expect(duplicateGroups(gifts)).toEqual([]) // 各自只有一条，不算重复

    const withBoth = [
      gift('张三', 100),
      gift('张三', 120),
      gift('张三', 200, '代李四'),
      gift('张三', 300, '代李四'),
    ]
    const groups = duplicateGroups(withBoth)
    expect(groups).toHaveLength(2)
    expect(groups.map((g) => g.hasRemarks).sort()).toEqual([false, true])
  })

  it('金额缺失或非数字按 0 计入', () => {
    const gifts = [gift('张三', undefined), gift('张三', '一百')]
    const [group] = duplicateGroups(gifts)
    expect(group.list.map((item) => item.amount)).toEqual([0, 0])
  })
})
