// 下拉刷新：仅触屏、仅首页与账簿页、仅在页面顶部时生效。
// 复用现有 loadEvents / 补传 / 网络探测，不引入新的数据通道。
// 视觉指示器跟手拉伸，松手越过阈值才触发刷新。
//
// 所有起手位置都走同一套「死区 → 方向锁 → 阈值」判定，包括弹窗里和输入框上：
// 那些位置只是「不刷新」，不是「不参与」——横向滑动、选字、弹窗内滚动都照常，
// 只有当手势被方向锁判定为纵向下拉时才作废，边界只有一套。
import { state as st } from '../store.js'

const THRESHOLD = 68
const MAX_PULL = 96
const RESISTANCE = 0.45
// 手指位移的死区：点击、轻扫时的 1–3px 抖动不该把指示器拉出来。
const DEAD_ZONE = 10
// 这些位置起手仍然跟踪手势，但不允许刷新：输入类控件要保留选字/移光标，
// 弹窗有自己的滚动语义，.gb-pull-ignore 留给页面自行标注。
const NO_REFRESH_SELECTOR = [
  'input', 'textarea', 'select', '[contenteditable="true"]', '.gb-pull-ignore',
].join(', ')
const DIALOG_SELECTOR = '#modal-container, [role="dialog"]'

let startY = 0
let startX = 0
let pulling = false
let locked = false
// 本次手势是否允许刷新：起手在输入框/弹窗里，或手势中途弹窗打开 → false。
let refreshAllowed = true
let currentPull = 0
let indicator = null
let onRefresh = null

// 获取现有下拉指示器，不存在时重新创建。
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

// 保存并规范下拉刷新的距离阈值。
function setPull(distance, text) {
  currentPull = distance
  const el = getIndicator()
  el.style.setProperty('--pull', `${distance}px`)
  el.classList.toggle('is-ready', distance >= THRESHOLD)
  if (text) el.querySelector('.gb-pull-text').textContent = text
  else el.querySelector('.gb-pull-text').textContent = distance >= THRESHOLD ? '松开刷新' : '下拉刷新'
}

// 把当前状态恢复为初始值。
function reset(delay = 220) {
  const el = getIndicator()
  el.classList.remove('is-loading')
  window.setTimeout(() => {
    setPull(0)
    el.classList.remove('is-visible')
    pulling = false
    locked = false
    currentPull = 0
  }, delay)
}

// 手势作废：不刷新、指示器收回，同一次手势里不再重新武装。
// 取消当前下拉手势并收回指示器。
function abort() {
  pulling = false
  locked = true
  if (currentPull > 0) setPull(0)
}

// 哪些视图允许下拉：只有首页与账簿主屏。建账表单、模板页、公开页都不启用，
// 免得填到一半被刷掉；家庭门/登录门打开时也不启用。
// 判断当前页面和状态是否允许触发下拉刷新。
function allowed() {
  if (st.route !== 'home' && st.route !== 'main') return false
  const gate = document.querySelector('#family-gate, #auth-gate')
  if (gate && getComputedStyle(gate).display !== 'none') return false
  const guest = document.querySelector('#guest-screen, #visit-screen')
  if (guest && getComputedStyle(guest).display !== 'none') return false
  return true
}

// 判断页面当前是否打开了会阻止刷新的对话框。
function dialogOpen() {
  return Boolean(document.querySelector(DIALOG_SELECTOR))
}

// 判断页面是否已滚动到最顶部。
function atTop() {
  return (window.scrollY || document.documentElement.scrollTop || 0) <= 0
}

// 记录满足条件的手指起点并开始下拉。
function onTouchStart(event) {
  // 多指（缩放、双指下滑）一律不参与，避免手势冲突。
  if (event.touches.length !== 1 || !allowed() || !atTop()) {
    if (event.touches.length > 1) abort()
    return
  }
  const target = event.target instanceof Element ? event.target : null
  // 输入框与弹窗里起手：手势照常跟踪，等方向锁判定为纵向下拉后再作废。
  refreshAllowed = !(target?.closest(NO_REFRESH_SELECTOR) || dialogOpen())
  startY = event.touches[0].clientY
  startX = event.touches[0].clientX
  pulling = true
  locked = false
}

// 将下拉距离映射为指示器位置，并忽略横向滚动。
function onTouchMove(event) {
  if (!pulling) return
  if (event.touches.length !== 1) {
    abort()
    return
  }
  // 起手后页面被滚动（先上推再反拉）：这是滚动手势，不是下拉刷新。
  if (!atTop()) {
    abort()
    return
  }
  // 手势途中弹窗被打开（提示条、确认框）：这次手势不再算下拉刷新。
  if (dialogOpen()) refreshAllowed = false
  const dy = event.touches[0].clientY - startY
  const dx = event.touches[0].clientX - startX

  if (!locked) {
    if (Math.abs(dx) < DEAD_ZONE && Math.abs(dy) < DEAD_ZONE) return
    // 方向锁：横向意图（横滑最近账簿、左右切换）直接放弃，别抢横向滚动。
    if (Math.abs(dx) > Math.abs(dy)) {
      abort()
      return
    }
    locked = true
  }

  if (dy <= 0) {
    if (currentPull > 0) setPull(0)
    return
  }
  if (dy < DEAD_ZONE) return
  // 方向已锁定为纵向，但这次手势不允许刷新：作废，且不抢原生行为
  // （输入框里的选字、弹窗内的滚动都要照常）。
  if (!refreshAllowed) {
    abort()
    return
  }
  const distance = Math.min(MAX_PULL, (dy - DEAD_ZONE) * RESISTANCE)
  setPull(distance)
  // 阻止原生 rubber-band 干扰指示器（非 passive，且只在真正下拉时）。
  if (event.cancelable) event.preventDefault()
}

// 达到阈值时触发刷新，否则回弹并复位指示器。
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

// 初始化移动端下拉刷新手势。
export function initPullRefresh(refreshHandler) {
  onRefresh = refreshHandler
  if (typeof window === 'undefined' || !('ontouchstart' in window)) return
  window.addEventListener('touchstart', onTouchStart, { passive: true })
  window.addEventListener('touchmove', onTouchMove, { passive: false })
  window.addEventListener('touchend', onTouchEnd, { passive: true })
  window.addEventListener('touchcancel', () => { if (pulling) reset(0) }, { passive: true })
}
