import { describe, it, expect, beforeEach } from 'vitest'
import { state as st } from '../../store.js'
import { buildPrintPages } from '../printing.js'
import { pageSizeAt, totalPagesFor, pageOffsetFor, pageOfIndexFor } from '../page-size.js'

// 生成带时间戳与备注的测试礼金记录。
function makeGifts(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `g${i + 1}`,
    data: {
      name: `来宾${String(i + 1).padStart(3, '0')}`,
      amount: 100 + i,
      type: '现金',
      timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(),
      remarks: i % 10 === 0 ? `备注${i + 1}` : '',
    },
  }))
}

// 统计打印视图中明细页（含 .print-book-content 的页面）。
function ledgerPages(view) {
  return [...view.querySelectorAll('.print-page')].filter((page) => page.querySelector('.print-book-content'))
}

describe('打印分页按页段规则', () => {
  beforeEach(() => {
    localStorage.clear()
    st.homeCategory = 'festive'
    // 默认 12 行，第 1 页改 8 行、第 2 页起 10 行：30 条按规则是 [8,10,10,2] 四页，
    // 旧算法按默认 12 行硬除会算成 3 页，附录页码也会整体错位。
    st.currentEvent = {
      id: 'e1',
      name: '规则打印测试',
      startDateTime: '2026-11-16T10:00:00',
      endDateTime: '2026-11-17T22:00:00',
      template: '婚宴',
      perPage: 12,
      pageRules: [{ from: 1, to: 1, perPage: 8 }, { from: 2, to: 0, perPage: 10 }],
    }
    st.gifts = makeGifts(30)
  })

  it('明细页数与每页行数跟屏幕账页口径一致', () => {
    const view = buildPrintPages()
    const pages = ledgerPages(view)
    expect(pages.length).toBe(totalPagesFor(30))
    expect(pages.length).toBe(4)

    // 每页实际放入的记录数应与 pageSizeAt / pageOffsetFor 切出来的条数一致。
    const counts = pages.map((page) => page.querySelectorAll('.print-book-content .name-cell .name').length)
    const expected = [1, 2, 3, 4].map((page) => {
      const offset = pageOffsetFor(page, 30)
      return Math.min(pageSizeAt(page), 30 - offset)
    })
    expect(counts).toEqual(expected)
    expect(counts).toEqual([8, 10, 10, 2])
  })

  it('末页页脚页码与总计正确，附录索引按规则页码定位', () => {
    const view = buildPrintPages()
    const pageNumbers = [...view.querySelectorAll('.print-page-number')].map((el) => el.textContent.trim())
    expect(pageNumbers).toContain('第 4 / 4 页')

    // 第 21 条（index 20）按规则：第 1 页 8 条、第 2 页 10 条，累计 18 条，落在第 3 页第 3 位；
    // 旧算法按 12 行硬除会错写成第 2 页第 9 位。
    expect(pageOfIndexFor(20, 30)).toBe(3)
    expect(20 - pageOffsetFor(3, 30) + 1).toBe(3)
    expect(view.textContent).toContain('来宾021第3页第3位备注21')

    localStorage.setItem('giftbook_print_options.v1', JSON.stringify({ fontSize: 'normal', margin: 'normal', appendix: false }))
    const noAppendix = buildPrintPages()
    expect(noAppendix.textContent).not.toContain('附录')
  })
})
