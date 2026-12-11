<template>
  <div class="member-panel">
    <section class="member-intro">
      <div><span>家庭成员设备</span><h3>{{ st.family?.name || '当前家庭' }}</h3><p>管理员保留全部权限；录入员可新增和修改礼金；只读成员只能查询、统计和导出。撤销后设备下一次请求立即失效。</p></div>
      <strong>{{ members.length }}<small>个成员</small></strong>
    </section>

    <form class="member-create" @submit.prevent="createMember">
      <label><span>成员名称</span><input v-model="name" type="text" maxlength="30" placeholder="例如：收礼台二号手机" required /></label>
      <label><span>角色</span><select v-model="role"><option value="editor">录入员</option><option value="viewer">只读成员</option><option value="admin">管理员</option></select></label>
      <button type="submit" :disabled="busy">{{ busy ? '生成中…' : '生成配对码' }}</button>
    </form>
    <p v-if="error" class="member-error" role="alert">{{ error }}</p>

    <section v-if="pairing" class="member-pairing" aria-live="polite">
      <span>只显示这一次</span>
      <strong>{{ pairing.code }}</strong>
      <p>把配对码发给「{{ pairing.name }}」。对方在家庭入口选择「成员配对码」登录；关闭后无法再次查看明文。</p>
      <button type="button" @click="copyPairing">复制配对码</button>
    </section>

    <section class="member-list" aria-label="成员授权列表">
      <article v-for="member in members" :key="member.id">
        <span class="member-avatar" aria-hidden="true">{{ String(member.name || '员').slice(0, 1) }}</span>
        <span><strong>{{ member.name }}</strong><small>{{ roleLabel(member.role) }} · {{ member.lastUsedAt ? `最近使用 ${member.lastUsedAt.slice(0, 16)}` : '尚未登录' }}</small></span>
        <button type="button" @click="revoke(member)">撤销</button>
      </article>
      <div v-if="!loading && !members.length" class="member-empty">还没有成员授权。家庭访问码本人仍可按管理员进入。</div>
    </section>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { state as st } from '../store.js'
import { api } from '../lib/api.js'
import { confirm as showConfirm } from '../lib/modal.js'
import { notify } from '../lib/notify.js'

const loading = ref(true)
const busy = ref(false)
const error = ref('')
const name = ref('')
const role = ref('editor')
const members = ref([])
const pairing = ref(null)

// 把服务端角色转成家庭用户可读的名称。
function roleLabel(value) {
  return ({ admin: '管理员', editor: '录入员', viewer: '只读成员' })[value] || '录入员'
}

// 读取当前家庭授权成员；敏感哈希和配对码不会返回。
async function refresh() {
  loading.value = true
  try {
    const result = await api.familyMembers()
    members.value = Array.isArray(result.data) ? result.data : []
  } catch (err) {
    error.value = err.message || '成员列表读取失败'
  } finally {
    loading.value = false
  }
}

// 创建成员并仅展示一次配对码。
async function createMember() {
  if (busy.value) return
  const memberName = name.value.trim()
  if (!memberName) {
    error.value = '请填写成员名称'
    return
  }
  busy.value = true
  error.value = ''
  try {
    const result = await api.createFamilyMember({ name: memberName, role: role.value })
    pairing.value = {
      name: memberName,
      code: result.data?.pairingCode || '',
    }
    name.value = ''
    await refresh()
  } catch (err) {
    error.value = err.message || '成员授权创建失败'
  } finally {
    busy.value = false
  }
}

// 复制一次性配对码；浏览器拒绝剪贴板权限时明确提示手动复制。
async function copyPairing() {
  try {
    await navigator.clipboard.writeText(pairing.value?.code || '')
    notify.success('配对码已复制', '请在安全渠道发送给对应成员。')
  } catch {
    error.value = '无法自动复制，请长按配对码手动复制'
  }
}

// 二次确认后撤销成员设备。
function revoke(member) {
  showConfirm(
    '撤销成员授权',
    `撤销「${member.name}」后，这台设备下一次请求会立即失去访问权限。确定吗？`,
    async () => {
      try {
        await api.deleteFamilyMember(member.id)
        await refresh()
        notify.success('成员已撤销', member.name)
      } catch (err) {
        error.value = err.message || '撤销失败'
      }
    },
  )
}

onMounted(refresh)
</script>

<style scoped>
.member-panel { display: grid; gap: 14px; }
.member-intro { display: flex; justify-content: space-between; gap: 18px; padding-bottom: 13px; border-bottom: 1px solid var(--line, #ded2c2); }
.member-intro span, .member-intro p { color: var(--muted, #75695d); font-size: 12px; }
.member-intro h3 { margin: 3px 0 5px; font-size: 19px; }
.member-intro p { max-width: 63ch; margin: 0; line-height: 1.55; }
.member-intro > strong { flex: none; font-size: 26px; text-align: right; }
.member-intro > strong small { display: block; color: var(--muted, #75695d); font-size: 11px; font-weight: 500; }
.member-create { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(130px, .7fr) auto; align-items: end; gap: 8px; }
.member-create label { display: grid; gap: 5px; min-width: 0; }
.member-create label span { color: var(--muted, #75695d); font-size: 12px; }
.member-create input, .member-create select { width: 100%; min-width: 0; min-height: 42px; padding: 8px 10px; border: 1px solid var(--line, #ded2c2); border-radius: 8px; background: var(--field, #fff); color: inherit; font: inherit; }
.member-create button, .member-pairing button { min-height: 42px; padding: 0 14px; border: 1px solid var(--accent, #ab2b21); border-radius: 8px; background: var(--accent, #ab2b21); color: #fff; font: inherit; font-weight: 650; }
.member-error { margin: 0; color: #9b271f; font-size: 12px; }
.member-pairing { padding: 13px 14px; border: 1px solid #d7bd83; border-radius: 11px; background: #fff8e7; }
.member-pairing > span { color: #7c632e; font-size: 11px; font-weight: 700; letter-spacing: .08em; }
.member-pairing > strong { display: block; margin: 3px 0 5px; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 21px; letter-spacing: .06em; overflow-wrap: anywhere; }
.member-pairing p { margin: 0 0 9px; color: #755f34; font-size: 12px; line-height: 1.5; }
.member-list { display: grid; border-top: 1px solid var(--line, #ded2c2); }
.member-list article { display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; align-items: center; gap: 10px; padding: 10px 0; border-bottom: 1px solid var(--line, #ded2c2); }
.member-avatar { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 9px; background: var(--soft, #f2e9da); font-weight: 700; }
.member-list strong, .member-list small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.member-list small { margin-top: 2px; color: var(--muted, #75695d); font-size: 12px; }
.member-list article > button { min-height: 36px; padding: 0 10px; border: 1px solid var(--line, #ded2c2); border-radius: 8px; background: transparent; color: #9b271f; font: inherit; }
.member-empty { padding: 24px 0 5px; color: var(--muted, #75695d); font-size: 13px; text-align: center; }
@media (max-width: 560px) {
  .member-create { grid-template-columns: 1fr 1fr; }
  .member-create button { grid-column: 1 / -1; }
}
@media (max-width: 360px) {
  .member-create { grid-template-columns: 1fr; }
  .member-intro h3 { font-size: 17px; }
}
</style>
