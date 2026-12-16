import { describe, expect, it } from 'vitest'
import { friendlyUpdateError, releaseNotesUrl, updateSupport, type UpdateEnvironment } from './updates'

const base: UpdateEnvironment = {
  packaged: true,
  platform: 'win32',
  portable: false,
  appImage: false,
  macSigned: false,
}

describe('updateSupport', () => {
  it('atualiza o instalador do Windows e o AppImage', () => {
    expect(updateSupport(base).ok).toBe(true)
    expect(updateSupport({ ...base, platform: 'linux', appImage: true }).ok).toBe(true)
  })

  it('não atualiza rodando do código, na versão portátil, no .deb nem no macOS sem assinatura', () => {
    expect(updateSupport({ ...base, packaged: false }).ok).toBe(false)
    expect(updateSupport({ ...base, portable: true }).ok).toBe(false)
    expect(updateSupport({ ...base, platform: 'linux' }).ok).toBe(false)
    expect(updateSupport({ ...base, platform: 'darwin' }).ok).toBe(false)
    expect(updateSupport({ ...base, platform: 'darwin', macSigned: true }).ok).toBe(true)
  })

  it('sempre explica o motivo quando não atualiza', () => {
    const r = updateSupport({ ...base, portable: true })
    expect(r.ok === false && r.reason.length > 10).toBe(true)
  })
})

describe('releaseNotesUrl', () => {
  it('monta a página da versão no repositório do app', () => {
    expect(releaseNotesUrl('1.2.3')).toBe('https://github.com/joao5142/all-in-one-dev/releases/tag/v1.2.3')
  })

  it('recusa qualquer coisa que não seja um número de versão', () => {
    for (const bad of ['1.2', 'v1.2.3', '1.2.3-beta', '1.2.3/../../x', 'https://evil.example', ''])
      expect(releaseNotesUrl(bad)).toBeNull()
  })
})

describe('friendlyUpdateError', () => {
  it('troca erros técnicos por mensagens curtas', () => {
    expect(friendlyUpdateError(new Error('net::ERR_INTERNET_DISCONNECTED'))).toMatch(/conexão/)
    expect(friendlyUpdateError(new Error('sha512 checksum mismatch'))).toMatch(/descartado/)
    expect(friendlyUpdateError(new Error('New version is not signed by the application owner'))).toMatch(
      /assinatura/,
    )
    expect(friendlyUpdateError('Cannot find latest.yml in the latest release artifacts')).toMatch(/publicada/)
  })

  it('não repete o texto original (que pode ter endereços com parâmetros)', () => {
    const msg = friendlyUpdateError(new Error('boom https://x.example/?token=abc'))
    expect(msg).not.toMatch(/token|https/)
  })
})
