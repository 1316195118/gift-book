// 防止未授权字体被误加入仓库：当前产品只使用设备内置字体的 CSS 回退栈。
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, extname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const FONT_EXTENSIONS = new Set(['.woff', '.woff2', '.ttf', '.otf', '.eot', '.ttc'])
const SKIP = /^(?:\.git|\.edge[^/]*|\.shots[^/]*|\.vite[^/]*|\.tmp-[^/]*|\.workbuddy-ai|\.agents|\.claude|\.vscode|\.idea|web\/node_modules|web\/dist|web\/coverage|build)(?:\/|$)/
const FONT_REFERENCE = /(?:@font-face\b|@import\s+(?:url\()?\s*['"]?https?:\/\/|fonts\.googleapis\.com|fonts\.gstatic\.com|use\.typekit\.net|fonts\.bunny\.net|\.(?:woff2?|ttf|otf|eot|ttc)\b)/gi
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// 递归枚举工作区文件，供没有 Git 的容器构建环境执行同一道字体门禁。
function walk(directory) {
  const files = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const absolute = join(directory, entry.name)
    const file = relative(projectRoot, absolute).replaceAll('\\', '/')
    if (SKIP.test(file)) continue
    if (entry.isDirectory()) files.push(...walk(absolute))
    else if (entry.isFile()) files.push(file)
  }
  return files
}

// 优先使用 Git 跟踪清单；容器里没有 .git 时回退到工作区遍历。
function projectFiles() {
  try {
    return execFileSync('git', ['-C', projectRoot, 'ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
      encoding: 'utf8',
    })
      .split('\0')
      .filter(Boolean)
  } catch {
    return walk(projectRoot)
  }
}

const files = projectFiles().filter((file) => existsSync(join(projectRoot, file)))

// 收集实际随仓库分发的字体文件，任何新增文件都必须先补充授权审计。
const bundled = files.filter((file) => FONT_EXTENSIONS.has(extname(file).toLowerCase()))

// 收集自托管或远程字体引用；系统字体回退栈不属于字体分发。
const references = []
for (const file of files.filter((item) => /^web\//.test(item) && /\.(?:css|html|js|mjs|vue)$/.test(item))) {
  const matches = [...new Set(readFileSync(join(projectRoot, file), 'utf8').match(FONT_REFERENCE) || [])]
  if (matches.length) references.push({ file, matches })
}

if (bundled.length || references.length) {
  for (const file of bundled) console.error(`${file}  字体文件`)
  for (const item of references) console.error(`${item.file}  字体引用：${item.matches.join(', ')}`)
  console.error('字体检查失败：新增字体文件、自托管声明或远程字体引用前，请先确认商用授权并更新 THIRD_PARTY.md。')
  process.exit(1)
}

console.log('字体检查通过：0 个字体文件、0 个 @font-face、0 个远程字体引用；仅使用系统字体回退栈。')
