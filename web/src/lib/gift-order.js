// 礼簿顺序：按「原始登记时间」升序，绝不因后续修改（回礼 / 纠错 / 备注）而改变。
//
// 历史坑：旧版本 updateWithHistory 会把 data.timestamp 改成当前时间，
// 而列表按 timestamp 排序，导致改一次回礼就跳到最后。这里优先取
// 第一次修改快照里的 timestamp（即最早可追溯的原始登记时间）。
// 返回礼金用于稳定排序的实际登记时间。
export function registeredAtOf(gift) {
  const data = gift?.data || {}
  const first = Array.isArray(data.history) && data.history.length
    ? data.history[0]?.snapshot?.timestamp
    : ''
  const parsed = Date.parse(first || data.timestamp || '')
  return Number.isFinite(parsed) ? parsed : NaN
}

// 按登记时间比较两笔礼金，时间相同时按 ID 保持稳定顺序。
export function compareGiftsByRegistration(a, b) {
  const ta = registeredAtOf(a)
  const tb = registeredAtOf(b)
  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb
  // 缺时间的排在后面；都缺时用 id 兜底，保证每次排序结果一致。
  if (Number.isFinite(ta) !== Number.isFinite(tb)) return Number.isFinite(ta) ? -1 : 1
  return String(a?.id ?? '').localeCompare(String(b?.id ?? ''))
}

// 预计算排序键后一次排序：1000 条时只做 1000 次 Date.parse，
// 而不是比较函数里的约 10000 次×2。
// 返回按登记时间排序后的礼金副本。
export function sortGiftsByRegistration(list) {
  return list
    .map((gift, index) => ({ gift, index, ts: registeredAtOf(gift) }))
    .sort((a, b) => {
      const aOk = Number.isFinite(a.ts)
      const bOk = Number.isFinite(b.ts)
      if (aOk && bOk && a.ts !== b.ts) return a.ts - b.ts
      if (aOk !== bOk) return aOk ? -1 : 1
      return a.index - b.index
    })
    .map((entry) => entry.gift)
}
