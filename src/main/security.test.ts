import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: {}, ipcMain: {}, session: {}, shell: {} }))
const { isSafeExternalUrl, isTrustedSender } = await import('./security')

describe('travas do Electron', () => {
  it('links externos: https e mailto; http só para este computador', () => {
    expect(isSafeExternalUrl('https://openrouter.ai/keys')).toBe(true)
    expect(isSafeExternalUrl('mailto:joao@exemplo.com')).toBe(true)
    expect(isSafeExternalUrl('http://localhost:5173')).toBe(true)
    expect(isSafeExternalUrl('http://127.0.0.1:3000/x')).toBe(true)
    expect(isSafeExternalUrl('http://exemplo.com/?dados=segredo')).toBe(false)
    expect(isSafeExternalUrl('file:///C:/Windows/System32/calc.exe')).toBe(false)
    expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeExternalUrl('smb://servidor/pasta')).toBe(false)
    expect(isSafeExternalUrl('ms-msdt:/id PCWDiagnostic')).toBe(false)
    expect(isSafeExternalUrl('https://user:senha@exemplo.com')).toBe(false)
    expect(isSafeExternalUrl('nada')).toBe(false)
  })

  it('IPC: só a página do app, no quadro principal', () => {
    const urls = { file: 'file:///C:/app/out/renderer/index.html', dev: null }
    expect(isTrustedSender('file:///C:/app/out/renderer/index.html', true, urls)).toBe(true)
    expect(isTrustedSender('file:///C:/app/out/renderer/index.html#report?x=1', true, urls)).toBe(true)
    expect(isTrustedSender('file:///C:/app/out/renderer/index.html', false, urls)).toBe(false)
    expect(isTrustedSender('file:///C:/Users/joao/Downloads/pagina.html', true, urls)).toBe(false)
    expect(isTrustedSender('https://exemplo.com', true, urls)).toBe(false)
    expect(isTrustedSender(undefined, true, urls)).toBe(false)
    const dev = { file: urls.file, dev: 'http://localhost:5173' }
    expect(isTrustedSender('http://localhost:5173/#/x', true, dev)).toBe(true)
    expect(isTrustedSender('http://localhost:5174/', true, dev)).toBe(false)
  })
})
