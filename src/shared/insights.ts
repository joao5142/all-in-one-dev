/**
 * Contas usadas pelas ferramentas do assistente que cruzam Horas, Propostas e
 * repositórios. Arquivo puro, com testes.
 */
import { businessDates, calendarDates, daysInMonth, weekdayOf, type HoursEntry } from './hours'
import { proposalTotals, type Proposal } from './proposals'

const pad = (n: number): string => String(n).padStart(2, '0')
const iso = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
export function easter(year: number): Date {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(year, month - 1, day)
}

export interface Holiday {
  name: string
  /** Feriado nacional (sem expediente) ou ponto facultativo (Carnaval, Corpus Christi). */
  optional: boolean
}

/** Feriados nacionais e pontos facultativos do Brasil num ano. Feriados estaduais e municipais não entram. */
export function brazilHolidays(year: number): Map<string, Holiday> {
  const out = new Map<string, Holiday>()
  const fixed: Array<[string, string]> = [
    ['01-01', 'Confraternização Universal'],
    ['04-21', 'Tiradentes'],
    ['05-01', 'Dia do Trabalho'],
    ['09-07', 'Independência'],
    ['10-12', 'Nossa Senhora Aparecida'],
    ['11-02', 'Finados'],
    ['11-15', 'Proclamação da República'],
    ['12-25', 'Natal'],
  ]
  for (const [md, name] of fixed) out.set(`${year}-${md}`, { name, optional: false })
  if (year >= 2024) out.set(`${year}-11-20`, { name: 'Consciência Negra', optional: false })
  const e = easter(year)
  const shift = (days: number) => iso(new Date(e.getFullYear(), e.getMonth(), e.getDate() + days))
  out.set(shift(-48), { name: 'Carnaval', optional: true })
  out.set(shift(-47), { name: 'Carnaval', optional: true })
  out.set(shift(-2), { name: 'Sexta-feira Santa', optional: false })
  out.set(shift(60), { name: 'Corpus Christi', optional: true })
  return out
}

export interface MonthGaps {
  month: string
  /** Dias úteis já passados (até hoje) sem nenhum lançamento em nenhum dos projetos olhados. */
  missing: Array<{ date: string; note: string | null }>
  /** Feriados nacionais que caíram em dia útil (não contam como buraco). */
  holidays: Array<{ date: string; name: string }>
  covered: number
  businessDays: number
}

/**
 * Dias úteis do mês, até `today`, sem lançamento. Qualquer lançamento conta
 * (trabalho, férias ou folga), e um período cobre todos os dias dele.
 * Carnaval e Corpus Christi aparecem com nota, porque muita gente trabalha.
 */
export function monthGaps(
  month: string,
  entries: Array<Pick<HoursEntry, 'date' | 'endDate'>>,
  today: string,
): MonthGaps {
  const year = Number(month.slice(0, 4))
  const holidays = brazilHolidays(year)
  const covered = new Set<string>()
  for (const e of entries) for (const d of businessDates(e.date, e.endDate)) covered.add(d)
  const last = `${month}-${pad(daysInMonth(month))}`
  const until = today < last ? today : last
  const out: MonthGaps = { month, missing: [], holidays: [], covered: 0, businessDays: 0 }
  if (until < `${month}-01`) return out
  for (const date of businessDates(`${month}-01`, until)) {
    const holiday = holidays.get(date)
    if (holiday && !holiday.optional) {
      out.holidays.push({ date, name: holiday.name })
      continue
    }
    out.businessDays++
    if (covered.has(date)) out.covered++
    else out.missing.push({ date, note: holiday ? `${holiday.name} (ponto facultativo)` : null })
  }
  return out
}

/** Cada dia corrido que já tem lançamento (trabalho, férias ou folga); um período cobre todos os dias dele. */
export function coveredDates(entries: Array<Pick<HoursEntry, 'date' | 'endDate'>>): Set<string> {
  const out = new Set<string>()
  for (const e of entries) for (const d of calendarDates(e.date, e.endDate)) out.add(d)
  return out
}

/**
 * Dias úteis de um período, até `today`, que não são feriado nacional nem estão em `skip`
 * (os que já têm lançamento ou atividade). É o que sobra sem explicação num levantamento.
 */
export function openBusinessDays(
  since: string,
  until: string,
  today: string,
  skip: ReadonlySet<string>,
): string[] {
  const end = until < today ? until : today
  if (end < since) return []
  const holidays = new Map<string, Holiday>()
  for (let y = Number(since.slice(0, 4)); y <= Number(end.slice(0, 4)); y++)
    for (const [date, h] of brazilHolidays(y)) holidays.set(date, h)
  return calendarDates(since, end).filter((d) => {
    const wd = weekdayOf(d)
    const holiday = holidays.get(d)
    return wd !== 0 && wd !== 6 && !(holiday && !holiday.optional) && !skip.has(d)
  })
}

export interface ProposalProgress {
  number: string
  title: string
  client: string
  estimatedHours: number
  loggedHours: number
  /** Horas lançadas ÷ estimadas, em % (null sem estimativa). */
  percent: number | null
  level: 'ok' | 'atencao' | 'estourou' | 'sem-estimativa'
  /** Valor da proposta e quanto as horas lançadas valeriam pelo valor/hora dela. */
  total: number
  loggedValue: number | null
}

/** Proposta aprovada contra as horas lançadas no projeto ligado a ela. Aviso a partir de 80%. */
export function proposalProgress(p: Proposal, loggedMinutes: number): ProposalProgress {
  const totals = proposalTotals(p)
  const estimatedHours = totals.hours
  const loggedHours = Math.round((loggedMinutes / 60) * 10) / 10
  const percent = estimatedHours > 0 ? Math.round((loggedHours / estimatedHours) * 100) : null
  return {
    number: p.number,
    title: p.title,
    client: p.client,
    estimatedHours,
    loggedHours,
    percent,
    level:
      percent === null ? 'sem-estimativa' : percent > 100 ? 'estourou' : percent >= 80 ? 'atencao' : 'ok',
    total: totals.total,
    loggedValue: p.hourlyRate > 0 ? Math.round(loggedHours * p.hourlyRate * 100) / 100 : null,
  }
}

/** Dia útil anterior a `date` (pula fim de semana e feriado nacional): o "ontem" do standup. */
export function previousWorkday(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  for (let back = 1; back < 15; back++) {
    const day = new Date(y, m - 1, d - back)
    const key = iso(day)
    const holiday = brazilHolidays(day.getFullYear()).get(key)
    if (day.getDay() !== 0 && day.getDay() !== 6 && !(holiday && !holiday.optional)) return key
  }
  return iso(new Date(y, m - 1, d - 1))
}
