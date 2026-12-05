// 站点公开访问地址设置：管理员保存公网根域名，普通家庭成员只读查看。
import { state as st } from '../store.js'
import { api } from './api.js'
import { openModal, closeModal, afterModalRender } from './modal.js'
import { escapeHtml } from './crypto.js'
import { notify } from './notify.js'
import {
  fallbackPublicURLAccess,
  isPrivatePublicURL,
  normalizePublicURLInput,
  publicURLSourceLabel,
} from './public-link.js'

// 生成公开访问地址设置弹窗的 HTML 内容。
export function settingsHtml(info) {
  const editable = Boolean(info.admin)
  const effective = String(info.effectiveUrl || '').replace(/\/$/, '')
  const detected = String(info.detectedUrl || '').replace(/\/$/, '')
  const privateHint = isPrivatePublicURL(effective)
    ? '<p class="field-hint is-warning" data-public-url-private>当前是内网或本机地址，宾客用手机流量通常打不开；保存时允许，但建议填写公网域名。</p>'
    : ''
  return `
    <div id="gb-public-url-settings" class="gb-public-url-settings">
      <p class="gb-picker-intro">宾客扫码和来访登记会共用这个公网根地址。保存后，复制链接与新生成的二维码立即使用它。</p>
      <label class="field-label" for="gb-public-url-input">公开访问地址</label>
      <div class="gb-guest-link">
        <input
          id="gb-public-url-input"
          type="url"
          inputmode="url"
          autocomplete="url"
          spellcheck="false"
          value="${escapeHtml(info.savedUrl || '')}"
          placeholder="https://giftbook.example.com"
          ${editable ? '' : 'readonly'}
        />
      </div>
      <p class="gb-guest-validity">当前生效：<b>${escapeHtml(effective || '未检测到')}</b><br />来源：${escapeHtml(publicURLSourceLabel(info.source))}${detected ? `<br />本机自动检测：${escapeHtml(detected)}` : ''}</p>
      ${privateHint}
      <p class="field-hint is-warning">请确认宾客在酒店或会场 Wi-Fi 与手机流量下都能打开这个地址。公网推荐 HTTPS；反向代理必须映射域名根路径 / 到礼簿 8099 端口。</p>
      <p class="field-hint">绿联客户端生成的 UGREENlink / <code>ugdocker.link</code> 快捷入口通常先要求登录绿联账户，不能直接发给宾客。只有手机无痕窗口和移动流量下、无需 NAS 或绿联账户即可打开的反向代理 HTTPS 根地址才适合填写。仅当代理确实传入可信转发头时才设置 GIFTBOOK_TRUST_PROXY=1；仍保留局域网 HTTP 直连时不要开启 GIFTBOOK_FORCE_HTTPS。</p>
      ${editable ? '' : '<p class="field-hint is-warning">当前设备不是站点管理员，只能查看地址；请在管理员登录后修改。</p>'}
      <div id="gb-public-url-error" class="gb-inline-error" role="alert"></div>
    </div>`
}

// 打开公开访问地址设置，并在保存或返回时把控制权交回登记面板。
export async function openPublicURLSettings({ onSaved = null, onBack = null } = {}) {
  let info = fallbackPublicURLAccess(Boolean(st.family?.admin))
  try {
    const result = await api.sitePublicURL()
    info = { ...info, ...(result.data || {}) }
  } catch { /* 读取失败时保留当前页面自动检测地址，设置弹窗仍可打开 */ }
  const editable = Boolean(info.admin)
  const actions = []
  if (editable && info.savedUrl) {
    actions.push({
      text: '清除保存地址',
      class: 'modal-btn-ghost',
      keepOpen: true,
      // 清除网页保存值，并回退到环境变量或当前主机。
      handler: () => savePublicURL('', onSaved),
    })
  }
  if (onBack) {
    actions.push({
      text: '返回登记面板',
      class: 'modal-btn-ghost',
      // 不修改地址时返回原来的宾客或来访登记面板。
      handler: () => onBack(),
    })
  } else {
    actions.push({ text: '关闭', class: 'modal-btn-ghost' })
  }
  if (editable) {
    actions.push({
      text: '保存',
      class: 'modal-btn-primary',
      keepOpen: true,
      // 校验并保存当前输入的公网根地址。
      handler: () => {
        const input = document.getElementById('gb-public-url-input')
        return savePublicURL(input?.value || '', onSaved)
      },
    })
  }
  openModal('公开访问地址', { type: 'html', html: settingsHtml(info) }, actions, { dismissable: true })
  afterModalRender(() => {
    const input = document.getElementById('gb-public-url-input')
    if (input && editable) {
      input.focus()
      input.select()
    }
  })
}

// 把输入交给服务端保存；成功时通知调用方刷新复制链接和二维码。
export async function savePublicURL(raw, onSaved) {
  const errorBox = document.getElementById('gb-public-url-error')
  let normalized = ''
  try {
    normalized = normalizePublicURLInput(raw)
  } catch (error) {
    if (errorBox) errorBox.textContent = error.message
    return
  }
  if (errorBox) errorBox.textContent = ''
  try {
    const result = await api.saveSitePublicURL(normalized)
    const info = result.data || {}
    notify.success(normalized ? '公开访问地址已保存' : '已清除公开访问地址', '复制链接和新生成的二维码会使用最新地址。')
    closeModal()
    if (onSaved) onSaved(info)
  } catch (error) {
    if (errorBox) errorBox.textContent = error.message || '保存失败，请稍后重试'
  }
}
