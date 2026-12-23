import { describe, expect, it } from 'vitest'
import { guessServer, normalizeAccount } from './email'

describe('servidor de e-mail pelo endereço', () => {
  it('pelo domínio, pelo MX e, sem pista, imap.<domínio>', () => {
    expect(guessServer('a@gmail.com')).toEqual({ provider: 'gmail', host: 'imap.gmail.com' })
    expect(guessServer('a@hotmail.com')?.provider).toBe('microsoft')
    expect(guessServer('a@joao.dev', ['mx1.hostinger.com'])?.host).toBe('imap.hostinger.com')
    expect(guessServer('a@joao.dev', ['aspmx.l.google.com.'])?.provider).toBe('gmail')
    expect(guessServer('a@joao.dev', ['joao-dev.mail.protection.outlook.com'])?.provider).toBe('microsoft')
    expect(guessServer('a@joao.dev', ['mx.falsogoogle.com'])?.host).toBe('imap.joao.dev')
    expect(guessServer('sem arroba')).toBeNull()
  })
  it('conta inválida não passa; Gmail usa sempre o servidor do Google', () => {
    const base = { id: 'a1', provider: 'imap', email: 'a@b.com', host: 'imap.b.com', port: 993 }
    expect(normalizeAccount(base)).toMatchObject({ host: 'imap.b.com', port: 993, user: '' })
    expect(normalizeAccount({ ...base, provider: 'gmail', host: 'mau.com', port: 1 })).toMatchObject({
      host: 'imap.gmail.com',
      port: 993,
    })
    for (const bad of [{ host: 'http://x' }, { host: 'a b' }, { port: 0 }, { email: 'x' }, { id: '../x' }])
      expect(normalizeAccount({ ...base, ...bad }), JSON.stringify(bad)).toBeNull()
  })
})
