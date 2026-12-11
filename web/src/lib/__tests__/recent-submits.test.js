import { beforeEach, describe, expect, it } from 'vitest'
import { noteRecentSubmit, findRecentSubmit, findRecentName, findRecentDuplicate } from '../recent-submits.js'

describe('本机最近提交查重', () => {
  beforeEach(() => sessionStorage.clear())

  it('10 分钟内同名同额能命中，金额不同不命中', () => {
    noteRecentSubmit('张三', 300)
    expect(findRecentSubmit('张三', 300)).toBeTruthy()
    expect(findRecentSubmit('张三', 500)).toBeUndefined()
  })

  it('2 分钟内同名即可命中', () => {
    noteRecentSubmit('李四', 100)
    expect(findRecentName('李四')).toBeTruthy()
  })

  it('不同家庭/账簿之间不互相误报', () => {
    noteRecentSubmit('王五', 200, 'fam_a:evt_1')
    expect(findRecentSubmit('王五', 200, 'fam_a:evt_1')).toBeTruthy()
    expect(findRecentSubmit('王五', 200, 'fam_b:evt_1')).toBeUndefined()
    expect(findRecentName('王五', 'fam_a:evt_2')).toBeUndefined()
  })

  it('重复提示优先匹配同名同电话，也覆盖同名同额', () => {
    noteRecentSubmit('赵六', 500, 'fam_a:evt_1', { phone: '13800000000' })
    expect(findRecentDuplicate({ name: '赵六', phone: '13800000000', amount: 800 }, 'fam_a:evt_1')).toBeTruthy()
    expect(findRecentDuplicate({ name: '赵六', amount: 500 }, 'fam_a:evt_1')).toBeTruthy()
    expect(findRecentDuplicate({ name: '赵六', phone: '13900000000', amount: 800 }, 'fam_a:evt_1')).toBeNull()
  })
})
