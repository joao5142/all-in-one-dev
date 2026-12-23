import { useState, type CSSProperties } from 'react'
import { Check, Play, Plus } from 'lucide-react'
import { focusOn, formatMinutes, useRemaining, useTasks, useTimer, type Task } from '@/features/focus'
import { AddTask, capacityOf, frontStyle, holidayOf, totalMinutes, usePlan } from '@/features/plan'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { formatClock } from '@/lib/time'
import { toast } from '@/lib/toast'
import { useNav } from '../nav-store'
import { currentTask, todayTasks } from './home-logic'

/** Atividade sem duração ocupa este tamanho no desenho do dia. */
const UNKNOWN = 30
/** Sem frente, a atividade leva a cor do Plano. */
const tone = (front: Parameters<typeof frontStyle>[0]): CSSProperties =>
  front ? frontStyle(front) : ({ '--front': 'rgb(var(--hue-plan))' } as CSSProperties)
const CARD = 'rounded-2xl border border-line bg-surface-1 px-7 pb-5 pt-6 shadow-xs'

/** O que fazer agora, com o dia desenhado embaixo: cada bloco tem o tamanho da atividade. */
export function Now({ today }: { today: string }) {
  const tasks = useTasks((s) => s.tasks)
  const items = todayTasks(tasks, today)
  const activeTask = useTimer((s) => (s.status !== 'idle' && s.mode === 'focus' ? s.activeTaskId : null))
  const focused = tasks.find((t) => t.id === activeTask)
  if (!items.length && !focused) return <EmptyDay today={today} tasks={tasks} />
  return (
    <Day
      today={today}
      items={items}
      focused={focused}
      loose={tasks.filter((t) => !t.done && !t.day).length}
    />
  )
}

function Day({
  today,
  items,
  focused,
  loose,
}: {
  today: string
  items: Task[]
  focused: Task | undefined
  loose: number
}) {
  const [chosen, setChosen] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const fronts = usePlan((s) => s.fronts)
  const settings = usePlan((s) => s.capacity)
  const go = useNav((s) => s.go)
  const task = currentTask(items, focused, chosen)
  const open = items.filter((t) => !t.done)
  const done = totalMinutes(items) - totalMinutes(open)
  const free = capacityOf(today, settings) - totalMinutes(items)
  const summary = [
    done ? `${formatMinutes(done)} feitos` : '',
    open.length
      ? totalMinutes(open)
        ? `${formatMinutes(totalMinutes(open))} pela frente`
        : `${open.length} pela frente`
      : '',
    free < 0 ? `passou ${formatMinutes(-free)} do seu dia` : '',
  ].filter(Boolean)

  return (
    <section aria-label="Agora" className={CARD}>
      {task ? (
        <Current task={task} focusing={task.id === focused?.id} />
      ) : (
        <div className="flex flex-wrap items-end gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-[26px] font-semibold leading-tight">Tudo feito por hoje</h2>
            <p className="pt-0.5 text-ink-muted">Falta só fechar o dia e lançar as horas.</p>
          </div>
          <Button size="lg" onClick={() => go('plan')}>
            Fechar o dia no Plano
          </Button>
        </div>
      )}
      <div role="group" aria-label="O dia de hoje" className="mt-5 flex h-[52px] gap-[3px]">
        {items.map((t) => (
          <Block
            key={t.id}
            task={t}
            front={fronts.find((f) => f.id === t.front)}
            current={t.id === task?.id}
            onChoose={() => setChosen(t.id)}
          />
        ))}
        {free > 0 && (
          <span
            style={{ flex: `${free} 1 0` }}
            className="flex min-w-0 items-center justify-center overflow-hidden whitespace-nowrap rounded-md border border-dashed border-ink-faint/60 text-xs text-ink-muted"
          >
            {free >= 30 && `${formatMinutes(free)} livres`}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 pt-2 text-xs text-ink-muted">
        <span className="flex-1">{summary.join(', ')}</span>
        <button
          type="button"
          aria-expanded={adding}
          onClick={() => setAdding(!adding)}
          className="inline-flex h-7 items-center gap-1.5 font-medium hover:text-ink"
        >
          <Plus size={13} /> Nova atividade
        </button>
        <button
          type="button"
          onClick={() => go('plan')}
          className="h-7 font-medium text-accent hover:underline"
        >
          Abrir o Plano{loose > 0 && ` (${loose} para encaixar)`}
        </button>
      </div>
      {adding && (
        <AddTask
          today={today}
          day={today}
          placeholder="Nova atividade… ex.: revisar contrato 45min"
          className="pt-2"
        />
      )}
    </section>
  )
}

function Current({ task, focusing }: { task: Task; focusing: boolean }) {
  const front = usePlan((s) => s.fronts).find((f) => f.id === task.front)
  const { go, openMail } = useNav.getState()
  const complete = () => {
    useTasks.getState().toggle(task.id)
    toast.action(`"${task.text.slice(0, 60)}" concluída`, 'Desfazer', () => {
      if (useTasks.getState().tasks.find((t) => t.id === task.id)?.done) useTasks.getState().toggle(task.id)
    })
  }
  return (
    <div style={tone(front)} className="flex flex-wrap items-end gap-x-4 gap-y-3">
      <div className="min-w-0 flex-[1_1_360px]">
        <p className={cn('flex items-center gap-2 text-xs font-semibold', focusing && 'text-hue-focus')}>
          <span
            aria-hidden="true"
            className={cn('h-2 w-2 rounded-xs', focusing ? 'bg-hue-focus' : 'bg-[var(--front)]')}
          />
          {[focusing ? 'Focando' : 'Agora', front?.name].filter(Boolean).join(' · ')}
        </p>
        <h2 className="pt-1 text-[26px] font-semibold leading-tight [overflow-wrap:anywhere]">{task.text}</h2>
        <p className="flex min-h-5 gap-2 pt-0.5 text-[13px] text-ink-muted">
          {task.minutes ? formatMinutes(task.minutes) : 'Sem duração'}
          {task.mail && (
            <button
              type="button"
              onClick={() => openMail(task.mail!.accountId, task.mail!.uid)}
              className="underline underline-offset-3 hover:text-ink"
            >
              Abrir o e-mail
            </button>
          )}
        </p>
      </div>
      <div className="flex flex-none gap-2.5">
        <Button size="lg" icon={<Check size={16} />} onClick={complete}>
          Concluir
        </Button>
        {focusing ? (
          <button
            type="button"
            title="Abrir o Foco"
            onClick={() => go('focus')}
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-hue-focus px-5 font-mono text-[15px] font-semibold text-on-accent hover:brightness-110"
          >
            <Clock />
          </button>
        ) : (
          <Button size="lg" variant="primary" icon={<Play size={15} />} onClick={() => focusOn(task.id)}>
            Focar
          </Button>
        )}
      </div>
    </div>
  )
}

function Clock() {
  return formatClock(useRemaining())
}

function Block({
  task,
  front,
  current,
  onChoose,
}: {
  task: Task
  front: Parameters<typeof frontStyle>[0]
  current: boolean
  onChoose: () => void
}) {
  const time = task.minutes ? formatMinutes(task.minutes) : 'sem duração'
  const text = (
    // O texto só aparece se couber no bloco.
    <span className="hidden min-w-0 flex-col px-2.5 text-left text-xs leading-snug @min-[72px]:flex">
      <span className="truncate font-medium">{task.text}</span>
      <span className="truncate opacity-80">{time}</span>
    </span>
  )
  const shape = '@container flex min-w-2.5 flex-col justify-center overflow-hidden rounded-md'
  const style = { ...tone(front), flex: `${task.minutes ?? UNKNOWN} 1 0` }
  if (task.done)
    return (
      <span
        style={style}
        title={`${task.text}, ${time}, feita`}
        className={cn(shape, 'bg-surface-3 text-ink-muted')}
      >
        {text}
        <span className="sr-only">feita</span>
      </span>
    )
  return (
    <button
      type="button"
      style={style}
      title={`${task.text}, ${time}`}
      aria-label={`${task.text}, ${time}`}
      aria-pressed={current}
      onClick={onChoose}
      className={cn(
        shape,
        'bg-[var(--front)] text-bg hover:brightness-110',
        current && 'ring-2 ring-[var(--front)] ring-offset-2 ring-offset-surface-1',
      )}
    >
      {text}
    </button>
  )
}

/** Dia sem nada no Plano: escrever, ou puxar o que ficou guardado. */
function EmptyDay({ today, tasks }: { today: string; tasks: Task[] }) {
  const fronts = usePlan((s) => s.fronts)
  const settings = usePlan((s) => s.capacity)
  const capacity = capacityOf(today, settings)
  const holiday = holidayOf(today)
  const waiting = tasks.filter((t) => !t.done && !t.day).slice(0, 4)
  const pull = (id: string) => {
    useTasks.getState().update(id, { day: today })
    useTasks.getState().move(id, null)
  }
  return (
    <section aria-label="Planejar o dia" className={CARD}>
      <h2 className="text-[26px] font-semibold leading-tight">O que vai ser hoje?</h2>
      <p className="pb-4 pt-0.5 text-ink-muted">
        {holiday
          ? `Hoje é ${holiday}. Nada planejado.`
          : capacity
            ? `Nada planejado ainda. Você tem ${formatMinutes(capacity)} livres.`
            : 'Dia de folga no seu Plano. Nada planejado.'}
      </p>
      <AddTask today={today} day={today} placeholder="Escreva e aperte Enter… ex.: revisar contrato 45min" />
      {waiting.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-3.5">
          <span className="pr-1 text-xs text-ink-muted">Ou puxe do que ficou guardado</span>
          {waiting.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => pull(t.id)}
              style={tone(fronts.find((f) => f.id === t.front))}
              className="inline-flex h-8 max-w-[280px] items-center gap-2 rounded-lg border border-line px-3 text-[13px] font-medium hover:border-ink-faint"
            >
              <span aria-hidden="true" className="h-2 w-2 flex-none rounded-xs bg-[var(--front)]" />
              <span className="truncate">{t.text}</span>
              {t.minutes && (
                <span className="flex-none font-normal text-ink-muted">{formatMinutes(t.minutes)}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
