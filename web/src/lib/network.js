// 网络连通性探测：三条链路各自采样，取中位数作为延迟。
import { reactive } from 'vue'

const TARGETS = [
  { key: 'api', label: '账簿接口', url: '/api/ping' },
  { key: 'static', label: '静态资源', url: 'build.json' },
  { key: 'auth', label: '登录状态', url: '/api/auth' },
]

export const netState = reactive({
  health: { level: 'bad', text: '检测中' },
  samples: {},
  lastCheck: 0,
})

const samples = new Map()
let refreshing = null
let monitorStarted = false

// 对单个服务地址执行带超时的健康探测。
async function probe(target) {
  const started = performance.now()
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timeout = controller ? setTimeout(() => controller.abort(), 5000) : null
  try {
    const url = `${target.url}${target.url.includes('?') ? '&' : '?'}_ping=${Date.now()}`
    const res = await fetch(url, { cache: 'no-store', signal: controller?.signal })
    await res.arrayBuffer().catch(() => {})
    return { ok: res.ok || res.status === 204, ms: Math.round(performance.now() - started), status: res.status }
  } catch {
    return { ok: false, ms: null, status: 0 }
  } finally {
    if (timeout) clearTimeout(timeout)
  }
}

// 汇总单个服务地址最近的延迟和失败统计。
export function statsFor(key) {
  const list = samples.get(key) || []
  const good = list.filter((item) => item.ok && Number.isFinite(item.ms))
  if (!good.length) return { ok: false, avg: null, min: null, max: null, rate: 0 }
  const values = good.map((item) => item.ms).sort((a, b) => a - b)
  const mid = values.length % 2
    ? values[(values.length - 1) / 2]
    : Math.round((values[values.length / 2 - 1] + values[values.length / 2]) / 2)
  return { ok: true, avg: mid, min: values[0], max: values[values.length - 1], rate: Math.round((good.length / list.length) * 100) }
}

// 根据探测结果计算在线、降级或离线状态。
export function computeHealth() {
  if (navigator.onLine === false) return { level: 'bad', text: '离线' }
  const stats = TARGETS.map((t) => statsFor(t.key))
  const good = stats.filter((s) => s.ok)
  if (!good.length) return { level: 'bad', text: '连接失败' }
  const avg = Math.round(good.reduce((sum, s) => sum + s.avg, 0) / good.length)
  if (good.length < stats.length) return { level: 'warn', text: `${avg} ms`, avg }
  const level = avg <= 120 ? 'good' : avg <= 400 ? 'warn' : 'bad'
  return { level, text: `${avg} ms`, avg }
}

// 并行刷新所有服务地址并广播网络状态。
export async function refreshNetwork() {
  if (refreshing) return refreshing
  refreshing = (async () => {
    await Promise.all(TARGETS.map(async (target) => {
      const result = await probe(target)
      const list = samples.get(target.key) || []
      list.push(result)
      if (list.length > 12) list.shift()
      samples.set(target.key, list)
    }))
    netState.health = computeHealth()
    netState.lastCheck = Date.now()
    return netState.health
  })()
  try {
    return await refreshing
  } finally {
    refreshing = null
  }
}

// 探测页面中声明的全部网络链路。
export async function probeAllLinks() {
  const results = await Promise.all(TARGETS.map(async (target) => {
    const result = await probe(target)
    const list = samples.get(target.key) || []
    list.push(result)
    if (list.length > 12) list.shift()
    samples.set(target.key, list)
    return { target, result }
  }))
  netState.health = computeHealth()
  netState.lastCheck = Date.now()
  return results
}

// 启动在线状态监听和每 30 秒一次的页面可见网络探测。
export function startNetworkMonitor() {
  if (monitorStarted) return
  monitorStarted = true
  // 首次探测放到首屏接口之后，避免登录/列表还没回来就抢占连接。
  setTimeout(refreshNetwork, 1400)
  setInterval(() => {
    if (!document.hidden) refreshNetwork()
  }, 30000)
  window.addEventListener('online', () => {
    netState.health = computeHealth()
  })
  window.addEventListener('offline', () => {
    netState.health = computeHealth()
  })
}

export const NET_TARGETS = TARGETS
