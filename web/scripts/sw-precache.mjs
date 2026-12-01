// 构建后给 sw.js 填预缓存清单。
// ---------------------------------------------------------------------------
// 目的：让 Service Worker 在安装时就把「本次构建的全部产物」缓存下来，而不是
// 只缓存用户碰巧访问到的分块。否则发版换了哈希、或系统清了 HTTP 缓存之后，
// 离线/弱网打开会拿到「缓存的旧 index + 缺失的分块」，入口脚本起不来 → 白屏。
//
// 只读 dist 目录，不改构建产物以外的东西；清单为空时给出提示但不阻断构建。
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const webRoot = resolve(here, '..')
const dist = join(webRoot, 'dist')
const swPath = join(dist, 'sw.js')
const assetsDir = join(dist, 'assets')

if (!existsSync(swPath)) {
  console.log('sw-precache: 没有 dist/sw.js，跳过（先执行 vite build）')
  process.exit(0)
}

// 预缓存只收「开屏必需」的代码与样式：JS/CSS/字体。
// 封面底图等大图（单张 0.3–1MB）不进预缓存，装完 SW 后按需拉、按需缓存，
// 否则第一次打开就要在后台多下 4MB 多，流量和低端机都不划算。
const PRECACHE_EXT = /\.(js|css|woff2?|ttf)$/i
const assets = existsSync(assetsDir)
  ? readdirSync(assetsDir)
    .filter((name) => statSync(join(assetsDir, name)).isFile() && PRECACHE_EXT.test(name))
    .sort()
    .map((name) => `/assets/${name}`)
  : []

// index.html 放在最后：SW 也是按「先资源、后页面」的顺序写缓存。
const shell = ['/site.webmanifest', '/boot-guard.js', '/icon.svg', '/favicon.ico', '/apple-touch-icon.png']
const list = [...shell, ...assets, '/index.html']

// 缓存名跟着产物内容走：内容不变就不换名字，避免无意义的重装。
const hash = createHash('sha1')
for (const path of list) {
  hash.update(path)
  if (path !== '/index.html') {
    const file = join(dist, path)
    if (existsSync(file)) hash.update(String(statSync(file).size))
  }
}
const cacheName = `giftbook-shell-${hash.digest('hex').slice(0, 8)}`

let source = readFileSync(swPath, 'utf8')
const before = source
source = source.replace(/const CACHE = 'giftbook-shell-[^']*'/, `const CACHE = '${cacheName}'`)
source = source.replace('const PRECACHE = [ /* __GB_PRECACHE__ */ ]', `const PRECACHE = ${JSON.stringify(list)}`)

if (source === before) {
  console.error('sw-precache: 没找到可替换的模板标记，sw.js 保持原样')
  process.exit(1)
}

writeFileSync(swPath, source)
console.log(`sw-precache: ${cacheName}，预缓存 ${list.length} 个资源（assets ${assets.length}）`)
