// 记账页主界面：录入、礼簿渲染、汇总、工具栏。
import { reactive } from 'vue'
import { state as st } from '../store.js'
import { pageOffsetFor, pageSizeAt, totalPagesFor, DEFAULT_PER_PAGE } from './page-size.js'
import { copyOf } from './content.js'
import { amountToChinese, formatCurrency, escapeHtml } from './crypto.js'
import { hasReturned } from './return-gift.js'
import { recentEntry } from './recent-entry.js'
import {
  submitGift, submitBlank, fillBlank, insertBlankBefore, insertBlankAfter, deleteBlank, openGiftDetails, runSearch, flushQueue, showQueueModal,
  openStats, openExport, openPrint, openSettings, openOcr, toggleLedgerLock,
  showQrDialog, batchNote,
} from './ledger-actions.js'

const ITEMS_PER_PAGE = DEFAULT_PER_PAGE
const PAYMENT_TYPES = ['现金', '支付宝', '微信', '其他']
// 关系分组用于「哪类人送了多少」，空值统一按「未分类」处理，兼容旧记录。
export { RELATION_OPTIONS, RELATION_FALLBACK } from './content.js'

// 录入表单状态放在模块级 reactive 里，切换页面后仍保留半填内容。
export const entry = reactive({ name: '', amount: '', phone: '', type: '现金', remarks: '', relation: '' })

// 清空录入表单并恢复默认收款方式。
export function resetEntry() {
  entry.name = ''
  entry.amount = ''
  entry.phone = ''
  entry.type = '现金'
  entry.remarks = ''
  entry.relation = ''
}

export const PAYMENT_OPTIONS = PAYMENT_TYPES
export { ITEMS_PER_PAGE }

// 返回指定页对应的礼金切片。
export function pageItems(gifts = st.gifts, page = st.currentPage) {
  const offset = pageOffsetFor(page, gifts.length)
  const size = pageSizeAt(page)
  return gifts.slice(offset, offset + size)
}

// 根据礼金总数和每页行数计算总页数。
export function totalPages(gifts = st.gifts) {
  return totalPagesFor(gifts.length)
}

// computeStats 统一由 stats-core.js 提供（主界面与统计弹窗共用同一口径）。

// 把金额输入转换为中文大写预览，非法输入返回空文本。
export function amountPreview(value) {
  const text = String(value ?? '').trim()
  const amount = Number(text)
  // 0 是合法金额：手动输入 0 时就显示「零元整」，只有留空才提示输入。
  return !text || !Number.isFinite(amount) ? '输入金额后显示大写' : `大写：${amountToChinese(amount)}`
}

// 判断礼金记录的录入时间是否晚于账簿结束时间。
export function isLateGift(gift) {
  const data = gift?.data
  if (!data) return false
  if (data.late === true) return true
  if (data.late === false) return false
  const ev = st.currentEvent
  const at = data.timestamp ? new Date(data.timestamp).getTime() : NaN
  if (!ev || !Number.isFinite(at)) return false
  const start = ev.startDateTime ? new Date(ev.startDateTime).getTime() : NaN
  const end = ev.endDateTime ? new Date(ev.endDateTime).getTime() : NaN
  if (!Number.isFinite(start) || !Number.isFinite(end)) return false
  return at < start || at > end
}

// 刚录入的那一格加一次高亮，让「记进去了」在礼簿上看得见。
// 为最近录入的礼金行返回高亮样式类。
function newCls(index) {
  return recentEntry.index >= 0 && recentEntry.index === index ? ' is-new' : ''
}

// 渲染礼簿中的姓名单元格及空白占位状态。
function nameCell(gift, index) {
  if (!gift?.data) return `<div class="book-cell name-cell is-empty" data-gift-index="${index}"></div>`
  const data = gift.data
  if (data.kind === 'blank') {
    return `<div class="book-cell name-cell is-blank" data-gift-index="${index}" title="这一行已跳过，点击可补录"><span class="blank-mark">跳过</span></div>`
  }
  const modified = Array.isArray(data.history) && data.history.length > 0
  const chars = Array.from(String(data.name ?? ''))
  const shown = chars.slice(0, 24)
  const len = shown.length > 3 ? 'long' : String(shown.length)
  const nameHtml = shown.map((ch) => `<span>${escapeHtml(ch)}</span>`).join('') + (chars.length > shown.length ? '<span>…</span>' : '')
  // 格子只放一条标记，按优先级取：已回礼 > 已备注 > 已修改 > 待同步。
  const markCandidates = [
    hasReturned(data) ? '<p class="mark-returned">*已回礼</p>' : '',
    data.remarks ? '<p>*已备注</p>' : '',
    modified ? '<p>*已修改</p>' : '',
    gift.pending ? '<p class="mark-pending">*待同步</p>' : '',
  ].filter(Boolean)
  const marks = `<div class="mark">${markCandidates[0] || ''}</div>`
  const late = isLateGift(gift) ? '<div class="late-mark">*补录</div>' : ''
  const tip = modified
    ? `${data.name} · 已修改 ${data.history.length} 次，最后一次 ${new Date(data.updatedAt || data.timestamp).toLocaleString('zh-CN')}`
    : `${data.name} · 录入于 ${new Date(data.timestamp).toLocaleString('zh-CN')}`
  return `<div class="book-cell name-cell${newCls(index)}" data-gift-index="${index}" title="${escapeHtml(tip)}">${late}<div class="name${String(data.name).length > 4 ? ' scale' : ''}" data-len="${len}" style="--name-chars:${shown.length + (chars.length > shown.length ? 1 : 0)}">${nameHtml}</div>${marks}</div>`
}

// 渲染礼簿中的金额单元格及回礼状态。
function amountCell(gift, index) {
  if (!gift?.data) return `<div class="book-cell amount-cell is-empty" data-gift-index="${index}"></div>`
  if (gift.data.kind === 'blank') {
    return `<div class="book-cell amount-cell is-blank" data-gift-index="${index}"><span class="blank-mark">—</span></div>`
  }
  const chinese = amountToChinese(gift.data.amount)
  const cnClass = chinese.length > 18 ? ' scale tiny' : chinese.length > 8 ? ' scale' : ''
  // 按格式化后的文字宽度判断缩放：10000 只有 5 位，但显示成 ¥10,000.00 会顶到隔壁格子。
  const numeric = formatCurrency(gift.data.amount)
  const numClass = numeric.length > 11 ? ' tiny' : numeric.length > 7 ? ' scale' : ''
  return `<div class="book-cell amount-cell${newCls(index)}" data-gift-index="${index}"><div class="amount-chinese${cnClass}" style="--amount-chars:${chinese.length}">${chinese}</div><div class="amount-numeric${numClass}">${numeric}</div></div>`
}

// 生成当前页礼簿的表格行和封面信息 HTML。
export function bookMarkup(currentItems = null) {
  const copy = copyOf(st.currentEvent, st.homeCategory)
  // 整本簿子还没有任何记录时，不铺满一屏空网格——只留一行提示，等第一笔录入。
  if (!st.gifts.length) return ''
  // MainScreen 已经算过当前页；传入时复用，避免同一帧重复分页和建新数组。
  const items = currentItems || pageItems()
  const rows = { name: [], type: [], amount: [] }
  const size = pageSizeAt(st.currentPage)
  const offset = pageOffsetFor(st.currentPage, st.gifts.length)
  for (let i = 0; i < size; i += 1) {
    const gift = items[i]
    const index = offset + i
    rows.name.push(nameCell(gift, index))
    // 空白列不重复印「贺礼」：整页 12 列有 9 列是空的时，重复文字会把视线拉散。
    rows.type.push(`<div class="book-cell type-cell${gift?.data ? '' : ' is-empty'}">${gift?.data ? escapeHtml(copy.bookType) : ''}</div>`)
    rows.amount.push(amountCell(gift, index))
  }
  return `<div class="gift-book-row">${rows.name.join('')}</div><div class="gift-book-row flex-1">${rows.type.join('')}</div><div class="gift-book-row">${rows.amount.join('')}</div>`
}

export { computeStats } from './stats-core.js'

export {
  submitGift, submitBlank, fillBlank, insertBlankBefore, insertBlankAfter, deleteBlank, openGiftDetails, runSearch, flushQueue, showQueueModal,
  openStats, openExport, openPrint, openSettings, openOcr, toggleLedgerLock,
  showQrDialog, batchNote,
}
