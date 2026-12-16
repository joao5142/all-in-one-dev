import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { persistStorage } from '@/lib/persist-storage'
import type { ForestEntry } from '../lib/focus-logic'

interface ForestState {
  entries: ForestEntry[]
  plant: (entry: ForestEntry) => void
  clear: () => void
}

export const useForest = create<ForestState>()(
  persist(
    (set, get) => ({
      entries: [],
      plant: (entry) => set({ entries: [...get().entries, entry] }),
      clear: () => set({ entries: [] }),
    }),
    { name: 'forest', storage: persistStorage, version: 1 },
  ),
)
