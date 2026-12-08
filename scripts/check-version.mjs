// 校验发布版本号在各处引用一致，防止只改了其中一处导致更新检查与镜像版本错配。
// 权威来源：web/package.json 的 version；cmd/giftbook/main.go 由 ldflags 注入，不硬编码。
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
// 按仓库根目录读取文本文件，避免受脚本执行目录影响。
const read = (relative) => readFileSync(join(root, relative), 'utf8')

const version = JSON.parse(read('web/package.json')).version
const packageLock = JSON.parse(read('web/package-lock.json'))
const failed = []
// 每处给出精确匹配片段，避免把 changelog 历史里的旧版本号误判为不一致。
const targets = [
  { file: 'scripts/build.mjs', pattern: /version:\s*'([^']+)'/, label: 'build.json 生成' },
  { file: 'scripts/deploy-pve.sh', pattern: /"version":"([^"]+)"/, label: 'PVE 部署 build.json' },
  { file: 'Dockerfile', pattern: /"version":"([^"]+)"/, label: '镜像 build.json' },
  { file: 'Dockerfile.ocr', pattern: /"version":"([^"]+)"/, label: 'OCR 镜像 build.json' },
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

// npm lockfile 也保留两份项目版本，避免发布包与依赖锁记录长期漂移。
if (packageLock.version !== version || packageLock.packages?.['']?.version !== version) {
  failed.push(`web/package-lock.json：${packageLock.version} / ${packageLock.packages?.['']?.version || '缺失'} ≠ ${version}（依赖锁项目版本）`)
}

if (failed.length) {
  console.error(`版本一致性检查失败（权威版本 ${version}）：\n${failed.join('\n')}`)
  process.exit(1)
}
console.log(`版本一致性检查通过：${version}（package / lock / build / deploy / Docker / OCR / changelog）`)
