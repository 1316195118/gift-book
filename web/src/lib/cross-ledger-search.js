// 跨账簿查询只在浏览器内处理已解密记录，服务端始终只接收密文。

// 规范化姓名、电话和备注的检索文本。
export function normalizeSearchText(value) {
  return String(value || '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('zh-CN')
}

// 把金额输入解析为闭区间；空值表示不限。
export function parseCrossAmount(minText, maxText) {
  // 单个金额框按十进制数字解析，非法内容用 NaN 阻断查询。
  const parse = (value) => {
    const raw = String(value || '').trim()
    if (!raw) return null
    const number = Number(raw)
    return Number.isFinite(number) && number >= 0 ? number : NaN
  }
  const min = parse(minText)
  const max = parse(maxText)
  return { min, max, valid: !Number.isNaN(min) && !Number.isNaN(max) }
}

// 按姓名、电话、备注、金额、关系、方式与日期筛选跨账簿记录。
export function searchCrossLedger(records = [], filters = {}) {
  const term = normalizeSearchText(filters.text)
  const amount = parseCrossAmount(filters.minAmount, filters.maxAmount)
  if (!amount.valid) return []
  const from = filters.from ? new Date(`${filters.from}T00:00:00`).getTime() : null
  const to = filters.to ? new Date(`${filters.to}T23:59:59.999`).getTime() : null
  return records.filter((record) => {
    const data = record?.data
    if (!data || data.kind === 'blank') return false
    const amountValue = Number(data.amount) || 0
    if (amount.min !== null && amountValue < amount.min) return false
    if (amount.max !== null && amountValue > amount.max) return false
    if (filters.relation && String(data.relation || '') !== filters.relation) return false
    if (filters.type && String(data.type || '') !== filters.type) return false
    const at = new Date(data.timestamp || record.createdAt || 0).getTime()
    if (from !== null && Number.isFinite(at) && at < from) return false
    if (to !== null && Number.isFinite(at) && at > to) return false
    if (!term) return true
    return [data.name, data.phone, data.remarks, data.relation, data.type, record.eventName]
      .some((value) => normalizeSearchText(value).includes(term))
  }).sort((left, right) => {
    const leftAt = String(left.data?.timestamp || left.createdAt || '')
    const rightAt = String(right.data?.timestamp || right.createdAt || '')
    return rightAt.localeCompare(leftAt)
  })
}
