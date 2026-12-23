import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { persistStorage } from '@/lib/persist-storage'

interface HomeState {
  /** O que a pessoa mandou esperar ("Hoje não"), e em que dia. */
  hidden: { day: string; keys: string[] }
  hide: (key: string, day: string) => void
}

export const useHome = create<HomeState>()(
  persist(
    (set, get) => ({
      hidden: { day: '', keys: [] },
      hide: (key, day) => {
        const { hidden } = get()
        set({ hidden: { day, keys: [...(hidden.day === day ? hidden.keys : []), key] } })
      },
    }),
    { name: 'home', storage: persistStorage, version: 1 },
  ),
)
