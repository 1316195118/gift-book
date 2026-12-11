// 低频分析面板：按需加载，不进入记账首屏依赖。
import { openModal } from './modal.js'
import { safeImport } from './lazy.js'

// 按需打开指定组件或功能面板。
async function openComponent(loader, label, title, size = 'large') {
  const mod = await safeImport(loader, label)
  if (!mod?.default) return
  openModal(title, { type: 'component', component: mod.default }, [], { size, dismissable: true })
}

// 打开异常与重复记录复核队列。
export function openReviewQueue() {
  return openComponent(() => import('../components/ReviewQueuePanel.vue'), '异常核对', '异常核对')
}

// 打开宾客资料与往来记录面板。
export function openGuestProfiles() {
  return openComponent(() => import('../components/GuestProfilePanel.vue'), '来宾档案', '跨账簿来宾档案', 'large')
}

// 打开家庭内跨账簿查询；只在浏览器内解密和筛选。
export function openCrossLedgerSearch() {
  return openComponent(() => import('../components/CrossLedgerSearchPanel.vue'), '跨账簿查询', '家庭内跨账簿查询', 'large')
}

// 打开年度人情报告。
export function openAnnualReport() {
  return openComponent(() => import('../components/AnnualReportPanel.vue'), '年度人情报告', '年度人情报告', 'large')
}

// 打开备份健康检查面板。
export function openBackupHealth() {
  return openComponent(() => import('../components/BackupHealthCenter.vue'), '备份健康中心', '备份健康中心', 'large')
}
