import { create } from 'zustand'
import { useNav } from '@/app/nav-store'

export type CodeTab = 'editor' | 'compare' | 'utils' | 'snippets'

/** Aba aberta no Código. Fica num store para outras telas abrirem uma aba (ex.: o assistente abre Snippets). */
export const useCodeTab = create<{ tab: CodeTab; setTab: (tab: CodeTab) => void }>()((set) => ({
  tab: 'editor',
  setTab: (tab) => set({ tab }),
}))

/** Vai para o Código, na aba Snippets. */
export function openSnippets(): void {
  useCodeTab.getState().setTab('snippets')
  useNav.getState().go('code')
}
