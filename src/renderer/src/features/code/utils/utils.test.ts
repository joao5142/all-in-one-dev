import { describe, expect, it } from 'vitest'
import {
  base64Decode,
  base64Encode,
  compareEnv,
  decodeJwt,
  hashText,
  parseTimestamp,
  testRegex,
} from './codecs'
import { describeCron, nextRuns, parseCron } from './cron'
import {
  DEFAULT_PASSWORD,
  charGroups,
  generatePassphrase,
  generatePassword,
  generatePin,
  generateSecret,
  passwordBits,
  randomInt,
  strength,
} from './password'
import { WORDS } from './words'

describe('gerador de senha', () => {
  it('respeita o tamanho e traz um caractere de cada grupo ligado', () => {
    for (let i = 0; i < 200; i++) {
      const p = generatePassword({ ...DEFAULT_PASSWORD, length: 16 })
      expect(p).toHaveLength(16)
      expect(p).toMatch(/[A-Z]/)
      expect(p).toMatch(/[a-z]/)
      expect(p).toMatch(/[0-9]/)
      expect(p).toMatch(/[^A-Za-z0-9]/)
      expect(p).not.toMatch(/[Il1O0o|]/)
    }
  })

  it('"seguro para .env" tira aspas, crase, $, # e =', () => {
    const o = { ...DEFAULT_PASSWORD, safeSymbols: true, avoidLookalikes: false }
    expect(charGroups(o)[3]).not.toMatch(/['"`$\\#= ]/)
    for (let i = 0; i < 100; i++) expect(generatePassword(o)).not.toMatch(/['"`$\\#= ]/)
  })

  it('sem nenhum grupo, avisa', () => {
    expect(() =>
      generatePassword({ ...DEFAULT_PASSWORD, upper: false, lower: false, digits: false, symbols: false }),
    ).toThrow(/pelo menos um/)
  })

  it('sorteio sem viés: rejeita valores acima do limite', () => {
    const values = [0xffff_ffff, 7]
    expect(randomInt(10, (out) => (out[0] = values.shift()!))).toBe(7)
  })

  it('força cresce com o tamanho', () => {
    expect(strength(passwordBits({ ...DEFAULT_PASSWORD, length: 6 })).level).toBe(1)
    expect(strength(passwordBits(DEFAULT_PASSWORD)).label).toBe('Muito forte')
  })

  it('frase-senha, PIN e segredo', () => {
    expect(new Set(WORDS).size).toBe(WORDS.length)
    expect(WORDS.length).toBeGreaterThanOrEqual(256)
    const phrase = generatePassphrase(6).split('-')
    expect(phrase).toHaveLength(7)
    expect(phrase.filter((w) => /^\d{2}$/.test(w))).toHaveLength(1)
    expect(generatePin(6)).toMatch(/^\d{6}$/)
    expect(generateSecret(32, 'hex')).toMatch(/^[0-9a-f]{64}$/)
    expect(atob(generateSecret(64, 'base64'))).toHaveLength(64)
  })
})

describe('codificações', () => {
  it('Base64 com acentos, ida e volta, comum e url-safe', () => {
    expect(base64Decode(base64Encode('ação ✓'))).toBe('ação ✓')
    expect(base64Encode('??>', true)).toBe('Pz8-')
    expect(base64Decode('Pz8-')).toBe('??>')
    expect(() => base64Decode('não é!')).toThrow(/Base64/)
  })

  it('abre um JWT e diz se venceu', () => {
    const part = (o: object) => base64Encode(JSON.stringify(o), true)
    const token = `${part({ alg: 'HS256' })}.${part({ sub: 'joao', exp: 1_800_000_000 })}.assinatura`
    const jwt = decodeJwt(`Bearer ${token}`, 1_700_000_000_000)
    expect(jwt.payload.sub).toBe('joao')
    expect(jwt.expired).toBe(false)
    expect(decodeJwt(token, 1_900_000_000_000).expired).toBe(true)
    expect(() => decodeJwt('a.b')).toThrow(/três partes/)
  })

  it('hash SHA-256 conhecido', async () => {
    expect(await hashText('abc', 'SHA-256')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
  })

  it('timestamp: segundos, milissegundos e data brasileira', () => {
    expect(parseTimestamp('1700000000').iso).toBe('2023-11-14T22:13:20.000Z')
    expect(parseTimestamp('1700000000000').seconds).toBe(1700000000)
    expect(parseTimestamp('15/12/2026 07:30').local).toBe('15/12/2026 07:30:00')
    expect(() => parseTimestamp('amanhã')).toThrow()
  })

  it('regex: grupos e resultado vazio sem travar', () => {
    const m = testRegex('(?<dia>\\d{2})/(\\d{2})', '', '15/12 e 02/01')
    expect(m.map((x) => x.text)).toEqual(['15/12', '02/01'])
    expect(m[0].groups[0]).toEqual({ name: 'dia', value: '15' })
    expect(testRegex('x*', 'g', 'abc').length).toBe(4)
    expect(() => testRegex('(', '', 'a')).toThrow()
  })

  it('compara .env só pelos nomes', () => {
    const d = compareEnv('A=1\n# c\nexport B="x"\nC=3', 'B=x\nC=4\nD=5')
    expect(d).toEqual({ onlyA: ['A'], onlyB: ['D'], different: ['C'], same: ['B'] })
    expect(JSON.stringify(d)).not.toMatch(/[1345x]/)
  })
})

describe('cron', () => {
  it('explica em português', () => {
    expect(describeCron(parseCron('*/15 * * * *'))).toBe('A cada 15 minutos.')
    expect(describeCron(parseCron('0 9 * * 1-5'))).toBe('Às 09:00, de segunda a sexta.')
    expect(describeCron(parseCron('30 8 1 * *'))).toBe('Às 08:30, no dia 1 do mês.')
    expect(describeCron(parseCron('@daily'))).toBe('Às 00:00, todos os dias.')
    expect(describeCron(parseCron('* * * * *'))).toBe('A cada minuto.')
  })

  it('calcula as próximas execuções', () => {
    const from = new Date(2026, 11, 15, 7, 30) // terça
    const runs = nextRuns(parseCron('0 9 * * mon-fri'), 4, from)
    expect(runs.map((d) => `${d.getDate()}/${d.getHours()}`)).toEqual(['15/9', '16/9', '17/9', '18/9'])
    expect(nextRuns(parseCron('0 0 29 2 *'), 1, from)[0].getFullYear()).toBe(2028)
  })

  it('recusa expressão errada com motivo', () => {
    expect(() => parseCron('* * *')).toThrow(/5 campos/)
    expect(() => parseCron('61 * * * *')).toThrow(/minuto/)
  })
})
