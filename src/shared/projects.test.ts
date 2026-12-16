import { describe, expect, it } from 'vitest'
import {
  isLocalUrl,
  localUrlIn,
  looksLikeCredentialFile,
  looksSecret,
  normalizeAccesses,
  normalizeCommands,
  normalizeProjects,
  parseGitStatus,
  pickScripts,
  secretFieldIn,
} from './projects'

describe('estado do git', () => {
  it('lê branch, alterações e commits para enviar e puxar', () => {
    const out = [
      '# branch.oid 1234567890abcdef',
      '# branch.head feat/guia-auto',
      '# branch.upstream origin/feat/guia-auto',
      '# branch.ab +2 -1',
      '1 .M N... 100644 100644 100644 a b src/a.ts',
      '2 R. N... 100644 100644 100644 a b R100 novo.ts\tvelho.ts',
      '? solto.txt',
      'u UU N... 1 2 3 4 a b c conflito.ts',
    ].join('\n')
    expect(parseGitStatus(out)).toEqual({
      branch: 'feat/guia-auto',
      changed: 4,
      ahead: 2,
      behind: 1,
      upstream: true,
    })
  })

  it('repositório limpo, sem remota, e HEAD solto', () => {
    expect(parseGitStatus('# branch.oid abc\n# branch.head main\n')).toEqual({
      branch: 'main',
      changed: 0,
      ahead: 0,
      behind: 0,
      upstream: false,
    })
    expect(parseGitStatus('# branch.oid 1234567890\n# branch.head (detached)\n').branch).toBe(
      'solto em 1234567',
    )
  })
})

describe('comandos', () => {
  it('escolhe os scripts mais úteis e recusa nomes perigosos', () => {
    expect(pickScripts(['zeta', 'test', 'dev', 'pretest', 'a & del', 'build:prod', 'lint'])).toEqual([
      'dev',
      'build:prod',
      'test',
      'lint',
      'zeta',
    ])
  })

  it('comando do usuário precisa de nome, texto e uma linha só', () => {
    const list = normalizeCommands([
      { label: 'migrar', command: 'php artisan migrate' },
      { label: 'x', command: 'a\nb' },
      { label: '', command: 'y' },
    ])
    expect(list.map((c) => c.label)).toEqual(['migrar'])
  })

  it('acha o endereço local na saída, mesmo com cores', () => {
    expect(localUrlIn('  ➜  Local:   \x1b[36mhttp://localhost:5173/\x1b[0m')).toBe('http://localhost:5173/')
    expect(localUrlIn('listening on https://example.com:443')).toBeNull()
    expect(isLocalUrl('http://127.0.0.1:8080/x')).toBe(true)
    expect(isLocalUrl('http://localhost.evil.com:80/')).toBe(false)
  })

  it('normaliza a configuração', () => {
    const c = normalizeProjects({
      groups: [{ name: ' Acme ', folders: ['D:\\a', 'D:\\a', 5] }, 7],
      commands: { 'D:\\a': [{ label: 'x', command: 'y' }], b: [] },
    })
    expect(c.groups).toHaveLength(1)
    expect(c.groups[0]).toMatchObject({ name: 'Acme', folders: ['D:\\a'] })
    expect(Object.keys(c.commands)).toEqual(['D:\\a'])
  })
})

describe('mapa de acessos', () => {
  it('aceita onde a senha está, recusa a própria senha', () => {
    expect(looksSecret('Bitwarden › Acme › AWS prod')).toBeNull()
    expect(looksSecret('joao.paulo@acme.com.br (IAM)')).toBeNull()
    expect(looksSecret('Token de deploy: no cofre do CI')).toBeNull()
    expect(looksSecret('usuário de teste 0001, só pela VPN')).toBeNull()
    expect(looksSecret('senha: Abc123!@#')).not.toBeNull()
    expect(looksSecret('a senha é Abc123xyz')).toMatch(/senha/)
    expect(looksSecret('q7#Vt9!mRx2@Lp4$Kz8')).toMatch(/cara de senha/)
    expect(looksSecret('sk-or-v1-0123456789abcdef0123456789abcdef0123456789abcdef')).not.toBeNull()
  })

  it('aponta o campo com problema e normaliza a lista', () => {
    expect(secretFieldIn({ system: 'AWS', note: 'password = hunter2222' })?.[0]).toBe('Observação')
    expect(secretFieldIn({ system: 'AWS', where: '1Password > AWS' })).toBeNull()
    expect(
      normalizeAccesses([{ system: 'AWS', reviewedAt: 'ontem' }, { login: 'sem sistema' }]),
    ).toMatchObject([{ system: 'AWS', reviewedAt: '' }])
  })

  it('reconhece arquivo solto de senha só pelo nome', () => {
    for (const name of [
      'db.txt',
      'gmail pass.txt',
      'envs.txt',
      'Senhas.xlsx',
      '.env',
      '.env.production',
      'aws-keys.csv',
      'id_rsa.pem'.replace('id_rsa', 'chave'),
    ])
      expect(looksLikeCredentialFile(name), name).toBe(true)
    for (const name of [
      'README.md',
      'package.json',
      '.env.example',
      'relatorio.txt',
      'debug.log',
      'passeio.png',
      'keyboard.md',
    ])
      expect(looksLikeCredentialFile(name), name).toBe(false)
  })
})
