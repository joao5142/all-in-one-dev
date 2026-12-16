import { create } from 'zustand'
import { uid } from '@/lib/id'

export type ToastKind = 'success' | 'error' | 'info'

export interface ToastAction {
  label: string
  run: () => void
}

export interface ToastItem {
  id: string
  kind: ToastKind
  message: string
  action?: ToastAction
}

interface ToastState {
  items: ToastItem[]
  push: (kind: ToastKind, message: string, action?: ToastAction) => void
  dismiss: (id: string) => void
}

export const useToasts = create<ToastState>((set, get) => ({
  items: [],
  push: (kind, message, action) => {
    const id = uid('t')
    set({ items: [...get().items.slice(-3), { id, kind, message, action }] })
    // Com ação, fica mais tempo para dar tempo de decidir.
    setTimeout(() => get().dismiss(id), action ? 15_000 : kind === 'error' ? 5000 : 2500)
  },
  dismiss: (id) => set({ items: get().items.filter((t) => t.id !== id) }),
}))

/** Atalho para disparar avisos de qualquer lugar (inclusive fora de componentes). */
export const toast = {
  success: (message: string) => useToasts.getState().push('success', message),
  error: (message: string) => useToasts.getState().push('error', message),
  info: (message: string) => useToasts.getState().push('info', message),
  /** Aviso com um botão ("Lançar", "Desfazer"…). */
  action: (message: string, label: string, run: () => void) =>
    useToasts.getState().push('info', message, { label, run }),
}
