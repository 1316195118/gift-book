// 校验发布版本号在各处引用一致，防止只改了其中一处导致更新检查与镜像版本错配。
// 权威来源：web/package.json 的 version；cmd/giftbook/main.go 由 ldflags 注入，不硬编码。
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
// 按仓库根目录读取文本文件，避免受脚本执行目录影响。
const read = (relative) => readFileSync(join(root, relative), 'utf8')

const version = JSON.parse(read('web/package.json')).version
const failed = []
// 每处给出精确匹配片段，避免把 changelog 历史里的旧版本号误判为不一致。
const targets = [
  { file: 'scripts/build.mjs', pattern: /version:\s*'([^']+)'/, label: 'build.json 生成' },
  { file: 'scripts/deploy-pve.sh', pattern: /"version":"([^"]+)"/, label: 'PVE 部署 build.json' },
  { file: 'Dockerfile', pattern: /"version":"([^"]+)"/, label: '镜像 build.json' },
  { file: 'web/src/lib/changelog.js', pattern: /APP_VERSION\s*=\s*'([^']+)'/, label: '前端 APP_VERSION' },
]

for (const { file, pattern, label } of targets) {
  const match = read(file).match(pattern)
  if (!match) {
    failed.push(`${file}：未找到版本引用（${label}）`)
    continue
  }
  if (match[1] !== version) {
    failed.push(`${file}：${match[1]} ≠ ${version}（${label}）`)
  }
}

if (failed.length) {
  console.error(`版本一致性检查失败（权威版本 ${version}）：\n${failed.join('\n')}`)
  process.exit(1)
}
console.log(`版本一致性检查通过：${version}（web/package.json / build.mjs / deploy-pve.sh / Dockerfile / changelog.js）`)
