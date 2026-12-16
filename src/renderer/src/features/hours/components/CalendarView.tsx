import { Plus } from 'lucide-react'
import {
  businessDates,
  daysInMonth,
  formatDuration,
  tracksHours,
  weekdayOf,
  type HoursEntry,
  type HoursProject,
} from '@shared/hours'
import { cn } from '@/lib/cn'
import { localDay } from '@/lib/time'
import { useHours } from '../hours-store'

const WEEK = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom']

interface CalendarViewProps {
  project: HoursProject
  month: string
  entries: HoursEntry[]
  /** Chamado ao pedir um lançamento novo num dia. */
  onAddAt: (date: string) => void
}

/** O mês em grade (segunda a domingo). Clicar num lançamento abre o detalhe. */
export function CalendarView({ project, month, entries, onAddAt }: CalendarViewProps) {
  const selectedId = useHours((s) => s.selectedId)
  const select = useHours((s) => s.select)
  const today = localDay()

  const byDay = new Map<string, HoursEntry[]>()
  for (const entry of entries) {
    // Períodos (férias) aparecem em cada dia útil.
    for (const day of businessDates(entry.date, entry.endDate)) {
      byDay.set(day, [...(byDay.get(day) ?? []), entry])
    }
  }
  const days = Array.from(
    { length: daysInMonth(month) },
    (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`,
  )
  // Células vazias antes do dia 1 (a semana começa na segunda).
  const lead = (weekdayOf(days[0]) + 6) % 7

  return (
    <div className="rounded-xl border border-line bg-surface-1 p-2">
      <div className="grid grid-cols-7 gap-1 pb-1 text-center text-xs text-ink-muted">
        {WEEK.map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: lead }, (_, i) => (
          <div key={`lead-${i}`} />
        ))}
        {days.map((day) => {
          const list = byDay.get(day) ?? []
          const weekend = weekdayOf(day) === 0 || weekdayOf(day) === 6
          return (
            <div
              key={day}
              className={cn(
                'group flex min-h-[92px] min-w-0 flex-col gap-1 rounded-lg border p-1.5',
                day === today ? 'border-(--tool)' : 'border-line',
                weekend ? 'bg-bg/40' : 'bg-bg',
              )}
            >
              <div className="flex items-center justify-between">
                <span className={cn('font-mono text-xs', day === today ? 'text-(--tool)' : 'text-ink-muted')}>
                  {day.slice(8)}
                </span>
                <button
                  type="button"
                  aria-label={`Novo lançamento em ${day.slice(8)}/${day.slice(5, 7)}`}
                  title="Novo lançamento neste dia"
                  onClick={() => onAddAt(day)}
                  className="rounded-sm text-ink-faint opacity-0 hover:text-ink focus-visible:opacity-100 group-hover:opacity-100"
                >
                  <Plus size={13} />
                </button>
              </div>
              {list.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => select(entry.id)}
                  title={entry.title}
                  className={cn(
                    'truncate rounded-sm px-1.5 py-0.5 text-left text-xs',
                    entry.kind === 'work' ? 'bg-surface-2 text-ink' : 'bg-surface-3/60 text-ink-muted',
                    entry.id === selectedId && 'outline-solid outline-1 outline-(--tool)',
                  )}
                >
                  {tracksHours(project) && entry.kind === 'work' && entry.minutes !== null && (
                    <span className="mr-1 font-mono text-ink-muted">{formatDuration(entry.minutes)}</span>
                  )}
                  {entry.title}
                </button>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
