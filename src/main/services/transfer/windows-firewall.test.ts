import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { allowScript, elevateScript, judge, readFirewall, readScript } from './windows-firewall'

const PUBLIC = 4
const PRIVATE = 2
const ALL = 0x7fffffff
const snapshot = (rules: Parameters<typeof judge>[0]['rules'], more = {}) => ({
  current: PUBLIC,
  enabled: 7,
  blockAll: 0,
  rules,
  ...more,
})

describe('judge', () => {
  it('sem regra, o Windows descarta', () => expect(judge(snapshot([]))).toBe('blocked'))
  it('permissão no perfil certo', () => {
    expect(judge(snapshot([{ allow: true, profiles: ALL, protocol: 17 }]))).toBe('ok')
    expect(judge(snapshot([{ allow: true, profiles: PUBLIC, protocol: 256 }]))).toBe('ok')
  })
  it('permitido só em rede particular, mas a rede é pública', () =>
    expect(judge(snapshot([{ allow: true, profiles: PRIVATE, protocol: 17 }]))).toBe('blocked'))
  it('permissão só de TCP não serve', () =>
    expect(judge(snapshot([{ allow: true, profiles: ALL, protocol: 6 }]))).toBe('blocked'))
  it('bloqueio vale mais que permissão (pergunta do Windows cancelada)', () =>
    expect(
      judge(
        snapshot([
          { allow: true, profiles: ALL, protocol: 17 },
          { allow: false, profiles: PUBLIC, protocol: 17 },
        ]),
      ),
    ).toBe('blocked'))
  it('duas redes ao mesmo tempo: as duas precisam passar', () => {
    const rules = [{ allow: true, profiles: PRIVATE, protocol: 17 }]
    expect(judge(snapshot(rules, { current: PRIVATE + PUBLIC }))).toBe('blocked')
    expect(judge(snapshot(rules, { current: PRIVATE }))).toBe('ok')
  })
  it('firewall desligado, ou recusando tudo', () => {
    expect(judge(snapshot([], { enabled: 0 }))).toBe('ok')
    expect(judge(snapshot([{ allow: true, profiles: ALL, protocol: 17 }], { blockAll: PUBLIC }))).toBe(
      'strict',
    )
  })
})

describe('antivírus com firewall próprio', () => {
  const allowed = [{ allow: true, profiles: ALL, protocol: 17 }]
  it('avisa mesmo com o Windows liberado ou desligado', () => {
    expect(judge(snapshot(allowed, { others: ['AVG Antivirus'] }))).toBe('other')
    expect(judge(snapshot([], { enabled: 0, others: ['AVG Antivirus'] }))).toBe('other')
  })
  it('o que o app consegue resolver vem primeiro', () =>
    expect(judge(snapshot([], { others: ['AVG Antivirus'] }))).toBe('blocked'))
})

describe('scripts', () => {
  const nasty = `C:\\Usuários\\João\\'; calc; "$(calc)"\\All in One Dev.exe`
  it('o caminho do programa nunca aparece como texto do script', () => {
    for (const script of [readScript(nasty), allowScript(nasty)]) expect(script).not.toContain('calc')
  })
  it('o pedido de administrador cabe no limite do Windows', () => {
    const long = `C:\\Users\\${'n'.repeat(180)}\\All in One Dev.exe`
    const outer = elevateScript(allowScript(long), 'C:\\Windows\\powershell.exe')
    const inner = Buffer.from(/FromBase64String\('([^']+)'/.exec(outer)![1]!, 'base64').toString()
    expect(inner.length).toBeLessThan(2000)
    expect(inner.match(/"/g)).toHaveLength(2)
  })
  it('a permissão é só UDP e só para a mesma rede', () => {
    const script = allowScript('C:\\app.exe')
    expect(script).toContain("$r.RemoteAddresses = 'LocalSubnet'")
    expect(script).toContain('$r.Protocol = 17')
  })

  // Os scripts de verdade, num PowerShell de verdade, com um firewall simulado (PWSH=caminho).
  it.runIf(process.env.PWSH)(
    'no PowerShell: lê, libera e lê de novo',
    () => {
      const elevated = (script: string): string => {
        const outer = elevateScript(script, 'x')
        const inner = Buffer.from(/FromBase64String\('([^']+)'/.exec(outer)![1]!, 'base64').toString()
        return /-Command "([^"]+)"$/.exec(inner)![1]!
      }
      const mock = `
function Rule($app, $action, $protocol, $profiles) { [pscustomobject]@{ Name=''; Description=''; RemoteAddresses='*'; Enabled=$true; Direction=1; ApplicationName=$app; Action=$action; Protocol=$protocol; Profiles=$profiles } }
$who = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(nasty).toString('base64')}'))
$script:fw = [pscustomobject]@{ CurrentProfileTypes = 4; Rules = [Collections.ArrayList]@((Rule $who.ToUpper() 0 17 4), (Rule $who 0 6 4), (Rule 'C:\\outro.exe' 0 17 4), (Rule $null 1 17 4)) }
$fw | Add-Member ScriptMethod FirewallEnabled { param($p) $true }
$fw | Add-Member ScriptMethod BlockAllInboundTraffic { param($p) $false }
function Get-CimInstance { param($Namespace, $ClassName) [pscustomobject]@{ displayName='AVG Antivirus'; productState=266240 }; [pscustomobject]@{ displayName='Desligado'; productState=262144 } }
function New-Object { param($ComObject) if ($ComObject -eq 'HNetCfg.FwPolicy2') { $script:fw } else { Rule '' 0 0 0 } }
`
      const out = execFileSync(
        process.env.PWSH!,
        [
          '-NoProfile',
          '-Command',
          `${mock}\n${readScript(nasty)}\n& { ${elevated(allowScript(nasty))} } | Out-Null\n${readScript(nasty)}\n$fw.Rules[2].Enabled`,
        ],
        { encoding: 'utf8' },
      )
        .trim()
        .split(/\r?\n/)
      expect(judge(JSON.parse(out[0]!))).toBe('blocked')
      expect(JSON.parse(out[1]!).others).toEqual(['AVG Antivirus'])
      expect(judge(JSON.parse(out[1]!))).toBe('other')
      expect(out[2]).toBe('True')
    },
    30_000,
  )

  it.runIf(process.platform === 'win32')(
    'no Windows de verdade: a leitura funciona',
    async () => {
      expect((await readFirewall()).state).not.toBe('unknown')
    },
    20_000,
  )
})
