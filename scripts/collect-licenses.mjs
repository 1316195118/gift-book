// 收集前端运行时依赖的许可证文件，并写入构建产物供镜像与网页分发。
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const root = join(projectRoot, 'web')
const output = join(root, 'dist/licenses')
const lock = JSON.parse(readFileSync(resolve(root, 'package-lock.json'), 'utf8'))
const packages = Object.entries(lock.packages || {})
  .filter(([path, info]) => path.startsWith('node_modules/') && !info.dev)
  .sort(([a], [b]) => a.localeCompare(b))

const licenseFile = /^(?:licen[cs]e|copying|notice)(?:[._ -].*)?$/i
const rows = []

// 把项目自身的许可证和第三方总览一并放进交付清单。
function copyProjectNotice(source, target) {
  const destination = join(output, target)
  mkdirSync(dirname(destination), { recursive: true })
  copyFileSync(join(projectRoot, source), destination)
}

// 读取锁文件中某个运行时依赖的许可证声明文本。
function licenseText(value) {
  if (Array.isArray(value)) return value.join(' OR ')
  if (value && typeof value === 'object') return value.type || 'UNKNOWN'
  return String(value || 'UNKNOWN')
}

// 校验包目录位于 web/node_modules 内，避免锁文件异常时写出构建目录。
function packageDirectory(lockPath) {
  const directory = resolve(root, lockPath)
  const boundary = resolve(root, 'node_modules')
  const offset = relative(boundary, directory)
  if (offset.startsWith('..') || offset === '') throw new Error(`许可证收集路径越界：${lockPath}`)
  if (!existsSync(directory)) throw new Error(`许可证收集缺少已安装依赖：${lockPath}`)
  return directory
}

for (const [lockPath, info] of packages) {
  const sourceDirectory = packageDirectory(lockPath)
  const files = readdirSync(sourceDirectory).filter((name) => licenseFile.test(name)).sort()
  if (!files.length) throw new Error(`${lockPath} 缺少可随分发保留的许可证文件`)

  const packagePath = lockPath.replace(/^node_modules\//, '')
  const targetDirectory = join(output, 'npm', packagePath)
  mkdirSync(targetDirectory, { recursive: true })
  for (const file of files) copyFileSync(join(sourceDirectory, file), join(targetDirectory, file))
  rows.push({
    path: packagePath,
    version: info.version || '',
    license: licenseText(info.license),
    files: files.map((file) => `npm/${packagePath}/${file}`),
  })
}

copyProjectNotice('LICENSE', 'GiftBook-LICENSE.txt')
copyProjectNotice('THIRD_PARTY.md', 'THIRD_PARTY.md')
copyProjectNotice('ocr/THIRD_PARTY.md', 'OCR-THIRD_PARTY.md')

const index = [
  '# Gift Book 随附许可证',
  '',
  '本目录由 `scripts/collect-licenses.mjs` 从锁定版本的前端运行时依赖生成。',
  '每个包的许可证文件均保持上游原文，文件名与包目录可在下表中定位。',
  '',
  '| npm 包 | 版本 | 许可证 | 文件 |',
  '| --- | --- | --- | --- |',
  ...rows.map((row) => `| ${row.path} | ${row.version} | ${row.license} | ${row.files.join('<br>')} |`),
  '',
]
writeFileSync(join(output, 'INDEX.md'), index.join('\n'))

console.log(`许可证收集完成：${rows.length} 个运行时 npm 包，输出到 ${output}`)
