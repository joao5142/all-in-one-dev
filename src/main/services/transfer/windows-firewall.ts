import { execFile } from 'node:child_process'
import path from 'node:path'
import type { FirewallInfo, FirewallState } from '../../../shared/transfer'

/**
 * O celular é quem procura este PC, então o primeiro pacote vem de fora. O Firewall do Windows
 * descarta esse pacote sem avisar ninguém quando o app não tem permissão de entrada (ou quando
 * a pergunta do Windows foi cancelada, o que cria uma regra de bloqueio). Aqui o app confere
 * isso e, com o "Sim" do Windows (UAC), libera só o necessário.
 */
const UDP = 17
const ANY_PROTOCOL = 256
const PRIVATE = 2
const PROFILES = [1, PRIVATE, 4] // domínio, particular, pública

export interface FirewallSnapshot {
  /** Perfis das redes conectadas agora, somados. */
  current: number
  /** Perfis com o firewall ligado, somados. */
  enabled: number
  /** Perfis que recusam tudo, até o que tem regra, somados. */
  blockAll: number
  /** Regras de entrada, ativas, deste programa. */
  rules: Array<{ allow: boolean; profiles: number; protocol: number }>
  /** Firewalls de outros programas (antivírus) registrados e ligados. */
  others?: string[]
}

/** O pacote do celular passa? Bloqueio vale mais que permissão, como no Windows. */
export function judge(s: FirewallSnapshot): FirewallState {
  const active = PROFILES.filter((p) => s.current & p && s.enabled & p)
  if (active.some((p) => s.blockAll & p)) return 'strict'
  const rules = s.rules.filter((r) => r.protocol === UDP || r.protocol === ANY_PROTOCOL)
  const passes = (p: number): boolean => {
    const here = rules.filter((r) => r.profiles & p)
    return here.length > 0 && here.every((r) => r.allow)
  }
  if (!active.every(passes)) return 'blocked'
  // O Windows deixa passar, mas a palavra final é do firewall do antivírus, e o dele não dá para ler.
  return s.others?.length ? 'other' : 'ok'
}

/** O caminho entra em base64: nenhum caractere dele vira comando. */
const target = (exe: string): string =>
  `$exe = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(exe, 'utf8').toString('base64')}'))`

const MINE = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$f = New-Object -ComObject HNetCfg.FwPolicy2
$mine = @($f.Rules | Where-Object { $_.Enabled -and $_.Direction -eq 1 -and $_.ApplicationName -and [Environment]::ExpandEnvironmentVariables($_.ApplicationName) -eq $exe })`

/** Só lê, sem precisar de administrador. */
export const readScript = (exe: string): string => `${target(exe)}${MINE}
$enabled = 0; $blockAll = 0
foreach ($p in 1, 2, 4) {
  if ($f.FirewallEnabled($p)) { $enabled = $enabled -bor $p }
  if ($f.BlockAllInboundTraffic($p)) { $blockAll = $blockAll -bor $p }
}
$others = @()
try {
  $others = @(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName FirewallProduct |
    Where-Object { ($_.productState -band 0xF000) -eq 0x1000 } | ForEach-Object { [string]$_.displayName })
} catch { }
$rules = @($mine | ForEach-Object { @{ allow = ($_.Action -eq 1); profiles = $_.Profiles; protocol = $_.Protocol } })
ConvertTo-Json -Compress -Depth 3 @{ current = $f.CurrentProfileTypes; enabled = $enabled; blockAll = $blockAll; rules = $rules; others = $others }`

/**
 * Roda como administrador. Desliga (não apaga) os bloqueios de UDP deste programa e cria uma
 * permissão só para ele, só UDP, só para aparelhos da mesma rede e só no tipo de rede em uso.
 */
export const allowScript = (exe: string): string => `${target(exe)}${MINE}
$mine | Where-Object { $_.Action -eq 0 -and $_.Protocol -in ${UDP}, ${ANY_PROTOCOL} } | ForEach-Object { $_.Enabled = $false }
$r = New-Object -ComObject HNetCfg.FWRule
$r.Name = 'All in One Dev - Transferir'
$r.Description = 'Arquivos pela rede local, na tela Transferir.'
$r.ApplicationName = $exe
$r.Protocol = ${UDP}
$r.RemoteAddresses = 'LocalSubnet'
$r.Direction = 1
$r.Action = 1
$r.Profiles = $f.CurrentProfileTypes -bor ${PRIVATE}
$r.Enabled = $true
$f.Rules.Add($r)`

const encode = (script: string): string => Buffer.from(script, 'utf16le').toString('base64')

/**
 * Abre a pergunta do Windows (UAC) e espera o fim. A recusa vira erro. O script vai em texto,
 * sem aspas duplas: codificado, passaria do limite de tamanho desse caminho do Windows.
 */
export function elevateScript(script: string, powershell: string): string {
  const inner = `-NoProfile -NonInteractive -Command "${script.replaceAll('\n', '; ')}"`
  if (script.includes('"')) throw new Error('Script inválido.')
  return `$ErrorActionPreference = 'Stop'
$run = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(inner, 'utf8').toString('base64')}'))
$p = Start-Process -FilePath '${powershell}' -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList $run
exit $p.ExitCode`
}

/** Caminho fixo do sistema: nunca o primeiro "powershell" que aparecer no PATH. */
function powershellPath(): string {
  const root = process.env.SystemRoot ?? ''
  const safe = /^[A-Za-z]:\\[\w\\ -]+$/.test(root) ? root : 'C:\\Windows'
  return path.win32.join(safe, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
}

function run(script: string, timeout: number): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      powershellPath(),
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encode(script)],
      { windowsHide: true, timeout, maxBuffer: 1 << 20 },
      (err, stdout) => (err ? reject(err) : resolve(stdout)),
    )
  })
}

/** Fora do Windows, ou se a leitura falhar, não dá para afirmar nada. */
export async function readFirewall(exe = process.execPath): Promise<FirewallInfo> {
  if (process.platform !== 'win32') return { state: 'unknown', other: '' }
  try {
    const snapshot = JSON.parse(await run(readScript(exe), 15_000)) as FirewallSnapshot
    const other = String(snapshot.others?.[0] ?? '')
      .replace(/\p{Cc}/gu, '')
      .slice(0, 60)
    return { state: judge(snapshot), other }
  } catch {
    return { state: 'unknown', other: '' }
  }
}

export async function allowInFirewall(exe = process.execPath): Promise<void> {
  if (process.platform !== 'win32') return
  await run(elevateScript(allowScript(exe), powershellPath()), 120_000).catch(() => {
    throw new Error('O Windows não liberou. Tente de novo e escolha "Sim" quando ele perguntar.')
  })
}
