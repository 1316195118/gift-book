// 检查第一方 Go/JavaScript/Vue/Python 命名函数是否带直达的中文注释。
// 只检查有稳定名称的函数与对象方法；匿名回调和第三方生成代码不在此列。
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { parse } from '../web/node_modules/espree/espree.js'

const HAN = /[\u3400-\u9fff]/u
const SKIP = /^(?:web\/(?:node_modules|dist)\/|webapp\/dist\/|ocr\/(?:models|venv)\/|vendor\/)/
const JS_EXTENSIONS = new Set(['.js', '.mjs'])
const PLACEHOLDER_COMMENT = /(?:对应的业务步骤|对应的用户或系统事件|对应的业务条件|保持状态与错误处理完整|创建或构建[^。\n]*所需的数据与结构|初始化当前对象的内部状态和运行依赖|初始化或启动[^。\n]*对应模块|把新记录追加到目标集合|为测试流程执行[^。\n]*辅助步骤|检查当前对象或请求是否满足约束|结束当前流程并记录失败原因|校验用户输入并提交当前操作|执行当前任务主体|启动程序入口|覆盖[^。\n]*业务约束[^。\n]*回归|验证\s+Test[^。\n]*覆盖|校验并保存[^。\n]*对应的|删除或清理[^。\n]*对应的|打开[^。\n]*对应的功能|展示[^。\n]*对应的内容|根据当前状态渲染|生成并下载[^。\n]*对应的|把[^。\n]*对应的值|加载[^。\n]*对应的数据|关闭[^。\n]*对应的界面|解析[^。\n]*对应的输入|检查[^。\n]*对应的输入|读取[^。\n]*对应的数据|更新[^。\n]*对应的状态|执行[^。\n]*对应的|处理[^。\n]*对应的)/

// 枚举 Git 跟踪文件和未忽略的新文件，使检查范围与提交范围一致。
function projectFiles() {
  return execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
    encoding: 'utf8',
  })
    .split('\0')
    .filter(Boolean)
    .filter((file) => !SKIP.test(file.replaceAll('\\', '/')))
    .filter((file) => existsSync(file))
    .filter((file) => file.endsWith('.go')
      || file.endsWith('.py')
      || JS_EXTENSIONS.has(extname(file))
      || file.endsWith('.vue'))
    .sort()
}

// 提取函数定义正上方连续的注释文本，供中文与模板检查复用。
function directCommentText(lines, oneBasedLine) {
  let index = oneBasedLine - 2
  const line = lines[index] || ''
  const trimmed = line.trim()
  if (!trimmed.startsWith('//') && !trimmed.startsWith('#') && !trimmed.endsWith('*/')) return ''

  const comment = []
  if (trimmed.endsWith('*/')) {
    while (index >= 0) {
      const current = lines[index].trim()
      comment.unshift(current)
      index -= 1
      if (current.startsWith('/*')) break
    }
  } else if (trimmed.startsWith('#')) {
    while (index >= 0 && lines[index].trim().startsWith('#')) {
      comment.unshift(lines[index].trim())
      index -= 1
    }
  } else {
    while (index >= 0 && lines[index].trim().startsWith('//')) {
      comment.unshift(lines[index].trim())
      index -= 1
    }
  }
  return comment.join('\n')
}

// 判断函数声明正上方是否存在包含中文的非模板注释。
function hasDirectChineseComment(lines, oneBasedLine) {
  const comment = directCommentText(lines, oneBasedLine)
  return HAN.test(comment) && !PLACEHOLDER_COMMENT.test(comment)
}

// 标记能够通过汉字检查、但没有说明业务语义的模板注释。
function hasPlaceholderComment(lines, oneBasedLine) {
  return PLACEHOLDER_COMMENT.test(directCommentText(lines, oneBasedLine))
}

// 提取 Vue 脚本正文并换算为源文件行号。
function javascriptSource(file, source) {
  if (!file.endsWith('.vue')) return { source, lineOffset: 0 }
  const match = source.match(/<script\b[^>]*>([\s\S]*?)<\/script>/i)
  if (!match) return { source: '', lineOffset: 0 }
  return {
    source: match[1],
    lineOffset: source.slice(0, match.index + match[0].indexOf(match[1])).split(/\r?\n/).length - 1,
  }
}

// 从语法树中收集需要注释的具名函数定义。
function namedJavaScriptFunctions(ast, lineOffset) {
  const found = new Map()
  // 把发现的具名函数加入按行号去重的结果表。
  const add = (line, name) => {
    if (name) found.set(`${line + lineOffset}:${name}`, { line: line + lineOffset, name })
  }

  // 遍历语法树节点并继续处理子节点。
  function visit(node, parent = null) {
    if (!node || typeof node !== 'object') return
    if (node.type === 'FunctionDeclaration') {
      add(node.loc.start.line, node.id?.name)
    } else if (node.type === 'VariableDeclarator'
      && ['FunctionExpression', 'ArrowFunctionExpression'].includes(node.init?.type)
      && node.id?.type === 'Identifier') {
      add(node.loc.start.line, node.id.name)
    } else if (node.type === 'Property'
      && ['FunctionExpression', 'ArrowFunctionExpression'].includes(node.value?.type)) {
      add(node.loc.start.line, node.key?.name || node.key?.value)
    } else if (node.type === 'MethodDefinition' && node.value?.type === 'FunctionExpression') {
      add(node.loc.start.line, node.key?.name || node.key?.value)
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === 'parent' || key === 'loc' || key === 'range') continue
      if (Array.isArray(value)) {
        for (const child of value) visit(child, node)
      } else if (value && typeof value === 'object' && value.type) {
        visit(value, parent)
      }
    }
  }

  visit(ast)
  return [...found.values()]
}

// 从 Go 源码中收集函数与方法声明。
function namedGoFunctions(source, lineOffset) {
  const functions = []
  const lines = source.split(/\r?\n/)
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(/^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)(?:\s*\[[^\]]*\])?\s*\(/)
    if (match) functions.push({ line: index + 1 + lineOffset, name: match[1] })
  }
  return functions
}

// 收集 Python 顶层函数、嵌套函数和方法；装饰器存在时把注释检查行上移。
function namedPythonFunctions(source, lineOffset) {
  const functions = []
  const lines = source.split(/\r?\n/)
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(/^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/)
    if (match) {
      let commentLine = index
      while (commentLine > 0 && lines[commentLine - 1].trim().startsWith('@')) commentLine -= 1
      functions.push({ line: commentLine + 1 + lineOffset, name: match[1] })
    }
  }
  return functions
}

const missing = []
let checked = 0

// 逐个文件提取函数定义，并报告缺少直达中文注释的位置。
for (const file of projectFiles()) {
  const source = readFileSync(file, 'utf8')
  const originalLines = source.split(/\r?\n/)

  if (file.endsWith('.go')) {
    const functions = namedGoFunctions(source, 0)
    for (const item of functions) {
      checked += 1
      if (!hasDirectChineseComment(originalLines, item.line)) {
        missing.push({
          file,
          ...item,
          reason: hasPlaceholderComment(originalLines, item.line) ? '模板注释，请说明实际业务语义' : undefined,
        })
      }
    }
    continue
  }

  if (file.endsWith('.py')) {
    for (const item of namedPythonFunctions(source, 0)) {
      checked += 1
      if (!hasDirectChineseComment(originalLines, item.line)) {
        missing.push({
          file,
          ...item,
          reason: hasPlaceholderComment(originalLines, item.line) ? '模板注释，请说明实际业务语义' : undefined,
        })
      }
    }
    continue
  }

  const extracted = javascriptSource(file, source)
  if (!extracted.source.trim()) continue
  let ast
  try {
    ast = parse(extracted.source, {
      ecmaVersion: 'latest',
      sourceType: 'module',
      loc: true,
      range: true,
    })
  } catch (error) {
    missing.push({
      file,
      line: error.lineNumber || 1,
      name: '<语法解析失败>',
      reason: error.message,
    })
    continue
  }
  for (const item of namedJavaScriptFunctions(ast, extracted.lineOffset)) {
    checked += 1
    if (!hasDirectChineseComment(originalLines, item.line)) {
      missing.push({
        file,
        ...item,
        reason: hasPlaceholderComment(originalLines, item.line) ? '模板注释，请说明实际业务语义' : undefined,
      })
    }
  }
}

if (missing.length) {
  for (const item of missing) {
    const suffix = item.reason ? `（${item.reason}）` : ''
    console.error(`${item.file}:${item.line}  ${item.name}${suffix}`)
  }
  console.error(`函数注释检查失败：共检查 ${checked} 个函数，${missing.length} 个缺少直达中文注释。`)
  process.exit(1)
}

console.log(`函数注释检查通过：${checked} 个命名函数均有直达中文注释。`)
