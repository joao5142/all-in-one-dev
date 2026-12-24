import { useState } from 'react'
import { ListTodo, Mail } from 'lucide-react'
import { parseDuration } from '@shared/hours'
import { formatMinutes, useTasks, type DayPart, type Task } from '@/features/focus'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { errorMessage } from '@/lib/errors'
import { weekdayOf } from '@/lib/time'
import { Field, INPUT } from './Field'
import { PARTS, partOf } from './plan-logic'
import { usePlan } from './plan-store'
import { openTaskMail, removeTask } from './task-menu'

export function TaskDialog({ task, onClose }: { task: Task; onClose: () => void }) {
  const fronts = usePlan((s) => s.fronts).filter((f) => !f.archived || f.id === task.front)
  const [text, setText] = useState(task.text)
  const [day, setDay] = useState(task.day ?? '')
  const [part, setPart] = useState<DayPart>(partOf(task))
  const [time, setTime] = useState(task.minutes ? formatMinutes(task.minutes) : '')
  const [front, setFront] = useState(task.front ?? '')
  const [weekly, setWeekly] = useState(task.weekly !== undefined)
  const [error, setError] = useState('')

  const save = () => {
    try {
      const minutes = readMinutes(time)
      if (!text.trim()) throw new Error('Escreva o que é a atividade.')
      useTasks.getState().update(task.id, {
        text: text.trim(),
        day: day || undefined,
        part,
        minutes: minutes ?? undefined,
        front: front || undefined,
        weekly:
          weekly && day
            ? task.weekly !== undefined && day === task.day
              ? task.weekly
              : weekdayOf(day)
            : undefined,
      })
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <Modal
      title="Editar atividade"
      icon={<ListTodo size={18} />}
      onClose={onClose}
      footerStart={
        <Button
          variant="danger"
          onClick={() => {
            removeTask(task)
            onClose()
          }}
        >
          Excluir
        </Button>
      }
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" type="submit" form="plan-task">
            Salvar
          </Button>
        </>
      }
    >
      <form
        id="plan-task"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <Field label="Atividade">
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} className={INPUT} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Dia">
            <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className={INPUT} />
          </Field>
          <Field label="Parte do dia">
            <select value={part} onChange={(e) => setPart(e.target.value as DayPart)} className={INPUT}>
              {PARTS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Quanto deve levar">
            <input
              value={time}
              onChange={(e) => setTime(e.target.value)}
              placeholder="45min ou 1h30"
              className={INPUT}
            />
          </Field>
          <Field label="Categoria">
            <select value={front} onChange={(e) => setFront(e.target.value)} className={INPUT}>
              <option value="">Nenhuma</option>
              {fronts.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <label className="flex items-center gap-2.5 text-[13px]">
          <input
            type="checkbox"
            checked={weekly && !!day}
            disabled={!day}
            onChange={(e) => setWeekly(e.target.checked)}
            className="h-4 w-4 accent-[rgb(var(--accent))]"
          />
          Repetir toda semana neste dia
        </label>
        {task.mail && (
          <div>
            <Button size="sm" icon={<Mail size={13} />} onClick={() => openTaskMail(task)}>
              Abrir o e-mail
            </Button>
          </div>
        )}
        {error && (
          <p role="alert" className="text-[13px] text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}

/** "45", sem unidade, é minuto aqui (nas Horas seria hora). */
// eslint-disable-next-line react-refresh/only-export-components
export function readMinutes(text: string): number | null {
  const t = text.trim()
  const minutes = parseDuration(/^\d{2,3}$/.test(t) ? `${t}min` : t)
  if (minutes !== null && minutes > 24 * 60) throw new Error('A duração passa de um dia. Use 45min ou 1h30.')
  return minutes || null
}
