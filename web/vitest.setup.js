// Node 26 会暴露一个未配置文件的浏览器 localStorage 全局，jsdom 的 storage 因此被遮蔽。
// 单测只要求 Storage 接口，直接用内存实现，避免依赖 Node 启动参数或临时文件。
// 创建符合 Web Storage 最小接口的内存存储。
function memoryStorage() {
  const values = new Map()
  return {
    // 返回当前存储项数量。
    get length() {
      return values.size
    },
    // 清空全部内存存储项。
    clear() {
      values.clear()
    },
    // 按键读取字符串值，不存在时返回 null。
    getItem(key) {
      return values.has(String(key)) ? values.get(String(key)) : null
    },
    // 按键的插入顺序返回指定索引的键名。
    key(index) {
      return [...values.keys()][index] ?? null
    },
    // 删除指定键及其值。
    removeItem(key) {
      values.delete(String(key))
    },
    // 把键和值都转换为字符串后写入内存。
    setItem(key, value) {
      values.set(String(key), String(value))
    },
  }
}

for (const name of ['localStorage', 'sessionStorage']) {
  const current = globalThis[name]
  if (current && typeof current.getItem === 'function') continue
  Object.defineProperty(globalThis, name, {
    configurable: true,
    value: memoryStorage(),
  })
}
