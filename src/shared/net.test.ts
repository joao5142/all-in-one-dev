import { describe, expect, it } from 'vitest'
import { isLocalHttpUrl, isLoopbackHost, isLoopbackUrl } from './net'

describe('é este computador?', () => {
  it('nomes e endereços', () => {
    for (const h of ['localhost', 'LOCALHOST', '127.0.0.1', '127.1.2.3', '::1', '[::1]'])
      expect(isLoopbackHost(h)).toBe(true)
    for (const h of [
      'localhost.evil.com',
      'app.localhost',
      '127.0.0.256',
      '10.0.0.1',
      '0.0.0.0',
      'db.exemplo.com',
      '',
    ])
      expect(isLoopbackHost(h)).toBe(false)
  })
  it('endereços completos', () => {
    expect(isLoopbackUrl('http://localhost:5173/x')).toBe(true)
    expect(isLoopbackUrl('http://[::1]:3000')).toBe(true)
    expect(isLoopbackUrl('http://localhost.evil.com/')).toBe(false)
    expect(isLoopbackUrl('http://user@evil.com#@localhost')).toBe(false)
    expect(isLoopbackUrl('nada')).toBe(false)
    expect(isLocalHttpUrl('http://127.0.0.1:8080/x')).toBe(true)
    expect(isLocalHttpUrl('file:///localhost')).toBe(false)
  })
})
