// 右下角离线提示的轻量事件总线。
const listeners = new Set()

export const toast = {
  onRetry: null,
  // 把轻提示载荷广播给已订阅的提示组件。
  show(payload) {
    listeners.forEach((fn) => fn(payload))
  },
  // 通知所有已订阅的提示组件立即隐藏。
  hide() {
    listeners.forEach((fn) => fn({ hide: true }))
  },
  // 订阅全局轻提示事件并返回取消订阅函数。
  subscribe(fn) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  },
}
