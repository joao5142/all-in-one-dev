import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { persistStorage } from '@/lib/persist-storage'
import { isToolId, toolById, type ToolDef, type ToolGroup, type ToolId } from './tools'

export const GROUP_LABEL: Partial<Record<ToolGroup, string>> = {
  daily: 'Dia a dia',
  business: 'Empresa',
  tools: 'Ferramentas',
}

/** Início e Ajustes ficam sempre no menu: sem Ajustes não haveria como trazer o resto de volta. */
export const canHide = (tool: Pick<ToolDef, 'group'>): boolean => tool.group in GROUP_LABEL

interface MenuState {
  /** Guarda o que saiu, não o que ficou: tela nova de uma versão futura já nasce no menu. */
  hidden: ToolId[]
  hide: (id: ToolId) => void
  show: (id: ToolId) => void
  showAll: () => void
}

/** Só telas que existem e podem sair do menu, sem repetição. */
export function cleanHidden(saved: unknown): ToolId[] {
  if (!Array.isArray(saved)) return []
  return [...new Set(saved.filter((id): id is ToolId => typeof id === 'string' && isToolId(id)))].filter(
    (id) => canHide(toolById(id)),
  )
}

/** O que aparece na lateral. Esconder não apaga nada: Ctrl+K e os atalhos continuam abrindo a tela. */
export const useMenu = create<MenuState>()(
  persist(
    (set, get) => ({
      hidden: [],
      hide: (id) => set({ hidden: cleanHidden([...get().hidden, id]) }),
      show: (id) => set({ hidden: get().hidden.filter((h) => h !== id) }),
      showAll: () => set({ hidden: [] }),
    }),
    {
      name: 'menu',
      storage: persistStorage,
      version: 1,
      partialize: (s) => ({ hidden: s.hidden }),
      merge: (saved, current) => ({
        ...current,
        hidden: cleanHidden((saved as Partial<MenuState> | undefined)?.hidden),
      }),
    },
  ),
)
