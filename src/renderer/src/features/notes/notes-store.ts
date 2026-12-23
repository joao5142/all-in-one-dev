import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { LibraryEntry } from '@shared/library'
import { toast } from '@/lib/toast'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { persistStorage } from '@/lib/persist-storage'
import { NOTE_EXTENSIONS } from './notes-logic'

export type PreviewMode = 'edit' | 'split' | 'preview'
/** Pastas, ou todas juntas pela data. */
export type NotesList = 'folders' | 'recent'

interface NotesState {
  entries: LibraryEntry[]
  openPath: string | null
  content: string
  saved: string
  query: string
  tag: string | null
  preview: PreviewMode
  list: NotesList

  scan: () => Promise<void>
  open: (path: string) => Promise<void>
  setContent: (content: string) => void
  /** Grava o conteúdo atual se mudou. */
  flush: () => Promise<void>
  close: () => void
  setQuery: (q: string) => void
  setTag: (t: string | null) => void
  setPreview: (p: PreviewMode) => void
  setList: (list: NotesList) => void
  setOpenPath: (p: string | null) => void
}

export const useNotes = create<NotesState>()(
  persist(
    (set, get) => ({
      entries: [],
      openPath: null,
      content: '',
      saved: '',
      query: '',
      tag: null,
      preview: 'split',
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
          set({ openPath: path, content, saved: content })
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
      setPreview: (preview) => set({ preview }),
      setList: (list) => set({ list }),
      setOpenPath: (openPath) => set({ openPath }),
    }),
    {
      name: 'notes-ui',
      storage: persistStorage,
      version: 1,
      partialize: (s) => ({ openPath: s.openPath, preview: s.preview, list: s.list }),
      // Ao reabrir o app, recarrega a última nota do disco.
      onRehydrateStorage: () => (state) => {
        if (state?.openPath) void state.open(state.openPath)
      },
    },
  ),
)
