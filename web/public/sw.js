// 电子礼簿 Service Worker
// ---------------------------------------------------------------------------
// 导航 network-first（保证版本更新），静态资源 cache-first（离线可开）。
//
// 关键约束：index.html 与它引用的分块必须来自同一次构建。
// 之前只缓存「访问过的」分块，而 index.html 第一次打开就进缓存 —— 发版换哈希、
// 或系统清掉 HTTP 缓存后离线打开，就会拿到「旧页面 + 缺失分块」，入口脚本起不来，
// 屏幕上只剩启动骨架（看着就是白屏）。所以改成：
//   1. 安装时按构建产物清单把全部分块预缓存；
//   2. 分块齐全才缓存 index.html（顺序：先资源、后页面）；
//   3. 导航 6 秒拿不到网络就回退缓存页，别让用户干等。
// 清单与缓存名由 scripts/sw-precache.mjs 在构建后写入。
const CACHE = 'giftbook-shell-v4'
// __GB_PRECACHE__ 会被替换成本次构建的全部产物路径
const PRECACHE = [ /* __GB_PRECACHE__ */ ]
const SHELL = [
  '/index.html',
  '/boot-guard.js',
  '/site.webmanifest',
  '/icon.svg',
  '/favicon.ico',
  '/apple-touch-icon.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      // 先分块与静态资源，最后才是 index.html：只有资源齐全时才缓存页面，
      // 避免「缓存的页面指向不存在的分块」这种打开即空白的组合。
      const assets = PRECACHE.filter((path) => path !== '/index.html')
      const results = await Promise.allSettled(
        assets.map((path) => cache.add(new Request(path, { cache: 'reload' }))),
      )
      const failed = results.filter((item) => item.status === 'rejected').length
      if (failed === 0) {
        await cache.add(new Request('/index.html', { cache: 'reload' })).catch(() => undefined)
      }
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

// 在指定毫秒后以超时错误结束等待。
function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  // 接口与登录态一律走网络，绝不缓存。
  if (url.pathname.startsWith('/api/')) return
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          // 弱网下 fetch 可能挂很久，超时就走缓存页，别让首屏一直空着。
          return await Promise.race([fetch(req), timeout(6000)])
        } catch {
          const hit = await caches.match('/index.html')
          return hit || Response.error()
        }
      })(),
    )
    return
  }
  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && (url.pathname.startsWith('/assets/') || SHELL.includes(url.pathname))) {
            const copy = res.clone()
            caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => undefined)
          }
          return res
        }),
    ),
  )
})
