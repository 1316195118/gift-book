// 设置里的二级面板：按需加载组件，避免首屏体积变大。
import { openModal } from './modal.js'
import { safeImport } from './lazy.js'

// 按需打开指定组件或功能面板。
async function openComponent(name, title, size = 'default') {
  const mod = await safeImport(() => import('../components/dialogs.js'), name)
  if (!mod) return
  const component = mod[name]
  if (!component) return
  openModal(title, { type: 'component', component }, [], { size, dismissable: true })
}

// 打开家庭设置面板。
export function showFamilySettings() {
  return openComponent('FamilySettingsPanel', '家庭设置')
}

// 打开家庭成员设备授权面板。
export function showFamilyMembers() {
  return openComponent('FamilyMembersPanel', '家庭成员权限')
}

// 打开家庭归档列表。
export function showFamilyArchives() {
  return openComponent('FamilyArchivePanel', '家庭归档', 'large')
}

// 打开家庭总览。
export function showFamilyOverview() {
  return openComponent('FamilyOverviewPanel', '家庭总览', 'large')
}

// 打开管理员审计日志。
export function showAuditLog() {
  return openComponent('AuditPanel', '操作记录', 'large')
}

// 打开关于与版本信息面板。
export function showAboutPanel() {
  return openComponent('AboutPanel', '本机与关于')
}

// 打开备份健康中心。
export function showBackupHealth() {
  return openComponent('BackupHealthCenter', '备份健康中心', 'large')
}

// 打开家庭分类显示设置。
export function showCategorySettings() {
  return openComponent('CategorySettingsPanel', '首页分类')
}
