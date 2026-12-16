import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { persistStorage } from '@/lib/persist-storage'

interface StopwatchState {
  /** Cronômetro em andamento (sobrevive a fechar o app). */
  running: { projectId: string; startedAt: number } | null
  start: (projectId: string) => void
  /** Para e devolve os minutos contados (mínimo 1). */
  stop: () => { projectId: string; minutes: number } | null
}

export const useStopwatch = create<StopwatchState>()(
  persist(
    (set, get) => ({
      running: null,
      start: (projectId) => set({ running: { projectId, startedAt: Date.now() } }),
      stop: () => {
        const { running } = get()
        if (!running) return null
        set({ running: null })
        return {
          projectId: running.projectId,
          minutes: Math.max(1, Math.round((Date.now() - running.startedAt) / 60_000)),
        }
      },
    }),
    { name: 'hours-stopwatch', storage: persistStorage, version: 1 },
  ),
)
