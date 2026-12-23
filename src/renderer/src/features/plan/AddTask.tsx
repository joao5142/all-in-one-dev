import { useState } from 'react'
import { Plus } from 'lucide-react'
import { formatMinutes, useTasks } from '@/features/focus'
import { cn } from '@/lib/cn'
import { frontStyle } from './front-tone'
import { PARTS, parsePlanInput, relativeDay } from './plan-logic'
import { usePlan } from './plan-store'

interface AddTaskProps {
  today: string
  /** Dia de quem não disser outro no texto. Sem ele, fica em "Para encaixar". */
  day?: string
  placeholder: string
  className?: string
}

/** Um campo só: mostra o que entendeu antes de criar. */
export function AddTask({ today, day, placeholder, className }: AddTaskProps) {
  const [text, setText] = useState('')
  const fronts = usePlan((s) => s.fronts)
  const { text: clean, tags, priority, ...plan } = parsePlanInput(text, today, fronts)
  const front = fronts.find((f) => f.id === plan.front)
  const target = plan.day ?? day

  const submit = () => {
    if (!clean) return
    const { add, move } = useTasks.getState()
    const id = add(clean, priority ?? 'media', tags, { ...plan, day: target })
    // No fim da lista: a ordem em que você escreve é a ordem do dia.
    if (id) move(id, null)
    setText('')
  }

  const understood = [
    target && target !== day && relativeDay(target, today),
    plan.minutes && formatMinutes(plan.minutes),
    plan.part && PARTS.find((p) => p.id === plan.part)!.label.toLowerCase(),
    plan.weekly !== undefined && 'toda semana',
    priority && `prioridade ${priority}`,
    ...tags.map((t) => `#${t}`),
  ].filter(Boolean) as string[]

  return (
    <form
      className={cn('flex flex-col gap-1.5', className)}
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <label className="flex h-10 items-center gap-2.5 rounded-[10px] border border-line bg-surface-1 px-3 focus-within:border-ink-faint">
        <Plus size={16} className="flex-none text-ink-muted" />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Nova atividade"
          placeholder={placeholder}
          className="h-full min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-ink-faint"
        />
      </label>
      {(understood.length > 0 || front) && (
        <p
          className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-1 text-xs text-ink-muted"
          aria-live="polite"
        >
          {front && (
            <span className="flex items-center gap-1.5" style={frontStyle(front)}>
              <span aria-hidden="true" className="h-2 w-2 rounded-xs bg-[var(--front)]" />
              {front.name}
            </span>
          )}
          {understood.map((u) => (
            <span key={u}>{u}</span>
          ))}
        </p>
      )}
    </form>
  )
}
