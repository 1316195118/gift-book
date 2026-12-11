<template>
  <div class="cross-search-panel">
    <section class="cross-search-hero">
      <div>
        <span>当前家庭</span>
        <h3>{{ loading ? '正在读取本会话已解锁账簿' : `${scannedEvents} 本账簿 · ${records.length} 笔记录` }}</h3>
        <p>只查询本标签页已解锁且密码匹配的账簿；搜索词、姓名和金额不会发送到服务端。</p>
      </div>
      <strong>{{ results.length }}<small>条结果</small></strong>
    </section>

    <div v-if="loading" class="cross-search-progress" role="status" aria-live="polite">
      <span>{{ scanStatus }}</span><b>{{ progress }}%</b><i :style="{ width: `${progress}%` }"></i>
    </div>

    <form class="cross-search-form" @submit.prevent="searching = true">
      <label class="cross-search-keyword"><span>姓名 / 电话 / 备注 / 账簿</span><input v-model="filters.text" type="search" placeholder="输入任意关键字" autocomplete="off" /></label>
      <div class="cross-search-grid">
        <label><span>最低金额</span><input v-model="filters.minAmount" type="number" min="0" step="0.01" inputmode="decimal" placeholder="不限" /></label>
        <label><span>最高金额</span><input v-model="filters.maxAmount" type="number" min="0" step="0.01" inputmode="decimal" placeholder="不限" /></label>
        <label><span>起始日期</span><input v-model="filters.from" type="date" /></label>
        <label><span>结束日期</span><input v-model="filters.to" type="date" /></label>
      </div>
      <div class="cross-search-filter-row">
        <select v-model="filters.relation" aria-label="关系">
          <option value="">全部关系</option>
          <option v-for="item in relationOptions" :key="item" :value="item">{{ item }}</option>
        </select>
        <select v-model="filters.type" aria-label="收款方式">
          <option value="">全部方式</option>
          <option v-for="item in paymentOptions" :key="item" :value="item">{{ item }}</option>
        </select>
        <button type="button" @click="resetFilters">清空</button>
      </div>
      <p v-if="!amountValid" class="cross-search-error" role="alert">金额必须是大于等于 0 的数字。</p>
    </form>

    <div v-if="errors.length" class="cross-search-skipped">
      <strong>未纳入 {{ errors.length }} 本账簿</strong>
      <span v-for="item in errors" :key="`${item.name}:${item.reason}`">{{ item.name }}：{{ item.reason }}</span>
    </div>

    <div v-if="!loading && results.length" class="cross-search-results">
      <button v-for="result in visibleResults" :key="`${result.eventId}:${result.giftId}`" type="button" @click="openResult(result)">
        <span class="cross-search-rank">{{ String(result.data.name || '?').slice(0, 1) }}</span>
        <span class="cross-search-main">
          <span><strong>{{ result.data.name }}</strong><b>{{ formatCurrency(result.data.amount) }}</b></span>
          <small>{{ result.eventName }} · {{ result.data.type || '未填方式' }} · {{ formatDateTime(result.data.timestamp) }}</small>
          <em v-if="result.data.phone || result.data.remarks">{{ [result.data.phone, result.data.remarks].filter(Boolean).join(' · ') }}</em>
        </span>
      </button>
      <button v-if="visibleResults.length < results.length" type="button" class="cross-search-more" @click="limit += 40">继续显示 {{ results.length - visibleResults.length }} 条</button>
    </div>
    <div v-else-if="!loading" class="cross-search-empty">{{ searching ? '没有符合这些条件的记录。' : '输入关键字或筛选条件后开始查找。' }}</div>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { state as st, NO_PASSWORD_KEY, ledgerKeyForEvent, ledgerPasswordForEvent } from '../store.js'
import { api } from '../lib/api.js'
import { decryptData } from '../bootstrap.js'
import { formatCurrency, formatDateTime } from '../lib/format.js'
import { RELATION_OPTIONS } from '../lib/content.js'
import { openEvent } from '../lib/actions.js'
import { closeModal } from '../lib/modal.js'
import { searchCrossLedger } from '../lib/cross-ledger-search.js'

const loading = ref(true)
const scanning = ref(true)
const searching = ref(false)
const progress = ref(4)
const scanStatus = ref('正在读取账簿列表…')
const records = ref([])
const errors = ref([])
const scannedEvents = ref(0)
const limit = ref(40)
const relationOptions = RELATION_OPTIONS
const paymentOptions = ['现金', '支付宝', '微信', '其他']
const filters = reactive({ text: '', minAmount: '', maxAmount: '', from: '', to: '', relation: '', type: '' })

const amountValid = computed(() => {
  // 空值表示不限；非空时必须是有限且非负的数字。
  const validNumber = (value) => !String(value || '').trim() || (Number(value) >= 0 && Number.isFinite(Number(value)))
  return validNumber(filters.minAmount) && validNumber(filters.maxAmount)
})
const results = computed(() => {
  if (!searching.value || !amountValid.value) return []
  return searchCrossLedger(records.value, filters)
})
const visibleResults = computed(() => results.value.slice(0, limit.value))

// 清空全部筛选并恢复首次进入状态。
function resetFilters() {
  Object.assign(filters, { text: '', minAmount: '', maxAmount: '', from: '', to: '', relation: '', type: '' })
  searching.value = false
  limit.value = 40
}

// 打开结果所属账簿；密码仍由当前标签页内存中的账簿密钥验证。
async function openResult(result) {
  const event = st.cachedEvents?.[result.eventId]
  if (!event) return
  closeModal()
  await openEvent(event)
}

// 分页读取一本账簿的全部密文记录，避免大账簿一次响应过大。
async function loadEncrypted(event) {
  const key = event.hasPassword ? ledgerKeyForEvent(event.id) : ''
  const rows = []
  for (let page = 1; page < 200; page += 1) {
    const result = await api.listGiftPage(event.id, page, 500, key)
    const data = result?.data || {}
    rows.push(...Object.values(data.items || {}))
    if (!data.hasMore) break
  }
  return rows
}

// 读取当前家庭所有本会话已解锁账簿，并在浏览器内解密。
async function loadRecords() {
  const rows = []
  if (st.currentEvent) {
    st.gifts.forEach((gift) => {
      if (gift?.data && gift.data.kind !== 'blank') {
        rows.push({ eventId: st.currentEvent.id, eventName: st.currentEvent.name, giftId: gift.id, createdAt: gift.createdAt, data: gift.data })
      }
    })
    scannedEvents.value = 1
  }
  let events = []
  try {
    const result = await api.listEvents()
    const raw = result?.data || {}
    events = Array.isArray(raw) ? raw : Object.values(raw)
  } catch (error) {
    errors.value.push({ name: '账簿列表', reason: error.message || '读取失败' })
  }
  const candidates = events.filter((event) => event.id !== st.currentEvent?.id && Number(event.giftCount || 0) > 0)
  for (let index = 0; index < candidates.length; index += 1) {
    const event = candidates[index]
    progress.value = Math.min(92, 10 + Math.round(((index + 1) / Math.max(1, candidates.length + 1)) * 82))
    scanStatus.value = `正在读取「${event.name}」（${index + 1} / ${candidates.length}）`
    let password = ledgerPasswordForEvent(event.id)
    if (!password && !event.hasPassword) password = NO_PASSWORD_KEY
    if (!password) {
      errors.value.push({ name: event.name, reason: '本次会话尚未解锁' })
      continue
    }
    try {
      const gifts = await loadEncrypted(event)
      let readable = 0
      for (const gift of gifts) {
        const data = gift.encryptedContent ? decryptData(gift.encryptedContent, password) : null
        if (data && data.kind !== 'blank') {
          readable += 1
          rows.push({ eventId: event.id, eventName: event.name, giftId: gift.id, createdAt: gift.createdAt, data })
        }
      }
      if (readable) scannedEvents.value += 1
      else errors.value.push({ name: event.name, reason: '本次会话无法解密' })
    } catch (error) {
      errors.value.push({ name: event.name, reason: error.message || '读取失败' })
    }
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  records.value = rows
  progress.value = 100
  scanStatus.value = '读取完成'
  loading.value = false
  scanning.value = false
}

onMounted(loadRecords)
</script>

<style scoped>
.cross-search-panel { display: grid; gap: 14px; }
.cross-search-hero { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; padding-bottom: 14px; border-bottom: 1px solid var(--line, #ded2c2); }
.cross-search-hero span { font-size: 12px; color: var(--muted, #75695d); }
.cross-search-hero h3 { margin: 3px 0 5px; font-size: 19px; }
.cross-search-hero p { max-width: 62ch; margin: 0; color: var(--muted, #75695d); font-size: 13px; line-height: 1.55; }
.cross-search-hero > strong { flex: none; font-size: 28px; font-variant-numeric: tabular-nums; text-align: right; }
.cross-search-hero > strong small { display: block; font-size: 11px; font-weight: 500; color: var(--muted, #75695d); }
.cross-search-progress { position: relative; display: flex; justify-content: space-between; padding: 10px 12px 14px; border-radius: 10px; background: var(--soft, #f7efe2); font-size: 12px; overflow: hidden; }
.cross-search-progress i { position: absolute; left: 0; bottom: 0; height: 3px; background: var(--accent, #ab2b21); transition: width .2s ease; }
.cross-search-form { display: grid; gap: 10px; }
.cross-search-form label { display: grid; gap: 5px; min-width: 0; }
.cross-search-form label > span { font-size: 12px; font-weight: 650; color: var(--muted, #75695d); }
.cross-search-form input, .cross-search-form select { width: 100%; min-width: 0; min-height: 42px; padding: 8px 10px; border: 1px solid var(--line, #ded2c2); border-radius: 9px; background: var(--surface, #fff); color: inherit; font: inherit; }
.cross-search-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.cross-search-filter-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto; gap: 8px; }
.cross-search-filter-row button { min-height: 42px; padding: 0 14px; border: 1px solid var(--line, #ded2c2); border-radius: 9px; background: transparent; color: inherit; font: inherit; }
.cross-search-error { margin: 0; color: #9b271f; font-size: 12px; }
.cross-search-skipped { display: grid; gap: 3px; padding: 10px 12px; border: 1px solid #e1c38e; border-radius: 9px; background: #fff8e6; font-size: 12px; }
.cross-search-skipped span { color: #7a6542; }
.cross-search-results { display: grid; border-top: 1px solid var(--line, #ded2c2); }
.cross-search-results > button { display: grid; grid-template-columns: 34px minmax(0, 1fr); align-items: center; gap: 11px; width: 100%; min-height: 68px; padding: 10px 2px; border: 0; border-bottom: 1px solid var(--line, #ded2c2); background: transparent; color: inherit; text-align: left; font: inherit; }
.cross-search-rank { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 9px; background: var(--soft, #f2e9da); font-weight: 700; }
.cross-search-main { min-width: 0; }
.cross-search-main > span { display: flex; justify-content: space-between; gap: 12px; }
.cross-search-main strong, .cross-search-main small, .cross-search-main em { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cross-search-main small, .cross-search-main em { display: block; margin-top: 2px; color: var(--muted, #75695d); font-size: 12px; font-style: normal; }
.cross-search-main b { flex: none; font-variant-numeric: tabular-nums; }
.cross-search-results .cross-search-more { grid-template-columns: 1fr; min-height: 42px; place-items: center; color: var(--accent, #ab2b21); font-weight: 650; }
.cross-search-empty { padding: 28px; border: 1px dashed var(--line, #ded2c2); border-radius: 12px; text-align: center; color: var(--muted, #75695d); font-size: 13px; }
@media (max-width: 640px) {
  .cross-search-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .cross-search-filter-row { grid-template-columns: 1fr 1fr; }
  .cross-search-filter-row button { grid-column: 1 / -1; }
}
@media (max-width: 360px) {
  .cross-search-hero h3 { font-size: 17px; }
  .cross-search-grid { grid-template-columns: 1fr; }
}
</style>
