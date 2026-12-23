import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { uid } from '@/lib/id'
import { persistStorage } from '@/lib/persist-storage'
import { addDays, localDay, weekdayOf } from '@/lib/time'

export type Priority = 'alta' | 'media' | 'baixa'

/** Parte do dia no Plano. "spare": só se sobrar tempo. */
export type DayPart = 'morning' | 'afternoon' | 'spare'

/** O que o Plano sabe de uma tarefa. Tudo opcional: tarefa sem dia fica em "Para encaixar". */
export interface TaskPlan {
  /** AAAA-MM-DD */
  day?: string
  part?: DayPart
  /** Quanto deve levar, em minutos. */
  minutes?: number
  /** Frente de trabalho do Plano (id). */
  front?: string
  /** Repete toda semana neste dia (0 = domingo). */
  weekly?: number
  /** Já virou lançamento nas Horas. */
  logged?: boolean
  /** Mensagem de onde a tarefa veio, para voltar a ela. */
  mail?: { accountId: string; uid: number }
}

export interface Task extends TaskPlan {
  id: string
  text: string
  priority: Priority
  tags: string[]
  done: boolean
  createdAt: string
  /** ISO de quando foi concluída. */
  doneAt?: string
  /** Criada pela repetição desta outra tarefa. */
  repeats?: string
}

interface TasksState {
  tasks: Task[]
  /** Devolve o id da tarefa, ou `null` se o texto estiver vazio. */
  add: (text: string, priority?: Priority, tags?: string[], plan?: TaskPlan) => string | null
  toggle: (id: string) => void
  update: (id: string, patch: Partial<Omit<Task, 'id'>>) => void
  remove: (id: string) => void
  move: (id: string, beforeId: string | null) => void
  clearDone: () => void
}

/** Próxima data da repetição: o mesmo dia da semana, depois da data atual da tarefa e de hoje. */
function nextWeekly(task: Task, weekday: number, today: string): string {
  const from = task.day && task.day > today ? task.day : today
  const ahead = (weekday - weekdayOf(from) + 7) % 7
  return addDays(from, ahead || 7)
}

/**
 * Conclui ou reabre. Uma tarefa que se repete deixa a da próxima semana pronta ao ser
 * concluída; reabrir tira a que ela criou (se ainda não foi feita).
 */
export function toggleTask(tasks: Task[], id: string, now = new Date()): Task[] {
  const task = tasks.find((t) => t.id === id)
  if (!task) return tasks
  const done = !task.done
  const next = tasks.map((t) =>
    t.id === id ? { ...t, done, doneAt: done ? now.toISOString() : undefined } : t,
  )
  if (!done) return next.filter((t) => !(t.repeats === id && !t.done))
  if (task.weekly === undefined || tasks.some((t) => t.repeats === id)) return next
  return [
    ...next,
    {
      ...task,
      id: uid('task-'),
      done: false,
      doneAt: undefined,
      logged: undefined,
      repeats: id,
      day: nextWeekly(task, task.weekly, localDay(now)),
      createdAt: now.toISOString(),
    },
  ]
}

/**
 * Lista única de tarefas: aparece na tela inicial, no Foco e no Plano
 * (substitui as listas separadas do DevNotes e do Dev Work Focus).
 */
export const useTasks = create<TasksState>()(
  persist(
    (set, get) => ({
      tasks: [],
      add: (text, priority = 'media', tags = [], plan = {}) => {
        const clean = text.trim()
        if (!clean) return null
        const task: Task = {
          ...plan,
          id: uid('task-'),
          text: clean,
          priority,
          tags,
          done: false,
          createdAt: new Date().toISOString(),
        }
        set({ tasks: [task, ...get().tasks] })
        return task.id
      },
      toggle: (id) => set({ tasks: toggleTask(get().tasks, id) }),
      update: (id, patch) => set({ tasks: get().tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }),
      remove: (id) => set({ tasks: get().tasks.filter((t) => t.id !== id) }),
      move: (id, beforeId) => {
        const tasks = [...get().tasks]
        const from = tasks.findIndex((t) => t.id === id)
        if (from < 0) return
        const [item] = tasks.splice(from, 1)
        const to = beforeId ? tasks.findIndex((t) => t.id === beforeId) : tasks.length
        tasks.splice(to < 0 ? tasks.length : to, 0, item)
        set({ tasks })
      },
      clearDone: () => set({ tasks: get().tasks.filter((t) => !t.done) }),
    }),
    { name: 'tasks', storage: persistStorage, version: 1 },
  ),
)

export const PRIORITY_LABEL: Record<Priority, string> = { alta: 'alta', media: 'média', baixa: 'baixa' }
export const PRIORITY_COLOR: Record<Priority, string> = {
  alta: 'rgb(var(--danger))',
  media: 'rgb(var(--warn))',
  baixa: 'rgb(var(--ink-muted))',
}
