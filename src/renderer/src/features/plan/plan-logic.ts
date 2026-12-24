import { formatMinutes, parseTaskInput, type DayPart, type Task, type TaskPlan } from '@/features/focus'
import { addDays, weekdayOf } from '@/lib/time'

/**
 * Uma categoria do Plano: cliente, produto, reuniões, pessoal. Dá a cor às atividades.
 * No código e nos arquivos salvos ela se chama "front" (antes era a "frente de trabalho").
 */
export interface Front {
  id: string
  name: string
  /** Cor: índice de 0 a 9 (`--tag-N-fg` em globals.css; as 7 primeiras são as das tags). */
  tone: number
  /** Projeto das Horas onde o tempo dela é lançado. */
  hoursProject: string | null
  archived?: boolean
  /** Segunda-feira da semana -> o que precisa ficar pronto. */
  outcomes: Record<string, string>
}

export const PARTS: Array<{ id: DayPart; label: string }> = [
  { id: 'morning', label: 'Manhã' },
  { id: 'afternoon', label: 'Tarde' },
  { id: 'spare', label: 'Se sobrar tempo' },
]

// ---------------------------------------------------------------- calendário

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'] // prettier-ignore
const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
export const SHORT_WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

export const mondayOf = (day: string): string => addDays(day, -((weekdayOf(day) + 6) % 7))
const dayNumber = (day: string): number => Number(day.slice(8))
const monthName = (day: string): string => MONTHS[Number(day.slice(5, 7)) - 1]!

/** "Quarta, 23 de dezembro" */
export function dayTitle(day: string): string {
  const name = WEEKDAYS[weekdayOf(day)]!
  return `${name[0]!.toUpperCase()}${name.slice(1)}, ${dayNumber(day)} de ${monthName(day)}`
}

/** "21 a 27 de dezembro" ou "28 de dezembro a 3 de janeiro" */
export function weekTitle(monday: string): string {
  const end = addDays(monday, 6)
  const same = monday.slice(0, 7) === end.slice(0, 7)
  return `${dayNumber(monday)}${same ? '' : ` de ${monthName(monday)}`} a ${dayNumber(end)} de ${monthName(end)}`
}

/** "hoje", "amanhã", "ontem" ou "seg 28/12" */
export function relativeDay(day: string, today: string): string {
  if (day === today) return 'hoje'
  if (day === addDays(today, 1)) return 'amanhã'
  if (day === addDays(today, -1)) return 'ontem'
  return `${SHORT_WEEKDAYS[weekdayOf(day)]} ${day.slice(8)}/${day.slice(5, 7)}`
}

const FIXED_HOLIDAYS: Record<string, string> = {
  '01-01': 'Ano-novo',
  '04-21': 'Tiradentes',
  '05-01': 'Dia do Trabalho',
  '09-07': 'Independência',
  '10-12': 'Nossa Senhora Aparecida',
  '11-02': 'Finados',
  '11-15': 'Proclamação da República',
  '11-20': 'Consciência Negra',
  '12-25': 'Natal',
}

/** Domingo de Páscoa (algoritmo de Meeus/Butcher). */
function easter(year: number): string {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const n = h + l - 7 * m + 114
  return `${year}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`
}

/** Feriado nacional (os estaduais e municipais mudam de lugar para lugar e não entram). */
export function holidayOf(day: string): string | null {
  const fixed = FIXED_HOLIDAYS[day.slice(5)]
  if (fixed) return fixed
  return day === addDays(easter(Number(day.slice(0, 4))), -2) ? 'Sexta-feira Santa' : null
}

export const isDayOff = (day: string): boolean =>
  weekdayOf(day) === 0 || weekdayOf(day) === 6 || holidayOf(day) !== null

export function nextWorkday(day: string): string {
  let d = addDays(day, 1)
  while (isDayOff(d)) d = addDays(d, 1)
  return d
}

export interface Capacity {
  /** Minutos num dia comum. */
  perDay: number
  /** Dias com outro tempo (só a manhã, um sábado de trabalho). */
  days: Record<string, number>
}

export const capacityOf = (day: string, c: Capacity): number => c.days[day] ?? (isDayOff(day) ? 0 : c.perDay)

// ---------------------------------------------------------------- tarefas

export const totalMinutes = (tasks: Task[]): number => tasks.reduce((sum, t) => sum + (t.minutes ?? 0), 0)

/** Quanto ainda cabe no dia, em poucas palavras: "livre", "sobram 2h40", "passou 20min". */
export function roomText(day: string, tasks: Task[], c: Capacity): string {
  const items = tasks.filter((t) => t.day === day)
  const free = capacityOf(day, c) - totalMinutes(items)
  if (free < 0) return `passou ${formatMinutes(-free)}`
  if (!capacityOf(day, c)) return 'folga'
  return items.length ? (free ? `sobram ${formatMinutes(free)}` : 'cheio') : 'livre'
}

export const partOf = (task: Task): DayPart => task.part ?? 'morning'

/** Ficou para trás: tinha dia, o dia passou e não foi feita. */
export const isLate = (task: Task, today: string): boolean => !task.done && !!task.day && task.day < today

/** Onde uma tarefa solta no fim de semana cai: sábado, ou domingo se o sábado já passou. */
export function weekendDrop(monday: string, today: string): string {
  const saturday = addDays(monday, 5)
  return saturday < today ? addDays(monday, 6) : saturday
}

export interface FrontProgress {
  done: number
  total: number
  minutes: number
}

/** Quanto da categoria foi feito na semana, e o tempo que ela ocupa. */
export function frontProgress(tasks: Task[], front: string, monday: string): FrontProgress {
  const end = addDays(monday, 6)
  const mine = tasks.filter((t) => t.front === front && t.day && t.day >= monday && t.day <= end)
  return { done: mine.filter((t) => t.done).length, total: mine.length, minutes: totalMinutes(mine) }
}

/** Uma fatia da barra de tempo. `front` vazio: sem categoria. */
export interface Slice {
  front: string
  minutes: number
}

/** O tempo das atividades dividido por categoria, na ordem das categorias; o que não tem fica no fim. */
export function timeByFront(tasks: Task[], fronts: Front[]): Slice[] {
  const known = new Set(fronts.map((f) => f.id))
  const of = (t: Task): string => (t.front && known.has(t.front) ? t.front : '')
  return [...fronts.map((f) => f.id), '']
    .map((front) => ({ front, minutes: totalMinutes(tasks.filter((t) => of(t) === front)) }))
    .filter((s) => s.minutes > 0)
}

// ---------------------------------------------------------------- campo único

const plain = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toLowerCase()

/** Dia da semana só conta no fim do texto ou depois de "na/no": "segunda versão" continua sendo texto. */
const WEEKDAY_WORDS: Array<[RegExp, number]> = [
  ['domingo|dom', 0],
  ['segunda(?:-feira)?|seg', 1],
  ['ter[cç]a(?:-feira)?', 2],
  ['quarta(?:-feira)?|qua', 3],
  ['quinta(?:-feira)?|qui', 4],
  ['sexta(?:-feira)?|sex', 5],
  ['s[aá]bado|s[aá]b', 6],
].map(([words, n]) => [
  new RegExp(`(?:^|\\s)(?:(?:na|no|pra|para)\\s+(?:${words})(?=\\s|$)|(?:${words})\\s*$)`, 'iu'),
  n as number,
])

export interface ParsedPlan extends TaskPlan {
  text: string
  tags: string[]
  priority: 'alta' | 'media' | 'baixa' | null
}

/**
 * Lê "revisar contrato 45min amanhã #portal": duração, dia, parte do dia, repetição, a categoria
 * (por "#", pelo começo do nome), tag e prioridade. O que não é reconhecido fica no texto.
 */
export function parsePlanInput(input: string, today: string, fronts: Front[]): ParsedPlan {
  const base = parseTaskInput(input)
  const out: ParsedPlan = { text: '', tags: [], priority: base.priority }

  for (const tag of base.tags) {
    const front = fronts.find(
      (f) =>
        !f.archived &&
        (plain(f.name).startsWith(plain(tag)) || plain(f.name).split(/\s+/).includes(plain(tag))),
    )
    if (front && !out.front) out.front = front.id
    else out.tags.push(tag)
  }

  let text = ` ${base.text} `
  const take = (re: RegExp, found: (m: RegExpExecArray) => boolean | void): void => {
    const m = re.exec(text)
    if (m && found(m) !== false) text = `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`
  }

  take(/\s(\d{1,2})h([0-5]\d)?(?:min|m)?(?=\s)/iu, (m) => {
    out.minutes = Number(m[1]) * 60 + Number(m[2] ?? 0)
  })
  if (out.minutes === undefined)
    take(/\s([1-4]?\d{1,2})\s?(?:min|minutos|m)(?=\s)/iu, (m) => {
      out.minutes = Number(m[1])
    })
  if (!out.minutes) delete out.minutes

  let weekly = false
  take(
    /\s(?:toda\s+semana|semanalmente|(?:toda|todo)(?=\s+(?:segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|domingo)))(?=\s)/iu,
    () => {
      weekly = true
    },
  )
  take(/\s(?:de|pela)\s+manh[aã](?=\s)/iu, () => {
    out.part = 'morning'
  })
  take(/\s(?:de|à|a|pela)\s+tarde(?=\s)/iu, () => {
    out.part = 'afternoon'
  })

  const pre = '(?:(?:para|pra|até)\\s+)?'
  take(new RegExp(`\\s${pre}depois\\s+de\\s+amanh[aã](?=\\s)`, 'iu'), () => {
    out.day = addDays(today, 2)
  })
  if (!out.day)
    take(new RegExp(`\\s${pre}(hoje|amanh[aã])(?=\\s)`, 'iu'), (m) => {
      out.day = /^h/i.test(m[1]!) ? today : addDays(today, 1)
    })
  if (!out.day)
    take(/\s(?:(?:no|para|pra|até)\s+)?(?:dia\s+)?(\d{1,2})\/(\d{1,2})(?=\s)/iu, (m) => {
      const day = nextDate(Number(m[1]), Number(m[2]), today)
      if (!day) return false
      out.day = day
    })
  if (!out.day)
    take(/\s(?:(?:no|para|pra|até)\s+)?dia\s+(\d{1,2})\s*$/iu, (m) => {
      const day = nextDate(Number(m[1]), null, today)
      if (!day) return false
      out.day = day
    })
  if (!out.day)
    for (const [re, weekday] of WEEKDAY_WORDS) {
      take(re, () => {
        out.day = addDays(today, (weekday - weekdayOf(today) + 7) % 7 || 7)
      })
      if (out.day) break
    }

  if (weekly) {
    out.day ??= today
    out.weekly = weekdayOf(out.day)
  }
  out.text = text.replace(/\s+/g, ' ').trim()
  return out
}

/** Próxima vez que esse dia (e mês) acontece, a partir de hoje. */
function nextDate(d: number, month: number | null, today: string): string | null {
  const [y, m] = today.split('-').map(Number) as [number, number]
  for (let i = 0; i < 13; i++) {
    const at = new Date(Date.UTC(y, m - 1 + i, d))
    const day = at.toISOString().slice(0, 10)
    if (at.getUTCDate() === d && day >= today && (month === null || at.getUTCMonth() + 1 === month))
      return day
  }
  return null
}
