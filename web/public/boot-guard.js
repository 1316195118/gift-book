// 启动兜底：入口脚本没跑起来时，别让用户对着启动骨架干等。
// ---------------------------------------------------------------------------
// 触发场景：离线且分块没缓存、发版后旧分块 404、网络中断只下了一半。
// 这些情况 main.js 根本不会执行，所以这段逻辑必须独立成文件、由 index.html
// 直接引入（CSP 是 script-src 'self'，内联脚本会被拦掉）。
// 8 秒后仍停在骨架上就换成可操作的提示；清缓存 + 注销 SW 再重载。
(function () {
  // 用可操作的错误说明替换长时间未加载的启动骨架。
  function showFailure() {
    var app = document.getElementById('app')
    var skeleton = document.getElementById('gb-boot-skeleton')
    if (!app || !skeleton || document.getElementById('gb-boot-failed')) return
    app.innerHTML =
      '<div id="gb-boot-failed" role="alert" style="display:flex;flex-direction:column;align-items:center;justify-content:center;max-width:420px;margin:0 auto;padding:40px 20px;text-align:center;font:15px/1.7 -apple-system,\'Segoe UI\',\'PingFang SC\',\'Microsoft YaHei\',sans-serif;color:#241c14;background:#faf4e9;min-height:100vh;min-height:100dvh;box-sizing:border-box">' +
      '<div style="display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:5px;background:#ab2b21;color:#fffaf2;font-size:22px;font-family:KaiTi,STKaiti,serif">礼</div>' +
      '<h1 style="margin:22px 0 10px;font-size:19px;font-weight:600">页面没能加载出来</h1>' +
      '<p style="margin:0 0 6px;color:#6e604e">常见原因是网络中断，或缓存里的旧文件已经不在了。</p>' +
      '<p style="margin:0 0 24px;color:#6e604e">账簿数据保存在服务器上，重新加载不会丢失。</p>' +
      '<button id="gb-boot-retry" type="button" style="min-height:44px;padding:0 22px;border:0;border-radius:8px;background:#ab2b21;color:#fffaf2;font-size:15px;font-weight:600">重新加载</button>' +
      '<p id="gb-boot-note" style="margin:14px 0 0;font-size:12px;color:#6c614d"></p>' +
      '</div>'
    var btn = document.getElementById('gb-boot-retry')
    var note = document.getElementById('gb-boot-note')
    btn.addEventListener('click', function () {
      btn.disabled = true
      btn.textContent = '正在重试…'
      note.textContent = '正在清理旧缓存并重新下载…'
      var clean = []
      if ('caches' in window) {
        clean.push(caches.keys().then(function (keys) {
          return Promise.all(keys.map(function (key) { return caches.delete(key) }))
        }))
      }
      if (navigator.serviceWorker) {
        clean.push(navigator.serviceWorker.getRegistrations().then(function (regs) {
          return Promise.all(regs.map(function (reg) { return reg.unregister() }))
        }))
      }
      Promise.all(clean).catch(function () {}).then(function () { location.reload() })
    })
  }

  window.setTimeout(showFailure, 6000)

  // 分块 404 / 解析失败会在资源上触发 error（冒泡到 window 需要捕获）。
  window.addEventListener('error', function (event) {
    var target = event.target
    if (target && target.tagName === 'SCRIPT') window.setTimeout(showFailure, 300)
  }, true)
})()
