import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { api } from '@/lib/api'
import { persistStorage } from '@/lib/persist-storage'

export type ThemeId = 'grafite' | 'papel' | 'meia-noite'

export interface ThemeInfo {
  id: ThemeId
  label: string
  description: string
  dark: boolean
  /** Fundo da janela (hex), usado antes de a interface carregar. */
  background: string
}

/** Os temas mudam só as cores; a estrutura das telas é a mesma. As cores ficam em globals.css. */
export const THEMES: ThemeInfo[] = [
  {
    id: 'grafite',
    label: 'Grafite',
    description: 'Escuro neutro, para o dia todo',
    dark: true,
    background: '#111318',
  },
  {
    id: 'papel',
    label: 'Papel',
    description: 'Claro, combina com o PDF das Horas',
    dark: false,
    background: '#f5f4f0',
  },
  {
    id: 'meia-noite',
    label: 'Meia-noite',
    description: 'Escuro azulado, destaque ciano',
    dark: true,
    background: '#0a0f1a',
  },
]

const LOCAL_KEY = 'devsuite-theme'

/** Tamanhos de texto oferecidos (fator de zoom da janela). */
export const TEXT_SCALES = [0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5] as const

/** Tamanho da lista mais perto de `value` (valores salvos fora da lista, ou inválidos, voltam para ela). */
export function nearestTextScale(value: number): number {
  if (!Number.isFinite(value)) return 1
  return TEXT_SCALES.reduce((best, s) => (Math.abs(s - value) < Math.abs(best - value) ? s : best), 1)
}

/** Próximo tamanho na lista: `step` 1 aumenta, -1 diminui, 0 volta ao normal. */
export function nextTextScale(current: number, step: -1 | 0 | 1): number {
  if (step === 0) return 1
  const index = TEXT_SCALES.indexOf(nearestTextScale(current) as (typeof TEXT_SCALES)[number])
  return TEXT_SCALES[Math.min(TEXT_SCALES.length - 1, Math.max(0, index + step))]
}

interface AppearanceState {
  theme: ThemeId
  /** Claro de dia, escuro à noite, conforme o sistema. O escuro usado é `theme` (ou Grafite, se `theme` for claro). */
  followSystem: boolean
  /** Tamanho do texto e das telas (1 = 100%). */
  textScale: number
  setTheme: (theme: ThemeId) => void
  setFollowSystem: (on: boolean) => void
  setTextScale: (scale: number) => void
  stepTextScale: (step: -1 | 0 | 1) => void
}

export const useAppearance = create<AppearanceState>()(
  persist(
    (set, get) => ({
      theme: 'grafite',
      followSystem: false,
      textScale: 1,
      setTheme: (theme) => set({ theme }),
      setFollowSystem: (followSystem) => set({ followSystem }),
      setTextScale: (textScale) => set({ textScale: nearestTextScale(textScale) }),
      stepTextScale: (step) => set({ textScale: nextTextScale(get().textScale, step) }),
    }),
    {
      name: 'appearance',
      storage: persistStorage,
      version: 1,
      // Um tamanho salvo fora da lista (versão antiga, arquivo editado à mão) volta para o mais próximo.
      merge: (saved, current) => {
        const s = (saved ?? {}) as Partial<AppearanceState>
        return { ...current, ...s, textScale: nearestTextScale(Number(s.textScale ?? 1)) }
      },
    },
  ),
)

const systemPrefersDark = (): boolean => window.matchMedia('(prefers-color-scheme: dark)').matches

export function effectiveTheme(theme: ThemeId, followSystem: boolean, systemDark: boolean): ThemeId {
  if (!followSystem) return theme
  if (!systemDark) return 'papel'
  return theme === 'papel' ? 'grafite' : theme
}

/** Último tamanho mandado para a janela (evita chamar a cada mudança de tema). */
let appliedScale = 0

/** Aplica o tema e o tamanho do texto no <html> e na janela. Chamado na abertura e a cada mudança. */
function apply(): void {
  const { theme, followSystem } = useAppearance.getState()
  const id = effectiveTheme(theme, followSystem, systemPrefersDark())
  const info = THEMES.find((t) => t.id === id) ?? THEMES[0]
  document.documentElement.dataset.theme = id
  try {
    localStorage.setItem(LOCAL_KEY, id)
  } catch {
    // só acelera a próxima abertura
  }
  void api.window.setTheme(followSystem ? 'system' : info.dark ? 'dark' : 'light', info.background)
  const scale = nearestTextScale(useAppearance.getState().textScale)
  if (scale !== appliedScale) {
    appliedScale = scale
    void api.window.setZoom(scale)
  }
}

/** Usa o último tema conhecido antes de os ajustes carregarem (evita piscar). */
export function applyCachedTheme(): void {
  try {
    const cached = localStorage.getItem(LOCAL_KEY)
    if (cached && THEMES.some((t) => t.id === cached)) document.documentElement.dataset.theme = cached
  } catch {
    // sem cache: fica o padrão (Grafite)
  }
}

export function startAppearance(): () => void {
  const offStore = useAppearance.subscribe(apply)
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const onSystem = () => useAppearance.getState().followSystem && apply()
  media.addEventListener('change', onSystem)
  const done = useAppearance.persist.onFinishHydration(apply)
  if (useAppearance.persist.hasHydrated()) apply()
  return () => {
    offStore()
    done()
    media.removeEventListener('change', onSystem)
  }
}
