import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { persistStorage } from '@/lib/persist-storage'

interface LayoutState {
  /** Largura escolhida de cada painel (px), por id. */
  sizes: Record<string, number>
  /** Painéis escondidos pelo usuário, por id. */
  hidden: Record<string, boolean>
  setSize: (id: string, size: number) => void
  reset: (id: string) => void
  toggleHidden: (id: string) => void
}

/** Tamanhos dos painéis, lembrados entre aberturas do app. */
export const useLayout = create<LayoutState>()(
  persist(
    (set, get) => ({
      sizes: {},
      hidden: {},
      toggleHidden: (id) => set({ hidden: { ...get().hidden, [id]: !get().hidden[id] } }),
      setSize: (id, size) => set({ sizes: { ...get().sizes, [id]: Math.round(size) } }),
      reset: (id) => {
        const { [id]: _removed, ...rest } = get().sizes
        set({ sizes: rest })
      },
    }),
    {
      name: 'layout',
      storage: persistStorage,
      version: 1,
      // Salvos antes de existir "hidden": completa com o padrão.
      merge: (saved, current) => ({
        ...current,
        ...(saved as Partial<LayoutState>),
        hidden: { ...(saved as Partial<LayoutState> | undefined)?.hidden },
      }),
    },
  ),
)

/** Painel visível? (Escondido só quando o usuário escondeu.) */
export const usePaneVisible = (id: string): boolean => !useLayout((s) => s.hidden[id])
