import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { uid } from '@/lib/id'
import { persistStorage } from '@/lib/persist-storage'
import type { ValidationResult } from './lib/xml'

export interface XmlFile {
  id: string
  name: string
  content: string
  /** De onde veio: caminho na biblioteca (área XML) ou do disco. */
  libraryPath?: string
  diskPath?: string
  result: ValidationResult | null
}

interface XmlState {
  files: XmlFile[]
  activeId: string | null
  /** Arquivo de regras escolhido (caminho na área XML). */
  rulePath: string | null
  add: (files: Array<Omit<XmlFile, 'id' | 'result'>>) => void
  setActive: (id: string) => void
  close: (id: string) => void
  setResult: (id: string, result: ValidationResult) => void
  setRulePath: (path: string | null) => void
  updateLibraryPath: (id: string, path: string) => void
}

export const useXml = create<XmlState>()(
  persist(
    (set, get) => ({
      files: [],
      activeId: null,
      rulePath: null,
      add: (incoming) => {
        const files = [...get().files]
        let activeId = get().activeId
        for (const f of incoming) {
          const existing = files.find(
            (x) =>
              (f.libraryPath && x.libraryPath === f.libraryPath) || (f.diskPath && x.diskPath === f.diskPath),
          )
          if (existing) {
            existing.content = f.content
            existing.result = null
            activeId = existing.id
          } else {
            const file: XmlFile = { ...f, id: uid('xml-'), result: null }
            files.push(file)
            activeId = file.id
          }
        }
        set({ files, activeId })
      },
      setActive: (activeId) => set({ activeId }),
      close: (id) => {
        const files = get().files.filter((f) => f.id !== id)
        set({ files, activeId: get().activeId === id ? (files[0]?.id ?? null) : get().activeId })
      },
      setResult: (id, result) => set({ files: get().files.map((f) => (f.id === id ? { ...f, result } : f)) }),
      setRulePath: (rulePath) => set({ rulePath }),
      updateLibraryPath: (id, path) =>
        set({ files: get().files.map((f) => (f.id === id ? { ...f, libraryPath: path } : f)) }),
    }),
    {
      name: 'xml-ui',
      storage: persistStorage,
      version: 1,
      // Só a escolha de regras é lembrada; os arquivos abertos são da sessão.
      partialize: (s) => ({ rulePath: s.rulePath }),
    },
  ),
)
