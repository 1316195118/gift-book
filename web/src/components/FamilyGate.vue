<template>
  <div class="auth-gate family-gate" :class="{ 'pwa-family-gate': pwaAppMode }">
    <div class="auth-card">
      <header v-if="pwaAppMode" class="pwa-gate-brand">
        <span class="pwa-gate-seal" aria-hidden="true">礼</span>
        <span class="pwa-gate-brand-copy">
          <small>家庭入口</small>
        </span>
        <span class="pwa-gate-mode">主屏模式</span>
      </header>
      <div v-else class="auth-seal" aria-hidden="true">家</div>
      <h1>{{ adminFamilies.length ? '选择要进入的家庭' : '选择家庭' }}</h1>
      <p v-if="adminFamilies.length">管理员已登录。请选择要进入的家庭，不需要再输入家庭访问码。</p>
      <p v-else-if="entryMode === 'member'">输入家庭管理员发给你的成员配对码，以录入员或只读成员身份进入。</p>
      <p v-else>输入家庭访问码，进入对应家庭的礼簿。不同家庭之间看不到彼此的账簿。</p>
      <button v-if="lastFamily && lastFamily.hasCode" type="button" class="family-last-hint" @click="focusCode">
        上次进入：{{ lastFamily.name }}（输入访问码）
      </button>
      <button v-else-if="lastOpen" type="button" class="family-last-hint" @click="enterOpen(lastOpen)">
        上次进入：{{ lastOpen.name }}
      </button>
      <div v-if="!adminFamilies.length" class="family-entry-mode" role="tablist" aria-label="家庭进入方式">
        <button type="button" role="tab" :aria-selected="entryMode === 'access'" :class="{ active: entryMode === 'access' }" @click="setEntryMode('access')">家庭访问码</button>
        <button type="button" role="tab" :aria-selected="entryMode === 'member'" :class="{ active: entryMode === 'member' }" @click="setEntryMode('member')">成员配对码</button>
      </div>
      <form v-if="!adminFamilies.length && entryMode === 'access'" @submit.prevent="submit">
        <label class="sr-only" for="family-code">家庭访问码</label>
        <input ref="codeInput" v-model="code" type="password" id="family-code" placeholder="家庭访问码" autocomplete="off" required />
        <div v-if="error" class="auth-error" id="family-error" role="alert">{{ error }}</div>
        <button type="submit" id="family-submit" :disabled="busy">{{ busy ? '验证中…' : '进入家庭' }}</button>
      </form>
      <form v-else-if="!adminFamilies.length" @submit.prevent="submitMember">
        <label class="sr-only" for="member-code">成员配对码</label>
        <input ref="memberCodeInput" v-model="memberCode" type="text" id="member-code" placeholder="例如 A1B2-C3D4-E5F6-7890" autocomplete="one-time-code" autocapitalize="characters" required />
        <div v-if="error" class="auth-error" id="family-error" role="alert">{{ error }}</div>
        <button type="submit" id="member-submit" :disabled="busy">{{ busy ? '验证中…' : '以成员身份进入' }}</button>
      </form>
      <div v-if="candidates.length" class="family-open-list">
        <p class="family-open-title">这个访问码对应多个家庭，请选择</p>
        <button
          v-for="item in candidates"
          :key="item.id"
          type="button"
          class="family-default-btn"
          :disabled="busy"
          @click="enterCandidate(item)"
        >
          进入「{{ item.name }}」<small class="family-code-state">{{ item.hasCode ? '已设访问码' : '免访问码' }}</small>
        </button>
      </div>
      <div v-else-if="adminFamilies.length" class="family-open-list">
        <p class="family-open-title">管理员：可进入任意家庭</p>
        <button
          v-for="item in adminFamilies"
          :key="item.id"
          type="button"
          class="family-default-btn"
          :disabled="busy"
          @click="enterOpen(item)"
        >
          进入「{{ item.name }}」<small class="family-code-state">{{ item.hasCode ? '已设访问码' : '免访问码' }}</small>
        </button>
      </div>
      <div v-else-if="openFamilies.length" class="family-open-list">
        <p class="family-open-title">免访问码家庭</p>
        <button
          v-for="item in openFamilies"
          :key="item.id"
          type="button"
          class="family-default-btn"
          :disabled="busy"
          @click="enterOpen(item)"
        >
          进入「{{ item.name }}」
        </button>
      </div>
      <p class="auth-note">访问码由家庭创建者设置，与管理员密码、账簿管理密码都不同。站点管理员登录后，会在这里直接看到可进入的家庭。</p>
      <p v-if="st.multiFamily && !st.authEnabled" class="auth-note is-warning">检测到多个家庭，但还没有设置管理员密码。请先设置，否则家庭管理与整站备份无法使用。</p>
      <button v-if="st.authEnabled && !adminFamilies.length" type="button" class="family-admin-login" id="family-admin-login" @click="openAdminLogin">
        管理员登录
      </button>
      <button v-else-if="!st.authEnabled" type="button" class="family-admin-login" id="family-admin-setup" @click="openAdminSetup">
        首次使用？设置管理员密码
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { api } from '../lib/api.js'
import { state as st } from '../store.js'
import { isPwaAppMode } from '../lib/install.js'

const pwaAppMode = isPwaAppMode()
const openFamilies = ref([])
const adminFamilies = ref([])
const candidates = ref([])
const lastFamily = ref(null)
const code = ref('')
const memberCode = ref('')
const codeInput = ref(null)
const memberCodeInput = ref(null)
const entryMode = ref('access')
const error = ref('')
const busy = ref(false)
let optionsRequest = 0

const lastOpen = computed(() => {
  if (!lastFamily.value || lastFamily.value.hasCode) return null
  return openFamilies.value.find((item) => item.id === lastFamily.value.id) || null
})

// 在本机记录最近进入的家庭摘要，供下次快速选择。
function rememberFamily(family) {
  if (!family || !family.id) return
  try {
    localStorage.setItem('giftbook_last_family', JSON.stringify({
      id: family.id,
      name: family.name,
      hasCode: Boolean(family.hasCode),
    }))
  } catch {
    /* 隐私模式忽略 */
  }
}

// 聚焦家庭访问码输入框，减少一步手动操作。
function focusCode() {
  if (entryMode.value === 'member') memberCodeInput.value?.focus()
  else codeInput.value?.focus()
}

// 在家庭访问码与成员配对码之间切换，并清理旧提示。
function setEntryMode(mode) {
  entryMode.value = mode
  error.value = ''
  candidates.value = []
}

// 打开管理员登录门。
function openAdminLogin() {
  st.authGateMode = 'login'
  st.authGate = true
}

// 打开管理员密码首次设置门。
function openAdminSetup() {
  st.authGateMode = 'setup'
  st.authGate = true
}

// 提交家庭访问码；重码时展示候选家庭供用户选择。
async function submit() {
  if (!code.value || busy.value) return
  busy.value = true
  error.value = ''
  candidates.value = []
  try {
    const result = await api.familyLogin({ accessCode: code.value })
    rememberFamily(result.data)
    location.reload()
  } catch (err) {
    // 修复前可能留下两家同码：让用户选一次，别默认进第一家。
    if (err?.code === 'FAMILY_AMBIGUOUS') {
      candidates.value = Array.isArray(err.data) ? err.data : []
      return
    }
    error.value = err.message || '家庭访问码不正确'
  } finally {
    busy.value = false
  }
}

// 用一次性配对码登录；成功后才刷新页面加载该成员的家庭权限。
async function submitMember() {
  if (!memberCode.value.trim() || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const result = await api.familyMemberLogin({ memberCode: memberCode.value.trim() })
    rememberFamily(result.data)
    location.reload()
  } catch (err) {
    error.value = err.message || '成员配对码不正确或已被撤销'
  } finally {
    busy.value = false
  }
}

// 按管理员登录状态加载开放家庭或完整家庭列表。
async function loadFamilyOptions() {
  const request = ++optionsRequest
  if (!st.authChecked) return
  // 只有开启管理员密码且当前管理员已登录时，家庭门才展示全部家庭并允许免码进入。
  // 未开启管理员密码时，本机虽然可以管理家庭，但进入设码家庭仍必须输入家庭访问码。
  if (st.authEnabled) {
    try {
      const all = await api.listFamilies()
      if (request !== optionsRequest) return
      adminFamilies.value = Array.isArray(all.data) ? all.data : []
      openFamilies.value = []
      candidates.value = []
      return
    } catch {
      if (request !== optionsRequest) return
      adminFamilies.value = []
    }
  }
  try {
    const result = await api.openFamilies()
    if (request !== optionsRequest) return
    openFamilies.value = Array.isArray(result.data) ? result.data : []
  } catch {
    if (request !== optionsRequest) return
    // 读取开放家庭失败时保底显示「我的家庭」按钮。
    openFamilies.value = []
  }
}

watch(
  () => [st.authChecked, st.authEnabled],
  () => { void loadFamilyOptions() },
  { immediate: true },
)

onMounted(async () => {
  try {
    const raw = localStorage.getItem('giftbook_last_family')
    lastFamily.value = raw ? JSON.parse(raw) : null
  } catch {
    lastFamily.value = null
  }
})

// 直接进入免访问码家庭，并在需要时提示输入访问码。
async function enterOpen(item) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  candidates.value = []
  try {
    const result = await api.familyLogin({ familyId: item.id })
    rememberFamily(result.data)
    location.reload()
  } catch (err) {
    // 管理员列表里也可能有需要访问码的家庭（例如单家庭、还没设管理员密码）：
    // 这时不要只报「码不正确」，把焦点送回输入框。
    if (err?.code === 'FAMILY_CODE') {
      error.value = `「${item.name}」需要访问码，请在下面输入后进入`
      focusCode()
    } else {
      error.value = err.message || '进入家庭失败'
    }
  } finally {
    busy.value = false
  }
}

// 重码时用「家庭 + 刚输入的访问码」一起登录，服务端按指定家庭校验。
// 使用用户选择的家庭 ID 和访问码解决同名家庭歧义。
async function enterCandidate(item) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const result = await api.familyLogin({ familyId: item.id, accessCode: code.value })
    rememberFamily(result.data)
    location.reload()
  } catch (err) {
    error.value = err.message || '进入家庭失败'
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.family-entry-mode {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 3px;
  margin: 2px 0 12px;
  padding: 3px;
  border: 1px solid var(--line, #ddd2c2);
  border-radius: 10px;
  background: var(--soft, #f5ede1);
}
.family-entry-mode button {
  min-height: 38px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--muted, #75695d);
  font: inherit;
  font-size: 13px;
  font-weight: 650;
}
.family-entry-mode button.active {
  background: var(--surface, #fffaf2);
  color: var(--ink, #241c14);
  box-shadow: 0 1px 3px rgb(67 43 22 / 10%);
}
#member-code {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  letter-spacing: .04em;
  text-transform: uppercase;
}
@media (max-width: 340px) {
  .family-entry-mode { grid-template-columns: 1fr; }
}
</style>
