import { useEffect, useRef, useState } from 'react'
import { Pencil, Plus, Repeat } from 'lucide-react'
import { formatMinutes, useTasks, type Task } from '@/features/focus'
import { Button, IconButton } from '@/components/ui/Button'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { ResizeHandle } from '@/components/ui/ResizeHandle'
import { useLayout } from '@/components/ui/layout-store'
import { openContextMenu } from '@/components/ui/context-menu'
import { cn } from '@/lib/cn'
import { addDays, weekdayOf } from '@/lib/time'
import { AddTask } from './AddTask'
import { FrontPicker, NO_FRONT, TimeBar } from './FrontPicker'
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
  timeByFront,
  type Front,
  type FrontProgress,
} from './plan-logic'
import { usePlan } from './plan-store'
import { editFront, usePlanUi } from './plan-ui'
import { TaskCheck } from './TaskCheck'
import { taskMenu } from './task-menu'

const DRAG = 'text/x-task'
/** As larguras valem para o dia da semana (toda terça, por exemplo), não para uma data. */
const COLUMNS = ['seg', 'ter', 'qua', 'qui', 'sex', 'fim'].map((d) => `plan.${d}`)
const MIN_COLUMN = 128
const AUTO_COLUMN = 130

interface WeekViewProps {
  monday: string
  today: string
  onOpenDay: (day: string) => void
  onEdit: (task: Task) => void
  onCapacity: (day: string) => void
}

export function WeekView({ monday, today, onOpenDay, onEdit, onCapacity }: WeekViewProps) {
  const tasks = useTasks((s) => s.tasks)
  const fronts = usePlan((s) => s.fronts).filter((f) => !f.archived)
  const loose = tasks.filter((t) => !t.done && !t.day)
  // Só na semana de hoje: o que ficou para trás em semanas anteriores não some.
  const late = today >= monday && today <= addDays(monday, 6) ? tasks.filter((t) => isLate(t, monday)) : []

  const filter = usePlanUi((s) => s.filter)
  const resized = useLayout((s) => COLUMNS.some((id) => s.sizes[id] !== undefined))
  const board = useRef<HTMLDivElement>(null)
  // Com as colunas largas, a semana abre mostrando o dia de hoje.
  useEffect(() => {
    const el = board.current?.querySelector<HTMLElement>('[data-today]')
    if (board.current && el) board.current.scrollLeft = Math.max(0, el.offsetLeft - 200)
  }, [monday])
  /** As colunas à esquerda param de se ajustar sozinhas, para a borda acompanhar o mouse. */
  const freeze = (index: number) => {
    const { sizes, setSize } = useLayout.getState()
    COLUMNS.slice(0, index).forEach((id, i) => {
      const el = board.current?.children[i] as HTMLElement | undefined
      if (el && sizes[id] === undefined) setSize(id, el.offsetWidth)
    })
  }

  /** Solta numa coluna: muda o dia; em cima de outra atividade, também a ordem. */
  const drop = (id: string, day: string | undefined, before: string | null) => {
    const { update, move } = useTasks.getState()
    update(id, { day })
    if (before && before !== id) move(id, before)
  }

  return (
    <div className="flex min-h-0 flex-1">
      <ResizablePane
        id="plan.inbox"
        side="left"
        label="Para encaixar"
        defaultSize={220}
        min={170}
        max={420}
        className="border-r border-line"
      >
        <DropZone
          label="Para encaixar"
          onDropTask={(id) => drop(id, undefined, null)}
          className="flex h-full flex-col gap-2.5 overflow-y-auto px-4 py-5"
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
      </ResizablePane>

      <div className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
        <section aria-label="Para onde vai a semana" className="flex-none">
          <div className="mb-2 flex min-h-8 flex-wrap items-center gap-1">
            <h2 className="flex-1 whitespace-nowrap text-[15px] font-semibold">Para onde vai a semana</h2>
            {filter !== null && (
              <Button size="sm" variant="ghost" onClick={() => usePlanUi.setState({ filter: null })}>
                Mostrar todas
              </Button>
            )}
            {resized && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => COLUMNS.forEach((id) => useLayout.getState().reset(id))}
              >
                Igualar colunas
              </Button>
            )}
            {fronts.length > 0 && (
              <Button size="sm" variant="ghost" icon={<Plus size={13} />} onClick={() => editFront(null)}>
                Nova categoria
              </Button>
            )}
          </div>
          {fronts.length === 0 ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-dashed border-line px-4 py-3.5">
              <p className="min-w-[280px] flex-1 text-[13px] text-ink-muted">
                Crie uma categoria para cada cliente, produto ou assunto, como reuniões e pessoal. Ela dá cor
                às atividades e mostra quanto tempo cada uma leva.
              </p>
              <Button icon={<Plus size={14} />} onClick={() => editFront(null)}>
                Nova categoria
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(165px,1fr))] gap-2.5">
              {fronts.map((f) => (
                <FrontCard
                  key={`${f.id}:${monday}`}
                  front={f}
                  monday={monday}
                  progress={frontProgress(tasks, f.id, monday)}
                />
              ))}
            </div>
          )}
        </section>

        {/* Só os dias rolam para o lado; as categorias ficam à vista. */}
        <div ref={board} className="-mx-1 flex min-h-[340px] flex-1 gap-2.5 overflow-x-auto pb-1 pl-1 pr-2.5">
          {COLUMNS.map((id, i) => {
            const weekend = i === 5
            const days = weekend ? [addDays(monday, 5), addDays(monday, 6)] : [addDays(monday, i)]
            const target = weekend ? weekendDrop(monday, today) : days[0]!
            const items = tasks.filter((t) => t.day && days.includes(t.day))
            return (
              <DayColumn
                key={id}
                id={id}
                days={days}
                today={today}
                items={items}
                fronts={fronts}
                onOpen={() => onOpenDay(days.includes(today) ? today : target)}
                onEdit={onEdit}
                onCapacity={() => onCapacity(target)}
                onDropTask={(task, before) => drop(task, target, before)}
                onResize={() => freeze(i)}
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
  style,
  today,
  children,
}: {
  label: string
  onDropTask: (id: string) => void
  className: string
  style?: React.CSSProperties
  today?: boolean
  children: React.ReactNode
}) {
  const [over, setOver] = useState(false)
  return (
    <section
      aria-label={label}
      style={style}
      data-today={today || undefined}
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
  id,
  days,
  today,
  items,
  fronts,
  onOpen,
  onEdit,
  onCapacity,
  onDropTask,
  onResize,
}: {
  id: string
  days: string[]
  today: string
  items: Task[]
  fronts: Front[]
  onOpen: () => void
  onEdit: (task: Task) => void
  onCapacity: () => void
  onDropTask: (id: string, before: string | null) => void
  onResize: () => void
}) {
  const width = useLayout((s) => s.sizes[id])
  const filter = usePlanUi((s) => s.filter)
  const settings = usePlan((s) => s.capacity)
  const capacity = days.reduce((sum, d) => sum + capacityOf(d, settings), 0)
  const used = totalMinutes(items)
  const isToday = days.includes(today)
  const holiday = days.length === 1 ? holidayOf(days[0]!) : null
  const name = days.map((d) => SHORT_WEEKDAYS[weekdayOf(d)]).join(' e ')
  const auto = days.length > 1 ? 0.85 : 1
  const over = capacity > 0 && used > capacity
  return (
    <DropZone
      label={`${name}, ${Number(days[0]!.slice(8))}`}
      onDropTask={(id) => onDropTask(id, null)}
      className={cn(
        'relative flex min-h-0 min-w-0 flex-col gap-2 rounded-xl border-[1.5px] px-2.5 py-3',
        isToday ? 'border-ink-muted bg-surface-1' : 'border-transparent bg-surface-2/60',
      )}
      today={isToday}
      style={width ? { flex: `0 0 ${width}px` } : { flex: `${auto} 0 ${AUTO_COLUMN * auto}px` }}
    >
      <button
        type="button"
        onClick={onOpen}
        title="Abrir o dia"
        className="flex flex-none items-baseline gap-1.5 rounded text-left hover:underline"
      >
        <span className="text-lg font-semibold leading-none">{Number(days[0]!.slice(8))}</span>
        <span className="truncate text-ink-muted">{isToday && days.length === 1 ? 'hoje' : name}</span>
      </button>
      <TimeBar
        slices={timeByFront(items, fronts)}
        fronts={fronts}
        total={capacity}
        filter={filter}
        className="h-2 flex-none"
      />
      <button
        type="button"
        onClick={onCapacity}
        title="Mudar o tempo disponível deste dia"
        className={cn(
          'flex-none truncate rounded text-left text-xs hover:text-ink',
          over ? 'text-warn' : 'text-ink-muted',
        )}
      >
        {capacity > 0 && !used
          ? `${formatMinutes(capacity)} livres`
          : capacity > 0
            ? `${formatMinutes(used)} de ${formatMinutes(capacity)}`
            : (holiday ?? (used ? formatMinutes(used) : 'livre'))}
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
            onDropBefore={(task) => onDropTask(task, t.id)}
          />
        ))}
      </div>
      <ResizeHandle
        id={id}
        side="left"
        label={name}
        size={width}
        min={MIN_COLUMN}
        max={640}
        onStart={onResize}
        className="-right-[9px]!"
      />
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
  const faded = usePlanUi((s) => s.filter !== null && s.filter !== (front?.id ?? ''))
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
        // A coluna também precisa saber que o arraste acabou.
        e.currentTarget.parentElement?.dispatchEvent(new DragEvent('dragleave', { bubbles: true }))
        onDropBefore(id)
      }}
      onContextMenu={(e) => openContextMenu(e, taskMenu(task, today, onEdit))}
      className={cn(
        'flex flex-none cursor-grab flex-col gap-1.5 rounded-[9px] px-2.5 py-2 transition-[opacity,box-shadow] hover:shadow-md',
        task.done ? 'bg-[var(--front-soft)]' : 'bg-[var(--front-bg)]',
        faded && 'opacity-30',
      )}
    >
      <div className="flex gap-2">
        <TaskCheck task={task} />
        <button
          type="button"
          onClick={() => onEdit(task)}
          className={cn(
            'min-w-0 flex-1 text-left text-[13px] font-medium leading-snug [overflow-wrap:anywhere]',
            task.done && 'text-ink-muted line-through',
          )}
        >
          {task.text}
        </button>
      </div>
      <div className="flex items-center gap-1.5 text-xs text-[var(--front-text)]">
        <FrontPicker
          front={front}
          subject={task.text}
          onPick={(id) => useTasks.getState().update(task.id, { front: id })}
          className="flex-none"
        />
        <span className="min-w-0 flex-1 truncate">
          {[showDay && task.day && relativeDay(task.day, today), front?.name ?? NO_FRONT]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {task.weekly !== undefined && (
          <Repeat size={12} aria-label="Repete toda semana" className="flex-none" />
        )}
        {task.minutes ? <span className="flex-none tabular-nums">{formatMinutes(task.minutes)}</span> : null}
      </div>
    </div>
  )
}

/** Uma categoria na semana: quanto tempo ocupa, o que já foi feito e o que precisa ficar pronto. */
function FrontCard({ front, monday, progress }: { front: Front; monday: string; progress: FrontProgress }) {
  const saved = front.outcomes[monday] ?? ''
  const previous = front.outcomes[addDays(monday, -7)]
  const [text, setText] = useState(saved)
  const on = usePlanUi((s) => s.filter === front.id)
  const faded = usePlanUi((s) => s.filter !== null && s.filter !== front.id)
  const save = () => {
    if (text.trim() !== saved) usePlan.getState().setOutcome(front.id, monday, text)
  }
  return (
    <div
      style={frontStyle(front)}
      className={cn(
        'group relative min-w-0 rounded-xl bg-[var(--front-bg)] transition-opacity',
        on && 'ring-2 ring-[var(--front)] ring-inset',
        faded && 'opacity-45',
      )}
    >
      <button
        type="button"
        aria-pressed={on}
        title={on ? 'Mostrar todas' : `Destacar só ${front.name}`}
        onClick={() => usePlanUi.getState().toggleFilter(front.id)}
        className="block w-full px-3.5 pb-9 pt-3 text-left"
      >
        <span className="flex items-center gap-2 pr-6 text-[13px]">
          <span aria-hidden="true" className="h-3 w-3 flex-none rounded-full bg-[var(--front)]" />
          <span className="truncate font-semibold">{front.name}</span>
        </span>
        <span className="flex items-baseline gap-2 pt-1">
          <span className="text-xl font-semibold leading-tight tabular-nums">
            {progress.minutes ? formatMinutes(progress.minutes) : '0h'}
          </span>
          {progress.total > 0 && (
            <span className="text-xs text-[var(--front-text)]" title="Atividades feitas">
              {progress.done} de {progress.total}
            </span>
          )}
        </span>
      </button>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        aria-label={`O que entregar em ${front.name}`}
        placeholder={previous ? `Semana passada: ${previous}` : 'O que entregar?'}
        title={text || 'O que precisa ficar pronto nesta semana (opcional)'}
        className="absolute inset-x-2 bottom-2 h-6 truncate rounded-md bg-transparent px-1.5 text-xs text-[var(--front-text)] outline-none placeholder:text-[var(--front-text)] placeholder:opacity-70 hover:bg-surface-1/50 focus:bg-surface-1"
      />
      <IconButton
        label={`Editar ${front.name}`}
        onClick={() => editFront(front)}
        className="absolute right-1.5 top-2 opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
      >
        <Pencil size={13} />
      </IconButton>
    </div>
  )
}
