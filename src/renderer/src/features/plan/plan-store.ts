import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { uid } from '@/lib/id'
import { persistStorage } from '@/lib/persist-storage'
import type { Capacity, Front } from './plan-logic'

export const FRONT_TONES = 10

interface PlanState {
  view: 'day' | 'week'
  fronts: Front[]
  capacity: Capacity
  setView: (view: 'day' | 'week') => void
  /** Cria ou altera. Devolve o id. */
  saveFront: (front: Partial<Front> & { name: string }) => string
  removeFront: (id: string) => void
  setOutcome: (id: string, monday: string, text: string) => void
  setPerDay: (minutes: number) => void
  /** `null`: volta ao normal daquele dia. */
  setDayCapacity: (day: string, minutes: number | null) => void
}

/** Categorias (`fronts`) e tempo disponível. As atividades em si são as tarefas do Foco (useTasks). */
export const usePlan = create<PlanState>()(
  persist(
    (set, get) => ({
      view: 'day',
      fronts: [],
      capacity: { perDay: 6 * 60, days: {} },
      setView: (view) => set({ view }),
      saveFront: (input) => {
        const { fronts } = get()
        const current = fronts.find((f) => f.id === input.id)
        if (current) {
          set({
            fronts: fronts.map((f) => (f === current ? { ...f, ...input, name: input.name.trim() } : f)),
          })
          return current.id
        }
        const used = new Set(fronts.filter((f) => !f.archived).map((f) => f.tone))
        const free = Array.from({ length: FRONT_TONES }, (_, i) => i).find((i) => !used.has(i))
        const front: Front = {
          tone: free ?? fronts.length % FRONT_TONES,
          hoursProject: null,
          outcomes: {},
          ...input,
          name: input.name.trim(),
          id: uid('front-'),
        }
        set({ fronts: [...fronts, front] })
        return front.id
      },
      removeFront: (id) => set({ fronts: get().fronts.filter((f) => f.id !== id) }),
      setOutcome: (id, monday, text) =>
        set({
          fronts: get().fronts.map((f) =>
            f.id === id ? { ...f, outcomes: { ...f.outcomes, [monday]: text.trim() } } : f,
          ),
        }),
      setPerDay: (perDay) => set({ capacity: { ...get().capacity, perDay } }),
      setDayCapacity: (day, minutes) => {
        const days = { ...get().capacity.days }
        if (minutes === null) delete days[day]
        else days[day] = minutes
        set({ capacity: { ...get().capacity, days } })
      },
    }),
    { name: 'plan', storage: persistStorage, version: 1 },
  ),
)
