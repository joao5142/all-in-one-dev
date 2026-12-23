import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { formatMinutes, type Task } from '@/features/focus'
import { Button, IconButton } from '@/components/ui/Button'
import { prompt } from '@/components/ui/dialogs'
import { PageHeader } from '@/components/ui/PageHeader'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { addDays } from '@/lib/time'
import { CloseDayDialog } from './CloseDayDialog'
import { DayView } from './DayView'
import { FrontDialog } from './FrontDialog'
import { capacityOf, dayTitle, isDayOff, mondayOf, relativeDay, weekTitle, type Front } from './plan-logic'
import { usePlan } from './plan-store'
import { readMinutes, TaskDialog } from './TaskDialog'
import { useToday } from './useToday'
import { WeekView } from './WeekView'

const invalid = (value: string): string | null => {
  try {
    readMinutes(value)
    return null
  } catch (err) {
    return errorMessage(err)
  }
}

async function askDayTime(day: string): Promise<void> {
  const { capacity, setDayCapacity } = usePlan.getState()
  const current = capacityOf(day, capacity)
  const value = await prompt({
    title: dayTitle(day),
    label: `Quanto tempo você tem neste dia? Vazio volta ao normal (${isDayOff(day) ? 'folga' : formatMinutes(capacity.perDay)}).`,
    defaultValue: current ? formatMinutes(current) : '',
    confirmLabel: 'Salvar',
    validate: invalid,
  })
  if (value === null) return
  setDayCapacity(day, /^0+\s*(h|min)?$/.test(value.trim()) ? 0 : readMinutes(value))
}

async function askPerDay(): Promise<void> {
  const value = await prompt({
    title: 'Tempo de trabalho por dia',
    label: 'Quanto cabe num dia comum, sem reuniões e pausas.',
    defaultValue: formatMinutes(usePlan.getState().capacity.perDay),
    confirmLabel: 'Salvar',
    validate: (v) => invalid(v) ?? (readMinutes(v) ? null : 'Diga quanto tempo, como 6h.'),
  })
  if (value !== null) usePlan.getState().setPerDay(readMinutes(value)!)
}

/** Plano: a semana e o dia no mesmo lugar, com as mesmas tarefas do Foco. */
export function PlanTool() {
  const today = useToday()
  const view = usePlan((s) => s.view)
  const archived = usePlan((s) => s.fronts).filter((f) => f.archived)
  // `null` = hoje: assim a tela acompanha a virada do dia.
  const [picked, setPicked] = useState<string | null>(null)
  const [editing, setEditing] = useState<Task | null>(null)
  const [front, setFront] = useState<Front | 'new' | null>(null)
  const [closing, setClosing] = useState(false)
  const day = picked ?? today
  const go = (d: string) => setPicked(d === today ? null : d)
  const step = view === 'day' ? 1 : 7
  const current = view === 'day' ? day === today : mondayOf(day) === mondayOf(today)
  const name = relativeDay(day, today)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        title="Plano"
        context={
          <>
            <div role="group" aria-label="Ver" className="flex gap-0.5 rounded-lg bg-surface-2 p-0.5">
              {(['day', 'week'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  onClick={() => usePlan.getState().setView(v)}
                  className={cn(
                    'h-7 rounded-md px-3.5 text-[13px] font-medium',
                    view === v ? 'bg-surface-1 text-ink shadow-xs' : 'text-ink-muted hover:text-ink',
                  )}
                >
                  {v === 'day' ? 'Dia' : 'Semana'}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <IconButton
                label={view === 'day' ? 'Dia anterior' : 'Semana anterior'}
                onClick={() => go(addDays(day, -step))}
              >
                <ChevronLeft size={16} />
              </IconButton>
              <span className="min-w-12 text-center text-[13px] font-medium">
                {view === 'day' ? name[0]!.toUpperCase() + name.slice(1) : weekTitle(mondayOf(day))}
              </span>
              <IconButton
                label={view === 'day' ? 'Próximo dia' : 'Próxima semana'}
                onClick={() => go(addDays(day, step))}
              >
                <ChevronRight size={16} />
              </IconButton>
              {!current && (
                <Button size="sm" variant="ghost" onClick={() => setPicked(null)}>
                  {view === 'day' ? 'Voltar para hoje' : 'Esta semana'}
                </Button>
              )}
            </div>
          </>
        }
        menu={[
          { label: 'Nova frente de trabalho…', onSelect: () => setFront('new') },
          { label: 'Tempo de trabalho por dia…', onSelect: () => void askPerDay() },
          ...(archived.length
            ? [
                'separator' as const,
                ...archived.map((f) => ({
                  label: `Trazer de volta: ${f.name}`,
                  onSelect: () => void usePlan.getState().saveFront({ ...f, archived: false }),
                })),
              ]
            : []),
        ]}
      />
      {view === 'day' ? (
        <DayView
          day={day}
          today={today}
          onEdit={setEditing}
          onCloseDay={() => setClosing(true)}
          onCapacity={(d) => void askDayTime(d)}
        />
      ) : (
        <WeekView
          monday={mondayOf(day)}
          today={today}
          onOpenDay={(d) => {
            go(d)
            usePlan.getState().setView('day')
          }}
          onEdit={setEditing}
          onEditFront={setFront}
          onCapacity={(d) => void askDayTime(d)}
        />
      )}
      {editing && <TaskDialog key={editing.id} task={editing} onClose={() => setEditing(null)} />}
      {front && <FrontDialog front={front === 'new' ? null : front} onClose={() => setFront(null)} />}
      {closing && <CloseDayDialog day={day} today={today} onClose={() => setClosing(false)} />}
    </div>
  )
}
