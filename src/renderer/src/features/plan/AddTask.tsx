import { useState } from 'react'
import { Plus } from 'lucide-react'
import { formatMinutes, useTasks } from '@/features/focus'
import { cn } from '@/lib/cn'
import { FrontPicker } from './FrontPicker'
import { frontStyle } from './front-tone'
import { PARTS, parsePlanInput, relativeDay } from './plan-logic'
import { usePlan } from './plan-store'

interface AddTaskProps {
  today: string
  /** Dia de quem não disser outro no texto. Sem ele, fica em "Para encaixar". */
  day?: string
  placeholder: string
  className?: string
  /** Primeira linha de uma folha: sem moldura e com a escolha da categoria. */
  bare?: boolean
}

/** Um campo só: mostra o que entendeu antes de criar. */
export function AddTask({ today, day, placeholder, className, bare }: AddTaskProps) {
  const [text, setText] = useState('')
  const [chosen, setChosen] = useState<string | undefined>()
  const fronts = usePlan((s) => s.fronts)
  const { text: clean, tags, priority, ...plan } = parsePlanInput(text, today, fronts)
  // O que está escrito ("#portal") vale mais que a bolinha.
  const front = fronts.find((f) => f.id === (plan.front ?? chosen) && !f.archived)
  const target = plan.day ?? day

  const submit = () => {
    if (!clean) return
    const { add, move } = useTasks.getState()
    const id = add(clean, priority ?? 'media', tags, { ...plan, front: front?.id, day: target })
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
      <div
        className={cn(
          'flex items-center',
          bare
            ? 'h-[54px] gap-3.5 px-5'
            : 'h-10 gap-2.5 rounded-[10px] border border-line bg-surface-1 px-3 focus-within:border-ink-faint',
        )}
      >
        <Plus size={16} className={cn('flex-none text-ink-muted', bare && 'mx-px')} />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Nova atividade"
          placeholder={placeholder}
          className="h-full min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-ink-faint"
        />
        {bare && (
          <FrontPicker
            front={front}
            subject="nova atividade"
            label
            onPick={setChosen}
            className="h-8 px-2 text-xs text-ink-muted hover:bg-surface-2 @[560px]:w-[150px]"
          />
        )}
      </div>
      {(understood.length > 0 || (front && !bare)) && (
        <p
          className={cn(
            'flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-muted',
            bare ? '-mt-2 px-[53px] pb-3' : 'px-1',
          )}
          aria-live="polite"
        >
          {front && !bare && (
            <span className="flex items-center gap-1.5" style={frontStyle(front)}>
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[var(--front)]" />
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
