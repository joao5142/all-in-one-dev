import { describe, expect, it } from 'vitest'
import type { HoursEntry } from '@shared/hours'
import type { Task } from '@/features/focus'
import {
  currentTask,
  hoursByDay,
  listOf,
  missingDays,
  missingTitle,
  todayTasks,
  workWeek,
} from './home-logic'

const today = '2026-12-23' // quarta
const task = (id: string, patch: Partial<Task> = {}): Task => ({
  id, text: id, priority: 'media', tags: [], done: false, createdAt: '', day: today, ...patch,
}) // prettier-ignore
const entry = (date: string, patch: Partial<HoursEntry> = {}): HoursEntry =>
  ({
    id: date,
    date,
    endDate: null,
    kind: 'work',
    minutes: 60,
    title: '',
    details: '',
    ...patch,
  }) as HoursEntry

describe('Início', () => {
  it('põe as de hoje na ordem do dia e escolhe a de agora', () => {
    const items = todayTasks(
      [task('sobra', { part: 'spare' }), task('tarde', { part: 'afternoon' }), task('feita', { done: true }), task('manha'), task('outra', { day: '2026-12-24' })],
      today,
    ) // prettier-ignore
    expect(items.map((t) => t.id)).toEqual(['feita', 'manha', 'tarde', 'sobra'])
    expect(currentTask(items, undefined, null)?.id).toBe('manha')
    expect(currentTask(items, undefined, 'tarde')?.id).toBe('tarde')
    expect(currentTask(items, undefined, 'feita')?.id).toBe('manha')
    expect(currentTask(items, task('foco', { day: undefined }), 'tarde')?.id).toBe('foco')
    expect(currentTask([task('x', { done: true })], undefined, null)).toBeNull()
  })

  it('semana de segunda a sexta', () => {
    expect(workWeek(today)).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25'])
    expect(workWeek('2026-12-27')[0]).toBe('2026-12-21')
  })

  it('soma os projetos e reparte um período', () => {
    const days = hoursByDay([
      entry('2026-12-21'),
      entry('2026-12-21', { minutes: 30 }),
      entry('2026-12-22', { minutes: null }),
      entry('2026-12-17', { endDate: '2026-12-21', kind: 'vacation', minutes: null }),
    ])
    expect(days.get('2026-12-21')).toEqual({ minutes: 90, kind: 'work' })
    expect(days.get('2026-12-22')).toEqual({ minutes: 0, kind: 'work' })
    expect(days.get('2026-12-18')?.kind).toBe('vacation')
    expect(days.has('2026-12-19')).toBe(false) // sábado
  })

  it('aponta os dias úteis esquecidos, só para quem vem lançando', () => {
    const off = (d: string) => ['2026-12-19', '2026-12-20'].includes(d)
    const days = hoursByDay([entry('2026-12-17'), entry('2026-12-21')])
    expect(missingDays(today, days, off)).toEqual(['2026-12-18', '2026-12-22'])
    expect(missingDays(today, new Map(), off)).toEqual([])
    expect(missingDays(today, hoursByDay([entry('2026-12-21')]), off)).toEqual(['2026-12-22'])
    expect(missingTitle(['2026-12-22'], today)).toBe('Ontem ficou sem lançamento')
    expect(missingTitle(['2026-12-18'], today)).toBe('Sexta ficou sem lançamento')
    expect(missingTitle(['a', 'b'], today)).toBe('2 dias sem lançamento')
    expect(listOf(['sex', 'seg', 'ter'])).toBe('sex, seg e ter')
  })
})
