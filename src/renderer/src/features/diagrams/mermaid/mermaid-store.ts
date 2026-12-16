import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { toast } from '@/lib/toast'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { persistStorage } from '@/lib/persist-storage'

export type DiagramMode = 'db' | 'mermaid'

interface MermaidState {
  /** Aba de Diagramas aberta: banco de dados (SqlDraw) ou Mermaid. */
  mode: DiagramMode
  /** Arquivo .mmd aberto (relativo a Diagramas/). */
  path: string | null
  content: string
  saved: string
  setMode: (mode: DiagramMode) => void
  open: (path: string) => Promise<void>
  setContent: (content: string) => void
  setPath: (path: string | null) => void
  /** Grava agora, se houver mudança. */
  flush: () => Promise<void>
}

export const isMermaidFile = (name: string): boolean => /\.(mmd|mermaid)$/i.test(name)

/** Diagramas Mermaid: um arquivo .mmd por diagrama, salvo sozinho como as notas. */
export const useMermaid = create<MermaidState>()(
  persist(
    (set, get) => ({
      mode: 'db',
      path: null,
      content: '',
      saved: '',
      setMode: (mode) => set({ mode }),
      open: async (path) => {
        await get().flush()
        try {
          const content = await api.library.read('diagramas', path)
          set({ path, content, saved: content, mode: 'mermaid' })
        } catch (err) {
          toast.error(errorMessage(err))
        }
      },
      setContent: (content) => set({ content }),
      setPath: (path) => set({ path }),
      flush: async () => {
        const { path, content, saved } = get()
        if (!path || content === saved) return
        try {
          await api.library.write('diagramas', path, content)
          // Só marca como salvo o que foi gravado (o usuário pode ter digitado no meio).
          set({ saved: content })
        } catch (err) {
          toast.error(errorMessage(err))
        }
      },
    }),
    {
      name: 'mermaid-doc',
      storage: persistStorage,
      version: 1,
      partialize: (s) => ({ mode: s.mode, path: s.path }),
    },
  ),
)
