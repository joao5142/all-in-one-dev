import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { persistStorage } from '@/lib/persist-storage'
import type { LangId } from '@/lib/langkit/langkit'

export type LangMode = 'auto' | LangId

interface CodeState {
  /** Caminho do arquivo na biblioteca (Codigo/...) ou null para rascunho. */
  path: string | null
  content: string
  /** Conteúdo como está no disco, para saber se há alterações. */
  saved: string
  langMode: LangMode
  compareA: string
  compareB: string
  compareLang: LangMode

  setContent: (content: string) => void
  setLangMode: (mode: LangMode) => void
  loadFile: (path: string, content: string) => void
  markSaved: (path: string) => void
  newDraft: (content?: string, lang?: LangMode) => void
  setCompare: (side: 'a' | 'b', value: string) => void
  setCompareLang: (mode: LangMode) => void
}

export const useCode = create<CodeState>()(
  persist(
    (set, get) => ({
      path: null,
      content: '',
      saved: '',
      langMode: 'auto',
      compareA: '',
      compareB: '',
      compareLang: 'auto',

      setContent: (content) => set({ content }),
      setLangMode: (langMode) => set({ langMode }),
      loadFile: (path, content) => set({ path, content, saved: content, langMode: 'auto' }),
      markSaved: (path) => set({ path, saved: get().content }),
      newDraft: (content = '', lang = 'auto') => set({ path: null, content, saved: '', langMode: lang }),
      setCompare: (side, value) => set(side === 'a' ? { compareA: value } : { compareB: value }),
      setCompareLang: (compareLang) => set({ compareLang }),
    }),
    { name: 'code-workspace', storage: persistStorage, version: 1 },
  ),
)

export const isDirty = (s: Pick<CodeState, 'content' | 'saved' | 'path'>): boolean =>
  s.path ? s.content !== s.saved : s.content.trim().length > 0
