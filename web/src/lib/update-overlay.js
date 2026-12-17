// 独立的「程序更新」进度浮层：从设置弹窗里分离出来，更新期间盖在最上层，
// 关掉设置/切到别的页面也不会消失。进度结束或探活成功后再自行关闭。
// 用单个 DOM 节点 + 直接更新文本，避免 Vue 重渲染影响正在进行的轮询。
import { escapeHtml } from './format.js'
import { updateSizeLabel, updateVersionLabel } from './update-format.js'

const ID = 'gb-update-overlay'
// 环形进度半径与周长：stroke-dashoffset 按周长反推已走过的比例。
const RING_RADIUS = 16
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS
const STEPS = [
  { key: 'checking', label: '检查版本' },
  { key: 'downloading', label: '下载安装包' },
  { key: 'verifying', label: '安全校验' },
  { key: 'installing', label: '安装并重启' },
]

// 把服务端 stage 映射到四段步骤条的当前索引。
// 服务端阶段：preparing / downloading / installing / complete；succeeded 视为全过。
// 把更新任务阶段映射为界面步骤。
export function stageToStep(job) {
  if (!job) return 0
  if (job.state === 'succeeded') return 4
  if (job.state === 'failed') return 4
  const stage = String(job.stage || '')
  if (stage === 'downloading' || stage === 'preparing') return 1
  if (stage === 'installing') return 2
  // 校验并入安装前后；complete 表示全部完成。
  if (stage === 'verifying') return 2
  if (stage === 'complete') return 4
  // state=running 但 stage 为空（提交请求阶段）算检查版本。
  return 0
}

// 生成更新进度步骤的标记。
function stepMarkup(current, done) {
  return STEPS.map((step, index) => {
    const cls = done || index < current ? 'is-done' : index === current ? 'is-current' : ''
    return `<li class="gb-update-step ${cls}">
      <span class="gb-update-step-dot" aria-hidden="true">${index < current || done ? '✓' : index + 1}</span>
      <span class="gb-update-step-label">${step.label}</span>
    </li>`
  }).join('')
}

// 环形进度：外圈为轨道、内圈按 percent 收拢，中心放百分比数字。
// done/failed 时不画弧线，只留中心图标，避免完成态还显示进度环。
export function progressRingMarkup(percent, state = 'running') {
  const value = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)))
  const offset = RING_CIRCUMFERENCE * (1 - value / 100)
  const settled = state === 'succeeded' || state === 'failed'
  const center = settled ? state === 'succeeded' ? '✓' : '!' : `${value}%`
  return `<span class="gb-update-ring${settled ? ' is-settled' : ''}" id="gb-update-overlay-ring" role="img" aria-label="更新进度 ${value}%">
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <circle class="gb-update-ring-track" cx="20" cy="20" r="${RING_RADIUS}"></circle>
      ${settled ? '' : `<circle class="gb-update-ring-value" cx="20" cy="20" r="${RING_RADIUS}" id="gb-update-overlay-ring-value" stroke-dasharray="${RING_CIRCUMFERENCE.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"></circle>`}
    </svg>
    <b id="gb-update-overlay-ring-label">${center}</b>
  </span>`
}

// 生成更新进度浮层结构。
function overlayMarkup(job) {
  const version = escapeHtml(updateVersionLabel(job?.version) || '新版本')
  const current = escapeHtml(updateVersionLabel(job?.current) || '')
  const percent = Math.max(0, Math.min(100, Math.round(Number(job?.percent) || 0)))
  const done = job?.state === 'succeeded'
  const failed = job?.state === 'failed'
  const step = stageToStep(job)
  const meta =
    job?.stage === 'downloading' && job.total > 0
      ? `已下载 ${updateSizeLabel(job.downloaded)} / ${updateSizeLabel(job.total)}`
      : done
        ? '安装和校验已完成'
        : failed
          ? escapeHtml(job.error || job.message || '更新失败')
          : '请保持页面打开，更新会自动继续'
  const title = done ? '更新已完成' : failed ? '更新失败' : '正在更新程序'
  const sub = done
    ? `已安装 v${version}，即将刷新页面`
    : failed
      ? '可关闭后重试'
      : `正在更新到 v${version}${current ? ` · 当前 v${current}` : ''}`
  // 更新进行中/成功：纯进度展示，不放任何按钮，避免误点关闭后失去进度跟踪。
  // 只有失败才给一个「关闭」出路，否则浮层关不掉会把页面锁死。
  const footer = failed
    ? `<button type="button" class="gb-update-close" id="gb-update-overlay-close">关闭</button>`
    : ''
  return `<div class="gb-update-card" role="dialog" aria-modal="true" aria-label="程序更新进度">
    <div class="gb-update-card-head">
      <div class="gb-update-card-icon" aria-hidden="true">${done ? '✓' : failed ? '!' : '↻'}</div>
      <div class="gb-update-card-title">
        <b id="gb-update-overlay-title">${title}</b>
        <small id="gb-update-overlay-sub">${sub}</small>
      </div>
      ${progressRingMarkup(percent, job?.state || 'running')}
    </div>
    <div class="gb-update-track" id="gb-update-overlay-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}">
      <span id="gb-update-overlay-bar" style="width:${percent}%"></span>
    </div>
    <div class="gb-update-meta" id="gb-update-overlay-meta">${meta}</div>
    <ol class="gb-update-steps" id="gb-update-overlay-steps">${stepMarkup(step, done)}</ol>
    ${footer}
  </div>`
}

// 记住最近一次打开时传入的关闭回调，供重绘后的新按钮复用。
let activeCloseHandler = null

// 给当前浮层里的「关闭」按钮绑定点击事件；重绘后没有按钮时静默跳过。
function bindCloseButton(handler = activeCloseHandler) {
  activeCloseHandler = handler
  const closeBtn = document.getElementById('gb-update-overlay-close')
  if (!closeBtn || closeBtn.disabled) return
  const onClose = handler
  closeBtn.onclick = () => {
    // 先记住回调再关闭：closeUpdateOverlay 会清空 activeCloseHandler。
    closeUpdateOverlay()
    if (typeof onClose === 'function') onClose()
  }
}

// 创建或复用更新进度浮层。
function ensureOverlay() {
  let root = document.getElementById(ID)
  if (!root) {
    root = document.createElement('div')
    root.id = ID
    root.className = 'gb-update-overlay'
    document.body.appendChild(root)
  }
  return root
}

// 打开/更新浮层。onClose 只在用户主动关闭时触发一次（收尾自动关闭不触发）。
// 展示当前更新任务进度。
export function openUpdateOverlay(job, onClose = null) {
  const root = ensureOverlay()
  root.hidden = false
  activeCloseHandler = typeof onClose === 'function' ? onClose : null
  // eslint-disable-next-line no-unsanitized/property -- 内容已 escapeHtml 转义或取 Number
  root.innerHTML = overlayMarkup(job)
  bindCloseButton()
  return root
}

// 只更新进度数字/条/步骤，不重建 DOM，避免闪烁与焦点丢失。
// 刷新更新进度、说明和操作状态。
export function paintUpdateOverlay(job) {
  const root = document.getElementById(ID)
  if (!root || root.hidden || !job) return
  const percent = Math.max(0, Math.min(100, Math.round(Number(job.percent) || 0)))
  const ring = document.getElementById('gb-update-overlay-ring')
  const ringValue = document.getElementById('gb-update-overlay-ring-value')
  const ringLabel = document.getElementById('gb-update-overlay-ring-label')
  const bar = document.getElementById('gb-update-overlay-bar')
  const track = document.getElementById('gb-update-overlay-track')
  const meta = document.getElementById('gb-update-overlay-meta')
  if (ring) ring.setAttribute('aria-label', `更新进度 ${percent}%`)
  if (ringValue) ringValue.setAttribute('stroke-dashoffset', (RING_CIRCUMFERENCE * (1 - percent / 100)).toFixed(2))
  if (ringLabel) ringLabel.textContent = `${percent}%`
  if (bar) bar.style.width = `${percent}%`
  if (track) track.setAttribute('aria-valuenow', String(percent))
  if (meta) {
    meta.textContent =
      job.stage === 'downloading' && job.total > 0
        ? `已下载 ${updateSizeLabel(job.downloaded)} / ${updateSizeLabel(job.total)}`
        : '请保持页面打开，更新会自动继续'
  }
  const steps = document.getElementById('gb-update-overlay-steps')
  if (steps) {
    const current = stageToStep(job)
    // eslint-disable-next-line no-unsanitized/property -- 步骤标签为常量
    steps.innerHTML = stepMarkup(current, false)
    steps.querySelectorAll('.gb-update-step').forEach((el, i) => {
      el.className = `gb-update-step ${i < current ? 'is-done' : i === current ? 'is-current' : ''}`
    })
  }
}

// 收尾态：整卡重绘为成功/失败样式。
// 展示更新完成或失败结果。
export function finishUpdateOverlay(job) {
  const root = document.getElementById(ID)
  if (!root || root.hidden) return
  // eslint-disable-next-line no-unsanitized/property -- 内容已 escapeHtml 转义或取 Number
  root.innerHTML = overlayMarkup(job)
  // 整卡重绘会生成新的「关闭」按钮，必须重新绑定，否则失败态点关闭没有反应。
  bindCloseButton()
}

// 关闭更新进度浮层并恢复页面状态。
export function closeUpdateOverlay() {
  const root = document.getElementById(ID)
  if (!root) return
  root.hidden = true
  root.innerHTML = ''
  activeCloseHandler = null
}

// 判断更新进度浮层是否正在显示。
export function isUpdateOverlayOpen() {
  const root = document.getElementById(ID)
  return Boolean(root && !root.hidden)
}

export const UPDATE_STEPS = STEPS
