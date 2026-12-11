<template>
  <div class="pwa-offline-center">
    <section class="pwa-offline-summary" aria-label="待同步概况">
      <div><span>待同步</span><strong>{{ items.length }}</strong><small>条密文记录</small></div>
      <div><span>需要处理</span><strong>{{ blockedCount }}</strong><small>条</small></div>
      <div><span>自动重试</span><strong>{{ retryingCount }}</strong><small>条</small></div>
    </section>

    <div class="pwa-offline-actions">
      <button type="button" class="is-primary" :disabled="busy || !items.length" @click="retryAll">
        {{ busy ? '同步中…' : '全部重试' }}
      </button>
      <button type="button" :disabled="busy || !items.length" @click="refresh">刷新状态</button>
    </div>

    <p class="pwa-offline-note">队列只存加密内容。姓名、金额、电话和备注仅在本机解锁后临时读取；服务端草稿副本同样不保存明文。</p>

    <div v-if="items.length" class="pwa-offline-list">
      <article v-for="item in items" :key="item.qid" class="pwa-offline-item">
        <header>
          <span class="pwa-offline-mark" :class="`is-${item.status}`" aria-hidden="true"></span>
          <span>
            <strong>{{ item.name || '已加密记录' }}</strong>
            <small>{{ item.eventName }} · {{ item.statusText }}</small>
          </span>
          <b>{{ item.amountText }}</b>
        </header>
        <p v-if="item.meta">{{ item.meta }}</p>
        <p v-if="item.lastError" class="pwa-offline-error">{{ item.lastError }}</p>
        <footer>
          <span>{{ item.queuedText }}<template v-if="item.retryText"> · {{ item.retryText }}</template></span>
          <span class="pwa-offline-item-actions">
            <button type="button" :disabled="busy" @click="retry(item)">重试</button>
            <button type="button" class="is-danger" :disabled="busy" @click="discard(item)">放弃</button>
          </span>
        </footer>
      </article>
    </div>
    <div v-else class="pwa-offline-empty">
      <span aria-hidden="true">✓</span>
      <strong>没有待同步记录</strong>
      <p>当前家庭的密文队列已清空。</p>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { state as st, ledgerPasswordForEvent } from '../store.js'
import { readQueue } from '../lib/offline.js'
import { decryptData } from '../bootstrap.js'
import { formatCurrency } from '../lib/format.js'
import { confirm as showConfirm } from '../lib/modal.js'
import { discardQueuedItem, flushQueue, retryQueuedItem } from '../lib/ledger-actions.js'

const revision = ref(0)
const busy = ref(false)
const rawItems = ref(readQueue())

const statusLabels = {
  pending: '等待自动补传',
  retrying: '上次补传失败',
  blocked: '需要处理后重试',
}

// 将密文队列整理为可读行；无法解密时仍显示密文状态，不伪造姓名或金额。
const items = computed(() => {
  revision.value
  return rawItems.value.map((item) => {
    const event = st.cachedEvents?.[item.eventId] || (st.currentEvent?.id === item.eventId ? st.currentEvent : null)
    const password = st.currentEvent?.id === item.eventId ? st.currentPassword : ledgerPasswordForEvent(item.eventId)
    const data = password && item.encryptedContent ? decryptData(item.encryptedContent, password) : null
    return {
      ...item,
      name: String(data?.name || ''),
      amountText: data ? formatCurrency(data.amount) : '已加密',
      eventName: event?.name || item.eventId,
      meta: [data?.phone, data?.type, data?.remarks].filter(Boolean).join(' · '),
      statusText: statusLabels[item.status] || statusLabels.pending,
      queuedText: formatTime(item.queuedAt, '暂存于'),
      retryText: item.nextRetryAt ? `下次自动重试 ${formatTime(item.nextRetryAt, '')}` : '',
    }
  }).sort((a, b) => String(b.queuedAt).localeCompare(String(a.queuedAt)))
})

const blockedCount = computed(() => items.value.filter((item) => item.status === 'blocked').length)
const retryingCount = computed(() => items.value.filter((item) => item.status === 'retrying').length)

// 把队列时间格式化为本地短文本。
function formatTime(value, prefix) {
  const at = new Date(value || 0)
  if (Number.isNaN(at.getTime()) || !value) return ''
  const text = at.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
  return `${prefix}${prefix ? ' ' : ''}${text}`
}

// 重新读取当前家庭的队列；队列事件可能来自录入页或后台补传。
function refresh() {
  rawItems.value = readQueue()
  revision.value += 1
}

// 重试全部可同步记录，并反映最新状态。
async function retryAll() {
  if (busy.value) return
  busy.value = true
  try {
    await flushQueue(true)
  } finally {
    refresh()
    busy.value = false
  }
}

// 单独重试一条排队记录。
async function retry(item) {
  if (busy.value) return
  busy.value = true
  try {
    await retryQueuedItem(item.qid)
  } finally {
    refresh()
    busy.value = false
  }
}

// 放弃前要求二次确认；确认后同时删除服务端恢复副本。
function discard(item) {
  showConfirm(
    '放弃待同步记录',
    `确定删除「${item.name || '这条密文草稿'}」吗？删除后无法从本机或服务端草稿中恢复。`,
    () => {
      discardQueuedItem(item.qid)
      refresh()
    },
  )
}

onMounted(() => {
  window.addEventListener('gb-queue-changed', refresh)
  refresh()
})

onBeforeUnmount(() => {
  window.removeEventListener('gb-queue-changed', refresh)
})
</script>

<style scoped>
.pwa-offline-center { display: grid; gap: 14px; }
.pwa-offline-summary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border: 1px solid var(--pwa-line, #ded2c2); border-radius: 14px; overflow: hidden; background: var(--pwa-surface, #fffaf1); }
.pwa-offline-summary div { min-width: 0; padding: 13px 14px; border-right: 1px solid var(--pwa-line, #ded2c2); }
.pwa-offline-summary div:last-child { border-right: 0; }
.pwa-offline-summary span, .pwa-offline-summary small { display: block; color: var(--pwa-muted, #75695d); font-size: 12px; }
.pwa-offline-summary strong { display: block; margin: 3px 0 1px; font-size: 22px; font-variant-numeric: tabular-nums; }
.pwa-offline-actions { display: flex; gap: 8px; }
.pwa-offline-actions button { min-height: 44px; flex: 1; border: 1px solid var(--pwa-line, #ded2c2); border-radius: 10px; background: transparent; color: inherit; font: inherit; font-weight: 650; }
.pwa-offline-actions .is-primary { background: var(--pwa-accent, #ab2b21); border-color: var(--pwa-accent, #ab2b21); color: #fff; }
.pwa-offline-actions button:disabled { opacity: .55; }
.pwa-offline-note { margin: 0; color: var(--pwa-muted, #75695d); font-size: 12px; line-height: 1.55; }
.pwa-offline-list { display: grid; gap: 10px; }
.pwa-offline-item { padding: 13px 14px; border: 1px solid var(--pwa-line, #ded2c2); border-radius: 12px; background: var(--pwa-surface, #fffaf1); }
.pwa-offline-item header { display: grid; grid-template-columns: 9px minmax(0, 1fr) auto; align-items: center; gap: 10px; }
.pwa-offline-item header span:nth-child(2) { min-width: 0; }
.pwa-offline-item strong, .pwa-offline-item small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pwa-offline-item strong { font-size: 15px; }
.pwa-offline-item small { margin-top: 2px; color: var(--pwa-muted, #75695d); font-size: 12px; }
.pwa-offline-item header b { font-size: 15px; font-variant-numeric: tabular-nums; }
.pwa-offline-mark { width: 8px; height: 8px; border-radius: 50%; background: #b68a36; }
.pwa-offline-mark.is-blocked { background: #b42b22; }
.pwa-offline-mark.is-retrying { background: #ad7721; }
.pwa-offline-item p { margin: 8px 0 0 19px; color: var(--pwa-muted, #75695d); font-size: 12px; overflow-wrap: anywhere; }
.pwa-offline-item .pwa-offline-error { color: #9b271f; }
.pwa-offline-item footer { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 10px 0 0 19px; color: var(--pwa-muted, #75695d); font-size: 12px; }
.pwa-offline-item-actions { display: flex; gap: 4px; flex: none; }
.pwa-offline-item-actions button { min-height: 36px; padding: 0 10px; border: 1px solid var(--pwa-line, #ded2c2); border-radius: 8px; background: transparent; color: inherit; font: inherit; }
.pwa-offline-item-actions .is-danger { color: #9b271f; }
.pwa-offline-empty { padding: 34px 20px; border: 1px dashed var(--pwa-line, #ded2c2); border-radius: 14px; text-align: center; }
.pwa-offline-empty span { display: grid; place-items: center; width: 34px; height: 34px; margin: 0 auto 8px; border-radius: 50%; background: #e9f2e7; color: #37623a; font-weight: 800; }
.pwa-offline-empty strong, .pwa-offline-empty p { display: block; }
.pwa-offline-empty p { margin: 5px 0 0; color: var(--pwa-muted, #75695d); font-size: 13px; }
@media (max-width: 360px) {
  .pwa-offline-summary div { padding-inline: 10px; }
  .pwa-offline-item footer { align-items: flex-start; flex-direction: column; }
}
</style>
