import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { toast } from '@/lib/toast'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { persistStorage } from '@/lib/persist-storage'

export type WikiMode = 'read' | 'edit' | 'source'

const AREA = 'wiki'
const MAX_TABS = 12

interface WikiState {
  /** Notas abertas em abas (caminhos relativos a Wiki/). */
  tabs: string[]
  active: string | null
  /** Leitura, Editar (Live Preview, como o Obsidian) ou Markdown puro. */
  mode: WikiMode
  content: string
  saved: string
  /** Título para rolar até ele depois de abrir (link com #Título). */
  pendingHeading: string | null
  /** Abre a nota na aba atual, ou numa aba nova. */
  open: (path: string, opts?: { newTab?: boolean; heading?: string }) => Promise<void>
  close: (path: string) => void
  setMode: (mode: WikiMode) => void
  setContent: (content: string) => void
  consumeHeading: () => void
  rename: (from: string, to: string) => void
  flush: () => Promise<void>
}

/** Wiki: o cofre do Obsidian dentro do app. Abas, leitura e edição com salvamento automático. */
export const useWiki = create<WikiState>()(
  persist(
    (set, get) => ({
      tabs: [],
      active: null,
      mode: 'read',
      content: '',
      saved: '',
      pendingHeading: null,

      open: async (path, opts = {}) => {
        await get().flush()
        let content: string
        try {
          content = await api.library.read(AREA, path)
        } catch (err) {
          toast.error(errorMessage(err))
          return
        }
        const { tabs, active } = get()
        let next = tabs
        if (!tabs.includes(path)) {
          const at = active ? tabs.indexOf(active) : -1
          if (opts.newTab || at < 0) next = [...tabs, path]
          else next = tabs.map((t, i) => (i === at ? path : t))
        }
        set({
          tabs: next.slice(-MAX_TABS),
          active: path,
          content,
          saved: content,
          pendingHeading: opts.heading ?? null,
        })
      },

      close: (path) => {
        const { tabs, active } = get()
        const i = tabs.indexOf(path)
        const rest = tabs.filter((t) => t !== path)
        if (active !== path) return set({ tabs: rest })
        void get().flush()
        const next = rest[Math.min(i, rest.length - 1)] ?? null
        set({ tabs: rest, active: null, content: '', saved: '' })
        if (next) void get().open(next)
      },

      setMode: (mode) => {
        if (mode === 'read') void get().flush()
        set({ mode })
      },
      setContent: (content) => set({ content }),
      consumeHeading: () => set({ pendingHeading: null }),

      rename: (from, to) => {
        const remap = (p: string) =>
          p === from ? to : p.startsWith(from + '/') ? to + p.slice(from.length) : p
        const { tabs, active } = get()
        set({ tabs: tabs.map(remap), active: active ? remap(active) : active })
      },

      flush: async () => {
        const { active, content, saved } = get()
        if (!active || content === saved) return
        try {
          await api.library.write(AREA, active, content)
          set({ saved: content })
        } catch (err) {
          toast.error(errorMessage(err))
        }
      },
    }),
    {
      name: 'wiki',
      storage: persistStorage,
      version: 1,
      partialize: (s) => ({ tabs: s.tabs, active: s.active, mode: s.mode }),
    },
  ),
)
