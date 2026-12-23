import { businessDates, type HoursEntry } from '@shared/hours'
import type { Task } from '@/features/focus'
import { addDays, weekdayOf } from '@/lib/time'

const PART_ORDER = { morning: 0, afternoon: 1, spare: 2 }

/** As de hoje, na ordem do dia: manhã, tarde e "se sobrar tempo". */
export function todayTasks(tasks: Task[], today: string): Task[] {
  return tasks
    .filter((t) => t.day === today)
    .map((t, i) => ({ t, i }))
    .sort((a, b) => PART_ORDER[a.t.part ?? 'morning'] - PART_ORDER[b.t.part ?? 'morning'] || a.i - b.i)
    .map(({ t }) => t)
}

/** O que mostrar em "Agora": o que está no foco, o que a pessoa escolheu, ou a próxima do dia. */
export function currentTask(items: Task[], focused: Task | undefined, chosen: string | null): Task | null {
  if (focused && !focused.done) return focused
  const open = items.filter((t) => !t.done)
  return open.find((t) => t.id === chosen) ?? open[0] ?? null
}

/** Segunda a sexta da semana de hoje. No fim de semana, a que acabou. */
export function workWeek(today: string): string[] {
  const monday = addDays(today, -((weekdayOf(today) + 6) % 7))
  return [0, 1, 2, 3, 4].map((n) => addDays(monday, n))
}

export interface DayHours {
  minutes: number
  /** Há lançamento, mesmo sem horas. */
  kind: HoursEntry['kind'] | null
}

/** O que foi lançado em cada dia, somando os projetos. */
export function hoursByDay(entries: HoursEntry[]): Map<string, DayHours> {
  const days = new Map<string, DayHours>()
  for (const e of entries) {
    const dates = businessDates(e.date, e.endDate)
    for (const date of dates) {
      const day = days.get(date) ?? { minutes: 0, kind: null }
      // Num período, as horas são do período inteiro: divide pelos dias.
      day.minutes += Math.round((e.minutes ?? 0) / dates.length)
      if (day.kind !== 'work') day.kind = e.kind
      days.set(date, day)
    }
  }
  return days
}

/** Dias úteis dos últimos sete sem lançamento. Vazio se a pessoa não vem lançando horas. */
export function missingDays(
  today: string,
  days: Map<string, DayHours>,
  isOff: (day: string) => boolean,
): string[] {
  const week = [7, 6, 5, 4, 3, 2, 1].map((n) => addDays(today, -n))
  if (!week.some((d) => days.has(d))) return []
  // Antes do primeiro lançamento da semana pode ser que o projeto nem existisse.
  const first = week.findIndex((d) => days.has(d))
  return week.slice(first).filter((d) => !days.has(d) && !isOff(d))
}

const LONG = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

export const shortWeekday = (day: string): string => SHORT[weekdayOf(day)]!

export function listOf(items: string[]): string {
  return items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} e ${items.at(-1)}`
}

/** "Ontem ficou sem lançamento", "Segunda ficou…" ou "3 dias sem lançamento". */
export function missingTitle(missing: string[], today: string): string {
  if (missing.length > 1) return `${missing.length} dias sem lançamento`
  const day = missing[0]!
  return `${day === addDays(today, -1) ? 'Ontem' : LONG[weekdayOf(day)]} ficou sem lançamento`
}
