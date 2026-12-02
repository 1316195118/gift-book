<template>
  <TransitionGroup
    id="gb-toast-stack"
    name="gb-toast-stack"
    tag="div"
    class="gb-toast-stack"
    role="status"
    aria-live="polite"
    aria-atomic="false"
  >
    <div
      v-for="item in items"
      :key="item.id"
      class="gb-toast"
      :class="['is-' + item.type, { 'is-paused': item.paused }]"
      @mouseenter="pause(item)"
      @mouseleave="resume(item)"
    >
      <span class="gb-toast-mark" aria-hidden="true">{{ marks[item.type] }}</span>
      <div class="gb-toast-body">
        <b class="gb-toast-title">{{ item.title }}</b>
        <p v-if="item.detail" class="gb-toast-detail">{{ item.detail }}</p>
      </div>
      <button v-if="item.action" type="button" class="gb-toast-action gb-no-ripple" @click="runAction(item)">{{ item.action.label }}</button>
      <button type="button" class="gb-toast-close gb-no-ripple" aria-label="关闭提示" @click="dismiss(item.id)">×</button>
      <i class="gb-toast-progress" :style="{ animationDuration: item.duration + 'ms' }" aria-hidden="true"></i>
    </div>
  </TransitionGroup>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { notify } from '../lib/notify.js'
import { playSuccess, playError } from '../lib/sound.js'

const items = ref([])
const marks = { success: '✓', info: '·', warn: '!' }
const timers = new Map()
const left = new Map()
const since = new Map()

// 关闭提示后执行其中的撤销或快捷动作。
function runAction(item) {
  const { action } = item
  dismiss(item.id)
  if (action && typeof action.onClick === 'function') {
    try {
      action.onClick()
    } catch {
      /* 撤销失败时由调用方自行提示 */
    }
  }
}

// 清除指定提示的计时器、剩余时间和队列条目。
function dismiss(id) {
  const timer = timers.get(id)
  if (timer) clearTimeout(timer)
  timers.delete(id); left.delete(id); since.delete(id)
  items.value = items.value.filter((it) => it.id !== id)
}

// 为提示启动自动关闭计时器。
function arm(item) {
  left.set(item.id, item.duration)
  since.set(item.id, Date.now())
  timers.set(item.id, setTimeout(() => dismiss(item.id), item.duration))
}

// 指针悬停时暂停提示计时并保存剩余时间。
function pause(item) {
  const timer = timers.get(item.id)
  if (!timer) return
  clearTimeout(timer)
  timers.delete(item.id)
  left.set(item.id, Math.max(0, left.get(item.id) - (Date.now() - since.get(item.id))))
  item.paused = true
}

// 指针离开后按剩余时间恢复提示计时。
function resume(item) {
  if (!item.paused) return
  item.paused = false
  since.set(item.id, Date.now())
  timers.set(item.id, setTimeout(() => dismiss(item.id), left.get(item.id)))
}

// 接收提示推送和手动关闭事件，并最多保留三条。
function onEvent(ev) {
  if (ev.type === 'dismiss') return dismiss(ev.id)
  if (ev.type !== 'push') return
  items.value.push(ev.item)
  while (items.value.length > 3) dismiss(items.value[0].id)
  arm(ev.item)
  if (ev.item.type === 'success') playSuccess()
  else if (ev.item.type === 'warn') playError()
}

let unsubscribe = null
onMounted(() => { unsubscribe = notify.subscribe(onEvent) })
onBeforeUnmount(() => {
  unsubscribe?.()
  timers.forEach((timer) => clearTimeout(timer))
})
</script>
