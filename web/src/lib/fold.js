// v-fold：高度平滑折叠指令。用法 <div v-fold="open">…</div>。
// 语义接近 v-show（值假时不可见、不可交互），但不改 display，
// 而是在展开瞬间用真实 scrollHeight 做 max-height 过渡，
// 因此不改动 DOM 结构、不影响内部的 v-for / v-model，也不怕内容高度变化。
//
// 减动效由 CSS 统一降级：@media (prefers-reduced-motion: reduce) 下
// :root:not(.motion-full) .fold-panel { transition: none !important }。

const DURATION = 240

function prefersReduced(el) {
  const root = el.ownerDocument.documentElement
  if (root.classList.contains('motion-full')) return false
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function collapse(el) {
  // 先固定当前高度，再从该高度过渡到 0，避免直接跳变。
  el.style.maxHeight = `${el.scrollHeight}px`
  void el.offsetHeight
  el.classList.add('is-folded')
  el.style.maxHeight = '0px'
}

function expand(el) {
  el.classList.remove('is-folded')
  el.style.maxHeight = `${el.scrollHeight}px`
}

function settle(el) {
  // 展开完成后取消 max-height，让内容自适应（如 textarea 输入变高）。
  if (!el.classList.contains('is-folded')) el.style.maxHeight = 'none'
}

function apply(el, value, immediate) {
  // 每次切换作废上一次的 settle 定时器，避免快速反复展开/折叠时高度被写回 none。
  clearTimeout(el._foldTimer)
  const open = Boolean(value)
  const reduced = prefersReduced(el)
  el.setAttribute('aria-hidden', open ? 'false' : 'true')
  el.inert = !open

  if (immediate || reduced) {
    el.style.transition = 'none'
    el.style.maxHeight = open ? 'none' : '0px'
    el.classList.toggle('is-folded', !open)
    void el.offsetHeight
    el.style.transition = ''
    return
  }

  if (open) {
    expand(el)
    el._foldTimer = window.setTimeout(() => settle(el), DURATION)
  } else {
    collapse(el)
  }
}

export const fold = {
  mounted(el, binding) {
    el.classList.add('fold-panel')
    apply(el, binding.value, true)
  },
  updated(el, binding) {
    if (binding.value !== binding.oldValue) apply(el, binding.value, false)
  },
}
