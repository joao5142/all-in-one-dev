import type { ReactNode } from 'react'
import { create } from 'zustand'

export interface MenuItem {
  label: string
  icon?: ReactNode
  /** Texto curto à direita. */
  hint?: string
  danger?: boolean
  disabled?: boolean
  onSelect?: () => void
  /** Abre um submenu, em vez de fazer algo. */
  items?: MenuEntry[]
}

export type MenuEntry = MenuItem | 'separator'

interface MenuState {
  x: number
  y: number
  items: MenuEntry[] | null
  show: (x: number, y: number, items: MenuEntry[]) => void
  hide: () => void
}

export const useContextMenu = create<MenuState>((set) => ({
  x: 0,
  y: 0,
  items: null,
  show: (x, y, items) => set({ x, y, items }),
  hide: () => set({ items: null }),
}))

/** Abre o menu de contexto na posição do evento. */
export function openContextMenu(
  e: { clientX: number; clientY: number; preventDefault: () => void },
  items: MenuEntry[],
) {
  e.preventDefault()
  useContextMenu.getState().show(e.clientX, e.clientY, items)
}
