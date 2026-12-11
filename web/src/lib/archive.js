// 结簿归档：账簿级只读状态。服务端在礼金写接口还有一层兜底，这里负责界面与入口。
import { state as st } from '../store.js'
import { alert as showAlert } from './modal.js'

// 判断账簿是否处于结簿只读状态。
export function isArchived() {
  return st.currentEvent?.archived === true
}

// 所有写操作前先过这一关；返回 false 表示已给出提示、调用方应直接停止。
// 检查当前账簿仍可写入，并在业务限制不满足时抛出明确错误。
export function ensureWritable() {
  if (st.family?.canEdit === false || st.family?.role === 'viewer') {
    showAlert('只读成员', '当前设备使用「只读成员」身份，可以查询、统计和导出，但不能新增或修改礼金。请让家庭管理员重新签发录入员授权。')
    return false
  }
  if (!isArchived()) return true
  showAlert('账簿已结簿', '这本账簿已结簿并设为只读。需要继续录入或修改，请先到「设置 → 结簿归档」解除结簿。')
  return false
}
