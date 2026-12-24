import { useState } from 'react'
import { MoreHorizontal, Moon, Play, Repeat } from 'lucide-react'
import {
  activeTaskText,
  focusOn,
  formatMinutes,
  useRemaining,
  useTasks,
  useTimer,
  type DayPart,
  type Task,
} from '@/features/focus'
import { useNav } from '@/app/nav-store'
import { Button, IconButton } from '@/components/ui/Button'
import { openContextMenu, useContextMenu } from '@/components/ui/context-menu'
import { SectionLabel } from '@/components/ui/Status'
import { cn } from '@/lib/cn'
import { addDays, formatClock } from '@/lib/time'
import { AddTask } from './AddTask'
import { FrontPicker, NO_FRONT, TimeBar } from './FrontPicker'
import { frontStyle } from './front-tone'
import { PARTS, capacityOf, dayTitle, holidayOf, isLate, nextWorkday, partOf, relativeDay, timeByFront, totalMinutes, type Front, type Slice } from './plan-logic' // prettier-ignore
import { usePlan } from './plan-store'
import { usePlanUi } from './plan-ui'
import { TaskCheck } from './TaskCheck'
import { taskMenu } from './task-menu'

const DRAG = 'text/x-task'

interface DayViewProps {
  day: string
  today: string
  onEdit: (task: Task) => void
  onCloseDay: () => void
  onCapacity: (day: string) => void
}

export function DayView({ day, today, onEdit, onCloseDay, onCapacity }: DayViewProps) {
  const tasks = useTasks((s) => s.tasks)
  const items = tasks.filter((t) => t.day === day)
  const done = items.filter((t) => t.done)
  const open = items.filter((t) => !t.done)
  const settings = usePlan((s) => s.capacity)
  const fronts = usePlan((s) => s.fronts)
  const late = day === today ? tasks.filter((t) => isLate(t, today)) : []
  const holiday = holidayOf(day)
  const missing = totalMinutes(open)

  const summary = !items.length
    ? 'Nada planejado ainda.'
    : !open.length
      ? late.length
        ? 'As de hoje estão feitas.'
        : 'Tudo feito.'
      : `${done.length} de ${items.length} ${items.length === 1 ? 'feita' : 'feitas'}.${missing ? ` Faltam ${formatMinutes(missing)}.` : ''}`

  const filter = usePlanUi((s) => s.filter)
  const capacity = capacityOf(day, settings)
  const used = totalMinutes(items)
  const unknown = items.filter((t) => !t.minutes).length
  const slices = timeByFront(items, fronts)

  return (
    <div className="@container min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-6 px-8 py-7">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-[26px] font-semibold leading-tight">{dayTitle(day)}</h2>
            <p className="mt-0.5 text-[15px] text-ink-muted">
              {holiday ? `${holiday}. ` : ''}
              {summary}
            </p>
          </div>
          {day <= today && items.length > 0 && (
            <Button icon={<Moon size={14} />} onClick={onCloseDay}>
              Fechar o dia
            </Button>
          )}
        </div>

        <section aria-label="Para onde vai o dia" className="flex flex-col gap-2">
          <TimeBar slices={slices} fronts={fronts} total={capacity} filter={filter} className="h-2.5" />
          <div className="-mx-2 flex flex-wrap items-center gap-x-1 text-[13px]">
            {slices.map((s) => (
              <SliceButton key={s.front} slice={s} front={fronts.find((f) => f.id === s.front)} />
            ))}
            {filter !== null && (
              <Button size="sm" variant="ghost" onClick={() => usePlanUi.setState({ filter: null })}>
                Mostrar todas
              </Button>
            )}
            <span className="flex-1" />
            <button
              type="button"
              onClick={() => onCapacity(day)}
              title="Mudar o tempo deste dia"
              className={cn(
                'h-7 rounded-md px-2 hover:bg-surface-2',
                used > capacity && capacity > 0 ? 'text-warn' : 'text-ink-muted hover:text-ink',
              )}
            >
              {[
                capacity
                  ? `${formatMinutes(used)} de ${formatMinutes(capacity)}`
                  : used
                    ? formatMinutes(used)
                    : 'Folga',
                capacity > 0 &&
                  (used > capacity
                    ? `passou ${formatMinutes(used - capacity)}`
                    : `sobra ${formatMinutes(capacity - used)}`),
                unknown > 0 && `${unknown} sem duração`,
              ]
                .filter(Boolean)
                .join(', ')}
            </button>
          </div>
        </section>

        <div className="grid items-start gap-6 @[820px]:grid-cols-[minmax(0,1fr)_300px]">
          <div className="@container overflow-hidden rounded-2xl border border-line bg-surface-1">
            <AddTask
              bare
              today={today}
              day={day}
              placeholder="Nova atividade… ex.: revisar contrato 45min amanhã #portal"
            />
            {late.length > 0 && (
              <section aria-label="Ficou de outros dias">
                <h3 className={cn(HEAD, 'text-warn')}>
                  <span className="flex-1">Ficou de outros dias</span>
                  <button
                    type="button"
                    onClick={() => {
                      const ids = new Set(late.map((t) => t.id))
                      useTasks.setState({
                        tasks: useTasks
                          .getState()
                          .tasks.map((t) => (ids.has(t.id) ? { ...t, day: today } : t)),
                      })
                    }}
                    className="font-medium text-ink-muted hover:text-ink hover:underline"
                  >
                    Trazer para hoje
                  </button>
                </h3>
                {late.map((t) => (
                  <Row key={t.id} task={t} today={today} onEdit={onEdit} />
                ))}
              </section>
            )}
            {PARTS.map((p) => {
              const mine = items.filter((t) => partOf(t) === p.id)
              return <Part key={p.id} part={p} items={mine} day={day} today={today} onEdit={onEdit} />
            })}
          </div>

          <aside aria-label="Ao lado do dia" className="grid gap-7 @[560px]:max-[1100px]:grid-cols-2">
            <FocusCard next={day === today ? open[0] : undefined} />
            <NextDay day={day} today={today} tasks={tasks} />
          </aside>
        </div>
      </div>
    </div>
  )
}

const HEAD =
  'flex h-[38px] items-center border-t border-line bg-surface-2/50 px-5 text-xs font-semibold text-ink-muted'

function SliceButton({ slice, front }: { slice: Slice; front?: Front }) {
  const on = usePlanUi((s) => s.filter === slice.front)
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => usePlanUi.getState().toggleFilter(slice.front)}
      style={frontStyle(front)}
      className={cn(
        'flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md px-2',
        on ? 'bg-[var(--front-bg)]' : 'hover:bg-surface-2',
      )}
    >
      <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[var(--front)]" />
      {front?.name ?? NO_FRONT}
      <span className="tabular-nums text-ink-muted">{formatMinutes(slice.minutes)}</span>
    </button>
  )
}

function Part({
  part,
  items,
  day,
  today,
  onEdit,
}: {
  part: { id: DayPart; label: string }
  items: Task[]
  day: string
  today: string
  onEdit: (task: Task) => void
}) {
  const [over, setOver] = useState(false)
  const total = totalMinutes(items)
  const drop = (id: string, before: string | null) => {
    const { update, move } = useTasks.getState()
    update(id, { day, part: part.id })
    if (before && before !== id) move(id, before)
  }
  return (
    <section
      aria-label={part.label}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG)) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false)
      }}
      onDrop={(e) => {
        setOver(false)
        const id = e.dataTransfer.getData(DRAG)
        if (id) drop(id, null)
      }}
      className={cn(over && 'bg-hue/5 outline-2 -outline-offset-2 outline-hue/40')}
    >
      <h3 className={HEAD}>
        <span className="flex-1">{part.label}</span>
        {total > 0 && <span className="font-normal tabular-nums">{formatMinutes(total)}</span>}
      </h3>
      {items.map((t) => (
        <Row key={t.id} task={t} today={today} onEdit={onEdit} onDropBefore={(id) => drop(id, t.id)} />
      ))}
      {items.length === 0 && (
        <p className="border-t border-line px-5 py-3 text-[13px] text-ink-faint">Arraste ou adicione aqui.</p>
      )}
    </section>
  )
}

function Row({
  task,
  today,
  onEdit,
  onDropBefore,
}: {
  task: Task
  today: string
  onEdit: (task: Task) => void
  onDropBefore?: (id: string) => void
}) {
  const front = usePlan((s) => s.fronts.find((f) => f.id === task.front))
  const focusing = useTimer((s) => s.activeTaskId === task.id && s.status !== 'idle')
  const late = isLate(task, today)
  const faded = usePlanUi((s) => s.filter !== null && s.filter !== (front?.id ?? ''))
  const meta = [late && `era para ${relativeDay(task.day!, today)}`, ...task.tags.map((t) => `#${t}`)].filter(Boolean) // prettier-ignore
  return (
    <div
      draggable
      style={frontStyle(front)}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG, task.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      onDrop={(e) => {
        const id = e.dataTransfer.getData(DRAG)
        if (!onDropBefore || !id) return
        e.stopPropagation()
        // A seção também precisa saber que o arraste acabou.
        e.currentTarget.parentElement?.dispatchEvent(new DragEvent('dragleave', { bubbles: true }))
        onDropBefore(id)
      }}
      onContextMenu={(e) => openContextMenu(e, taskMenu(task, today, onEdit))}
      className={cn(
        'group flex min-h-[54px] items-center gap-3.5 border-t border-line py-2 pl-5 pr-3 transition-opacity hover:bg-surface-2/40',
        faded && 'opacity-30',
      )}
    >
      <TaskCheck task={task} large />
      <button type="button" onClick={() => onEdit(task)} className="min-w-0 flex-1 text-left">
        <span
          className={cn(
            'block text-[15px] leading-snug [overflow-wrap:anywhere]',
            task.done && 'text-ink-muted line-through',
          )}
        >
          {task.text}
        </span>
        {(meta.length > 0 || task.weekly !== undefined) && (
          <span className="mt-0.5 flex items-center gap-2 text-xs text-ink-muted">
            <span className="truncate">{meta.join(' · ')}</span>
            {task.weekly !== undefined && <Repeat size={12} aria-label="Repete toda semana" />}
          </span>
        )}
      </button>
      {!task.done && (
        <button
          type="button"
          onClick={() => (focusing ? useNav.getState().go('focus') : focusOn(task.id))}
          className={cn(
            'inline-flex h-7 flex-none items-center gap-1.5 rounded-lg px-2 text-xs font-medium',
            focusing
              ? 'bg-hue-focus text-on-accent hover:brightness-110'
              : 'text-ink-muted opacity-0 hover:bg-surface-3 hover:text-ink focus-visible:opacity-100 group-hover:opacity-100',
          )}
        >
          <Play size={12} />
          {focusing ? 'Focando' : 'Focar'}
        </button>
      )}
      <FrontPicker
        front={front}
        subject={task.text}
        label
        onPick={(id) => useTasks.getState().update(task.id, { front: id })}
        className="h-8 flex-none px-2 text-xs text-ink-muted hover:bg-surface-2 @[560px]:w-[150px]"
      />
      <span className="w-14 flex-none text-right text-[13px] tabular-nums text-ink-muted">
        {task.minutes ? formatMinutes(task.minutes) : ''}
      </span>
      <IconButton
        label="Mais ações"
        className="flex-none opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          useContextMenu
            .getState()
            .show(Math.max(8, r.right - 220), r.bottom + 4, taskMenu(task, today, onEdit))
        }}
      >
        <MoreHorizontal size={15} />
      </IconButton>
    </div>
  )
}

function FocusCard({ next }: { next?: Task }) {
  const front = usePlan((s) => s.fronts.find((f) => f.id === next?.front))
  const status = useTimer((s) => s.status)
  const mode = useTimer((s) => s.mode)
  const duration = useTimer((s) => s.duration)
  useTimer((s) => s.activeTaskId)
  const remaining = useRemaining()
  if (status === 'idle') {
    if (!next) return null
    return (
      <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface-1 p-5">
        <SectionLabel>Para começar</SectionLabel>
        <div style={frontStyle(front)}>
          <p className="text-lg font-semibold leading-snug [overflow-wrap:anywhere]">{next.text}</p>
          <p className="flex items-center gap-2 pt-1 text-xs text-ink-muted">
            <span aria-hidden="true" className="h-2.5 w-2.5 flex-none rounded-full bg-[var(--front)]" />
            <span className="min-w-0 flex-1 truncate">{front?.name ?? NO_FRONT}</span>
            {next.minutes ? formatMinutes(next.minutes) : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => focusOn(next.id)}
          className="flex h-9 items-center justify-center gap-2 rounded-lg bg-ink font-semibold text-bg hover:opacity-90"
        >
          <Play size={13} />
          Focar
        </button>
      </section>
    )
  }
  return (
    <button
      type="button"
      onClick={() => useNav.getState().go('focus')}
      title="Abrir o Foco"
      className="flex flex-none flex-col rounded-xl border border-line bg-surface-1 p-5 text-left hover:border-ink-faint"
    >
      <span className="text-xs font-semibold text-hue-focus">
        {mode === 'break' ? 'Pausa' : status === 'paused' ? 'Pausado' : 'Focando em'}
      </span>
      {mode === 'focus' && (
        <span className="pb-2 pt-1 text-[15px] font-semibold leading-snug [overflow-wrap:anywhere]">
          {activeTaskText() ?? 'Sem atividade escolhida'}
        </span>
      )}
      <span className="font-mono text-4xl font-medium leading-tight">{formatClock(remaining)}</span>
      <span aria-hidden="true" className="mt-3.5 h-1 w-full overflow-hidden rounded-sm bg-surface-2">
        <span
          className="block h-1 rounded-sm bg-hue-focus"
          style={{ width: `${duration ? (1 - remaining / duration) * 100 : 0}%` }}
        />
      </span>
    </button>
  )
}

function NextDay({ day, today, tasks }: { day: string; today: string; tasks: Task[] }) {
  const next = nextWorkday(day)
  const fronts = usePlan((s) => s.fronts)
  const items = tasks.filter((t) => t.day === next && !t.done)
  const between = holidayOf(addDays(day, 1))
  const name = relativeDay(next, today)
  return (
    <section>
      <SectionLabel className="mb-1">{name[0]!.toUpperCase() + name.slice(1)}</SectionLabel>
      {items.length === 0 && <p className="py-1.5 text-[13px] text-ink-muted">Nada planejado ainda.</p>}
      {items.map((t) => (
        <div
          key={t.id}
          style={frontStyle(fronts.find((f) => f.id === t.front))}
          className="flex gap-2.5 border-t border-line py-2 text-[13px]"
        >
          <span
            aria-hidden="true"
            className="mt-[5px] h-2.5 w-2.5 flex-none rounded-full bg-[var(--front)]"
          />
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{t.text}</span>
          {t.minutes ? (
            <span className="flex-none pt-px font-mono text-xs text-ink-muted">
              {formatMinutes(t.minutes)}
            </span>
          ) : null}
        </div>
      ))}
      {between && (
        <p className="pt-2.5 text-xs text-ink-muted">
          {relativeDay(addDays(day, 1), today) === 'amanhã' ? 'Amanhã' : 'No dia seguinte'} é feriado:{' '}
          {between}.
        </p>
      )}
    </section>
  )
}
