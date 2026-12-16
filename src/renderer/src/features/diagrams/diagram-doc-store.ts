import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { persistStorage } from '@/lib/persist-storage'

/** Qual arquivo da biblioteca está aberto no editor de diagramas. */
interface DiagramDocState {
  path: string | null
  /** Conteúdo salvo por último, para saber se há alterações. */
  savedJson: string | null
  setDoc: (path: string | null, savedJson: string | null) => void
}

export const useDiagramDoc = create<DiagramDocState>()(
  persist(
    (set) => ({
      path: null,
      savedJson: null,
      setDoc: (path, savedJson) => set({ path, savedJson }),
    }),
    { name: 'diagram-doc', storage: persistStorage, version: 1 },
  ),
)
