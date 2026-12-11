// 验证 PWA 只通过设计令牌取色，并确保语义变量的引用链没有断点。
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, extname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const stylesDir = join(root, 'web', 'src', 'styles')
const pwaFiles = ['pwa-entry.css', 'pwa-v2.css', 'pwa-desk.css']
const rawColor = /#[0-9a-f]{3,8}\b|\b(?:rgb|rgba|hsl|hsla)\s*\(/i
const declaration = /(--[a-z0-9-]+)\s*:/gi
const reference = /var\(\s*(--[a-z0-9-]+)/gi
const hexValue = /^\s*(#[0-9a-f]{6})\s*;?$/i

// 读取单个样式文件；路径统一转换为项目相对路径，便于输出可操作的错误位置。
function readStyle(file) {
  const absolute = join(stylesDir, file)
  return {
    file: `web/src/styles/${file}`,
    absolute,
    source: readFileSync(absolute, 'utf8'),
  }
}

// 收集全部令牌声明，跨文件加载顺序不会影响引用完整性检查。
function collectDeclarations(sources) {
  const defined = new Set()
  for (const source of sources) {
    for (const match of source.source.matchAll(declaration)) defined.add(match[1])
  }
  return defined
}

// 找到引用了未声明令牌的位置，报告文件名和行号而不依赖外部 lint 插件。
function missingReferences(source, defined) {
  const missing = []
  for (const match of source.source.matchAll(reference)) {
    if (defined.has(match[1])) continue
    const line = source.source.slice(0, match.index).split('\n').length
    missing.push(`${source.file}:${line} 引用了未声明的 ${match[1]}`)
  }
  return missing
}

// 检查 PWA 组件样式是否绕过语义层写入裸色值。
function rawColorFindings(source) {
  const findings = []
  source.source.split('\n').forEach((line, index) => {
    if (rawColor.test(line)) findings.push(`${source.file}:${index + 1} 使用裸色值：${line.trim()}`)
  })
  return findings
}

// 计算 WCAG 相对亮度，用于验证主题正文和主操作文字是否达到 AA 对比度。
function relativeLuminance(hex) {
  const channels = [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255)
  const linear = channels.map((value) => (
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  ))
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

// 按 WCAG 公式返回两个十六进制色值的对比度。
function contrastRatio(first, second) {
  const [lighter, darker] = [relativeLuminance(first), relativeLuminance(second)].sort((a, b) => b - a)
  return (lighter + 0.05) / (darker + 0.05)
}

// 从主题块中读取纯十六进制语义色，不把别名引用误当成品红值。
function themeColors(source, selector) {
  let block = ''
  for (const match of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (match[1].includes(selector)) {
      block = match[2]
      break
    }
  }
  const colors = new Map()
  for (const line of block.split('\n')) {
    const match = line.match(/(--[a-z0-9-]+)\s*:(.*)/i)
    const value = match?.[2].match(hexValue)?.[1]
    if (match && value) colors.set(match[1], value.toLowerCase())
  }
  return colors
}

const allCss = readdirSync(stylesDir)
  .filter((file) => extname(file) === '.css')
  .map(readStyle)
const pwaCss = pwaFiles.map(readStyle)
const defined = collectDeclarations(allCss)
const required = [
  '--paper',
  '--surface',
  '--ink',
  '--muted',
  '--accent',
  '--accent-ink',
  '--line',
  '--shadow-1',
  '--pwa-panel',
  '--pwa-control-shadow',
  '--desk-paper',
  '--desk-rule',
]
const findings = [
  ...required.filter((token) => !defined.has(token)).map((token) => `缺少设计令牌 ${token}`),
  ...pwaCss.flatMap((source) => missingReferences(source, defined)),
  ...pwaCss.flatMap(rawColorFindings),
]

const tokens = allCss.find((source) => source.file.endsWith('/tokens.css'))
for (const [name, selector] of [
  ['红事', 'body.theme-festive'],
  ['白事', 'body.theme-solemn'],
  ['自定义', 'body.theme-custom'],
]) {
  const colors = themeColors(tokens.source, selector)
  for (const [foreground, background, label] of [
    ['--ink', '--paper', '正文'],
    ['--muted', '--paper', '次级文字'],
    ['--accent-ink', '--accent', '主操作文字'],
  ]) {
    const first = colors.get(foreground)
    const second = colors.get(background)
    const ratio = first && second ? contrastRatio(first, second) : Number.NaN
    if (!Number.isFinite(ratio) || ratio < 4.5) {
      findings.push(`${name}${label}对比度不足：${Number.isFinite(ratio) ? ratio.toFixed(2) : '缺失色值'}`)
    }
  }
}

if (findings.length) {
  for (const finding of findings) console.error(finding)
  console.error('设计令牌检查失败：PWA 必须通过语义或组件令牌取色，并保持引用链完整。')
  process.exit(1)
}

console.log(
  `设计令牌检查通过：${required.length} 个关键令牌、${pwaFiles.length} 个 PWA 样式文件，`
  + '无裸色值或断开的变量引用，三套主题正文与主操作对比度均达到 WCAG AA。',
)
