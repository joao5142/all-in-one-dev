import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { emptyMeta, parseDoc, serializeDoc, type DocMeta } from '@shared/docs'
import { useNav } from '@/app/nav-store'
import { toast } from '@/lib/toast'
import { remapPath } from '@/platform/library/usePathChange'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { persistStorage } from '@/lib/persist-storage'

export type DocsMode = 'read' | 'edit' | 'split' | 'source'

const AREA = 'docs'

interface DocsState {
  /** Documento aberto (caminho relativo a Docs/). */
  active: string | null
  mode: DocsMode
  /** Lista de documentos à mostra (Ctrl+B). */
  listOpen: boolean
  /** Modo foco: só o documento, sem menu nem cabeçalho. */
  focus: boolean
  /** Autor sugerido em documentos novos (o último usado). */
  author: string
  meta: DocMeta
  body: string
  /** Texto do arquivo como está em disco, para saber se há o que salvar. */
  saved: string
  open: (path: string) => Promise<void>
  close: () => void
  setMode: (mode: DocsMode) => void
  toggleList: () => void
  setFocus: (on: boolean) => void
  setAuthor: (author: string) => void
  setBody: (body: string) => void
  patchMeta: (patch: Partial<DocMeta>) => void
  rename: (from: string, to: string) => void
  flush: () => Promise<void>
}

export const currentText = (s: Pick<DocsState, 'meta' | 'body'>): string => serializeDoc(s.meta, s.body)

/** Docs: um documento aberto por vez, com salvamento automático. */
export const useDocs = create<DocsState>()(
  persist(
    (set, get) => ({
      active: null,
      mode: 'edit',
      listOpen: true,
      focus: false,
      author: '',
      meta: emptyMeta(),
      body: '',
      saved: '',

      open: async (path) => {
        await get().flush()
        let text: string
        try {
          text = await api.library.read(AREA, path)
        } catch (err) {
          toast.error(errorMessage(err))
          set({ active: null, meta: emptyMeta(), body: '', saved: '' })
          return
        }
        const { meta, body } = parseDoc(text)
        // `saved` guarda o texto do disco: um arquivo sem cabeçalho só ganha um quando for editado.
        set({ active: path, meta, body, saved: text })
        useNav.getState().touchRecent(AREA, path)
      },

      close: () => {
        void get().flush()
        set({ active: null, meta: emptyMeta(), body: '', saved: '', focus: false })
      },

      setMode: (mode) => {
        if (mode === 'read') void get().flush()
        set({ mode })
      },
      toggleList: () => set({ listOpen: !get().listOpen }),
      setFocus: (focus) => set({ focus }),
      setAuthor: (author) => set({ author }),
      setBody: (body) => set({ body }),
      patchMeta: (patch) => set({ meta: { ...get().meta, ...patch } }),

      rename: (from, to) => set({ active: remapPath(get().active, from, to) }),

      flush: async () => {
        const s = get()
        if (!s.active || !isDirty(s)) return
        const text = currentText(s)
        try {
          await api.library.write(AREA, s.active, text)
          // Só marca como salvo se nada mudou enquanto gravava.
          if (get().active === s.active) set({ saved: text })
        } catch (err) {
          toast.error(errorMessage(err))
        }
      },
    }),
    {
      name: 'docs',
      storage: persistStorage,
      version: 1,
      partialize: (s) => ({ active: s.active, mode: s.mode, listOpen: s.listOpen, author: s.author }),
    },
  ),
)

/** Há alteração por salvar? (Abrir um arquivo sem cabeçalho não conta como alteração.) */
export function isDirty(s: Pick<DocsState, 'meta' | 'body' | 'saved'>): boolean {
  if (currentText(s) === s.saved) return false
  const disk = parseDoc(s.saved)
  return disk.body !== s.body || serializeDoc(disk.meta, '') !== serializeDoc(s.meta, '')
}
