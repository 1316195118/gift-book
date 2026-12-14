// 异常核对队列：完全从浏览器已解密的礼金推导，不向服务端发送姓名或检索词。
// “已核对”按记录版本保存在本机；金额、备注或 OCR 信息再次变化时会重新出现。
import { toCents } from './stats-core.js'

export const REVIEW_TYPES = {
  same_amount: { label: '同名同额', severity: 'high' },
  same_name: { label: '同名多笔', severity: 'medium' },
  large_amount: { label: '大额礼金', severity: 'medium' },
  non_round_amount: { label: '非整十金额', severity: 'low' },
  small_amount: { label: '金额偏小', severity: 'low' },
  ocr_low: { label: 'OCR 低置信度', severity: 'high' },
  no_note: { label: '同名未备注', severity: 'low' },
}

const SMALL_AMOUNT_CENTS = 1000

// 生成当前家庭与账簿的复核记录键。
const reviewKey = (eventId) => `gb-review-done:${String(eventId || 'default')}`
// 生成单个复核问题的稳定标识。
const issueId = (item) => item.issues.map((issue) => issue.code).sort().join(',')
// 生成用于去重的礼金身份键。
const identityKey = (data) => `${String(data?.name || '').trim()}\u0000${String(data?.remarks || '').trim()}`

// 生成能反映记录内容变化的复核签名。
export function reviewSignature(gift, issues = []) {
  const data = gift?.data || {}
  const version = [
    gift?.id,
    gift?.updatedAt || gift?.createdAt || '',
    data.updatedAt || '',
    Array.isArray(data.history) ? data.history.length : 0,
    data.ocrConfidence ?? '',
    Array.isArray(data.ocrWarnings) ? data.ocrWarnings.join('|') : '',
    issueId({ issues }).replace('same_amount,same_name', 'same_name,same_amount'),
  ].join('::')
  // 32 位 FNV-1a 只用于本机版本比对，不保存姓名或金额明文。
  let hash = 0x811c9dc5
  for (let index = 0; index < version.length; index += 1) {
    hash ^= version.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(36)
}

// 扫描重复金额、同名多额、大额等异常，生成待人工确认的复核队列。
export function buildReviewQueue(gifts = [], options = {}) {
  const largeAmount = Math.max(1, Number(options.largeAmount) || 5000)
  const largeCents = toCents(largeAmount)
  const rows = gifts
    .map((gift, giftIndex) => ({ gift, giftIndex, data: gift?.data }))
    .filter(({ data }) => data && data.kind !== 'blank' && String(data.name || '').trim())
  // 先按身份聚合笔数和金额频次：同名几十上百笔时也不必为每一笔重新扫一遍同组。
  const groups = new Map()
  rows.forEach((row) => {
    const key = identityKey(row.data)
    let group = groups.get(key)
    if (!group) {
      group = { count: 0, amounts: new Map() }
      groups.set(key, group)
    }
    group.count += 1
    const cents = toCents(row.data.amount)
    group.amounts.set(cents, (group.amounts.get(cents) || 0) + 1)
  })

  const items = rows.map(({ gift, giftIndex, data }) => {
    const issues = []
    const group = groups.get(identityKey(data))
    const amountCents = toCents(data.amount)
    const sameAmountCount = group?.amounts.get(amountCents) || 0
    const sameCount = group?.count || 0
    const distinctAmounts = group?.amounts.size || 0
    if (sameAmountCount > 1) issues.push({ code: 'same_amount', ...REVIEW_TYPES.same_amount })
    else if (sameCount > 1 && distinctAmounts > 1) issues.push({ code: 'same_name', ...REVIEW_TYPES.same_name })
    if (amountCents >= largeCents) issues.push({ code: 'large_amount', ...REVIEW_TYPES.large_amount })
    if (amountCents <= SMALL_AMOUNT_CENTS) issues.push({ code: 'small_amount', ...REVIEW_TYPES.small_amount })
    else if (amountCents % 1000 !== 0) issues.push({ code: 'non_round_amount', ...REVIEW_TYPES.non_round_amount })
    if (
      (data.source === 'paper-ocr' && Number(data.ocrConfidence) < 0.85)
      || (Array.isArray(data.ocrWarnings) && data.ocrWarnings.length > 0)
    ) {
      issues.push({ code: 'ocr_low', ...REVIEW_TYPES.ocr_low })
    }
    if (sameCount > 1 && !String(data.remarks || '').trim()) issues.push({ code: 'no_note', ...REVIEW_TYPES.no_note })
    return {
      giftIndex,
      id: gift.id,
      signature: '',
      name: String(data.name).trim(),
      amount: Number(data.amount) || 0,
      timestamp: data.timestamp || '',
      issues,
    }
  }).filter((item) => item.issues.length)
    .map((item) => ({ ...item, signature: reviewSignature(gifts[item.giftIndex], item.issues) }))

  return items
}

// 读取当前账簿已人工复核的问题签名。
export function loadReviewed(eventId) {
  try {
    const value = JSON.parse(localStorage.getItem(reviewKey(eventId)) || '{}')
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  } catch {
    return {}
  }
}

// 保存当前账簿的已人工复核签名。
export function saveReviewed(eventId, signatures) {
  const limit = 1200
  const saved = { ...loadReviewed(eventId) }
  signatures.forEach((signature) => {
    if (signature) saved[signature] = Date.now()
  })
  const entries = Object.entries(saved).sort((a, b) => Number(b[1]) - Number(a[1])).slice(0, limit)
  try {
    localStorage.setItem(reviewKey(eventId), JSON.stringify(Object.fromEntries(entries)))
  } catch {
    /* 隐私模式或存储已满：本次仍可从界面移除，刷新后恢复提示 */
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('gb-review-change'))
}

// 清除当前账簿的全部人工复核标记。
export function clearReviewed(eventId) {
  try {
    localStorage.removeItem(reviewKey(eventId))
  } catch {
    /* 隐私模式下没有持久化数据可清理 */
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('gb-review-change'))
}

// 在本机记录一个问题已通过人工复核。
export function markReviewed(eventId, signatures) {
  saveReviewed(eventId, Array.isArray(signatures) ? signatures : [signatures])
}

// 过滤已经复核且内容未变化的问题。
export function filterReviewed(queue, eventId) {
  const reviewed = loadReviewed(eventId)
  return queue.filter((item) => !reviewed[item.signature])
}
