import { create } from 'zustand'

interface CapabilitiesState {
  open: boolean
  /** Pedido que ficou fora do alcance (mostrado no topo do painel). */
  refused: string | null
  show: (refused?: string | null) => void
  hide: () => void
}

export const useCapabilities = create<CapabilitiesState>((set) => ({
  open: false,
  refused: null,
  show: (refused = null) => set({ open: true, refused }),
  hide: () => set({ open: false, refused: null }),
}))
