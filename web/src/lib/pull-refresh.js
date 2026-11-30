// 下拉刷新：仅触屏、仅页面在顶部时生效。复用现有 loadEvents / 补传 / 网络探测，
// 不引入新的数据通道。视觉指示器跟手拉伸，松手越过阈值才触发刷新。

const THRESHOLD = 68
const MAX_PULL = 96
const RESISTANCE = 0.45

let startY = 0
let pulling = false
let currentPull = 0
let indicator = null
let onRefresh = null

function getIndicator() {
  if (indicator?.isConnected) return indicator
  indicator = document.createElement('div')
  indicator.className = 'gb-pull-indicator'
  indicator.setAttribute('role', 'status')
  indicator.setAttribute('aria-live', 'polite')
  indicator.innerHTML = '<span class="gb-pull-spin" aria-hidden="true"></span><span class="gb-pull-text">下拉刷新</span>'
  document.body.appendChild(indicator)
  return indicator
}

function setPull(distance, text) {
  currentPull = distance
  const el = getIndicator()
  el.style.setProperty('--pull', `${distance}px`)
  el.classList.toggle('is-ready', distance >= THRESHOLD)
  if (text) el.querySelector('.gb-pull-text').textContent = text
  else el.querySelector('.gb-pull-text').textContent = distance >= THRESHOLD ? '松开刷新' : '下拉刷新'
}

function reset(delay = 220) {
  const el = getIndicator()
  el.classList.remove('is-loading')
  window.setTimeout(() => {
    setPull(0)
    el.classList.remove('is-visible')
    pulling = false
    currentPull = 0
  }, delay)
}

// 哪些视图允许下拉：首页与主账簿页；表单/公开页等不启用，避免误触。
function allowed() {
  const gate = document.querySelector('#family-gate, #auth-gate')
  if (gate && getComputedStyle(gate).display !== 'none') return false
  const guest = document.querySelector('#guest-screen, #visit-screen')
  if (guest && getComputedStyle(guest).display !== 'none') return false
  return true
}

function onTouchStart(event) {
  if (event.touches.length !== 1 || !allowed()) return
  if (window.scrollY > 0) return
  startY = event.touches[0].clientY
  pulling = true
}

function onTouchMove(event) {
  if (!pulling || event.touches.length !== 1) return
  const delta = event.touches[0].clientY - startY
  if (delta <= 0) {
    if (currentPull > 0) setPull(0)
    return
  }
  const distance = Math.min(MAX_PULL, delta * RESISTANCE)
  setPull(distance)
  // 阻止原生 rubber-band 干扰指示器（非 passive，且只在真正下拉时）。
  if (event.cancelable) event.preventDefault()
}

async function onTouchEnd() {
  if (!pulling) return
  const shouldRefresh = currentPull >= THRESHOLD
  if (!shouldRefresh) {
    reset(0)
    return
  }
  const el = getIndicator()
  el.classList.add('is-visible', 'is-loading')
  el.classList.remove('is-ready')
  el.querySelector('.gb-pull-text').textContent = '正在刷新…'
  // 高度保持，等刷新完成再回弹
  try {
    await onRefresh?.()
    el.querySelector('.gb-pull-text').textContent = '已更新'
  } catch {
    el.querySelector('.gb-pull-text').textContent = '刷新失败'
  }
  reset(600)
}

export function initPullRefresh(refreshHandler) {
  onRefresh = refreshHandler
  if (typeof window === 'undefined' || !('ontouchstart' in window)) return
  window.addEventListener('touchstart', onTouchStart, { passive: true })
  window.addEventListener('touchmove', onTouchMove, { passive: false })
  window.addEventListener('touchend', onTouchEnd, { passive: true })
  window.addEventListener('touchcancel', () => { if (pulling) reset(0) }, { passive: true })
}
