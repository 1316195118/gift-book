import { describe, expect, it } from 'vitest'
import {
  buildPublicLink,
  normalizePublicURLInput,
  publicLinkHint,
  publicURLSourceLabel,
} from './public-link.js'

describe('公开访问地址与登记链接', () => {
  it('宾客码和来访码都使用保存的公网根域名', () => {
    const access = { source: 'saved', effectiveUrl: 'https://giftbook.example.com' }
    expect(buildPublicLink('/?gift=abc', access, 'http://10.0.0.2:8099/giftbook/'))
      .toBe('https://giftbook.example.com/?gift=abc')
    expect(buildPublicLink('/?visit=abc', access, 'http://10.0.0.2:8099/giftbook/'))
      .toBe('https://giftbook.example.com/?visit=abc')
  })

  it('自动检测时保留当前部署子路径', () => {
    const access = { source: 'detected', effectiveUrl: 'http://10.0.0.2:8099' }
    expect(buildPublicLink('/?gift=abc', access, 'http://10.0.0.2:8099/giftbook/'))
      .toBe('http://10.0.0.2:8099/giftbook/?gift=abc')
  })

  it('用户没写协议时默认补 HTTPS', () => {
    expect(normalizePublicURLInput('giftbook.example.com')).toBe('https://giftbook.example.com')
    expect(normalizePublicURLInput('giftbook.example.com:8443')).toBe('https://giftbook.example.com:8443')
    expect(normalizePublicURLInput('http://192.168.1.5:8099/')).toBe('http://192.168.1.5:8099')
  })

  it('拒绝账号、查询、片段与非根路径', () => {
    for (const value of [
      'https://user' + ':' + 'pass@' + 'giftbook.example.com',
      'https://giftbook.example.com/?from=qr',
      'https://giftbook.example.com/#top',
      'https://giftbook.example.com/giftbook',
      'javascript:alert(1)',
    ]) {
      expect(() => normalizePublicURLInput(value)).toThrow()
    }
  })

  it('自动检测和非 HTTPS 地址给出外网风险提示', () => {
    const hint = publicLinkHint({
      source: 'detected',
      effectiveUrl: 'http://10.0.0.2:8099',
    })
    expect(publicURLSourceLabel('saved')).toBe('网页保存的域名')
    expect(hint).toContain('手机流量')
    expect(hint).toContain('不是 HTTPS')
  })
})
