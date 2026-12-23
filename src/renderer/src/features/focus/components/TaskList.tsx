import { useState } from 'react'
import { GripVertical, Plus, Trash2 } from 'lucide-react'
import { Button, IconButton } from '@/components/ui/Button'
import { Tag } from '@/components/ui/Tag'
import { cn } from '@/lib/cn'
import { localDay } from '@/lib/time'
import { useNav } from '@/app/nav-store'
import { parseTaskInput } from '../lib/focus-logic'
import { PRIORITY_LABEL, useTasks, type Priority, type Task } from '../stores/tasks-store'
import { useTimer } from '../stores/timer-store'

type Filter = 'todas' | 'abertas' | 'feitas'

interface TaskListProps {
  /** Mostrar campo de nova tarefa e filtros. */
  editable?: boolean
  /** Limite de itens (tela inicial). */
  limit?: number
  /** Campo simples "+ Nova tarefa" no fim da lista (tela inicial). */
  quickAdd?: boolean
}

/** Lista única de tarefas usada na tela inicial e no Foco. */
export function TaskList({ editable = false, limit, quickAdd = false }: TaskListProps) {
  const tasks = useTasks((s) => s.tasks)
  const [filter, setFilter] = useState<Filter>('abertas')
  const [tag, setTag] = useState<string | null>(null)
  const tags = [...new Set(tasks.flatMap((t) => t.tags))]
  const counts: Record<Filter, number> = {
    abertas: tasks.filter((t) => !t.done).length,
    feitas: tasks.filter((t) => t.done).length,
    todas: tasks.length,
  }

  let visible = tasks.filter((t) => (filter === 'todas' ? true : filter === 'feitas' ? t.done : !t.done))
  if (tag) visible = visible.filter((t) => t.tags.includes(tag))
  if (!editable) {
    // Tela inicial: o que é para agora. O que o Plano deixou para outro dia, e o que foi feito
    // em dias passados, não entra.
    const today = localDay()
    visible = [
      ...tasks.filter((t) => !t.done && (!t.day || t.day <= today)),
      ...tasks.filter((t) => t.done && (!t.doneAt || localDay(new Date(t.doneAt)) === today)),
    ]
  }
  if (limit) visible = visible.slice(0, limit)

  return (
    <div className="flex flex-col gap-3">
      {editable && (
        <div className="flex items-baseline gap-2">
          <h2 className="text-[15px] font-semibold">Tarefas</h2>
          <span className="text-xs text-ink-faint">
            {counts.abertas} {counts.abertas === 1 ? 'aberta' : 'abertas'}
          </span>
          <span className="flex-1" />
          {counts.feitas > 0 && (
            <button
              type="button"
              onClick={() => useTasks.getState().clearDone()}
              className="text-xs text-ink-muted underline-offset-2 hover:text-ink hover:underline"
            >
              Limpar feitas
            </button>
          )}
        </div>
      )}
      {editable && <NewTaskForm />}
      {editable && (
        <div role="group" aria-label="Mostrar" className="flex flex-wrap gap-1">
          {(['abertas', 'feitas', 'todas'] as Filter[]).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                'h-7 rounded-full border px-2.5 text-xs capitalize',
                filter === f
                  ? 'border-line bg-surface-2 font-semibold text-ink'
                  : 'border-transparent text-ink-muted hover:text-ink',
              )}
            >
              {f} <span className="font-normal text-ink-faint">{counts[f]}</span>
            </button>
          ))}
        </div>
      )}
      {editable && tags.length > 0 && (
        <div role="group" aria-label="Filtrar por tag" className="flex flex-wrap gap-1.5">
          {tags.map((t) => (
            <Tag
              key={t}
              name={t}
              active={tag === t}
              onClick={() => setTag(tag === t ? null : t)}
              className={cn(tag !== null && tag !== t && 'opacity-50')}
            />
          ))}
        </div>
      )}
      {visible.length === 0 && <p className="py-3 text-ink-faint">Nenhuma tarefa por aqui.</p>}
      <ul className="flex flex-col">
        {visible.map((t) => (
          <TaskRow key={t.id} task={t} draggable={editable} />
        ))}
      </ul>
      {quickAdd && <QuickTask />}
    </div>
  )
}

function QuickTask() {
  const [text, setText] = useState('')
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        useTasks.getState().add(text)
        setText('')
      }}
    >
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label="Nova tarefa"
        placeholder="+ Nova tarefa"
        className="h-9 w-full bg-transparent px-1 text-ink outline-hidden placeholder:text-ink-faint focus:placeholder:text-ink-muted"
      />
    </form>
  )
}

/** Um campo só: "#tag" vira tag e "!alta" / "!baixa" a prioridade (padrão: média). */
function NewTaskForm() {
  const [text, setText] = useState('')
  const add = useTasks((s) => s.add)
  const parsed = parseTaskInput(text)
  const submit = () => {
    if (!parsed.text) return
    add(parsed.text, parsed.priority ?? 'media', parsed.tags)
    setText('')
  }
  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <div className="flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Nova tarefa"
          placeholder="Nova tarefa… use #tag e !alta"
          className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 outline-hidden focus:border-ink-faint"
        />
        <Button
          type="submit"
          variant="outline"
          className="h-9"
          icon={<Plus size={14} />}
          disabled={!parsed.text}
        >
          Adicionar
        </Button>
      </div>
      {(parsed.tags.length > 0 || parsed.priority) && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-faint" aria-live="polite">
          Vai entrar com
          {parsed.tags.map((t) => (
            <Tag key={t} name={t} size="sm" />
          ))}
          {parsed.priority && <PriorityDot priority={parsed.priority} />}
        </div>
      )}
    </form>
  )
}

const PRIORITY_DOT: Record<Priority, string> = {
  alta: 'bg-hue-focus',
  media: 'bg-hue-notes',
  baixa: 'bg-ink-faint',
}

function PriorityDot({ priority }: { priority: Priority }) {
  return (
    <span
      title={`Prioridade ${PRIORITY_LABEL[priority]}`}
      className="inline-flex w-[58px] flex-none items-center gap-1.5 text-xs capitalize text-ink-faint"
    >
      <span className={cn('h-2 w-2 rounded-full', PRIORITY_DOT[priority])} />
      {PRIORITY_LABEL[priority]}
    </span>
  )
}

function TaskRow({ task, draggable }: { task: Task; draggable: boolean }) {
  const { toggle, remove, move } = useTasks.getState()
  const active = useTimer((s) => s.activeTaskId === task.id)
  const focusOn = () => {
    useTimer.getState().setActiveTask(task.id)
    useNav.getState().go('focus')
  }
  return (
    <li
      draggable={draggable}
      onDragStart={(e) => e.dataTransfer.setData('text/x-task', task.id)}
      onDragOver={(e) => draggable && e.dataTransfer.types.includes('text/x-task') && e.preventDefault()}
      onDrop={(e) => {
        const id = e.dataTransfer.getData('text/x-task')
        if (id && id !== task.id) move(id, task.id)
      }}
      // A linha toda marca e desmarca; botões, a caixa e o puxador fazem só o que é deles.
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button, input, a, [data-no-toggle]')) return
        if (window.getSelection()?.toString()) return
        toggle(task.id)
      }}
      title={task.done ? 'Clique para reabrir' : 'Clique para concluir'}
      className={cn(
        'group flex min-h-[40px] cursor-pointer select-none items-center gap-2.5 rounded-lg border-b px-1.5 py-1.5 transition-colors',
        active ? 'border-transparent bg-hue/10' : 'border-line hover:bg-surface-2/60',
      )}
    >
      {draggable && (
        <span data-no-toggle className="flex flex-none cursor-grab text-ink-faint">
          <GripVertical size={14} />
        </span>
      )}
      <input
        type="checkbox"
        checked={task.done}
        onChange={() => toggle(task.id)}
        aria-label={`Concluir "${task.text}"`}
        className="h-4 w-4 flex-none cursor-pointer accent-[rgb(var(--ok))]"
      />
      <span className={cn('min-w-0 flex-1 truncate', task.done && 'text-ink-faint line-through')}>
        {task.text}
      </span>
      {active && !task.done && (
        <span className="flex-none whitespace-nowrap text-xs font-semibold text-hue">em foco</span>
      )}
      {!active && !task.done && (
        <button
          type="button"
          onClick={focusOn}
          className="sr-only flex-none text-xs text-ink-faint hover:text-hue focus-visible:not-sr-only group-hover:not-sr-only"
        >
          Focar
        </button>
      )}
      <span className="hidden flex-none items-center gap-1 sm:flex">
        {task.tags.slice(0, 2).map((t) => (
          <Tag key={t} name={t} size="sm" />
        ))}
        {task.tags.length > 2 && (
          <span
            className="text-[11px] text-ink-faint"
            title={task.tags
              .slice(2)
              .map((t) => `#${t}`)
              .join(' ')}
          >
            +{task.tags.length - 2}
          </span>
        )}
      </span>
      <PriorityDot priority={task.priority} />
      {draggable && (
        <IconButton
          label="Excluir tarefa"
          onClick={() => remove(task.id)}
          className="sr-only focus-visible:not-sr-only group-hover:not-sr-only"
        >
          <Trash2 size={14} />
        </IconButton>
      )}
    </li>
  )
}
