<template>
  <div class="handover-panel">
    <section class="handover-head">
      <div><span>现场交账</span><h3>{{ eventName }}</h3><p>系统按已落库记录汇总；待同步密文不参与交账，避免把未写入 NAS 的金额提前当作已交收。</p></div>
      <strong>{{ formatCurrency(system.total) }}<small>{{ system.count }} 笔已落库</small></strong>
    </section>

    <div v-if="pendingCount" class="handover-warning">还有 {{ pendingCount }} 条密文待同步。请先到「待同步中心」处理，再做正式交账。</div>

    <section v-if="canEdit" class="handover-grid" aria-label="分渠道交账">
      <div class="handover-system">
        <h4>系统登记</h4>
        <dl>
          <div v-for="row in channelRows" :key="row.key"><dt>{{ row.label }}</dt><dd>{{ formatCurrency(row.system) }}</dd></div>
          <div class="is-total"><dt>合计</dt><dd>{{ formatCurrency(system.total) }}</dd></div>
        </dl>
      </div>
      <form id="handover-form" class="handover-actual" @submit.prevent="save">
        <h4>现场实点</h4>
        <label v-for="row in channelRows" :key="row.key">
          <span>{{ row.label }}</span>
          <input v-model="actual[row.key]" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" />
        </label>
        <div class="handover-difference" :class="`is-${verdict.state}`">
          <span>总差额</span><b>{{ verdict.label }}</b>
        </div>
        <label class="handover-note"><span>交接备注</span><textarea v-model="note" rows="2" maxlength="1000" placeholder="例如：现金由两人共同清点；微信到账延迟已核对"></textarea></label>
        <button type="submit" :disabled="saving || pendingCount > 0">{{ saving ? '保存中…' : '核对并保存交账快照' }}</button>
      </form>
    </section>
    <p v-else class="handover-warning">当前成员是只读角色，可以查看交账汇总与历史快照，不能发起新的交账。</p>

    <p v-if="error" class="handover-error" role="alert">{{ error }}</p>

    <section class="handover-history">
      <header><div><h4>交账记录</h4><p>每次保存都是独立的加密快照，不会修改原始礼金。</p></div><span>{{ snapshots.length }} 次</span></header>
      <div v-if="loadingHistory" class="handover-history-empty">正在读取历史交账…</div>
      <div v-else-if="snapshots.length" class="handover-history-list">
        <article v-for="item in snapshots" :key="item.id">
          <span class="handover-history-mark" :class="`is-${item.verdict.state}`" aria-hidden="true"></span>
          <span><strong>{{ item.verdict.label }}</strong><small>{{ formatDateTime(item.at) }} · {{ item.operator || '未填写操作人' }}</small><em v-if="item.note">{{ item.note }}</em></span>
          <b>{{ formatCurrency(item.actual.total) }}</b>
        </article>
      </div>
      <div v-else class="handover-history-empty">还没有保存过交账快照。</div>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { state as st } from '../store.js'
import { api } from '../lib/api.js'
import { encryptData, decryptData } from '../bootstrap.js'
import { formatCurrency, formatDateTime } from '../lib/format.js'
import { currentOperator } from '../lib/operator.js'
import { confirm as showConfirm } from '../lib/modal.js'
import { buildHandoverSnapshot, handoverSystemTotals, handoverVerdict } from '../lib/handover.js'

const actual = reactive({ cash: '', wechat: '', alipay: '', other: '' })
const note = ref('')
const saving = ref(false)
const loadingHistory = ref(true)
const error = ref('')
const snapshots = ref([])
const canEdit = computed(() => st.family?.canEdit !== false && st.family?.role !== 'viewer')
const eventName = computed(() => st.currentEvent?.name || '当前账簿')
const pendingCount = computed(() => st.gifts.filter((gift) => gift?.pending).length)
const system = computed(() => handoverSystemTotals(st.gifts))
const channelRows = computed(() => [
  { key: 'cash', label: '现金' },
  { key: 'wechat', label: '微信' },
  { key: 'alipay', label: '支付宝' },
  { key: 'other', label: '其他' },
].map((row) => ({ ...row, system: Number(system.value[row.key]) || 0 })))
const draft = computed(() => buildHandoverSnapshot({
  system: system.value,
  actual: Object.fromEntries(Object.entries(actual).map(([key, value]) => [key, Number(value) || 0])),
  operator: currentOperator(st.family?.id),
  note: note.value,
}))
const verdict = computed(() => handoverVerdict(draft.value.difference.total))

// 读取并解密历史交账快照，任何字段损坏只跳过该条。
async function loadHistory() {
  loadingHistory.value = true
  try {
    const result = await api.listHandovers(st.currentEvent.id)
    snapshots.value = (Array.isArray(result.data) ? result.data : [])
      .map((item) => {
        const data = decryptData(item.encryptedContent, st.currentPassword)
        if (!data) return null
        return { ...item, ...data, verdict: handoverVerdict(data.difference?.total) }
      })
      .filter(Boolean)
  } catch (err) {
    error.value = err.message || '交账记录读取失败'
  } finally {
    loadingHistory.value = false
  }
}

// 二次确认后加密保存交账快照；保存成功清空实点输入。
function save() {
  if (pendingCount.value) {
    error.value = '请先同步全部待补传记录，再做正式交账。'
    return
  }
  const payload = buildHandoverSnapshot({
    system: system.value,
    actual: Object.fromEntries(Object.entries(actual).map(([key, value]) => [key, Number(value) || 0])),
    operator: currentOperator(st.family?.id),
    note: note.value,
  })
  showConfirm(
    '保存交账快照',
    `系统合计 ${formatCurrency(payload.system.total)}，实收合计 ${formatCurrency(payload.actual.total)}，${handoverVerdict(payload.difference.total).label}。保存后不会修改礼金，确定吗？`,
    async () => {
      if (saving.value) return
      saving.value = true
      error.value = ''
      try {
        const encryptedContent = await encryptData(payload, st.currentPassword)
        const result = await api.saveHandover(st.currentEvent.id, encryptedContent)
        snapshots.value.unshift({ ...result.data, ...payload, verdict: handoverVerdict(payload.difference.total) })
        Object.keys(actual).forEach((key) => { actual[key] = '' })
        note.value = ''
      } catch (err) {
        error.value = err.message || '交账快照保存失败'
      } finally {
        saving.value = false
      }
    },
  )
}

onMounted(loadHistory)
</script>

<style scoped>
.handover-panel { display: grid; gap: 15px; }
.handover-head { display: flex; justify-content: space-between; gap: 18px; padding-bottom: 14px; border-bottom: 1px solid var(--line, #ded2c2); }
.handover-head span, .handover-head p { color: var(--muted, #75695d); font-size: 12px; }
.handover-head h3 { margin: 2px 0 5px; font-size: 19px; }
.handover-head p { max-width: 61ch; margin: 0; line-height: 1.55; }
.handover-head > strong { flex: none; font-size: 25px; text-align: right; font-variant-numeric: tabular-nums; }
.handover-head > strong small { display: block; margin-top: 3px; font-size: 11px; font-weight: 500; color: var(--muted, #75695d); }
.handover-warning, .handover-error { margin: 0; padding: 10px 12px; border-radius: 9px; background: #fff4dc; color: #805b1a; font-size: 13px; }
.handover-error { background: #fff0ed; color: #9b271f; }
.handover-grid { display: grid; grid-template-columns: minmax(0, .85fr) minmax(0, 1.15fr); gap: 12px; }
.handover-system, .handover-actual { padding: 14px; border: 1px solid var(--line, #ded2c2); border-radius: 12px; background: var(--surface, #fffaf1); }
.handover-system h4, .handover-actual h4 { margin: 0 0 10px; font-size: 14px; }
.handover-system dl { display: grid; gap: 0; margin: 0; }
.handover-system dl div { display: flex; justify-content: space-between; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--line, #ded2c2); }
.handover-system dl div:last-child { border-bottom: 0; }
.handover-system dt { color: var(--muted, #75695d); }
.handover-system dd { margin: 0; font-variant-numeric: tabular-nums; }
.handover-system .is-total { margin-top: 3px; padding-top: 10px; font-weight: 700; }
.handover-actual { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
.handover-actual h4, .handover-actual .handover-difference, .handover-actual .handover-note, .handover-actual > button { grid-column: 1 / -1; }
.handover-actual label { display: grid; gap: 4px; min-width: 0; }
.handover-actual label span { color: var(--muted, #75695d); font-size: 12px; }
.handover-actual input, .handover-actual textarea { width: 100%; min-width: 0; padding: 9px 10px; border: 1px solid var(--line, #ded2c2); border-radius: 8px; background: var(--field, #fff); color: inherit; font: inherit; }
.handover-difference { display: flex; justify-content: space-between; padding: 10px 11px; border-radius: 8px; background: #eef4ec; color: #365f39; }
.handover-difference.is-over { background: #eef4ec; color: #365f39; }
.handover-difference.is-short { background: #fff0ed; color: #9b271f; }
.handover-actual > button { min-height: 44px; border: 0; border-radius: 9px; background: var(--accent, #ab2b21); color: #fff; font: inherit; font-weight: 700; }
.handover-actual > button:disabled { opacity: .55; }
.handover-history { border-top: 1px solid var(--line, #ded2c2); padding-top: 13px; }
.handover-history > header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.handover-history h4 { margin: 0; font-size: 15px; }
.handover-history p { margin: 3px 0 0; color: var(--muted, #75695d); font-size: 12px; }
.handover-history > header > span { color: var(--muted, #75695d); font-size: 12px; }
.handover-history-list { display: grid; margin-top: 8px; }
.handover-history-list article { display: grid; grid-template-columns: 8px minmax(0, 1fr) auto; align-items: center; gap: 10px; padding: 10px 0; border-bottom: 1px solid var(--line, #ded2c2); }
.handover-history-mark { width: 7px; height: 7px; border-radius: 50%; background: #4f7852; }
.handover-history-mark.is-short { background: #a32921; }
.handover-history-mark.is-over { background: #b17c25; }
.handover-history-list strong, .handover-history-list small, .handover-history-list em { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.handover-history-list small, .handover-history-list em { margin-top: 2px; color: var(--muted, #75695d); font-size: 12px; font-style: normal; }
.handover-history-list b { font-size: 13px; font-variant-numeric: tabular-nums; }
.handover-history-empty { padding: 20px 0 4px; color: var(--muted, #75695d); font-size: 13px; text-align: center; }
@media (max-width: 640px) {
  .handover-grid { grid-template-columns: 1fr; }
  .handover-head { align-items: flex-start; }
}
@media (max-width: 360px) {
  .handover-head h3 { font-size: 17px; }
  .handover-actual { grid-template-columns: 1fr; }
}
</style>
