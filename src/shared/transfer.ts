/** Transferir: enviar e receber arquivos com um celular ou outro computador na mesma rede. */

/** Página que o celular abre pelo QR code (pasta site/enviar, publicada no GitHub Pages). */
export const TRANSFER_PAGE = 'https://joao5142.github.io/all-in-one-dev/enviar/'

/** Sem ninguém conectado, o link vale este tempo. */
export const TRANSFER_TTL_MS = 10 * 60_000
export const TRANSFER_MAX_FILES = 200

export interface TransferFile {
  id: string
  name: string
  size: number
}

/** Um arquivo passando agora, ou que já passou. */
export interface TransferItem {
  id: string
  direction: 'out' | 'in'
  name: string
  size: number
  done: number
  state: 'active' | 'done' | 'failed'
  error?: string
  /** Quando terminou (ms). */
  at?: number
}

/** O outro lado quer mandar arquivos: nada é gravado antes do "Receber". */
export interface TransferOffer {
  id: string
  device: string
  files: Array<{ name: string; size: number }>
  total: number
}

/**
 * O Firewall do Windows deixa o celular chegar aqui? "strict": recusa tudo, até o que tem
 * permissão. "other": o Windows deixa, mas um antivírus tem firewall próprio. "unknown": não deu
 * para saber (outro sistema).
 */
export type FirewallState = 'ok' | 'blocked' | 'strict' | 'other' | 'unknown'

export interface FirewallInfo {
  state: FirewallState
  /** Nome do firewall do antivírus, se houver um ligado. */
  other: string
}

export interface TransferState {
  active: boolean
  firewall: FirewallState
  firewallOther: string
  /** Um aparelho com o link certo já chegou até aqui, mesmo sem ter terminado de conectar. */
  reached: boolean
  /** Endereço completo do QR code. Vale como senha: quem tem o link, conecta. */
  url: string | null
  expiresAt: number | null
  /** Aparelho conectado agora ("iPhone", "Android"…). */
  device: string | null
  files: TransferFile[]
  offer: TransferOffer | null
  items: TransferItem[]
  folder: string
}

export interface TransferLink {
  addresses: string[]
  port: number
  /** SHA-256 do certificado deste PC, em hexadecimal. */
  fingerprint: string
  /** 32 caracteres hexadecimais: dele saem as credenciais da conexão. */
  secret: string
}

/**
 * O que vai no QR code, depois do "#": a parte do endereço que o navegador nunca
 * manda ao site. Formato: 1~ip+ip~porta~impressão digital~segredo.
 */
export function encodeTransferLink(link: TransferLink): string {
  return ['1', link.addresses.join('+'), link.port, link.fingerprint, link.secret].join('~')
}

/** Só redes locais: 10/8, 172.16/12, 192.168/16 e 169.254/16. */
export function isLanAddress(ip: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip)
  if (!m) return false
  const [a, b, c, d] = m.slice(1).map(Number)
  if ([a, b, c, d].some((n) => n > 255)) return false
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)
}

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i

/** Nome de arquivo recebido, sem caminho nem caracteres que mudam o sentido dele. */
export function safeFileName(raw: unknown): string {
  const base = String(raw ?? '')
    .normalize('NFC')
    .split(/[\\/]/)
    .pop()!
    // Controles, inversores de direção (escondem a extensão) e o que o Windows recusa.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>:"|?*]/g, '')
    .replace(/^[. ]+|[. ]+$/g, '')
  if (!base) return 'arquivo'
  const dot = base.lastIndexOf('.')
  const ext = dot > 0 ? base.slice(dot).slice(0, 20) : ''
  const stem = (dot > 0 ? base.slice(0, dot) : base).slice(0, 150)
  const name = `${stem}${ext}`
  return RESERVED.test(name) ? `_${name}` : name
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = n / 1024
  let i = 0
  while (v >= 1000 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(v < 10 ? 1 : 0).replace('.', ',')} ${units[i]}`
}
