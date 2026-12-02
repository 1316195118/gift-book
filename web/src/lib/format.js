// 与加密无关的通用格式化工具。
// 单独拆出来是为了让首屏只加载这些轻量函数，避免为了 escapeHtml/formatCurrency
// 把 Excel、语音目录和 OCR 扫描一起带进第一屏依赖图。

// 生成用于幂等提交的随机请求标识。
export const newRequestId = () => {
  try {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return globalThis.crypto.randomUUID()
    }
  } catch {
    /* 局域网 http 下可能不可用 */
  }
  return `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

// 把金额转换为人民币中文大写。
export const amountToChinese = (n) => {
  if (typeof n !== 'number' && typeof n !== 'string') return ''
  n = parseFloat(n)
  if (isNaN(n)) return ''
  if (n === 0) return '零元整'
  let unit = '京亿万仟佰拾兆万仟佰拾亿仟佰拾万仟佰拾元角分'
  let str = ''
  let s = n.toString()
  if (s.indexOf('.') > -1) s = Math.round(n * 100).toString()
  else s += '00'
  if (s.length > unit.length) return '金额过大'
  unit = unit.substr(unit.length - s.length)
  for (let i = 0; i < s.length; i++) str += '零壹贰叁肆伍陆柒捌玖'.charAt(s.charAt(i)) + unit.charAt(i)
  return str
    .replace(/零(仟|佰|拾|角)/g, '零')
    .replace(/(零)+/g, '零')
    .replace(/零(兆|万|亿|元)/g, '$1')
    .replace(/(兆|亿)万/g, '$1')
    .replace(/(京|兆)亿/g, '$1')
    .replace(/(京)兆/g, '$1')
    .replace(/(亿)万/g, '$1')
    .replace(/(京|兆|亿|仟|佰|拾)(万?)(.)/g, '$1$2$3')
    .replace(/零元/g, '元')
    .replace(/零分/g, '')
    .replace(/零角/g, '零')
    .replace(/元$/g, '元整')
    .replace(/角$/g, '角整')
}

// 复用一个 Intl 实例：既避免每次渲染新建对象，也保证非法金额不会显示成 ¥NaN。
const CNY_FORMATTER = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' })
// 把金额格式化为人民币展示文本。
export const formatCurrency = (amount) => {
  const n = Number(amount)
  return CNY_FORMATTER.format(Number.isFinite(n) ? n : 0)
}

// 转义 HTML 特殊字符，降低注入风险。
export const escapeHtml = (s) =>
  String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

// 账簿名可能含 Windows 文件名非法字符或首尾空格/点，下载前统一清理。
// 清理文件名中的路径分隔符和危险字符。
export const safeFileName = (name, fallback = '礼簿') => {
  const cleaned = String(name == null ? '' : name)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/[ ._]+$/g, '')
    .trim()
  return cleaned || fallback
}

// 日期可能来自旧账簿的空值或格式不规范，解析失败时返回空串，避免界面出现「Invalid Date」。
// 把常见日期字符串或时间戳解析为 Date。
const toDate = (value) => {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isFinite(date.getTime()) ? date : null
}

// 把日期格式化为日期与时间文本。
export const formatDateTime = (value) => {
  const date = toDate(value)
  return date ? date.toLocaleString('zh-CN') : ''
}

// 把日期格式化为仅含日期的文本。
export const formatDate = (value) => {
  const date = toDate(value)
  return date ? date.toLocaleDateString('zh-CN') : ''
}
