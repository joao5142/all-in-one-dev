import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { uid } from '@/lib/id'
import { persistStorage } from '@/lib/persist-storage'
import builtinData from '../data/snippets.json'

export interface Snippet {
  id: string
  category: string
  title: string
  code: string
  desc?: string
  custom: boolean
}

export const BUILTIN_SNIPPETS: Snippet[] = builtinData.map((s, i) => ({
  ...s,
  id: `builtin-${i}`,
  custom: false,
}))

interface SnippetsState {
  custom: Snippet[]
  hiddenBuiltins: string[]
  add: (s: Omit<Snippet, 'id' | 'custom'>) => void
  update: (id: string, patch: Partial<Omit<Snippet, 'id' | 'custom'>>) => void
  remove: (id: string) => void
  restoreBuiltins: () => void
}

export const useSnippets = create<SnippetsState>()(
  persist(
    (set, get) => ({
      custom: [],
      hiddenBuiltins: [],
      add: (s) => set({ custom: [{ ...s, id: uid('snip-'), custom: true }, ...get().custom] }),
      update: (id, patch) => set({ custom: get().custom.map((s) => (s.id === id ? { ...s, ...patch } : s)) }),
      remove: (id) => {
        if (id.startsWith('builtin-')) set({ hiddenBuiltins: [...get().hiddenBuiltins, id] })
        else set({ custom: get().custom.filter((s) => s.id !== id) })
      },
      restoreBuiltins: () => set({ hiddenBuiltins: [] }),
    }),
    { name: 'snippets', storage: persistStorage, version: 1 },
  ),
)

/** Snippets visíveis: os seus primeiro, depois os embutidos não ocultos. */
export function useAllSnippets(): Snippet[] {
  const custom = useSnippets((s) => s.custom)
  const hidden = useSnippets((s) => s.hiddenBuiltins)
  return [...custom, ...BUILTIN_SNIPPETS.filter((s) => !hidden.includes(s.id))]
}
