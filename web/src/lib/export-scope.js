// 导出范围：整本账簿 / 仅勾选的记录。
// Excel、PDF、Word 与回礼明细共用同一份选中集合，避免各格式口径不一致。
import { reactive } from 'vue'
import { state as st } from '../store.js'

export const exportScope = reactive({ mode: 'all', ids: [] })

// 清空导出范围筛选条件。
export function resetExportScope() {
  exportScope.mode = 'all'
  exportScope.ids = []
}

// 每次导出都重新取一次，避免选中某条后礼簿刷新导致引用失效。
// 按当前导出范围筛选礼金记录。
export function scopeGifts() {
  const all = Array.isArray(st.gifts) ? st.gifts : []
  if (exportScope.mode !== 'selected') return all
  const chosen = new Set(exportScope.ids.map(String))
  return all.filter((gift) => chosen.has(String(gift.id)))
}

// 汇总当前导出范围的筛选说明。
export function scopeInfo() {
  const total = Array.isArray(st.gifts) ? st.gifts.length : 0
  const count = scopeGifts().length
  return {
    active: exportScope.mode === 'selected',
    total,
    count,
    label: exportScope.mode === 'selected' ? `仅选中的 ${count} 条` : `整本账簿 ${total} 条`,
  }
}

// 返回当前导出范围为空时的提示。
export function scopeEmptyMessage() {
  return '当前导出范围内没有记录。请回到「导出 → 选择记录」重新勾选，或改用整本账簿。'
}
