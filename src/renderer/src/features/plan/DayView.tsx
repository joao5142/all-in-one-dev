import { useState } from 'react'
import { MoreHorizontal, Moon, Play, Repeat } from 'lucide-react'
import {
  activeTaskText,
  formatMinutes,
  useFocusSettings,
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
import { frontStyle } from './front-tone'
import { PARTS, capacityOf, dayTitle, holidayOf, isLate, nextWorkday, partOf, relativeDay, totalMinutes } from './plan-logic' // prettier-ignore
import { usePlan } from './plan-store'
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

  return (
    <div className="flex min-h-0 flex-1">
      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[860px] flex-col gap-6 px-8 py-7">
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

          <AddTask
            today={today}
            day={day}
            placeholder="Nova atividade… ex.: revisar contrato 45min amanhã #portal"
          />

          {late.length > 0 && (
            <section aria-label="Ficou de outros dias">
              <h3 className="mb-0.5 flex items-center text-xs font-semibold text-warn">
                <span className="flex-1">Ficou de outros dias</span>
                <button
                  type="button"
                  onClick={() => {
                    const ids = new Set(late.map((t) => t.id))
                    useTasks.setState({
                      tasks: useTasks.getState().tasks.map((t) => (ids.has(t.id) ? { ...t, day: today } : t)),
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
      </div>

      <aside className="hidden w-[320px] flex-none flex-col gap-7 overflow-y-auto border-l border-line px-6 py-7 lg:flex">
        <FocusCard next={day === today ? open[0] : undefined} />
        <Capacity day={day} items={items} onCapacity={() => onCapacity(day)} />
        <NextDay day={day} today={today} tasks={tasks} />
      </aside>
    </div>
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
      className={cn('rounded-lg', over && 'bg-hue/5 outline-2 outline-hue/40')}
    >
      <h3 className="mb-0.5 flex text-xs font-semibold text-ink-faint">
        <span className="flex-1">{part.label}</span>
        {total > 0 && formatMinutes(total)}
      </h3>
      {items.map((t) => (
        <Row key={t.id} task={t} today={today} onEdit={onEdit} onDropBefore={(id) => drop(id, t.id)} />
      ))}
      {items.length === 0 && (
        <p className="border-b border-line py-2.5 text-[13px] text-ink-faint">Arraste ou adicione aqui.</p>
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
  const meta = [front?.name, late && `era para ${relativeDay(task.day!, today)}`, ...task.tags.map((t) => `#${t}`)].filter(Boolean) // prettier-ignore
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
      className="group flex items-start gap-3 border-b border-line py-3"
    >
      <TaskCheck task={task} large />
      <button
        type="button"
        onClick={() => onEdit(task)}
        className={cn('min-w-0 flex-1 text-left', task.done && 'opacity-60')}
      >
        <span
          className={cn(
            'block text-[15px] leading-snug [overflow-wrap:anywhere]',
            task.done && 'line-through',
          )}
        >
          {task.text}
        </span>
        {(meta.length > 0 || task.weekly !== undefined) && (
          <span className="mt-0.5 flex items-center gap-2 text-xs text-ink-muted">
            {front && <span aria-hidden="true" className="h-2 w-2 flex-none rounded-xs bg-[var(--front)]" />}
            <span className="truncate">{meta.join(' · ')}</span>
            {task.weekly !== undefined && <Repeat size={12} aria-label="Repete toda semana" />}
          </span>
        )}
      </button>
      {task.minutes ? (
        <span
          className={cn('flex-none pt-0.5 font-mono text-[13px] text-ink-muted', task.done && 'opacity-60')}
        >
          {formatMinutes(task.minutes)}
        </span>
      ) : null}
      {!task.done && (
        <button
          type="button"
          onClick={() => (focusing ? useNav.getState().go('focus') : focusOn(task.id))}
          className={cn(
            'inline-flex h-7 flex-none items-center gap-1.5 rounded-lg border px-2 text-xs font-medium',
            focusing
              ? 'border-transparent bg-hue-focus text-on-accent hover:brightness-110'
              : 'border-line bg-surface-2 text-ink hover:bg-surface-3',
          )}
        >
          <Play size={12} />
          {focusing ? 'Focando' : 'Focar'}
        </button>
      )}
      <IconButton
        label="Mais ações"
        className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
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

/** Escolhe a atividade e, se o timer estiver parado, começa um foco. */
function focusOn(id: string): void {
  const timer = useTimer.getState()
  timer.setActiveTask(id)
  if (timer.status !== 'idle') return
  timer.choose('focus')
  timer.start(useFocusSettings.getState().focusMinutes)
}

function FocusCard({ next }: { next?: Task }) {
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
        <p className="text-[15px] font-semibold leading-snug [overflow-wrap:anywhere]">{next.text}</p>
        <div>
          <Button icon={<Play size={13} />} onClick={() => focusOn(next.id)}>
            Focar
          </Button>
        </div>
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

function Capacity({ day, items, onCapacity }: { day: string; items: Task[]; onCapacity: () => void }) {
  const settings = usePlan((s) => s.capacity)
  const fronts = usePlan((s) => s.fronts)
  const capacity = capacityOf(day, settings)
  const used = totalMinutes(items)
  const free = capacity - used
  const unknown = items.filter((t) => !t.minutes).length
  return (
    <section>
      <SectionLabel className="mb-3">Cabe no dia?</SectionLabel>
      <div aria-hidden="true" className="flex h-3 gap-0.5 overflow-hidden rounded-[3px]">
        {items
          .filter((t) => t.minutes)
          .map((t) => (
            <span
              key={t.id}
              title={t.text}
              style={{ ...frontStyle(fronts.find((f) => f.id === t.front)), flex: t.minutes }}
              className={cn('rounded-[3px]', t.done ? 'bg-ink-faint/50' : 'bg-[var(--front)]')}
            />
          ))}
        {(free > 0 || used === 0) && (
          <span style={{ flex: Math.max(free, 1) }} className="rounded-[3px] bg-surface-3" />
        )}
      </div>
      <div className="flex flex-wrap gap-x-3 pt-2 text-[13px] text-ink-muted">
        <button
          type="button"
          onClick={onCapacity}
          title="Mudar o tempo deste dia"
          className="flex-1 text-left hover:text-ink"
        >
          {formatMinutes(used)} de {formatMinutes(capacity)}
        </button>
        <span className={free < 0 ? 'text-warn' : ''}>
          {free < 0 ? `passou ${formatMinutes(-free)}` : `sobra ${formatMinutes(free)}`}
        </span>
      </div>
      {unknown > 0 && (
        <p className="pt-1 text-xs text-ink-faint">
          {unknown === 1 ? '1 atividade sem duração' : `${unknown} atividades sem duração`}
        </p>
      )}
    </section>
  )
}

function NextDay({ day, today, tasks }: { day: string; today: string; tasks: Task[] }) {
  const next = nextWorkday(day)
  const items = tasks.filter((t) => t.day === next && !t.done)
  const between = holidayOf(addDays(day, 1))
  const name = relativeDay(next, today)
  return (
    <section>
      <SectionLabel className="mb-1">{name[0]!.toUpperCase() + name.slice(1)}</SectionLabel>
      {items.length === 0 && <p className="py-1.5 text-[13px] text-ink-muted">Nada planejado ainda.</p>}
      {items.map((t) => (
        <div key={t.id} className="flex gap-2.5 border-b border-line py-2 text-[13px]">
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
