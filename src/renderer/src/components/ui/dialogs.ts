import { create } from 'zustand'

/**
 * Diálogos imperativos: `await prompt({...})` e `await confirm({...})`
 * substituem window.prompt/confirm (que o Electron não estiliza nem traduz).
 */
interface PromptRequest {
  kind: 'prompt'
  title: string
  label?: string
  defaultValue?: string
  confirmLabel?: string
  validate?: (value: string) => string | null
  resolve: (value: string | null) => void
}

interface ConfirmRequest {
  kind: 'confirm'
  title: string
  message?: string
  confirmLabel?: string
  danger?: boolean
  resolve: (ok: boolean) => void
}

export type DialogRequest = PromptRequest | ConfirmRequest

interface DialogState {
  current: DialogRequest | null
  open: (req: DialogRequest) => void
  close: () => void
}

export const useDialogs = create<DialogState>((set) => ({
  current: null,
  open: (req) => set({ current: req }),
  close: () => set({ current: null }),
}))

export function prompt(opts: Omit<PromptRequest, 'kind' | 'resolve'>): Promise<string | null> {
  return new Promise((resolve) => useDialogs.getState().open({ kind: 'prompt', ...opts, resolve }))
}

export function confirm(opts: Omit<ConfirmRequest, 'kind' | 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => useDialogs.getState().open({ kind: 'confirm', ...opts, resolve }))
}
