<template>
  <div v-if="pwaAppMode" id="app-container">
    <div id="setup-screen" class="pwa-setup">
      <header class="pwa-flow-bar pwa-setup-bar">
        <button type="button" class="pwa-flow-back" aria-label="返回首页" @click="showHome">
          <span aria-hidden="true"></span>
          返回
        </button>
        <div class="pwa-flow-heading">
          <b>新建账簿</b>
          <small>确认资料</small>
        </div>
        <div class="pwa-flow-progress" aria-label="第 2 步，共 2 步">
          <span class="is-active"></span>
          <span class="is-active"></span>
        </div>
      </header>

      <main class="pwa-setup-main">
        <section class="pwa-setup-hero pwa-flow-intro" aria-labelledby="setup-sub">
          <div class="pwa-setup-preview" id="preview-cover" v-html="previewCover" aria-hidden="true"></div>
          <div class="pwa-setup-hero-copy">
            <span>{{ isSolemn ? '白事账簿' : isCustom ? '自定义账簿' : '红事账簿' }}</span>
            <h1 class="setup-title">建立这本账簿</h1>
            <p class="setup-sub" id="setup-sub">名称与起止时间，创建后即可记账。</p>
          </div>
        </section>

        <button
          v-if="existingOptions.length"
          type="button"
          class="pwa-setup-existing-toggle"
          :aria-expanded="Boolean(selectedExisting)"
          @click="selectedExisting = selectedExisting ? '' : existingOptions[0].id"
        >
          <span>已有账簿需要继续？</span>
          <b>{{ selectedExisting ? '收起' : '选择进入' }}</b>
        </button>
        <div v-if="existingOptions.length && selectedExisting" class="pwa-setup-existing">
          <select v-model="selectedExisting" aria-label="选择已有账簿">
            <option v-for="ev in existingOptions" :key="ev.id" :value="ev.id">{{ ev.name }}</option>
          </select>
          <button type="button" class="setup-btn-primary" @click="enterExisting">进入账簿</button>
        </div>

        <form class="pwa-setup-form" autocomplete="off" @submit.prevent="submit">
          <section class="pwa-form-group" aria-labelledby="pwa-setup-basics">
            <header>
              <h2 id="pwa-setup-basics">账簿资料</h2>
              <span>名称与时间会显示在账页和导出封面</span>
            </header>

            <label class="pwa-setup-field" for="event-name">
              <span>账簿名称 <i>必填</i></span>
              <input v-model="form.name" type="text" id="event-name" :placeholder="copy.namePh" required class="setup-input" />
            </label>

            <label v-if="isCustom" class="pwa-setup-field" for="event-template-name">
              <span>场景名称</span>
              <input
                v-model="form.templateName"
                type="text"
                id="event-template-name"
                placeholder="例如：班费、活动收款、营业款"
                maxlength="40"
                class="setup-input"
              />
              <small>用于首页标签和封面题签，不会改变账簿名称。</small>
            </label>

            <div class="pwa-setup-time-grid">
              <fieldset class="pwa-setup-field">
                <legend>开始时间</legend>
                <input v-model="form.startDate" type="date" id="start-date" required class="setup-input" aria-label="开始日期" />
                <input v-model="form.startTime" type="time" id="start-time" required class="setup-input" aria-label="开始时间" />
              </fieldset>
              <fieldset class="pwa-setup-field">
                <legend>结束时间</legend>
                <input v-model="form.endDate" type="date" id="end-date" required class="setup-input" aria-label="结束日期" />
                <input v-model="form.endTime" type="time" id="end-time" required class="setup-input" aria-label="结束时间" />
              </fieldset>
            </div>

            <label class="pwa-setup-field" for="event-location">
              <span id="setup-location-label">{{ copy.locationLabel }} <i>可选</i></span>
              <input v-model="form.location" type="text" id="event-location" :placeholder="copy.locationPh" class="setup-input" maxlength="200" />
            </label>

            <label class="pwa-setup-field" for="event-note">
              <span>备注 <i>可选</i></span>
              <input v-model="form.note" type="text" id="event-note" :placeholder="copy.notePh" class="setup-input" maxlength="4000" />
            </label>
          </section>

          <details class="setup-more pwa-setup-more" ref="moreDetails">
            <summary class="setup-more-summary">
              <span>管理密码、封面与语音</span>
              <b>可选设置</b>
              <svg width="14" height="14" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path fill-rule="evenodd" d="M5.3 7.3a1 1 0 0 1 1.4 0l3.3 3.3 3.4-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" clip-rule="evenodd" />
              </svg>
            </summary>
            <div class="setup-more-body pwa-setup-more-body">
              <section class="pwa-setup-fold" aria-labelledby="pwa-setup-security">
                <header>
                  <h2 id="pwa-setup-security">访问与安全</h2>
                  <span>管理密码用于加密礼金数据，遗忘将无法恢复。</span>
                </header>

                <div class="pwa-setup-field">
                  <span>
                    管理密码
                    <i>建议设置</i>
                    <button
                      type="button"
                      class="pwa-field-help"
                      :aria-label="pwdHelp"
                      :data-hint="pwdHelp"
                    >?</button>
                  </span>
                  <input
                    v-model="form.password"
                    type="password"
                    id="admin-password"
                    placeholder="留空则不设密码"
                    aria-label="管理密码"
                    class="setup-input"
                    autocomplete="new-password"
                  />
                </div>

                <label class="pwa-setup-field" for="admin-password-confirm">
                  <span>确认管理密码</span>
                  <input
                    v-model="form.passwordConfirm"
                    type="password"
                    id="admin-password-confirm"
                    placeholder="再次输入"
                    class="setup-input"
                    autocomplete="new-password"
                  />
                </label>
              </section>

              <section class="pwa-setup-fold" aria-labelledby="pwa-setup-cover">
                <header>
                  <h2 id="pwa-setup-cover">封面样式</h2>
                  <span>点选一套封面，顶部小样同步更新</span>
                </header>
                <div id="cover-style-grid" class="cover-style-grid">
                  <button
                    v-for="style in coverStyles"
                    :key="style.id"
                    type="button"
                    class="cover-style-item"
                    :class="{ active: selectedStyle === style.id }"
                    :aria-pressed="selectedStyle === style.id"
                    :title="style.name"
                    @click="selectedStyle = style.id"
                  >
                    <span class="cover-style-thumb" v-html="coverFor(style.id)"></span>
                    <span class="cover-style-name">{{ style.name }}</span>
                  </button>
                </div>
              </section>

              <section class="pwa-setup-fold">
                <label class="pwa-setup-field" for="cover-image-upload">
                  <span>上传封面图 <i>可选</i></span>
                  <input type="file" id="cover-image-upload" accept="image/*" class="setup-file" @change="onCoverFile" />
                  <small>建议 595 × 842px、小于 2MB。</small>
                  <img
                    v-if="coverPreview"
                    :src="coverPreview"
                    alt="封面预览"
                    class="cover-edit-preview"
                    width="595"
                    height="842"
                    loading="lazy"
                    decoding="async"
                  />
                </label>

                <label class="pwa-setup-field" for="event-voice">
                  <span>语音播报音色</span>
                  <select v-model="form.voiceName" id="event-voice">
                    <option value="">默认音色</option>
                    <optgroup v-for="group in voiceGroups" :key="group.label" :label="group.label">
                      <option v-for="option in group.options" :key="option.value" :value="option.value">{{ option.label }}</option>
                    </optgroup>
                  </select>
                  <button type="button" id="preview-create-voice-btn" class="setup-btn-ghost" @click="preview">试听</button>
                  <small id="voice-hint">{{ voiceHintText }}</small>
                </label>
              </section>
            </div>
          </details>

          <div class="pwa-setup-submit-dock">
            <button type="submit" class="setup-submit" :disabled="submitting">
              {{ submitting ? '正在创建…' : '创建并开始记账' }}
            </button>
          </div>
        </form>
      </main>
    </div>
  </div>

  <div v-else id="app-container">
    <div id="setup-screen" :class="{ 'pwa-setup': pwaAppMode }">
      <div class="setup-head">
        <button type="button" class="back-link" @click="showHome">← 返回首页</button>
        <div class="browser-flow-progress" aria-label="新建账簿第 2 步，共 2 步">
          <span class="is-done"><b>01</b>选择场景</span>
          <i aria-hidden="true"></i>
          <span class="is-active"><b>02</b>填写资料</span>
        </div>
        <div class="setup-badge">{{ isSolemn ? '白 事' : isCustom ? '自 定 义' : '红 事' }}</div>
      </div>
      <div class="setup-heading-copy">
        <span class="home-eyebrow"><i aria-hidden="true"></i>最后确认，创建后即可开始录入</span>
        <h1 class="setup-title">创建新账簿</h1>
        <p class="setup-sub" id="setup-sub">{{ copy.setupSub }}</p>
      </div>
      <div class="setup-divider"></div>

      <div v-if="existingOptions.length" id="select-event-section" class="setup-section">
        <div class="setup-section-title">从已有账簿继续</div>
        <div class="setup-select-row">
          <select v-model="selectedExisting" aria-label="选择已有账簿">
            <option value="">请选择一本账簿</option>
            <option v-for="ev in existingOptions" :key="ev.id" :value="ev.id">{{ ev.name }}</option>
          </select>
          <button class="setup-btn-primary" @click="enterExisting">进入</button>
        </div>
      </div>

      <div class="setup-body">
        <form class="setup-form" autocomplete="off" @submit.prevent="submit">
          <div class="form-section-title"><span>01</span>账簿信息</div>
          <div class="setup-field">
            <label class="setup-label" for="event-name">账簿名称 <span class="req">*</span></label>
            <input v-model="form.name" type="text" id="event-name" :placeholder="copy.namePh" required class="setup-input" />
          </div>
          <div v-if="isCustom" class="setup-field">
            <label class="setup-label" for="event-template-name">自定义模板名称</label>
            <input v-model="form.templateName" type="text" id="event-template-name" placeholder="例如：班费 / 活动收款 / 营业款" maxlength="40" class="setup-input" />
            <p class="setup-hint">它会显示在首页账簿标签和封面题签上；不改动账簿名称。</p>
          </div>

          <div class="setup-grid2">
            <div class="setup-field">
              <label class="setup-label" for="start-date">开始时间 <span class="req">*</span></label>
              <div class="setup-dt">
                <input v-model="form.startDate" type="date" id="start-date" required class="setup-input" aria-label="开始日期" />
                <input v-model="form.startTime" type="time" id="start-time" required class="setup-input" aria-label="开始时间" />
              </div>
            </div>
            <div class="setup-field">
              <label class="setup-label" for="end-date">结束时间 <span class="req">*</span></label>
              <div class="setup-dt">
                <input v-model="form.endDate" type="date" id="end-date" required class="setup-input" aria-label="结束日期" />
                <input v-model="form.endTime" type="time" id="end-time" required class="setup-input" aria-label="结束时间" />
              </div>
            </div>
          </div>

          <div class="setup-grid2">
            <div class="setup-field">
              <label class="setup-label" for="event-location" id="setup-location-label">{{ copy.locationLabel }}</label>
              <div class="field-shell">
                <svg class="field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 21s6.5-5.4 6.5-10.2A6.5 6.5 0 0 0 5.5 10.8C5.5 15.6 12 21 12 21Z" /><circle cx="12" cy="10.6" r="2.4" /></svg>
                <input v-model="form.location" type="text" id="event-location" :placeholder="copy.locationPh" class="setup-input" maxlength="200" />
              </div>
            </div>
            <div class="setup-field">
              <label class="setup-label" for="event-note">账簿备注</label>
              <div class="field-shell">
                <svg class="field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M5 5.5h14M5 10h14M5 14.5h9M5 19h6" /></svg>
                <input v-model="form.note" type="text" id="event-note" :placeholder="copy.notePh" class="setup-input" maxlength="4000" />
              </div>
            </div>
          </div>

          <div class="form-section-title"><span>02</span>访问与安全</div>
          <div class="setup-grid2">
            <div class="setup-field">
              <label class="setup-label" for="admin-password">管理密码 <span class="opt">建议设置</span><span class="gb-hint" :data-hint="pwdHelp" role="note" :aria-label="pwdHelp" tabindex="0">?</span></label>
              <div class="field-shell">
                <svg class="field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.2" /><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7M12 14.4v2.6" /></svg>
                <input v-model="form.password" type="password" id="admin-password" placeholder="留空则不设密码" class="setup-input" autocomplete="new-password" />
              </div>
            </div>
            <div class="setup-field">
              <label class="setup-label" for="admin-password-confirm">确认密码</label>
              <div class="field-shell">
                <svg class="field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.2" /><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7M12 14.4v2.6" /></svg>
                <input v-model="form.passwordConfirm" type="password" id="admin-password-confirm" placeholder="再次输入" class="setup-input" autocomplete="new-password" />
              </div>
            </div>
          </div>

          <details class="setup-more" ref="moreDetails">
            <summary class="setup-more-summary">
              <span>更多设置（封面 / 语音）</span>
              <svg width="14" height="14" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" clip-rule="evenodd" /></svg>
            </summary>
            <div class="setup-more-body">
              <div class="setup-field">
                <label class="setup-label">封面样式<span class="gb-hint" data-hint="点选一套封面，右侧实时预览；导出与打印使用同一套封面。" role="note" aria-label="点选一套封面，右侧实时预览；导出与打印使用同一套封面。" tabindex="0">?</span></label>
                <div id="cover-style-grid" class="cover-style-grid">
                  <button
                    v-for="style in coverStyles"
                    :key="style.id"
                    type="button"
                    class="cover-style-item"
                    :class="{ active: selectedStyle === style.id }"
                    :aria-pressed="selectedStyle === style.id"
                    :title="style.name"
                    @click="selectedStyle = style.id"
                  >
                    <span class="cover-style-thumb" v-html="coverFor(style.id)"></span>
                    <span class="cover-style-name">{{ style.name }}</span>
                  </button>
                </div>
              </div>
              <div class="setup-field">
                <label for="cover-image-upload" class="setup-label">上传封面图（可选）<span class="gb-hint" data-hint="不上传也行，导出时会自动生成封面。建议 595 × 842px、小于 2MB。" role="note" aria-label="不上传也行，导出时会自动生成封面。建议 595 × 842px、小于 2MB。" tabindex="0">?</span></label>
                <input type="file" id="cover-image-upload" accept="image/*" class="setup-file" @change="onCoverFile" />
                <img
                  v-if="coverPreview"
                  :src="coverPreview"
                  alt="封面预览"
                  class="cover-edit-preview"
                  width="595"
                  height="842"
                  loading="lazy"
                  decoding="async"
                />
              </div>
              <div class="setup-field">
                <label for="event-voice" class="setup-label">语音播报音色</label>
                <div class="setup-dt">
                  <select v-model="form.voiceName" id="event-voice">
                    <option value="">默认音色</option>
                    <optgroup v-for="group in voiceGroups" :key="group.label" :label="group.label">
                      <option v-for="option in group.options" :key="option.value" :value="option.value">{{ option.label }}</option>
                    </optgroup>
                  </select>
                  <button type="button" id="preview-create-voice-btn" class="setup-btn-ghost" @click="preview">试听</button>
                </div>
                <p class="setup-hint" id="voice-hint">{{ voiceHintText }}</p>
              </div>
            </div>
          </details>

          <button type="submit" class="setup-submit" :disabled="submitting">{{ submitting ? '正在创建…' : '保存并开始记账' }}</button>
        </form>

        <aside class="setup-preview" aria-label="封面实时预览">
          <div class="preview-heading"><span>封面预览</span><small><i aria-hidden="true"></i>实时同步</small></div>
          <div class="preview-cover" id="preview-cover" v-html="previewCover"></div>
          <p class="preview-hint">封面实时渲染，打印时自动排版<br />无需图片，文字与主题同步更新</p>
          <ul class="preview-checklist" aria-label="创建后可用功能">
            <li><span aria-hidden="true">✓</span><div><b>多人同时登记</b><small>自动同步到同一本账簿</small></div></li>
            <li><span aria-hidden="true">✓</span><div><b>统计、打印与导出</b><small>明细与汇总使用同一口径</small></div></li>
            <li><span aria-hidden="true">✓</span><div><b>本地加密保存</b><small>数据留在自己的部署环境</small></div></li>
          </ul>
        </aside>
      </div>
    </div>
  </div>
</template>

<script setup>
// 封面样式只服务模板页、建账页与打印导出，随这些页面按需加载，不占首页首屏。
import '../styles/cover.css'
import { computed, reactive, ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { state as st, hashPassword, NO_PASSWORD_HASH, NO_PASSWORD_KEY, LedgerCrypto } from '../store.js'
import { copyOf, categoryForEvent, templatesFor, themeForCategory, COVER_STYLES, TEMPLATE_DEFAULT_STYLE } from '../lib/content.js'
import { renderCoverMarkup } from '../lib/cover.js'
import { api, ApiError } from '../lib/api.js'
import { showHome, loadEvents, startSession } from '../bootstrap.js'
import { openEvent } from '../lib/actions.js'
import { alert as showAlert } from '../lib/modal.js'
import { maybePromptAutoBackup } from '../lib/autobackup-prompt.js'
import { buildVoiceGroups, voiceHint, previewVoice, resolveVoice } from '../lib/voice.js'
import { celebrate, solemnAck } from '../lib/feedback.js'
import { isPwaAppMode } from '../lib/install.js'

const MAX_COVER_IMAGE_SIZE = 2 * 1024 * 1024
const pwaAppMode = isPwaAppMode()

const copy = computed(() => copyOf(null, st.homeCategory))
// 管理密码的说明收进「?」：既保留首次使用的解释，又不让表单多两行文字。
const pwdHelp = computed(() => `${copy.value.pwdHint} 创建后可在同一网络下多人同时登记，改动会自动同步到各设备。`)
const isSolemn = computed(() => st.homeCategory === 'white')
const isCustom = computed(() => st.homeCategory === 'custom')
const templates = computed(() => templatesFor(st.homeCategory))

const form = reactive({
  name: '',
  startDate: '',
  startTime: '',
  endDate: '',
  endTime: '',
  location: '',
  note: '',
  password: '',
  passwordConfirm: '',
  voiceName: '',
  templateName: '',
})

const selectedTemplate = ref(st.setupTemplate || null)
const selectedStyle = ref('')
const coverPreview = ref('')
const submitting = ref(false)
const selectedExisting = ref('')
const moreDetails = ref(null)

const initialVoices = buildVoiceGroups()
const voiceGroups = ref(initialVoices.groups)
const voiceHintText = ref(voiceHint(initialVoices.usable))
// 保存取消语音列表监听的清理函数，默认不执行任何操作。
let stopVoiceObserver = () => {}

const existingOptions = computed(() => {
  return Object.values(st.cachedEvents || {}).filter((ev) => categoryForEvent(ev, st.homeCategory) === st.homeCategory)
})

const coverStyles = computed(() =>
  COVER_STYLES.filter((item) => item.theme === st.homeCategory),
)

const templateKey = computed(() => {
  if (selectedTemplate.value) return selectedTemplate.value
  const match = templates.value.find((t) => t.name === form.name || t.key === form.name)
  return match ? match.key : templates.value[0].key
})

const previewCover = computed(() =>
  renderCoverMarkup(
    {
      name: form.name.trim() || '账簿名称',
      theme: themeForCategory(st.homeCategory),
      template: isCustom.value ? (form.templateName.trim() || '通用登记') : templateKey.value,
      coverStyle: selectedStyle.value || TEMPLATE_DEFAULT_STYLE[templateKey.value],
      startDateTime: form.startDate ? `${form.startDate}T${form.startTime || '00:00'}` : '',
      location: form.location.trim(),
    },
    false,
    st.homeCategory,
  ),
)

// 根据分类和模板选择封面资源。
const coverFor = (styleId) =>
  renderCoverMarkup(
    {
      theme: themeForCategory(st.homeCategory),
      template: isCustom.value ? (form.templateName.trim() || '通用登记') : templateKey.value,
      coverStyle: styleId || selectedStyle.value || TEMPLATE_DEFAULT_STYLE[templateKey.value],
    },
    true,
    st.homeCategory,
  )

watch(templateKey, (key) => {
  if (!selectedStyle.value) selectedStyle.value = TEMPLATE_DEFAULT_STYLE[key] || ''
}, { immediate: true })

// 按所选日期设置默认开始与结束时间。
function setDefaultTimes() {
  const now = new Date()
  const end = new Date(now.getTime() + 24 * 60 * 60 * 1000)
  // 按固定宽度补零，保证日期和时间字符串格式一致。
  const pad = (num) => String(num).padStart(2, '0')
  // 把日期值格式化为当前地区使用的日期文本。
  const fmtDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  // 把时间值格式化为当前地区使用的 24 小时时间文本。
  const fmtTime = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
  form.startDate = fmtDate(now)
  form.startTime = fmtTime(now)
  form.endDate = fmtDate(end)
  form.endTime = fmtTime(end)
}

// 用所选模板预填账簿名称和默认封面样式，自定义模板使用通用命名。
function initFromTemplate() {
  const key = st.setupTemplate
  if (!key) return
  const template = templates.value.find((t) => t.key === key)
  if (template) form.name = key === 'custom' ? '自定义账簿' : template.name
  if (key === 'custom' && !form.templateName) form.templateName = '通用登记'
  selectedStyle.value = TEMPLATE_DEFAULT_STYLE[key] || ''
}

// 校验并读取用户上传的账簿封面图片。
function onCoverFile(event) {
  const file = event.target.files?.[0]
  if (!file) {
    coverPreview.value = ''
    return
  }
  if (file.size > MAX_COVER_IMAGE_SIZE) {
    showAlert('图片过大', `封面图不能超过 ${MAX_COVER_IMAGE_SIZE / 1024 / 1024}MB，请压缩后重试。`)
    event.target.value = ''
    return
  }
  const reader = new FileReader()
  reader.onload = () => {
    coverPreview.value = String(reader.result || '')
  }
  reader.readAsDataURL(file)
}

// 打开当前设置项的预览弹窗。
function preview() {
  const match = resolveVoice(form.voiceName)
  if (match.status === 'unsupported') {
    showAlert('无法试听', '当前浏览器不支持语音播报。')
    return
  }
  if (match.status === 'missing') {
    showAlert('该音色尚未安装', match.message)
    return
  }
  if (!previewVoice(form.voiceName, copy.value.voiceSample)) {
    showAlert('无法试听', '语音服务暂时不可用，请稍后再试。')
  }
}

// 从已有家庭列表进入指定家庭。
async function enterExisting() {
  if (!selectedExisting.value) {
    showAlert('提示', '请先选择一本账簿。')
    return
  }
  await openEvent(selectedExisting.value)
}

// 校验账簿名称与起止时间，创建账簿并进入主页面。
async function submit() {
  if (submitting.value) return
  const name = form.name.trim()
  const startDateTime = `${form.startDate}T${form.startTime}`
  const endDateTime = `${form.endDate}T${form.endTime}`
  if (!name || !startDateTime || !endDateTime) {
    showAlert('信息不完整', '请填写账簿名称与起止时间。')
    return
  }
  if (form.password && form.passwordConfirm !== form.password) {
    showAlert('密码不一致', '两次输入的密码不一致。')
    return
  }
  if (new Date(startDateTime) >= new Date(endDateTime)) {
    showAlert('时间有误', '开始时间必须早于结束时间。')
    return
  }
  submitting.value = true
  try {
    const payload = {
      name,
      startDateTime,
      endDateTime,
      passwordHash: form.password ? hashPassword(form.password) : NO_PASSWORD_HASH,
      ...(form.password ? { kdf: LedgerCrypto.newKdfParams() } : {}),
      theme: themeForCategory(st.homeCategory),
      category: st.homeCategory,
      voiceName: form.voiceName,
      coverImage: coverPreview.value || null,
      template: isCustom.value
        ? (form.templateName.trim() || '通用登记')
        : (templates.value.find((t) => t.key === templateKey.value)?.name || null),
      coverStyle: selectedStyle.value || null,
      location: form.location.trim(),
      note: form.note.trim(),
      totalAmount: 0,
    }
    const result = await api.createEvent(payload)
    st.currentEvent = result.data
    st.currentPassword = form.password || NO_PASSWORD_KEY
    // 喜字只属于红事；白事、自定义账簿和创建失败一律不触发。
    if (isSolemn.value) solemnAck()
    else if (!isCustom.value) celebrate('囍')
    startSession()
    // 账簿已创建，进入页面不必等待整套账簿列表重拉；列表在后台更新。
    void loadEvents()
    // 首次建账后引导开启自动备份：等入场动画结束再弹，避免和喜字动效打架。
    setTimeout(() => { maybePromptAutoBackup() }, 900)
  } catch (error) {
    if (error instanceof ApiError && error.code === 'NETWORK') {
      showAlert('无法连接', '网络不可用，账簿未创建，请检查连接后重试。')
    } else {
      showAlert('创建失败', error.message || '请稍后重试。')
    }
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  setDefaultTimes()
  initFromTemplate()
  loadEvents()
  if ('speechSynthesis' in window) {
    // 重新读取设备语音列表并保留仍可用的当前选择。
    const refreshVoices = () => {
      const next = buildVoiceGroups()
      voiceGroups.value = next.groups
      voiceHintText.value = voiceHint(next.usable)
    }
    refreshVoices()
    window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices)
    stopVoiceObserver = () => window.speechSynthesis.removeEventListener?.('voiceschanged', refreshVoices)
  }
})

onBeforeUnmount(() => stopVoiceObserver())
</script>
