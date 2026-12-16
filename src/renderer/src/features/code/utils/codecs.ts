/** Utilitários pequenos do dia a dia de dev. Tudo roda no computador, sem rede. */

const utf8 = new TextEncoder()
const fromUtf8 = new TextDecoder('utf-8', { fatal: true })

export function base64Encode(text: string, urlSafe = false): string {
  let bin = ''
  for (const b of utf8.encode(text)) bin += String.fromCharCode(b)
  const out = btoa(bin)
  return urlSafe ? out.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : out
}

/** Aceita base64 comum ou "url-safe", com ou sem "=" no fim. */
export function base64Decode(text: string): string {
  const clean = text.trim().replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/')
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) throw new Error('Isso não é Base64.')
  const padded = clean.replace(/=+$/, '')
  let bin: string
  try {
    bin = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4))
  } catch {
    throw new Error('Isso não é Base64.')
  }
  try {
    return fromUtf8.decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
  } catch {
    throw new Error('O Base64 é válido, mas o conteúdo não é texto (é binário).')
  }
}

export interface JwtParts {
  header: unknown
  payload: Record<string, unknown>
  /** Datas conhecidas do payload, já legíveis. */
  dates: Array<{ claim: string; label: string; when: Date }>
  /** `true` vencido, `false` válido, `null` sem "exp". */
  expired: boolean | null
}

const JWT_DATES: Record<string, string> = { iat: 'Emitido em', nbf: 'Válido a partir de', exp: 'Expira em' }

/** Abre um JWT para leitura. NÃO confere a assinatura: serve para ver o conteúdo, não para confiar nele. */
export function decodeJwt(token: string, now = Date.now()): JwtParts {
  const parts = token
    .trim()
    .replace(/^Bearer\s+/i, '')
    .split('.')
  if (parts.length !== 3) throw new Error('Um JWT tem três partes separadas por ponto.')
  let header: unknown
  let payload: unknown
  try {
    header = JSON.parse(base64Decode(parts[0]))
    payload = JSON.parse(base64Decode(parts[1]))
  } catch {
    throw new Error('Não consegui ler o cabeçalho ou o conteúdo do JWT.')
  }
  if (typeof payload !== 'object' || payload === null) throw new Error('O conteúdo do JWT não é um objeto.')
  const data = payload as Record<string, unknown>
  const dates = Object.keys(JWT_DATES)
    .filter((c) => typeof data[c] === 'number')
    .map((c) => ({ claim: c, label: JWT_DATES[c], when: new Date((data[c] as number) * 1000) }))
  const exp = typeof data.exp === 'number' ? data.exp * 1000 : null
  return { header, payload: data, dates, expired: exp === null ? null : exp <= now }
}

export const HASHES = ['SHA-256', 'SHA-1', 'SHA-384', 'SHA-512'] as const
export type HashName = (typeof HASHES)[number]

export async function hashText(text: string, algorithm: HashName): Promise<string> {
  const digest = await crypto.subtle.digest(algorithm, utf8.encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export interface TimestampInfo {
  seconds: number
  millis: number
  iso: string
  local: string
  relative: string
}

const pad = (n: number): string => String(n).padStart(2, '0')

function relative(ms: number, now: number): string {
  const diff = ms - now
  const abs = Math.abs(diff)
  const units: Array<[number, string, string]> = [
    [31557600000, 'ano', 'anos'],
    [2629800000, 'mês', 'meses'],
    [86400000, 'dia', 'dias'],
    [3600000, 'hora', 'horas'],
    [60000, 'minuto', 'minutos'],
  ]
  for (const [size, one, many] of units) {
    const n = Math.floor(abs / size)
    if (n >= 1) return diff < 0 ? `há ${n} ${n === 1 ? one : many}` : `em ${n} ${n === 1 ? one : many}`
  }
  return 'agora'
}

/**
 * Entende segundos ou milissegundos desde 1970 (pelo tamanho do número), data ISO
 * ou "dd/mm/aaaa hh:mm". Vazio = agora.
 */
export function parseTimestamp(text: string, now = Date.now()): TimestampInfo {
  const t = text.trim()
  let ms: number
  if (!t) ms = now
  else if (/^-?\d+(\.\d+)?$/.test(t)) {
    const n = Number(t)
    ms = Math.abs(n) < 1e11 ? n * 1000 : n
  } else {
    const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(t)
    ms = br
      ? new Date(+br[3], +br[2] - 1, +br[1], +(br[4] ?? 0), +(br[5] ?? 0), +(br[6] ?? 0)).getTime()
      : new Date(t).getTime()
  }
  if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15) throw new Error('Não entendi essa data.')
  const d = new Date(ms)
  return {
    seconds: Math.floor(ms / 1000),
    millis: Math.round(ms),
    iso: d.toISOString(),
    local: `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`,
    relative: relative(ms, now),
  }
}

export interface RegexMatch {
  index: number
  text: string
  groups: Array<{ name: string; value: string | undefined }>
}

/** Testa a expressão. Para em 500 resultados e não trava em resultado vazio repetido. */
export function testRegex(pattern: string, flags: string, input: string): RegexMatch[] {
  const cleanFlags = [...new Set(flags.replace(/[^dgimsuvy]/g, ''))].join('')
  const re = new RegExp(pattern, cleanFlags.includes('g') ? cleanFlags : cleanFlags + 'g')
  const out: RegexMatch[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(input)) && out.length < 500) {
    const named = m.groups ?? {}
    out.push({
      index: m.index,
      text: m[0],
      groups: m.slice(1).map((value, i) => ({
        name: Object.keys(named).find((k) => named[k] === value && value !== undefined) ?? String(i + 1),
        value,
      })),
    })
    if (m[0] === '') re.lastIndex++
  }
  return out
}

export interface EnvDiff {
  onlyA: string[]
  onlyB: string[]
  /** Existem nos dois com valores diferentes (os valores nunca são mostrados). */
  different: string[]
  same: string[]
}

/** Nomes das variáveis de um .env (ignora comentários e linhas vazias; aceita "export NOME=…"). */
export function envEntries(text: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=(.*)$/.exec(line)
    if (m) out.set(m[1], m[2].trim().replace(/^(["'])(.*)\1$/, '$2'))
  }
  return out
}

/** Compara dois .env só pelos nomes: o resultado nunca carrega valores. */
export function compareEnv(a: string, b: string): EnvDiff {
  const ea = envEntries(a)
  const eb = envEntries(b)
  const sort = (list: string[]) => list.sort((x, y) => x.localeCompare(y))
  const both = [...ea.keys()].filter((k) => eb.has(k))
  return {
    onlyA: sort([...ea.keys()].filter((k) => !eb.has(k))),
    onlyB: sort([...eb.keys()].filter((k) => !ea.has(k))),
    different: sort(both.filter((k) => ea.get(k) !== eb.get(k))),
    same: sort(both.filter((k) => ea.get(k) === eb.get(k))),
  }
}
