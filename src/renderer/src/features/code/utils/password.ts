import { WORDS } from './words'

/** Fonte de números aleatórios: preenche o vetor com valores de 32 bits. */
export type Rng = (out: Uint32Array<ArrayBuffer>) => void
const cryptoRng: Rng = (out) => void crypto.getRandomValues(out)

/** Inteiro uniforme em [0, max), sem o viés do "resto da divisão". */
export function randomInt(max: number, rng: Rng = cryptoRng): number {
  if (!Number.isInteger(max) || max <= 0) throw new Error('Faixa inválida.')
  const limit = Math.floor(0x1_0000_0000 / max) * max
  const buf = new Uint32Array(1)
  for (;;) {
    rng(buf)
    if (buf[0] < limit) return buf[0] % max
  }
}

export interface PasswordOptions {
  length: number
  upper: boolean
  lower: boolean
  digits: boolean
  symbols: boolean
  /** Tira I, l, 1, O, 0 e parecidos. */
  avoidLookalikes: boolean
  /** Tira símbolos que quebram .env, shell ou JSON: aspas, crase, $, \, espaço, #, =. */
  safeSymbols: boolean
}

export const DEFAULT_PASSWORD: PasswordOptions = {
  length: 24,
  upper: true,
  lower: true,
  digits: true,
  symbols: true,
  avoidLookalikes: true,
  safeSymbols: false,
}

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const LOWER = 'abcdefghijklmnopqrstuvwxyz'
const DIGITS = '0123456789'
const SYMBOLS = '!@#$%&*()-_=+[]{};:,.?/^~|<>\'"`\\'
const LOOKALIKES = /[Il1O0o|]/g
const UNSAFE = /['"`$\\#=;&|<>(){}[\]^~!*?]/g

/** Os grupos de caracteres ligados, já com os filtros aplicados. */
export function charGroups(o: PasswordOptions): string[] {
  const clean = (s: string) => (o.avoidLookalikes ? s.replace(LOOKALIKES, '') : s)
  return [
    o.upper ? clean(UPPER) : '',
    o.lower ? clean(LOWER) : '',
    o.digits ? clean(DIGITS) : '',
    o.symbols ? clean(o.safeSymbols ? SYMBOLS.replace(UNSAFE, '') : SYMBOLS) : '',
  ].filter(Boolean)
}

/** Senha aleatória com pelo menos um caractere de cada grupo ligado. */
export function generatePassword(o: PasswordOptions, rng: Rng = cryptoRng): string {
  const groups = charGroups(o)
  if (groups.length === 0) throw new Error('Ligue pelo menos um tipo de caractere.')
  const length = Math.min(128, Math.max(groups.length, Math.floor(o.length)))
  const all = groups.join('')
  const chars = groups.map((g) => g[randomInt(g.length, rng)])
  while (chars.length < length) chars.push(all[randomInt(all.length, rng)])
  // Embaralha (Fisher–Yates) para os caracteres garantidos não ficarem sempre no começo.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1, rng)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}

export function passwordBits(o: PasswordOptions): number {
  const size = charGroups(o).join('').length
  return size ? Math.floor(o.length) * Math.log2(size) : 0
}

/** Frase-senha: palavras separadas por hífen, com um número de 2 dígitos numa posição sorteada. */
export function generatePassphrase(words: number, rng: Rng = cryptoRng): string {
  const count = Math.min(12, Math.max(3, Math.floor(words)))
  const parts = Array.from({ length: count }, () => WORDS[randomInt(WORDS.length, rng)])
  parts.splice(randomInt(count + 1, rng), 0, String(10 + randomInt(90, rng)))
  return parts.join('-')
}

export const passphraseBits = (words: number): number =>
  words * Math.log2(WORDS.length) + Math.log2(90) + Math.log2(words + 1)

export function generatePin(length: number, rng: Rng = cryptoRng): string {
  const n = Math.min(12, Math.max(4, Math.floor(length)))
  return Array.from({ length: n }, () => String(randomInt(10, rng))).join('')
}

/** Segredo binário (para JWT, chaves de API próprias): `bytes` aleatórios em hex ou base64. */
export function generateSecret(bytes: number, format: 'hex' | 'base64'): string {
  const data = crypto.getRandomValues(new Uint8Array(Math.min(128, Math.max(8, Math.floor(bytes)))))
  if (format === 'hex') return [...data].map((b) => b.toString(16).padStart(2, '0')).join('')
  return btoa(String.fromCharCode(...data))
}

export interface Strength {
  /** 0 a 4 barras. */
  level: 0 | 1 | 2 | 3 | 4
  label: string
}

export function strength(bits: number): Strength {
  if (bits < 40) return { level: 1, label: 'Fraca' }
  if (bits < 60) return { level: 2, label: 'Razoável' }
  if (bits < 90) return { level: 3, label: 'Forte' }
  return { level: 4, label: 'Muito forte' }
}
