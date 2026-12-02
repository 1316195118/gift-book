// 首页回收站：把 data/.trash 里删除账簿留下的快照列出来，支持一键恢复。
// 只恢复「单本账簿」快照；整站导入快照涉及覆盖现有数据，仍由首页「备份」流程处理。
import { api } from './api.js'
import { state as st } from '../store.js'
import { openModal, closeModal, afterModalRender, alert as showAlert, confirm } from './modal.js'
import { escapeHtml } from './crypto.js'
import { notify } from './notify.js'
import { loadEvents } from '../bootstrap.js'

// 把回收站时间格式化为本地文本。
function displayTime(raw) {
  const match = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(raw || '')
  return match ? `${match[1]}-${match[2]}-${match[3]} ${match[4]}:${match[5]}` : raw || '—'
}

// 把字节数格式化为便于阅读的容量文本。
function sizeText(bytes) {
  const value = Number(bytes) || 0
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`
  return `${Math.max(1, Math.round(value / 1024))} KB`
}

// 打开回收站并加载可恢复条目。
export async function showTrashModal() {
  let items = []
  let snapshots = []
  try {
    const result = await api.listTrash()
    items = Array.isArray(result.data) ? result.data : []
  } catch (error) {
    return showAlert('回收站', `读取失败：${error.message || '请稍后重试'}`)
  }
  // 服务器快照只有管理员能看：家庭成员不需要知道整站/其它家庭的快照存在。
  if (st.family?.admin) {
    try {
      const result = await api.listSnapshots()
      snapshots = Array.isArray(result.data) ? result.data : []
    } catch {
      snapshots = []
    }
  }

  const list = items.length
    ? items
        .map((item) => `
          <div class="gb-trash-item">
            <div class="gb-trash-main">
              <b>${escapeHtml(item.eventName || '未命名账簿')}</b>
              <span>${escapeHtml(displayTime(item.deletedAt))} · ${item.kind === 'event' ? `${item.giftCount} 条记录` : `${item.giftCount} 本账簿`}${item.restored ? ' · 已恢复过' : ''}</span>
            </div>
            ${item.kind === 'event'
              ? `<button type="button" class="gb-link-btn" data-trash-restore="${escapeHtml(item.name)}">${item.restored ? '再次恢复' : '恢复'}</button>`
              : '<span class="gb-trash-note">整站快照 · 请到首页「备份」按需恢复</span>'}
          </div>`)
        .join('')
    : '<div class="gb-empty">没有可恢复的账簿快照。删除账簿后，这里会出现。</div>'

  const snapshotList = snapshots
    .map((item) => `
      <div class="gb-trash-item">
        <div class="gb-trash-main">
          <b>${escapeHtml(item.title || '服务器快照')}</b>
          <span>${escapeHtml(displayTime(item.createdAt))} · ${item.files} 个文件 · ${sizeText(item.bytes)}</span>
        </div>
        <span class="gb-trash-actions">
          <a class="gb-link-btn" href="/api/trash/snapshots/${encodeURIComponent(item.name)}" download>下载</a>
          <button type="button" class="gb-link-btn is-danger" data-snapshot-delete="${escapeHtml(item.name)}">删除</button>
        </span>
      </div>`)
    .join('')
  const snapshotSection = snapshotList
    ? `<section class="gb-snapshot-section">
        <h4>服务器快照</h4>
        <p class="gb-picker-intro">整站还原、家庭还原或删除家庭前留下的原始目录，不提供一键恢复（避免绕过家庭与账簿校验）；可以先下载留存。</p>
        ${snapshotList}
      </section>`
    : ''

  const html = `
    <div id="gb-trash-list" class="gb-trash-list">
      <p class="gb-picker-intro">删除账簿时，服务器会在数据目录保留一份快照。这里可以恢复单本账簿；恢复不会覆盖现有账簿，快照本身也会保留。</p>
      ${list}
      <p class="gb-picker-hint">恢复后请用原来的管理密码打开账簿。整站快照（导入备份前的旧数据）涉及覆盖现有账簿，不提供一键恢复。</p>
      ${snapshotSection}
    </div>`

  openModal('回收站', { type: 'html', html }, [{ text: '关闭', class: 'modal-btn-ghost' }], { size: 'large', dismissable: true })

  afterModalRender(() => {
    const root = document.getElementById('gb-trash-list')
    root?.addEventListener('click', (event) => {
      const removeButton = event.target.closest('[data-snapshot-delete]')
      if (removeButton) {
        const name = removeButton.dataset.snapshotDelete
        const snapshot = snapshots.find((entry) => entry.name === name)
        confirm(
          '删除服务器快照',
          `将永久删除服务器上的「${snapshot?.title || name}」快照，无法恢复。确认已不再需要它了吗？`,
          async () => {
            try {
              await api.deleteSnapshot(name)
              notify.success('快照已删除', '服务器上的原始目录已移除。')
              closeModal()
              showTrashModal()
            } catch (error) {
              showAlert('删除失败', error.message || '请稍后重试。')
            }
          },
        )
        return
      }
      const button = event.target.closest('[data-trash-restore]')
      if (!button) return
      const name = button.dataset.trashRestore
      const item = items.find((entry) => entry.name === name)
      if (!item) return
      confirm(
        '恢复账簿',
        `将把「${item.eventName || '这本账簿'}」及其 ${item.giftCount} 条记录恢复到首页账簿列表；现有账簿不会被覆盖。`,
        async () => {
          try {
            await api.restoreTrash(name)
            closeModal()
            await loadEvents()
            notify.success('账簿已恢复', `「${item.eventName || '这本账簿'}」已回到首页，可用原来的管理密码打开。`, { duration: 5000 })
          } catch (error) {
            notify.warn('恢复失败', error.message || '请稍后重试。', { duration: 5000 })
          }
        },
      )
    })
  })
}
