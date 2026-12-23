import { monthLabel, monthOf } from '@shared/hours'
import { formatMinutes } from '@/features/focus'
import { holidayOf, isDayOff } from '@/features/plan'
import { useAssistant } from '@/features/assistant'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { useNav } from '../nav-store'
import { missingDays, shortWeekday, workWeek } from './home-logic'
import { Section } from './Section'
import type { WeekHours } from './useWeekHours'
import { launchOn } from './Waiting'

const KIND = { work: 'lançado', vacation: 'férias', off: 'folga' }

/** De segunda a sexta, o que foi lançado nas Horas. Clicar num dia lança nele. */
export function WeekStrip({ week, today }: { week: WeekHours | 'none' | null; today: string }) {
  const go = useNav((s) => s.go)
  if (week === null) return <Section title="Horas da semana">{null}</Section>
  if (week === 'none')
    return (
      <Section title="Horas da semana">
        <div className="flex items-center gap-4 border-t border-line py-3 text-[13px] text-ink-muted">
          <span className="flex-1">Nenhum projeto em andamento.</span>
          <Button size="sm" onClick={() => go('hours')}>
            Abrir Horas
          </Button>
        </div>
      </Section>
    )
  const days = workWeek(today)
  const missing = missingDays(today, week.days, isDayOff)
  const total = days.reduce((sum, d) => sum + (week.days.get(d)?.minutes ?? 0), 0)
  const month = monthLabel(monthOf(today)).split(' ')[0]!.toLowerCase()
  const askAssistant = () => {
    const assistant = useAssistant.getState()
    assistant.newChat()
    assistant.setDraft(
      `Monte o que eu fiz hoje no projeto ${week.project.name} (commits e sessões do Claude Code) e proponha o lançamento nas Horas.`,
    )
    go('assistant')
  }
  return (
    <Section
      title="Horas da semana"
      note={[
        total ? `${formatMinutes(total)} lançadas` : '',
        `${month} com ${week.monthDays} ${week.monthDays === 1 ? 'dia' : 'dias'}`,
      ]
        .filter(Boolean)
        .join(', ')}
      end={
        <button
          type="button"
          onClick={askAssistant}
          className="flex-none text-xs font-medium text-ink-muted hover:text-ink hover:underline"
        >
          Montar hoje com o assistente
        </button>
      }
    >
      <div className="grid grid-cols-5 gap-1.5">
        {days.map((d) => {
          const entry = week.days.get(d)
          const holiday = holidayOf(d)
          const isToday = d === today
          const missed = missing.includes(d)
          const value = entry
            ? entry.minutes
              ? formatMinutes(entry.minutes)
              : KIND[entry.kind ?? 'work']
            : isToday
              ? 'Lançar'
              : missed
                ? 'faltou'
                : (holiday ?? '–')
          return (
            <button
              key={d}
              type="button"
              title={`Lançar em ${d.slice(8)}/${d.slice(5, 7)}`}
              onClick={() => void launchOn(week, d)}
              className={cn(
                'flex min-w-0 flex-col rounded-[10px] border px-3 py-2 text-left hover:border-ink-faint',
                isToday ? 'border-hue-hours' : missed ? 'border-warn/50' : 'border-line',
                (entry || isToday || missed) && 'bg-surface-1',
              )}
            >
              <span className="text-xs text-ink-muted">
                {isToday ? 'hoje' : `${shortWeekday(d)} ${Number(d.slice(8))}`}
              </span>
              <span
                className={cn(
                  'truncate text-sm font-semibold',
                  missed ? 'text-warn' : isToday && !entry ? 'text-hue-hours' : !entry && 'text-ink-muted',
                )}
              >
                {value}
              </span>
            </button>
          )
        })}
      </div>
    </Section>
  )
}
