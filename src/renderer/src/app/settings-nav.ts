import { create } from 'zustand'
import { useNav } from '@/app/nav-store'

export type SettingsSection =
  'aparencia' | 'menu' | 'biblioteca' | 'horas' | 'assistente' | 'foco' | 'atualizacoes' | 'atalhos'

interface SettingsNavState {
  /** Seção pedida por outra tela; a tela de Ajustes rola até ela. */
  target: { section: SettingsSection; nonce: number } | null
}

export const useSettingsNav = create<SettingsNavState>(() => ({ target: null }))

/** Abre Ajustes já na seção certa (ex.: "Ajustes do assistente" no menu ⋯). */
export function openSettings(section: SettingsSection): void {
  useSettingsNav.setState({ target: { section, nonce: Date.now() } })
  useNav.getState().go('settings')
}
