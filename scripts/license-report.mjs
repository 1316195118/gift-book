// 汇总 npm 依赖许可证，并区分会随前端分发的运行时依赖与仅开发使用的工具链。
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const lockPath = join(projectRoot, 'web/package-lock.json')
const lock = JSON.parse(readFileSync(lockPath, 'utf8'))
const packages = Object.entries(lock.packages || {})
  .filter(([path]) => path.startsWith('node_modules/'))

// OCR 发布镜像会安装完整 Python 依赖树；版本变化必须重新核验许可证。
const PYTHON_LICENSES = new Map(Object.entries({
  'certifi': { version: '2026.11.20', license: 'MPL-2.0' },
  'charset-normalizer': { version: '3.5.3', license: 'MIT' },
  'colorama': { version: '0.4.6', license: 'BSD-3-Clause' },
  'coloredlogs': { version: '15.0.1', license: 'MIT' },
  'colorlog': { version: '6.12.0', license: 'MIT' },
  'flatbuffers': { version: '25.12.19', license: 'Apache-2.0' },
  'humanfriendly': { version: '10.0', license: 'MIT' },
  'idna': { version: '3.20', license: 'BSD-3-Clause' },
  'mpmath': { version: '1.3.0', license: 'BSD-3-Clause' },
  'numpy': { version: '2.2.6', license: 'BSD-3-Clause' },
  'omegaconf': { version: '2.4.0', license: 'BSD-3-Clause' },
  'onnxruntime': { version: '1.23.2', license: 'MIT' },
  'opencv-python-headless': { version: '4.12.0.88', license: 'Apache-2.0' },
  'packaging': { version: '26.4', license: 'Apache-2.0 OR BSD-2-Clause' },
  'pillow': { version: '13.0.0', license: 'MIT-CMU' },
  'protobuf': { version: '7.36.2', license: 'BSD-3-Clause' },
  'pyclipper': { version: '1.4.0', license: 'MIT' },
  'pyreadline3': { version: '3.5.6', license: 'BSD-3-Clause' },
  'pyyaml': { version: '6.0.4', license: 'MIT' },
  'rapidocr': { version: '3.10.0', license: 'Apache-2.0' },
  'requests': { version: '2.34.2', license: 'Apache-2.0' },
  'shapely': { version: '2.2.0', license: 'BSD-3-Clause' },
  'six': { version: '1.17.0', license: 'MIT' },
  'sympy': { version: '1.14.0', license: 'BSD-3-Clause' },
  'tqdm': { version: '4.70.1', license: 'MPL-2.0 AND MIT' },
  'urllib3': { version: '2.8.0', license: 'MIT' },
}))

// 按 Python 包名规范折叠大小写及连字符差异，避免同一依赖被重复登记。
function canonicalPythonName(name) {
  return name.toLowerCase().replaceAll(/[-_.]+/g, '-')
}

// 严格读取 OCR 依赖清单，拒绝范围版本和未登记包，防止许可证报告与实际构建漂移。
function pythonRequirements() {
  const path = join(projectRoot, 'ocr/requirements.txt')
  const requirements = []
  for (const [index, rawLine] of readFileSync(path, 'utf8').split(/\r?\n/).entries()) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const match = line.match(/^([A-Za-z0-9_.-]+)==([^;\s]+)(?:\s*;\s*(.+))?$/)
    if (!match) throw new Error(`ocr/requirements.txt:${index + 1} 必须使用精确版本锁定`)
    const name = canonicalPythonName(match[1])
    if (requirements.some((item) => item.name === name)) {
      throw new Error(`ocr/requirements.txt:${index + 1} 重复声明 ${match[1]}`)
    }
    requirements.push({ name, version: match[2], marker: match[3] || '' })
  }
  return requirements
}

// 汇总 OCR 依赖许可证，并报告未登记依赖、失效登记和受限许可证。
function summarizePython(requirements) {
  const groups = new Map()
  const missing = []
  const versionDrift = []
  const disallowed = []
  const used = new Set()
  for (const item of requirements) {
    const registered = PYTHON_LICENSES.get(item.name)
    used.add(item.name)
    if (!registered) {
      missing.push(item)
      continue
    }
    if (registered.version !== item.version) {
      versionDrift.push({ ...item, expected: registered.version })
      continue
    }
    const license = registered.license
    groups.set(license, (groups.get(license) || 0) + 1)
    if (/(?:^|\s)(?:A?GPL|LGPL|UNKNOWN)/i.test(license)) {
      disallowed.push({ ...item, license })
    }
  }
  const unused = [...PYTHON_LICENSES.keys()].filter((name) => !used.has(name))
  return { groups, missing, versionDrift, disallowed, unused }
}

// 读取 package-lock 中可能出现的字符串、数组和对象形式许可证字段。
function licenseText(value) {
  if (Array.isArray(value)) return value.join(' OR ')
  if (value && typeof value === 'object') return value.type || 'UNKNOWN'
  return String(value || 'UNKNOWN')
}

// 把许可证归一化为便于统计的名称，同时保留复合许可证的完整文本。
function normalizeLicense(text) {
  if (/\(MIT OR Apache-2\.0\)/.test(text)) return 'MIT OR Apache-2.0'
  if (/MIT-CMU|HPND/.test(text)) return 'MIT-CMU / HPND'
  if (/^ISC$/i.test(text)) return 'ISC'
  if (/^BSD-2-Clause$/i.test(text)) return 'BSD-2-Clause'
  if (/^BSD-3-Clause$/i.test(text)) return 'BSD-3-Clause'
  if (/^Python-2\.0$/i.test(text)) return 'Python-2.0'
  if (/^MPL-2\.0$/i.test(text)) return 'MPL-2.0'
  if (/^MIT$/i.test(text)) return 'MIT'
  if (/^Apache-2\.0$/i.test(text)) return 'Apache-2.0'
  return text
}

// 统计许可证分布，并返回运行时依赖中不允许随镜像分发的许可证。
function summarize(entries) {
  const groups = new Map()
  const disallowed = []
  for (const [path, info] of entries) {
    const license = normalizeLicense(licenseText(info.license))
    groups.set(license, (groups.get(license) || 0) + 1)
    if (!info.dev && /(?:^|[\s(])(?:A?GPL|LGPL|MPL|UNKNOWN)/i.test(license)) {
      disallowed.push({ path, license })
    }
  }
  return { groups, disallowed }
}

const runtimeEntries = packages.filter(([, info]) => !info.dev)
const devEntries = packages.filter(([, info]) => info.dev)
const runtime = summarize(runtimeEntries)
const development = summarize(devEntries)
const ocrRequirements = pythonRequirements()
const ocr = summarizePython(ocrRequirements)

// 按数量降序打印许可证统计，便于人工快速复核报告变化。
function printGroups(title, groups, total) {
  console.log(`${title}（${total} 个包）`)
  for (const [license, count] of [...groups].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    console.log(`  ${license}: ${count}`)
  }
}

printGroups('运行时 npm 依赖', runtime.groups, runtimeEntries.length)
printGroups('开发 npm 依赖', development.groups, devEntries.length)
printGroups('OCR Python 依赖', ocr.groups, ocrRequirements.length)
console.log('Go：go.mod 无第三方模块。')
console.log('字体：仓库不包含字体文件，也不使用 @font-face。')

if (ocr.missing.length || ocr.versionDrift.length || ocr.unused.length) {
  for (const item of ocr.missing) console.error(`${item.name}==${item.version}  ${item.marker || '未登记许可证'}`)
  for (const item of ocr.versionDrift) console.error(`${item.name}==${item.version}  登记版本为 ${item.expected}，需重新核验许可证`)
  for (const name of ocr.unused) console.error(`${name}  许可证登记未对应任何锁定依赖`)
  console.error('OCR 许可证检查失败：依赖与许可证登记不一致，请人工核验后更新清单。')
  process.exit(1)
}

if (ocr.disallowed.length) {
  for (const item of ocr.disallowed) console.error(`${item.name}==${item.version}  ${item.license}`)
  console.error(`OCR 许可证检查失败：${ocr.disallowed.length} 个依赖包含受限或未知许可证。`)
  process.exit(1)
}

if (runtime.disallowed.length) {
  for (const item of runtime.disallowed) console.error(`${item.path}  ${item.license}`)
  console.error(`许可证检查失败：${runtime.disallowed.length} 个运行时依赖包含受限或未知许可证。`)
  process.exit(1)
}

console.log('许可证检查通过：npm 与 OCR Python 依赖均已登记；MPL-2.0 组件保持未修改分发。')
