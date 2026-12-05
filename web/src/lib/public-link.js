// 公开链接工具：统一宾客码、来访码、复制按钮与二维码使用的站点根地址。

// 把用户输入的域名规范成 HTTP(S) 根地址，未写协议时默认补上 HTTPS。
export function normalizePublicURLInput(raw) {
  let value = String(raw || '').trim()
  if (!value) return ''
  if (!/^[a-z][a-z\d+.-]*:\/\//i.test(value)) value = `https://${value}`
  let parsed
  try {
    parsed = new URL(value)
  } catch {
    throw new Error('请输入完整的域名，例如 https://giftbook.example.com')
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('公开地址只能使用 http:// 或 https://')
  }
  if (parsed.username || parsed.password) {
    throw new Error('公开地址不能包含账号或密码')
  }
  if (parsed.search || parsed.hash) {
    throw new Error('公开地址不能包含查询参数或 # 片段')
  }
  if (parsed.pathname !== '/' && parsed.pathname !== '') {
    throw new Error('请填写域名根地址，不要带 /子路径')
  }
  return parsed.origin
}

// 把服务端返回的相对登记地址拼到当前公开根地址上；自动检测时保留部署子路径。
export function buildPublicLink(relativeUrl, access = {}, currentHref = window.location.href) {
  if (!relativeUrl) return ''
  const target = new URL(relativeUrl, 'https://giftbook.invalid')
  const useDetected = access?.source === 'detected' || !access?.effectiveUrl
  const base = useDetected ? new URL('.', currentHref) : new URL(access.effectiveUrl)
  base.search = target.search
  base.hash = ''
  return base.href
}

// 返回当前公开地址来源的中文名称，供设置页与登记面板展示。
export function publicURLSourceLabel(source) {
  if (source === 'saved') return '网页保存的域名'
  if (source === 'env') return '部署环境变量'
  return '当前页面自动检测'
}

// 判断公开地址是否为私网、本机或环回地址：这类地址宾客用手机流量通常无法访问。
export function isPrivatePublicURL(raw) {
  let parsed
  try {
    parsed = new URL(String(raw || ''))
  } catch {
    return false
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (host === 'localhost' || host.endsWith('.localhost') || host === '::1') return true
  const parts = host.split('.').map(Number)
  if (parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
    if (parts[0] === 10 || parts[0] === 127) return true
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true
    if (parts[0] === 192 && parts[1] === 168) return true
    if (parts[0] === 169 && parts[1] === 254) return true
  }
  const compact = host.replace(/:/g, '')
  if (/^(fc|fd)/.test(compact)) return true
  if (/^fe[89ab]/.test(compact)) return true
  return false
}

// 生成登记面板中的地址提示，自动检测、私网或非 HTTPS 时明确提醒外网访问风险。
export function publicLinkHint(access = {}) {
  const origin = String(access?.effectiveUrl || '').replace(/\/$/, '')
  const source = publicURLSourceLabel(access?.source)
  const lines = [`共享链接当前使用：${origin || '未能检测到公开地址'}（${source}）`]
  if (access?.source === 'detected') {
    lines.push('自动检测地址可能只在当前 Wi-Fi 或内网可用，宾客用手机流量前请先设置公网域名。')
  }
  if (isPrivatePublicURL(origin)) {
    lines.push('当前是内网或本机地址，宾客用手机流量通常打不开，建议填写公网域名。')
  }
  if (origin.startsWith('http://')) {
    lines.push('当前不是 HTTPS；公网使用建议配置 HTTPS，避免浏览器拦截或链接暴露。')
  }
  return lines.join('；')
}

// 构造请求失败时的自动检测回退，保证登记面板仍可复制局域网链接。
export function fallbackPublicURLAccess(admin = false) {
  const detected = window.location.origin
  return {
    savedUrl: '',
    envUrl: '',
    detectedUrl: detected,
    effectiveUrl: detected,
    source: 'detected',
    admin: Boolean(admin),
  }
}
