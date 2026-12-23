import { useCallback, useEffect, useState } from 'react'
import { monthOf, type HoursEntry, type HoursProject } from '@shared/hours'
import { useHours } from '@/features/hours'
import { api } from '@/lib/api'
import { addDays } from '@/lib/time'
import { hoursByDay, workWeek, type DayHours } from './home-logic'

export interface WeekHours {
  /** Onde "Lançar" lança: o projeto aberto nas Horas ou o primeiro em andamento. */
  project: HoursProject
  days: Map<string, DayHours>
  /** Dias trabalhados no mês. */
  monthDays: number
}

/** Horas dos projetos em andamento, na última semana e no mês. `none`: nenhum em andamento. */
export function useWeekHours(active: boolean, today: string): WeekHours | 'none' | null {
  const [state, setState] = useState<WeekHours | 'none' | null>(null)
  const load = useCallback(async (): Promise<WeekHours | 'none'> => {
    const config = await api.hours.config()
    const projects = config.projects.filter((p) => p.status === 'active')
    const project = projects.find((p) => p.id === useHours.getState().projectId) ?? projects[0]
    if (!project) return 'none'
    const month = monthOf(today)
    const months = [...new Set([addDays(today, -7), workWeek(today)[4]!, today].map(monthOf))]
    const lists = await Promise.all(projects.flatMap((p) => months.map((m) => api.hours.month(p.id, m))))
    const entries: HoursEntry[] = lists.flat()
    const days = hoursByDay(entries)
    return {
      project,
      days,
      monthDays: [...days].filter(([d, v]) => monthOf(d) === month && v.kind === 'work').length,
    }
  }, [today])

  useEffect(() => {
    if (!active) return
    let current = true
    const refresh = () =>
      void load().then(
        (next) => current && setState(next),
        () => current && setState('none'),
      )
    refresh()
    const stop = api.hours.onChanged(refresh)
    return () => {
      current = false
      stop()
    }
  }, [active, load])
  return state
}
