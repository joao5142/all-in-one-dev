import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { persistStorage } from '@/lib/persist-storage'

export interface FocusSettings {
  focusMinutes: number
  shortBreakMinutes: number
  longBreakMinutes: number
  longBreakEvery: number
  autoStartBreaks: boolean
  sound: boolean
  notify: boolean
  /** Ao terminar um foco, oferecer lançar o tempo nas Horas. */
  suggestHours: boolean
  blockedSites: string[]
  quote: string
}

export const DEFAULT_FOCUS_SETTINGS: FocusSettings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakEvery: 4,
  autoStartBreaks: false,
  sound: true,
  notify: true,
  suggestHours: true,
  blockedSites: ['youtube.com', 'x.com', 'instagram.com', 'reddit.com', 'tiktok.com'],
  quote: 'Uma coisa de cada vez.',
}

interface SettingsState extends FocusSettings {
  set: (patch: Partial<FocusSettings>) => void
  reset: () => void
}

export const useFocusSettings = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_FOCUS_SETTINGS,
      set: (patch) => set(patch),
      reset: () => set(DEFAULT_FOCUS_SETTINGS),
    }),
    { name: 'focus-settings', storage: persistStorage, version: 1 },
  ),
)
