import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { uid } from '@/lib/id'
import { persistStorage } from '@/lib/persist-storage'

export type Priority = 'alta' | 'media' | 'baixa'

export interface Task {
  id: string
  text: string
  priority: Priority
  tags: string[]
  done: boolean
  createdAt: string
}

interface TasksState {
  tasks: Task[]
  add: (text: string, priority?: Priority, tags?: string[]) => void
  toggle: (id: string) => void
  update: (id: string, patch: Partial<Omit<Task, 'id'>>) => void
  remove: (id: string) => void
  move: (id: string, beforeId: string | null) => void
  clearDone: () => void
}

/**
 * Lista única de tarefas: aparece na tela inicial e no Foco
 * (substitui as listas separadas do DevNotes e do Dev Work Focus).
 */
export const useTasks = create<TasksState>()(
  persist(
    (set, get) => ({
      tasks: [],
      add: (text, priority = 'media', tags = []) => {
        const clean = text.trim()
        if (!clean) return
        const task: Task = {
          id: uid('task-'),
          text: clean,
          priority,
          tags,
          done: false,
          createdAt: new Date().toISOString(),
        }
        set({ tasks: [task, ...get().tasks] })
      },
      toggle: (id) => set({ tasks: get().tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)) }),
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
