// 容器内自更新的前端入口：在「本机与关于 → 程序更新」里检查并安装新版本。
// 检查只读；安装由服务端再做一次管理员校验，下载与落盘改成后台任务后轮询进度。
import { apiRequest } from './api.js'
import { closeModal, afterModalRender, modal, openModal } from './modal.js'
import { escapeHtml } from './ledger-actions.js'
import { APP_VERSION } from './changelog.js'
import { updateSizeLabel, updateVersionLabel } from './update-format.js'
import { closeUpdateOverlay, finishUpdateOverlay, isUpdateOverlayOpen, openUpdateOverlay, paintUpdateOverlay } from './update-overlay.js'

export { updateSizeLabel, updateVersionLabel } from './update-format.js'

let lastCheck = 0
let cached = null
let reloadTimer = null

// 返回在指定毫秒后完成的 Promise，用于更新任务轮询间隔。
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// 合并读取远程发布状态和本机运行状态，并缓存短时间内的检查结果。
async function check(force = false) {
  if (!force && cached && Date.now() - lastCheck < 60_000) return cached
  // 状态接口读取本地进程信息，速度稳定；即使远程检查失败，也能继续显示当前版本。
  const [checkResult, statusResult] = await Promise.allSettled([
    apiRequest('/api/update/check'),
    apiRequest('/api/update/status'),
  ])
  const status = statusResult.status === 'fulfilled' ? statusResult.value?.data || {} : {}
  if (checkResult.status === 'rejected') {
    return {
      available: false,
      error: checkResult.reason?.message || '检查失败',
      current: status.version || APP_VERSION,
      build: status.build || '',
      proxy: status.proxy || '',
    }
  }
  const data = checkResult.value?.data || {}
  cached = {
    ...data,
    current: data.current || status.version || APP_VERSION,
    build: status.build || '',
    proxy: status.proxy || '',
  }
  lastCheck = Date.now()
  return cached
}

// 读取上次更新进度，忽略损坏或过期的本机记录。
async function readProgress() {
  try {
    const res = await apiRequest('/api/update/progress')
    return res?.data || null
  } catch {
    return null
  }
}

// 把更新任务百分比限制在 0 到 100，并处理缺失或非法数值。
function percentOf(job) {
  return Math.max(0, Math.min(100, Math.round(Number(job?.percent) || 0)))
}

// 把当前版本和可用更新信息写入页面展示元素。
export function updateVersionMarkup(info) {
  const current = escapeHtml(updateVersionLabel(info?.current || info?.job?.current || APP_VERSION))
  const latest = escapeHtml(updateVersionLabel(info?.version || info?.job?.version))
  const job = info?.job
  let state = '等待检查'
  let tone = ''
  if (info?.checking) {
    state = '正在检查最新版本…'
    tone = 'is-checking'
  } else if (job?.state === 'running') {
    state = latest ? `正在更新到 v${latest}` : '正在更新'
    tone = 'is-available'
  } else if (job?.state === 'succeeded') {
    state = latest ? `已安装 v${latest}` : '更新已安装'
    tone = 'is-latest'
  } else if (job?.state === 'failed' || info?.error) {
    state = '暂时无法检查'
    tone = 'is-error'
  } else if (info?.available && latest) {
    state = `可更新至 v${latest}`
    tone = 'is-available'
  } else if (info?.available === false) {
    state = '已是最新版本'
    tone = 'is-latest'
  } else if (info?.reason === 'unsupported') {
    state = '当前部署不支持自更新'
  }
  const build = escapeHtml(String(info?.build || '').trim())
  return `<div class="update-version-card" aria-label="程序版本">
    <div class="update-version-block">
      <span>当前版本</span>
      <b>v${current}</b>
      ${build ? `<small>构建 ${build}</small>` : ''}
    </div>
    <div class="update-version-status ${tone}">
      <span>发布状态</span>
      <b>${state}</b>
    </div>
  </div>`
}

// 生成更新进度、下载量和无障碍进度条标记。
function progressMarkup(info) {
  const job = info?.job || null
  const checking = Boolean(info?.checking)
  const indeterminate = checking && !job
  const percent = job ? percentOf(job) : 0
  const width = indeterminate ? 42 : percent
  const message = escapeHtml(job?.message || (checking ? '正在连接更新服务并检查版本…' : '正在准备更新…'))
  const bytes =
    job?.stage === 'downloading' && job.total > 0
      ? `已下载 ${escapeHtml(updateSizeLabel(job.downloaded))} / ${escapeHtml(updateSizeLabel(job.total))}`
      : job?.state === 'succeeded'
        ? '安装和校验已完成'
        : '请保持页面打开，更新会自动继续'
  const ariaNow = indeterminate ? '' : ` aria-valuenow="${percent}"`
  return `<div class="update-feedback${indeterminate ? ' is-indeterminate' : ''}" id="update-feedback" role="status" aria-live="polite">
    <div class="update-feedback-head">
      <span id="update-feedback-text">${message}</span>
      <b id="update-progress-percent">${indeterminate ? '' : `${percent}%`}</b>
    </div>
    <div class="update-progress" id="update-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100"${ariaNow}>
      <span id="update-progress-bar" style="width:${width}%"></span>
    </div>
    <div class="update-feedback-meta" id="update-progress-meta">${bytes}</div>
  </div>`
}

// 根据检查、运行、失败或完成状态生成更新结论区域。
function conclusionMarkup(info) {
  const current = escapeHtml(updateVersionLabel(info?.current || info?.job?.current || APP_VERSION))
  const job = info?.job
  if (job?.state === 'running') {
    return `<div class="update-new">
      <div class="update-new-title">正在更新到 <b>v${escapeHtml(updateVersionLabel(job.version) || '新版本')}</b></div>
      <div class="update-meta">当前 v${current} · 完成后会自动重启</div>
    </div>`
  }
  if (job?.state === 'failed') {
    return `<p class="update-error">更新失败：${escapeHtml(job.error || job.message || '未知错误')}</p>`
  }
  if (job?.state === 'succeeded') {
    return `<p class="update-ok">已安装 v${escapeHtml(updateVersionLabel(job.version) || '新版本')}</p>
      <p class="update-hint">${job.restart ? '程序正在重启，页面会在几秒后自动刷新。' : '请手动重启程序使更新生效。'}</p>`
  }
  if (info?.checking) {
    return `<div class="update-new"><div class="update-new-title">正在检查更新</div>
      <div class="update-meta">正在读取发布版本，网络较慢时可能需要几十秒</div></div>`
  }
  if (info?.error) {
    return `<p class="update-error">检查失败：${escapeHtml(info.error)}</p>`
  }
  if (info?.reason === 'unsupported') {
    return `<p class="update-hint">当前部署方式不支持容器内自更新。</p>`
  }
  if (info?.available) {
    return `<div class="update-new">
      <div class="update-new-title">发现新版本 <b>v${escapeHtml(updateVersionLabel(info.version))}</b></div>
      <div class="update-meta">当前 v${current} · ${escapeHtml(info.arch || '')} · ${escapeHtml(updateSizeLabel(info.size))}</div>
    </div>`
  }
  if (info?.available === false) return `<p class="update-ok">已是最新版本</p>`
  return `<p class="update-hint">点「检查更新」查看是否有新版本。</p>`
}

// 组装程序更新面板，并按任务状态启用检查、安装或代理设置。
function panelHtml(info) {
  const job = info?.job
  const running = job?.state === 'running' || info?.checking
  const finished = job?.state === 'succeeded'
  const failed = job?.state === 'failed'
  const showProgress = info?.checking || running || finished
  let body = `<div class="update-panel">`
  body += updateVersionMarkup(info)
  body += conclusionMarkup(info)
  if (showProgress) body += progressMarkup(info)
  if (!running && !finished) {
    body += `<div class="update-proxy">
      <label for="update-proxy-input">代理地址（可选）</label>
      <div class="update-proxy-row">
        <input id="update-proxy-input" type="text" inputmode="url" placeholder="http://127.0.0.1:7890" value="${escapeHtml(String(info?.proxy || ''))}" />
        <button type="button" id="update-proxy-save" class="modal-btn-ghost">保存</button>
      </div>
      <p class="update-hint">仅更新检查与下载走此代理；留空表示直连。</p>
    </div>`
  }
  body += `<div class="update-actions">
    <button type="button" id="update-check-btn" class="modal-btn-ghost"${running ? ' disabled' : ''}>${info?.checking ? '正在检查…' : '检查更新'}</button>`
  if ((info?.available || failed) && !running && !finished) {
    body += `<button type="button" id="update-apply-btn" class="modal-btn-primary">${failed ? '重试更新并重启' : '立即更新并重启'}</button>`
  }
  body += `</div>`
  if (info?.available && !running && !finished) {
    body += `<p class="update-hint">更新会下载约 ${Math.max(1, Math.round((info.size || 0) / 1024 / 1024))} MB，装完自动重启，期间约 10 秒无法访问。</p>`
  }
  body += `</div>`
  return body
}

// 判断当前模态框是否仍是同一更新会话，防止旧请求覆盖新界面。
function isCurrent(token) {
  return modal.open && modal.title === '程序更新' && modal.token === token
}

// 判定一次 progress 响应该如何收尾，抽成纯函数以便回归测试锁住「重启后 idle」这个坑。
// hadRunningJob 表示本次流程之前确实见过 running 任务（applyUpdate 后或打开时正在更新）。
// 只有这种情况下的 idle / null 才是「更新已装好、进程正在重启」，否则只是尚未开始的空闲态。
// 把进度响应归类为运行中、已结束、重启完成或空闲，供轮询可靠收尾。
export function progressOutcome(job, hadRunningJob = false) {
  if (!job) return hadRunningJob ? 'restarted' : 'noop'
  if (job.state === 'running') return 'running'
  if (job.state === 'idle') return hadRunningJob ? 'restarted' : 'noop'
  return 'settled'
}

// 轮询探活：容器真正起来（健康检查通过）后再刷新，避免硬等待打到旧连接。
// 重启窗口里 /api/ping 会短暂失败，持续重试到超时；超时回调交给调用方兜底。
// 更新完成后轮询健康检查，在服务恢复时自动刷新页面。
function scheduleReload(onTimeout) {
  if (reloadTimer) return
  reloadTimer = setTimeout(async () => {
    for (let i = 0; i < 40; i += 1) {
      try {
        const res = await fetch('/api/ping', { cache: 'no-store' })
        if (res.ok) { closeUpdateOverlay(); window.location.reload(); return }
      } catch { /* 容器仍在重启 */ }
      await sleep(1000)
    }
    reloadTimer = null
    if (typeof onTimeout === 'function') onTimeout()
  }, 1000)
}

// 更新成功后服务端会重启，内存任务随之清空：progress 会变成 idle，或短暂读不到。
// 这两种都不是失败，而是「已装好、正在重启」的信号，浮层要收尾到完成态并探活刷新，
// 否则会停在最后一次绘制的百分比（例如 75%），看起来像卡死。
// 将重启期间的空任务状态转换为成功结果，并开始探活刷新。
function finishAfterRestart(info) {
  const target = updateVersionLabel(info?.job?.version || info?.version)
  finishUpdateOverlay({
    state: 'succeeded',
    stage: 'complete',
    version: target,
    current: target,
    percent: 100,
    restart: true,
  })
  scheduleReload(() => {
    finishUpdateOverlay({
      state: 'succeeded',
      stage: 'complete',
      version: target,
      percent: 100,
      message: '更新已完成，但程序重启较慢，请手动刷新页面查看结果',
    })
  })
}

// 独立浮层下的进度轮询：浮层不受页面切换影响，用它的开关状态作为循环条件。
// 轮询后台更新任务，区分失败、成功和重启窗口并持续刷新浮层。
async function pollUpdateJob(info) {
  let failures = 0
  while (isUpdateOverlayOpen()) {
    const job = await readProgress()
    const outcome = progressOutcome(job, true)
    if (outcome === 'running') {
      failures = 0
      paintUpdateOverlay(job)
    } else if (outcome === 'settled') {
      failures = 0
      if (job.state === 'failed') {
        finishUpdateOverlay(job)
      } else if (job.state === 'succeeded' && job.restart) {
        finishUpdateOverlay(job)
        scheduleReload()
      } else {
        finishUpdateOverlay(job)
        closeUpdateOverlay()
      }
      break
    } else if (outcome === 'restarted') {
      // idle（新进程任务已清空）或连续读不到（重启窗口）都说明更新已装好，
      // 探活后刷新；绝不把这里当失败，更不能停在最后一次绘制的百分比上。
      failures += 1
      // idle 一次即可确认；连续读不到要累计几次，避免瞬时抖动误判。
      if (job || failures >= 3) {
        finishAfterRestart(info)
        break
      }
    }
    await sleep(650)
  }
}

// 打开程序更新面板并渲染当前版本、进度和可用操作。
function render(info) {
  const token = openModal(
    '程序更新',
    { type: 'html', html: panelHtml(info) },
    [{ text: '关闭', class: 'modal-btn-ghost' }],
    { dismissable: true },
  )
  afterModalRender(() => {
    if (isCurrent(token)) bind(token, info)
  })
  return token
}

// 强制检查最新版本，并仅把结果写回仍存在的同一更新面板。
async function runCheck(token, info) {
  if (!isCurrent(token)) return
  const checkingToken = render({ ...info, checking: true, error: '', job: null })
  const next = await check(true)
  if (isCurrent(checkingToken)) render({ ...next, checking: false })
}

// 提交经管理员授权的安装请求，并转入独立浮层跟踪后台进度。
async function applyUpdate(token, info) {
  if (!isCurrent(token)) return
  const pending = {
    state: 'running',
    version: info.version,
    current: info.current || APP_VERSION,
    stage: 'checking',
    message: '正在提交更新请求…',
    percent: 1,
  }
  // 关掉设置弹窗，改用独立浮层跟踪进度：切页面、关设置都不影响它。
  closeModal()
  openUpdateOverlay(pending)
  try {
    const res = await apiRequest('/api/update/apply', 'POST', { tag: info.tag, version: info.version })
    if (!isUpdateOverlayOpen()) return
    const job = res?.data || pending
    if (job.state === 'running') {
      paintUpdateOverlay(job)
      await pollUpdateJob({ ...info, job })
    } else {
      finishUpdateOverlay(job)
    }
  } catch (err) {
    if (!isUpdateOverlayOpen()) return
    finishUpdateOverlay({
      state: 'failed',
      stage: 'complete',
      version: info.version,
      error: err?.message || '安装失败',
    })
  }
}

// 为更新面板绑定检查、安装和代理保存操作，防止重复点击。
function bind(token, info) {
  document.getElementById('update-check-btn')?.addEventListener('click', () => runCheck(token, info))
  document.getElementById('update-apply-btn')?.addEventListener('click', () => applyUpdate(token, info))
  document.getElementById('update-proxy-save')?.addEventListener('click', async () => {
    const input = document.getElementById('update-proxy-input')
    const proxy = String(input?.value || '').trim()
    const btn = document.getElementById('update-proxy-save')
    if (btn) {
      btn.disabled = true
      btn.textContent = '保存中…'
    }
    try {
      const res = await apiRequest('/api/update/settings', 'PUT', { proxy })
      cached = null
      if (isCurrent(token)) render({ ...info, proxy: res?.data?.proxy || '', error: '' })
    } catch (err) {
      if (isCurrent(token)) render({ ...info, error: err?.message || '代理保存失败' })
    }
  })
}

// 打开应用更新状态、设置和执行面板。
export async function showAppUpdate() {
  // 若后台已有更新在进行（例如上次打开时提交的），直接用独立浮层接管进度。
  const progress = await readProgress()
  if (progress?.state === 'running') {
    openUpdateOverlay(progress)
    await pollUpdateJob({ current: progress.current || APP_VERSION, job: progress })
    return
  }
  const initial = { current: APP_VERSION, proxy: '', checking: true }
  const token = render(initial)
  const result = await check()
  if (!isCurrent(token)) return
  const latestProgress = await readProgress()
  if (!isCurrent(token)) return
  if (latestProgress?.state === 'running') {
    closeModal()
    openUpdateOverlay(latestProgress)
    await pollUpdateJob({ ...result, job: latestProgress, checking: false })
    return
  }
  render({ ...result, checking: false, job: latestProgress?.state === 'idle' ? null : latestProgress })
}
