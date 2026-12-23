import { create } from 'zustand'
import type { Front } from './plan-logic'

interface PlanUi {
  /** Categoria em destaque (id; vazio = sem categoria). `null`: todas. */
  filter: string | null
  /** Categoria aberta para editar ou criar. */
  editing: { front: Front | null; onSaved?: (id: string) => void } | null
  toggleFilter: (id: string) => void
}

/** O que a tela do Plano está mostrando agora. Nada disto é gravado. */
export const usePlanUi = create<PlanUi>()((set, get) => ({
  filter: null,
  editing: null,
  toggleFilter: (id) => set({ filter: get().filter === id ? null : id }),
}))

export const editFront = (front: Front | null, onSaved?: (id: string) => void): void =>
  usePlanUi.setState({ editing: { front, onSaved } })
