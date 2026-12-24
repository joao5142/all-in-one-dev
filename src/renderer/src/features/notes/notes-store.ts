import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { LibraryEntry } from '@shared/library'
import { toast } from '@/lib/toast'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { persistStorage } from '@/lib/persist-storage'
import { NOTE_EXTENSIONS } from './notes-logic'

/** Formatado (como no Obsidian), Markdown puro, ou Markdown com a prévia ao lado. */
export type NoteView = 'live' | 'source' | 'split'
/** Pastas, ou todas juntas pela data. */
export type NotesList = 'folders' | 'recent'

interface NotesState {
  entries: LibraryEntry[]
  openPath: string | null
  /** Muda a cada nota aberta (não ao renomear): o Desfazer de uma nota não alcança a outra. */
  openId: number
  content: string
  saved: string
  query: string
  tag: string | null
  view: NoteView
  /** Texto comum com cores. */
  color: boolean
  /** Tipo escolhido à mão para uma nota .txt (sem isto, pelo conteúdo). */
  types: Record<string, string>
  list: NotesList

  scan: () => Promise<void>
  open: (path: string) => Promise<void>
  setContent: (content: string) => void
  /** Grava o conteúdo atual se mudou. */
  flush: () => Promise<void>
  close: () => void
  setQuery: (q: string) => void
  setTag: (t: string | null) => void
  setView: (v: NoteView) => void
  setColor: (on: boolean) => void
  /** `null` volta ao automático. */
  setType: (path: string, type: string | null) => void
  remapTypes: (remap: (path: string) => string | null) => void
  setList: (list: NotesList) => void
  setOpenPath: (p: string | null) => void
}

export const useNotes = create<NotesState>()(
  persist(
    (set, get) => ({
      entries: [],
      openPath: null,
      openId: 0,
      content: '',
      saved: '',
      query: '',
      tag: null,
      view: 'live',
      color: true,
      types: {},
      list: 'folders',

      scan: async () => {
        try {
          set({ entries: await api.library.scan('notas', NOTE_EXTENSIONS) })
        } catch (err) {
          toast.error(errorMessage(err))
        }
      },

      open: async (path) => {
        await get().flush()
        try {
          const content = await api.library.read('notas', path)
          set({ openPath: path, openId: get().openId + 1, content, saved: content })
        } catch (err) {
          toast.error(errorMessage(err))
          set({ openPath: null, content: '', saved: '' })
        }
      },

      setContent: (content) => set({ content }),

      flush: async () => {
        const { openPath, content, saved } = get()
        if (!openPath || content === saved) return
        try {
          await api.library.write('notas', openPath, content)
          set({ saved: content })
        } catch (err) {
          toast.error(`Não foi possível salvar: ${errorMessage(err)}`)
        }
      },

      close: () => set({ openPath: null, content: '', saved: '' }),
      setQuery: (query) => set({ query }),
      setTag: (tag) => set({ tag }),
      setView: (view) => set({ view }),
      setColor: (color) => set({ color }),
      setType: (path, type) => {
        const { [path]: _, ...types } = get().types
        set({ types: type ? { ...types, [path]: type } : types })
      },
      remapTypes: (remap) =>
        set({ types: Object.fromEntries(Object.entries(get().types).map(([p, t]) => [remap(p) ?? p, t])) }),
      setList: (list) => set({ list }),
      setOpenPath: (openPath) => set({ openPath }),
    }),
    {
      name: 'notes-ui',
      storage: persistStorage,
      version: 2,
      // Até a 1.8 havia só editor e prévia: todos começam no Formatado, que faz os dois.
      migrate: (old) => ({ ...(old as Partial<NotesState>), view: 'live' }) as NotesState,
      partialize: (s) => ({
        openPath: s.openPath,
        view: s.view,
        color: s.color,
        types: s.types,
        list: s.list,
      }),
      // Ao reabrir o app, recarrega a última nota do disco.
      onRehydrateStorage: () => (state) => {
        if (state?.openPath) void state.open(state.openPath)
      },
    },
  ),
)
