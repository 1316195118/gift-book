// 更新相关的纯格式化函数，独立成模块供 app-update 与 update-overlay 共用，避免循环依赖。

// 把更新包大小格式化为可读文本。
export function updateSizeLabel(raw) {
  const bytes = Math.max(0, Number(raw) || 0)
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

// 把更新版本号格式化为展示文本。
export function updateVersionLabel(raw) {
  return String(raw || '').trim().replace(/^v/i, '')
}
