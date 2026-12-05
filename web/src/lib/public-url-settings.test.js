import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from './api.js'
import { notify } from './notify.js'
import { savePublicURL, settingsHtml } from './public-url-settings.js'

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

// 准备一个带错误提示框的最小弹窗 DOM，供保存流程写入校验错误。
function mountErrorBox() {
  const wrap = document.createElement('div')
  wrap.id = 'gb-public-url-settings'
  const error = document.createElement('div')
  error.id = 'gb-public-url-error'
  wrap.appendChild(error)
  document.body.appendChild(wrap)
  return error
}

describe('公开访问地址设置弹窗', () => {
  it('管理员可编辑，普通成员只读', () => {
    const adminHtml = settingsHtml({ admin: true, savedUrl: '', effectiveUrl: 'https://giftbook.example.com', source: 'saved' })
    expect(adminHtml).toContain('id="gb-public-url-input"')
    expect(adminHtml).not.toMatch(/id="gb-public-url-input"[\s\S]*?readonly/)
    expect(adminHtml).toContain('保存')

    const memberHtml = settingsHtml({ admin: false, savedUrl: '', effectiveUrl: 'https://giftbook.example.com', source: 'saved' })
    expect(memberHtml).toMatch(/id="gb-public-url-input"[\s\S]*?readonly/)
    expect(memberHtml).not.toContain('清除保存地址')
    expect(memberHtml).toContain('只能查看地址')
  })

  it('内网地址出现外网风险提示，公网域名不出现', () => {
    const privateHtml = settingsHtml({ admin: true, savedUrl: '', effectiveUrl: 'http://192.168.1.5:8099', source: 'detected' })
    expect(privateHtml).toContain('data-public-url-private')
    expect(privateHtml).toContain('手机流量通常打不开')

    const publicHtml = settingsHtml({ admin: true, savedUrl: '', effectiveUrl: 'https://giftbook.example.com', source: 'saved' })
    expect(publicHtml).not.toContain('data-public-url-private')
  })

  it('对输入做 HTML 转义，避免域名配置注入脚本', () => {
    const html = settingsHtml({ admin: true, savedUrl: '"><img src=x onerror=alert(1)>', effectiveUrl: '', source: 'detected' })
    expect(html).not.toContain('<img src=x')
    expect(html).toContain('&lt;img')
  })
})

describe('保存公开访问地址', () => {
  it('非法输入只显示错误，不调用保存接口', async () => {
    const errorBox = mountErrorBox()
    const save = vi.spyOn(api, 'saveSitePublicURL')
    await savePublicURL('https://giftbook.example.com/路径', null)
    expect(save).not.toHaveBeenCalled()
    expect(errorBox.textContent).toContain('根地址')
  })

  it('合法域名规范化后保存，通知成功并回调调用方', async () => {
    mountErrorBox()
    const info = { effectiveUrl: 'https://giftbook.example.com', source: 'saved' }
    const save = vi.spyOn(api, 'saveSitePublicURL').mockResolvedValue({ success: true, data: info })
    const success = vi.spyOn(notify, 'success').mockImplementation(() => {})
    const onSaved = vi.fn()
    await savePublicURL('giftbook.example.com', onSaved)
    expect(save).toHaveBeenCalledWith('https://giftbook.example.com')
    expect(success).toHaveBeenCalled()
    expect(onSaved).toHaveBeenCalledWith(info)
  })

  it('空值表示清除保存地址', async () => {
    mountErrorBox()
    const save = vi.spyOn(api, 'saveSitePublicURL').mockResolvedValue({ success: true, data: { effectiveUrl: '', source: 'detected' } })
    vi.spyOn(notify, 'success').mockImplementation(() => {})
    await savePublicURL('', vi.fn())
    expect(save).toHaveBeenCalledWith('')
  })

  it('接口失败时在弹窗内显示错误且不触发回调', async () => {
    const errorBox = mountErrorBox()
    vi.spyOn(api, 'saveSitePublicURL').mockRejectedValue(new Error('网络异常'))
    const onSaved = vi.fn()
    await savePublicURL('giftbook.example.com', onSaved)
    expect(errorBox.textContent).toContain('网络异常')
    expect(onSaved).not.toHaveBeenCalled()
  })
})
