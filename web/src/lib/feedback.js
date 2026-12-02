// 动效档位、喜庆/素净反馈、点击涟漪与数值强调（Vue 3 版）。
// 偏好读取统一在 prefs.js；系统减动效时 CSS 通过 html.motion-full 解除降级。

import { playTap, playCelebrate, playSolemn } from './sound.js'
import {
  motionPreference, setMotionPreference, toggleMotionPreference,
  prefersReducedMotion, applyMotionClass,
} from './prefs.js'

export { motionPreference, setMotionPreference, toggleMotionPreference, prefersReducedMotion }

/** 等当前点击的菜单/弹窗先完成关闭和绘制，再启动不关键的动画或音频。 */
// 在本帧绘制后执行非关键动画，避免阻塞点击反馈。
export function afterPaint(callback) {
  if (typeof window === 'undefined') return
  const run = typeof window.requestAnimationFrame === 'function'
    ? () => window.requestAnimationFrame(() => window.requestAnimationFrame(callback))
    : () => window.setTimeout(callback, 0)
  run()
}

/** 红事专属：一枚喜字 + 8 个金点向外散开。白事、失败、减动效一律不生成。 */
// 在红事场景播放喜字与金色粒子反馈。
export function celebrate(glyph = '囍', { host = document.body } = {}) {
  if (prefersReducedMotion()) return
  const layer = document.createElement('div')
  layer.className = 'gb-celebrate'
  layer.setAttribute('aria-hidden', 'true')
  const mark = document.createElement('span')
  mark.className = 'gb-celebrate-mark'
  mark.textContent = glyph
  layer.appendChild(mark)
  for (let i = 0; i < 8; i += 1) {
    const dot = document.createElement('i')
    dot.className = 'gb-celebrate-dot'
    dot.style.setProperty('--gb-angle', `${(360 / 8) * i}deg`)
    dot.style.setProperty('--gb-delay', `${i * 28}ms`)
    layer.appendChild(dot)
  }
  host.appendChild(layer)
  playCelebrate()
  setTimeout(() => layer.remove(), 1300)
}

/** 白事专属：一圈素银淡墨扩散，无红金、无喜字。 */
// 在白事场景播放素银淡墨扩散反馈。
export function solemnAck({ host = document.body } = {}) {
  if (prefersReducedMotion()) return
  const layer = document.createElement('div')
  layer.className = 'gb-solemn-wave'
  layer.setAttribute('aria-hidden', 'true')
  host.appendChild(layer)
  playSolemn()
  setTimeout(() => layer.remove(), 900)
}

/** 数值变化强调：一次性脉冲，动画结束自动摘 class。 */
// 为数值变化元素播放一次脉冲动画。
export function pulse(el) {
  if (!el || prefersReducedMotion()) return
  el.classList.remove('gb-value-pulse')
  void el.offsetWidth
  el.classList.add('gb-value-pulse')
  // 动画结束后移除脉冲样式。
  const drop = () => el.classList.remove('gb-value-pulse')
  el.addEventListener('animationend', drop, { once: true })
  setTimeout(drop, 700)
}

const RIPPLE_TARGETS = [
  'button', '.btn', '.themed-button-primary', '.themed-button-secondary',
  '.home-create-btn', '.home-side-help', '.choice-card', '.tpl-card',
  '.recent-item', '.cover-style-item', '.export-option', '[role="button"]',
].join(',')

let ripplePending = null

// 记录主指针按下的位置与目标，供点击波纹使用。
function onPointerDown(event) {
  if (event.button !== undefined && event.button !== 0) return
  const el = event.target.closest && event.target.closest(RIPPLE_TARGETS)
  if (!el || el.disabled || el.classList.contains('gb-no-ripple')) return
  if (el.closest('#qr-float')) return
  ripplePending = { el, x: event.clientX, y: event.clientY }
}

// 指针松开时在按钮内部生成点击波纹。
function onPointerUp() {
  const pending = ripplePending
  ripplePending = null
  if (!pending) return
  // pointerup 后浏览器会同步派发 click。把涟漪和音频排到当前任务之后，
  // 菜单、抽屉和弹窗能先关闭，点击手感不会再被 getComputedStyle / DOM 插入拖慢。
  window.setTimeout(() => paintRipple(pending), 0)
}

// 在指针位置绘制一次按钮点击波纹。
function paintRipple({ el, x, y }) {
  if (!el?.isConnected || el.disabled) return
  playTap()
  if (prefersReducedMotion()) return
  const rect = el.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  const size = Math.max(rect.width, rect.height) * 1.25
  const layer = document.createElement('span')
  layer.className = 'gb-ripple-layer'
  // 用视口坐标铺满被点元素：layer 挂在 body 上，不改变宿主定位，避免按钮跳位。
  layer.style.left = `${rect.left}px`
  layer.style.top = `${rect.top}px`
  layer.style.width = `${rect.width}px`
  layer.style.height = `${rect.height}px`
  layer.style.borderRadius = getComputedStyle(el).borderRadius
  const dot = document.createElement('i')
  dot.className = 'gb-ripple-dot'
  dot.style.width = `${size}px`
  dot.style.height = `${size}px`
  // 0 是合法坐标（视口左上角），用 ?? 而不是 ||，否则会误判成缺省并回退到按钮中心。
  dot.style.left = `${(x ?? rect.left + rect.width / 2) - rect.left - size / 2}px`
  dot.style.top = `${(y ?? rect.top + rect.height / 2) - rect.top - size / 2}px`
  layer.appendChild(dot)
  document.body.appendChild(layer)
  // 动画结束后移除波纹图层。
  const drop = () => layer.remove()
  dot.addEventListener('animationend', drop, { once: true })
  setTimeout(drop, 700)
}

// 注册指针按下、抬起和取消事件，为按钮点击加入波纹反馈。
export function initRipple() {
  document.addEventListener('pointerdown', onPointerDown, { passive: true })
  document.addEventListener('pointerup', onPointerUp, { passive: true })
  document.addEventListener('pointercancel', () => { ripplePending = null }, { passive: true })
}

// 初始化全局操作反馈与输入事件。
export function initFeedback() {
  applyMotionClass()
  initRipple()
}
