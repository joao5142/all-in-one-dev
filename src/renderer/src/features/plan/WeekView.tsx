import { useState } from 'react'
import { Pencil, Plus, Repeat } from 'lucide-react'
import { formatMinutes, useTasks, type Task } from '@/features/focus'
import { Button, IconButton } from '@/components/ui/Button'
import { openContextMenu } from '@/components/ui/context-menu'
import { cn } from '@/lib/cn'
import { addDays, weekdayOf } from '@/lib/time'
import { AddTask } from './AddTask'
import { frontStyle } from './front-tone'
import {
  SHORT_WEEKDAYS,
  capacityOf,
  frontProgress,
  holidayOf,
  isLate,
  relativeDay,
  totalMinutes,
  weekendDrop,
  type Front,
} from './plan-logic'
import { usePlan } from './plan-store'
import { TaskCheck } from './TaskCheck'
import { taskMenu } from './task-menu'

const DRAG = 'text/x-task'

interface WeekViewProps {
  monday: string
  today: string
  onOpenDay: (day: string) => void
  onEdit: (task: Task) => void
  onEditFront: (front: Front | 'new') => void
  onCapacity: (day: string) => void
}

export function WeekView({ monday, today, onOpenDay, onEdit, onEditFront, onCapacity }: WeekViewProps) {
  const tasks = useTasks((s) => s.tasks)
  const fronts = usePlan((s) => s.fronts).filter((f) => !f.archived)
  const loose = tasks.filter((t) => !t.done && !t.day)
  // Só na semana de hoje: o que ficou para trás em semanas anteriores não some.
  const late = today >= monday && today <= addDays(monday, 6) ? tasks.filter((t) => isLate(t, monday)) : []

  /** Solta numa coluna: muda o dia; em cima de outra atividade, também a ordem. */
  const drop = (id: string, day: string | undefined, before: string | null) => {
    const { update, move } = useTasks.getState()
    update(id, { day })
    if (before && before !== id) move(id, before)
  }

  return (
    <div className="flex min-h-0 flex-1">
      <DropZone
        label="Para encaixar"
        onDropTask={(id) => drop(id, undefined, null)}
        className="flex w-[236px] flex-none flex-col gap-2.5 overflow-y-auto border-r border-line px-4 py-5"
      >
        <div>
          <h2 className="text-[15px] font-semibold">Para encaixar</h2>
          <p className="text-xs text-ink-muted">Sem dia ainda. Arraste para um dia.</p>
        </div>
        <AddTask today={today} placeholder="Nova atividade" />
        {late.length > 0 && (
          <>
            <h3 className="pt-1 text-xs font-semibold text-warn">Ficou de outra semana</h3>
            {late.map((t) => (
              <Card key={t.id} task={t} fronts={fronts} today={today} onEdit={onEdit} showDay />
            ))}
            {loose.length > 0 && <h3 className="pt-1 text-xs font-semibold text-ink-faint">Sem dia</h3>}
          </>
        )}
        {loose.map((t) => (
          <Card key={t.id} task={t} fronts={fronts} today={today} onEdit={onEdit} />
        ))}
      </DropZone>

      <div className="flex min-w-0 flex-1 flex-col gap-5 overflow-auto px-6 py-5">
        <section aria-label="O que esta semana precisa entregar" className="flex-none">
          <div className="mb-2.5 flex h-7 items-center gap-2">
            <h2 className="text-[15px] font-semibold">O que esta semana precisa entregar</h2>
            {fronts.length > 0 && (
              <IconButton label="Nova frente de trabalho" onClick={() => onEditFront('new')}>
                <Plus size={15} />
              </IconButton>
            )}
          </div>
          {fronts.length === 0 ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-dashed border-line px-4 py-3.5">
              <p className="min-w-[280px] flex-1 text-[13px] text-ink-muted">
                Crie uma frente para cada cliente ou produto. Ela dá cor às atividades, mostra o que falta e
                lança o tempo no projeto certo das Horas.
              </p>
              <Button icon={<Plus size={14} />} onClick={() => onEditFront('new')}>
                Nova frente
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4">
              {fronts.map((f) => (
                <FrontCard
                  key={`${f.id}:${monday}`}
                  front={f}
                  monday={monday}
                  progress={frontProgress(tasks, f.id, monday)}
                  onEdit={() => onEditFront(f)}
                />
              ))}
            </div>
          )}
        </section>

        <div className="grid min-h-[320px] min-w-[860px] flex-1 grid-cols-[repeat(5,minmax(0,1fr))_minmax(0,0.85fr)] gap-2.5">
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const weekend = i === 5
            const days = weekend ? [addDays(monday, 5), addDays(monday, 6)] : [addDays(monday, i)]
            const target = weekend ? weekendDrop(monday, today) : days[0]!
            const items = tasks.filter((t) => t.day && days.includes(t.day))
            return (
              <DayColumn
                key={i}
                days={days}
                today={today}
                items={items}
                fronts={fronts}
                onOpen={() => onOpenDay(days.includes(today) ? today : target)}
                onEdit={onEdit}
                onCapacity={() => onCapacity(target)}
                onDropTask={(id, before) => drop(id, target, before)}
              />
            )
          })}
        </div>
      </div>
    </div>
  )
}

function DropZone({
  label,
  onDropTask,
  className,
  children,
}: {
  label: string
  onDropTask: (id: string) => void
  className: string
  children: React.ReactNode
}) {
  const [over, setOver] = useState(false)
  return (
    <section
      aria-label={label}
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
        if (id) onDropTask(id)
      }}
      className={cn(className, over && 'outline-2 -outline-offset-2 outline-hue/50')}
    >
      {children}
    </section>
  )
}

function DayColumn({
  days,
  today,
  items,
  fronts,
  onOpen,
  onEdit,
  onCapacity,
  onDropTask,
}: {
  days: string[]
  today: string
  items: Task[]
  fronts: Front[]
  onOpen: () => void
  onEdit: (task: Task) => void
  onCapacity: () => void
  onDropTask: (id: string, before: string | null) => void
}) {
  const settings = usePlan((s) => s.capacity)
  const capacity = days.reduce((sum, d) => sum + capacityOf(d, settings), 0)
  const used = totalMinutes(items)
  const isToday = days.includes(today)
  const past = days.at(-1)! < today
  const holiday = days.length === 1 ? holidayOf(days[0]!) : null
  const name = days.map((d) => SHORT_WEEKDAYS[weekdayOf(d)]).join(' e ')
  const over = capacity > 0 && used > capacity
  return (
    <DropZone
      label={`${name}, ${Number(days[0]!.slice(8))}`}
      onDropTask={(id) => onDropTask(id, null)}
      className={cn(
        'flex min-h-0 flex-col gap-2 rounded-xl border px-2.5 py-3',
        isToday ? 'border-hue/40 bg-hue/5' : 'border-transparent bg-surface-2/60',
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        title="Abrir o dia"
        className="flex flex-none items-baseline gap-1.5 rounded text-left hover:underline"
      >
        <span className={cn('text-lg font-semibold leading-none', isToday && 'text-hue')}>
          {Number(days[0]!.slice(8))}
        </span>
        <span className="text-ink-muted">{name}</span>
      </button>
      <button
        type="button"
        onClick={onCapacity}
        title="Mudar o tempo disponível deste dia"
        className="flex h-4 flex-none items-center gap-2 rounded text-left text-xs text-ink-muted hover:text-ink"
      >
        {capacity > 0 && used > 0 && (
          <span aria-hidden="true" className="h-1 min-w-4 flex-1 overflow-hidden rounded-sm bg-surface-3">
            <span
              className={cn('block h-1 rounded-sm', over ? 'bg-warn' : past ? 'bg-ink-faint' : 'bg-hue')}
              style={{ width: `${Math.min(100, (used / capacity) * 100)}%` }}
            />
          </span>
        )}
        <span className={cn('truncate', over && 'text-warn')}>
          {capacity > 0 && !used
            ? `${formatMinutes(capacity)} livres`
            : capacity > 0
              ? `${formatMinutes(used)} de ${formatMinutes(capacity)}`
              : (holiday ?? (used ? formatMinutes(used) : 'livre'))}
        </span>
      </button>
      <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-1">
        {items.map((t) => (
          <Card
            key={t.id}
            task={t}
            fronts={fronts}
            today={today}
            onEdit={onEdit}
            showDay={days.length > 1}
            onDropBefore={(id) => onDropTask(id, t.id)}
          />
        ))}
      </div>
    </DropZone>
  )
}

function Card({
  task,
  fronts,
  today,
  onEdit,
  showDay,
  onDropBefore,
}: {
  task: Task
  fronts: Front[]
  today: string
  onEdit: (task: Task) => void
  showDay?: boolean
  onDropBefore?: (id: string) => void
}) {
  const front = fronts.find((f) => f.id === task.front)
  const meta = [
    showDay && task.day && relativeDay(task.day, today),
    task.minutes && formatMinutes(task.minutes),
  ].filter(Boolean)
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
        onDropBefore(id)
      }}
      onContextMenu={(e) => openContextMenu(e, taskMenu(task, today, onEdit))}
      className={cn(
        'flex flex-none cursor-grab gap-2 rounded-lg border border-l-[3px] border-line border-l-[var(--front)] bg-surface-1 px-2.5 py-2',
        task.done && 'opacity-60',
      )}
    >
      <TaskCheck task={task} />
      <button type="button" onClick={() => onEdit(task)} className="min-w-0 flex-1 text-left">
        <span
          className={cn(
            'block text-[13px] leading-snug [overflow-wrap:anywhere]',
            task.done && 'line-through',
          )}
        >
          {task.text}
        </span>
        {(meta.length > 0 || task.weekly !== undefined) && (
          <span className="flex items-center gap-1.5 text-xs text-ink-muted">
            {meta.join(' · ')}
            {task.weekly !== undefined && <Repeat size={12} aria-label="Repete toda semana" />}
          </span>
        )}
      </button>
    </div>
  )
}

function FrontCard({
  front,
  monday,
  progress,
  onEdit,
}: {
  front: Front
  monday: string
  progress: { done: number; total: number }
  onEdit: () => void
}) {
  const saved = front.outcomes[monday] ?? ''
  const previous = front.outcomes[addDays(monday, -7)]
  const [text, setText] = useState(saved)
  const save = () => {
    if (text.trim() !== saved) usePlan.getState().setOutcome(front.id, monday, text)
  }
  return (
    <div
      style={frontStyle(front)}
      className="group flex flex-col gap-2 rounded-xl border border-line bg-surface-1 px-4 py-3.5"
    >
      <div className="flex h-5 items-center gap-2 text-xs text-ink-muted">
        <span aria-hidden="true" className="h-2 w-2 flex-none rounded-xs bg-[var(--front)]" />
        <span className="min-w-0 flex-1 truncate">{front.name}</span>
        <IconButton
          label={`Editar ${front.name}`}
          onClick={onEdit}
          className="h-5 w-5 opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
        >
          <Pencil size={12} />
        </IconButton>
        {progress.total > 0 && (
          <span>
            {progress.done} de {progress.total}
          </span>
        )}
      </div>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        aria-label={`O que entregar em ${front.name}`}
        placeholder={previous ? `Semana passada: ${previous}` : 'O que precisa ficar pronto?'}
        title={text}
        className="w-full truncate rounded bg-transparent text-[15px] font-semibold outline-none placeholder:font-normal placeholder:text-ink-faint focus:bg-surface-2/60"
      />
      <span aria-hidden="true" className="h-1 overflow-hidden rounded-sm bg-surface-2">
        <span
          className="block h-1 rounded-sm bg-[var(--front)]"
          style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
        />
      </span>
    </div>
  )
}
