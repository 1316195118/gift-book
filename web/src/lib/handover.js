// 现场交账计算只处理浏览器已解密礼金，不把各渠道实收金额发送到服务端明文。
import { computeStats } from './stats-core.js'

// 按现金、微信、支付宝和其他渠道汇总系统登记金额。
export function handoverSystemTotals(gifts = []) {
  const confirmed = gifts.filter((gift) => gift?.data && gift.data.kind !== 'blank' && !gift.pending)
  const stats = computeStats(confirmed)
  const byType = stats.byType || {}
  return {
    cash: Number(byType['现金']) || 0,
    wechat: Number(byType['微信']) || 0,
    alipay: Number(byType['支付宝']) || 0,
    other: Number(byType['其他']) || 0,
    total: Number(stats.totalAmount) || 0,
    count: Number(stats.recordCount) || 0,
  }
}

// 生成可加密保存的交账快照，并计算每个渠道和总金额差额。
export function buildHandoverSnapshot({ system, actual, operator = '', note = '', at = new Date().toISOString() }) {
  const cleanSystem = { cash: 0, wechat: 0, alipay: 0, other: 0, total: 0, count: 0, ...system }
  const cleanActual = { cash: 0, wechat: 0, alipay: 0, other: 0, ...actual }
  const actualTotal = ['cash', 'wechat', 'alipay', 'other'].reduce((sum, key) => sum + (Number(cleanActual[key]) || 0), 0)
  const channelDifference = {}
  ;['cash', 'wechat', 'alipay', 'other'].forEach((key) => {
    channelDifference[key] = Math.round(((Number(cleanActual[key]) || 0) - (Number(cleanSystem[key]) || 0)) * 100) / 100
  })
  return {
    version: 1,
    at,
    operator: String(operator || '').trim(),
    note: String(note || '').trim().slice(0, 1000),
    system: cleanSystem,
    actual: { ...cleanActual, total: Math.round(actualTotal * 100) / 100 },
    difference: {
      ...channelDifference,
      total: Math.round((actualTotal - (Number(cleanSystem.total) || 0)) * 100) / 100,
    },
  }
}

// 把差额转成易读结论；只描述数学结果，不自动判定责任。
export function handoverVerdict(difference) {
  const value = Number(difference) || 0
  if (Math.abs(value) < 0.005) return { state: 'matched', label: '账实一致' }
  return value > 0
    ? { state: 'over', label: `实收多 ${value.toFixed(2)} 元` }
    : { state: 'short', label: `实收少 ${Math.abs(value).toFixed(2)} 元` }
}
