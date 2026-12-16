/** Leitura de expressões cron de 5 campos: minuto hora dia-do-mês mês dia-da-semana. */

interface CronField {
  values: Set<number>
  any: boolean
}
export interface Cron {
  minute: CronField
  hour: CronField
  day: CronField
  month: CronField
  weekday: CronField
}

const RANGES: Array<[keyof Cron, number, number, string]> = [
  ['minute', 0, 59, 'minuto'],
  ['hour', 0, 23, 'hora'],
  ['day', 1, 31, 'dia do mês'],
  ['month', 1, 12, 'mês'],
  ['weekday', 0, 7, 'dia da semana'],
]
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const MONTH_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'] // prettier-ignore
const DAY_PT = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const ALIASES: Record<string, string> = {
  '@yearly': '0 0 1 1 *',
  '@annually': '0 0 1 1 *',
  '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@hourly': '0 * * * *',
}

function parseField(text: string, min: number, max: number, label: string, names?: string[]): CronField {
  const values = new Set<number>()
  const toNumber = (raw: string): number => {
    const named = names?.indexOf(raw.toLowerCase()) ?? -1
    const n = named >= 0 ? named + (names === MONTHS ? 1 : 0) : Number(raw)
    if (!Number.isInteger(n) || n < min || n > max)
      throw new Error(`Valor "${raw}" inválido no campo ${label} (${min} a ${max}).`)
    return n
  }
  for (const part of text.split(',')) {
    const [range, stepText] = part.split('/')
    const step = stepText === undefined ? 1 : Number(stepText)
    if (!Number.isInteger(step) || step < 1)
      throw new Error(`Passo "/${stepText}" inválido no campo ${label}.`)
    let from: number
    let to: number
    if (range === '*') [from, to] = [min, max]
    else if (range.includes('-')) {
      const [a, b] = range.split('-')
      ;[from, to] = [toNumber(a), toNumber(b)]
      if (from > to) throw new Error(`Faixa "${range}" invertida no campo ${label}.`)
    } else {
      from = toNumber(range)
      to = stepText === undefined ? from : max
    }
    for (let n = from; n <= to; n += step) values.add(n)
  }
  return { values, any: text === '*' }
}

export function parseCron(expression: string): Cron {
  const text = ALIASES[expression.trim().toLowerCase()] ?? expression.trim()
  const parts = text.split(/\s+/)
  if (parts.length !== 5) throw new Error('Use 5 campos: minuto hora dia-do-mês mês dia-da-semana.')
  const fields = RANGES.map(([, min, max, label], i) =>
    parseField(parts[i], min, max, label, i === 3 ? MONTHS : i === 4 ? DAYS : undefined),
  )
  const weekday = fields[4]
  // 7 também é domingo.
  if (weekday.values.delete(7)) weekday.values.add(0)
  return { minute: fields[0], hour: fields[1], day: fields[2], month: fields[3], weekday }
}

function matchesDay(c: Cron, d: Date): boolean {
  if (!c.month.values.has(d.getMonth() + 1)) return false
  const dom = c.day.values.has(d.getDate())
  const dow = c.weekday.values.has(d.getDay())
  // Regra do cron: com os dois campos restritos, basta um deles bater.
  if (!c.day.any && !c.weekday.any) return dom || dow
  return dom && dow
}

/** Próximas execuções depois de `from`, no horário do computador. Olha até 5 anos à frente. */
export function nextRuns(c: Cron, count: number, from = new Date()): Date[] {
  const out: Date[] = []
  const hours = [...c.hour.values].sort((a, b) => a - b)
  const minutes = [...c.minute.values].sort((a, b) => a - b)
  const day = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  for (let i = 0; i < 366 * 5 && out.length < count; i++, day.setDate(day.getDate() + 1)) {
    if (!matchesDay(c, day)) continue
    for (const h of hours) {
      for (const m of minutes) {
        const when = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m)
        if (when > from && out.length < count) out.push(when)
      }
    }
  }
  return out
}

const pad = (n: number): string => String(n).padStart(2, '0')
const sorted = (f: CronField): number[] => [...f.values].sort((a, b) => a - b)
const join = (items: string[]): string =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`

/** Passo regular começando em `min`? Devolve o passo (ex.: 15 para "a cada 15"). */
function stepOf(f: CronField, min: number, size: number): number | null {
  const v = sorted(f)
  if (v.length < 2 || v[0] !== min) return null
  const step = v[1] - v[0]
  return v.every((n, i) => n === min + i * step) && v.length === Math.ceil(size / step) ? step : null
}

/** Explica a expressão em português. */
export function describeCron(c: Cron): string {
  const minutes = sorted(c.minute)
  const hours = sorted(c.hour)
  let when: string
  const minuteStep = stepOf(c.minute, 0, 60)
  const hourStep = stepOf(c.hour, 0, 24)
  if (c.minute.any && c.hour.any) when = 'A cada minuto'
  else if (minuteStep && c.hour.any) when = `A cada ${minuteStep} minutos`
  else if (minutes.length === 1 && c.hour.any) when = `Toda hora, no minuto ${minutes[0]}`
  else if (minutes.length === 1 && hourStep) when = `A cada ${hourStep} horas, no minuto ${minutes[0]}`
  else if (hours.length * minutes.length <= 6)
    when = `Às ${join(hours.flatMap((h) => minutes.map((m) => `${pad(h)}:${pad(m)}`)))}`
  else
    when = `${c.minute.any ? 'A cada minuto' : minuteStep ? `A cada ${minuteStep} minutos` : `Nos minutos ${join(minutes.map(String))}`}, ${
      c.hour.any ? 'em todas as horas' : `nas horas ${join(hours.map((h) => `${h}h`))}`
    }`

  const parts = [when]
  const weekdays = sorted(c.weekday)
  if (!c.weekday.any) {
    const work = weekdays.join() === '1,2,3,4,5'
    parts.push(
      work
        ? 'de segunda a sexta'
        : `${weekdays.length === 1 ? 'toda' : 'nos dias:'} ${join(weekdays.map((d) => DAY_PT[d]))}`,
    )
  }
  if (!c.day.any) parts.push(`${c.weekday.any ? '' : 'ou '}no dia ${join(sorted(c.day).map(String))} do mês`)
  if (!c.month.any) parts.push(`em ${join(sorted(c.month).map((m) => MONTH_PT[m - 1]))}`)
  if (
    c.day.any &&
    c.weekday.any &&
    !(c.minute.any && c.hour.any) &&
    !minuteStep &&
    !(minutes.length === 1 && (c.hour.any || hourStep))
  )
    parts.push('todos os dias')
  return `${parts.join(', ')}.`
}
